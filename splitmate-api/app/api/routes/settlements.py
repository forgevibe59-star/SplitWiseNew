from datetime import datetime, timezone
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.entities import Notification, PayerScore, PayerScoreEvent, Settlement, User
from app.schemas.api_types import SettlementConfirm, SettlementCreate, SettlementMarkDone
from app.services.access import group_ids_for_user, require_group_admin, require_group_member
from app.services.feature_flags import feature_enabled, load_feature_flags
from app.services.payment_scoring import score_payment
from app.services.serialize import payer_score_out, settlement_out

router = APIRouter()


def _display_name_from_email(email: str) -> str:
    return email.split("@")[0] if "@" in email else email


def _build_upi_intent(paid_to: str, amount: float, note: str, txn_ref: str) -> str:
    return (
        f"upi://pay?pa={paid_to}&pn=SplitMate%20Member&am={amount:.2f}"
        f"&cu=INR&tn={note}&tr={txn_ref}"
    )


async def _apply_score(db: AsyncSession, payer_email: str, due_at: datetime | None, paid_at: datetime) -> None:
    points, reason = score_payment(due_at, paid_at)

    score_row_result = await db.execute(select(PayerScore).where(PayerScore.user_email == payer_email))
    score_row = score_row_result.scalar_one_or_none()
    if not score_row:
        score_row = PayerScore(user_email=payer_email, score=0)
        db.add(score_row)
        await db.flush()
    score_row.score += points
    score_row.updated_at = datetime.now(timezone.utc)
    return points, reason


@router.get("")
async def list_settlements(
    db: Annotated[AsyncSession, Depends(get_db)],
    current: Annotated[User, Depends(get_current_user)],
    limit: int = 500,
):
    gids = await group_ids_for_user(db, current)
    if not gids:
        return []
    result = await db.execute(
        select(Settlement)
        .where(Settlement.group_id.in_(gids))
        .order_by(Settlement.created_at.desc())
        .limit(min(limit, 2000))
    )
    rows = result.scalars().all()
    return [settlement_out(s) for s in rows]


@router.get("/scores")
async def list_payer_scores(
    db: Annotated[AsyncSession, Depends(get_db)],
    current: Annotated[User, Depends(get_current_user)],
):
    flags = await load_feature_flags(db)
    if not feature_enabled(flags, "payment_scoring"):
        return []
    rows = (await db.execute(select(PayerScore).order_by(PayerScore.score.desc()))).scalars().all()
    return [payer_score_out(row) for row in rows]


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_settlement(
    body: SettlementCreate,
    db: Annotated[AsyncSession, Depends(get_db)],
    current: Annotated[User, Depends(get_current_user)],
):
    try:
        gid = UUID(body.group_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid group_id")
    await require_group_admin(db, current, gid)
    created_at = datetime.now(timezone.utc)
    s = Settlement(
        group_id=gid,
        paid_by_email=body.paid_by.lower(),
        paid_to_email=body.paid_to.lower(),
        payee_upi_id=(body.payee_upi_id or "").strip() or None,
        amount=body.amount,
        currency=body.currency or "₹",
        note=(body.note or "").strip(),
        due_at=body.due_at,
        status="payment_requested",
        confirmation_state="payment_requested",
        paid_at=body.paid_at,
        created_at=created_at,
    )
    if not s.payee_upi_id:
        payee_user = (
            await db.execute(select(User).where(User.email == s.paid_to_email.lower()))
        ).scalar_one_or_none()
        if payee_user and payee_user.upi_id:
            s.payee_upi_id = payee_user.upi_id.strip()
    intent = _build_upi_intent(
        paid_to=s.payee_upi_id or s.paid_to_email,
        amount=s.amount,
        note=(s.note or "SplitMate payment").replace(" ", "%20"),
        txn_ref=f"SM_{created_at.strftime('%Y%m%d%H%M%S')}",
    )
    db.add(s)
    await db.flush()
    payer_name = _display_name_from_email(s.paid_by_email)
    receiver_name = _display_name_from_email(s.paid_to_email)
    note_suffix = f" Note: {s.note}" if s.note else ""
    db.add(
        Notification(
            user_email=s.paid_by_email.lower(),
            group_id=s.group_id,
            type="payment_request_received",
            title=f"Payment request from {receiver_name}",
            body=(
                f"Pay ₹{float(s.amount):.2f} to {receiver_name}.{note_suffix} "
                "After payment, click Payment Done. Admin will confirm in settlements."
            ).strip(),
            due_at=s.due_at,
            dedupe_key=f"payment_request:{s.id}:{s.paid_by_email.lower()}",
        )
    )
    await db.refresh(s)
    out = settlement_out(s)
    out["intent_url"] = intent
    return out


@router.post("/{settlement_id}/mark-done")
async def mark_payment_done(
    settlement_id: UUID,
    body: SettlementMarkDone,
    db: Annotated[AsyncSession, Depends(get_db)],
    current: Annotated[User, Depends(get_current_user)],
):
    r = await db.execute(select(Settlement).where(Settlement.id == settlement_id))
    s = r.scalar_one_or_none()
    if not s:
        raise HTTPException(status_code=404, detail="Settlement not found")
    await require_group_member(db, current, s.group_id)
    if s.paid_by_email.lower() != current.email.lower():
        raise HTTPException(status_code=403, detail="Only payer can mark payment done")
    if s.confirmation_state in {"confirmed", "rejected"}:
        raise HTTPException(status_code=400, detail="Settlement already finalized")
    if body.amount <= 0:
        raise HTTPException(status_code=400, detail="amount must be greater than 0")
    # Payer can report the actual paid amount; confirmed balances will use this value.
    s.amount = body.amount
    s.status = "payment_done"
    s.confirmation_state = "payment_done"
    s.paid_at = datetime.now(timezone.utc)
    payer_name = _display_name_from_email(s.paid_by_email)
    db.add(
        Notification(
            user_email=s.paid_to_email.lower(),
            group_id=s.group_id,
            type="payment_done",
            title="Payment marked done",
            body=f"{payer_name} marked ₹{float(s.amount):.2f} as paid. Verify and confirm in settlements.",
            due_at=s.due_at,
            dedupe_key=f"payment_done:{s.id}:{s.paid_to_email.lower()}",
        )
    )
    await db.flush()
    await db.refresh(s)
    return settlement_out(s)


@router.post("/{settlement_id}/confirm")
async def confirm_settlement(
    settlement_id: UUID,
    body: SettlementConfirm,
    db: Annotated[AsyncSession, Depends(get_db)],
    current: Annotated[User, Depends(get_current_user)],
):
    r = await db.execute(select(Settlement).where(Settlement.id == settlement_id))
    s = r.scalar_one_or_none()
    if not s:
        raise HTTPException(status_code=404, detail="Settlement not found")
    await require_group_admin(db, current, s.group_id)
    if s.paid_to_email.lower() != current.email.lower():
        raise HTTPException(status_code=403, detail="Only receiver can confirm settlement")
    if s.confirmation_state in {"confirmed", "rejected"}:
        raise HTTPException(status_code=400, detail="Settlement already finalized")
    if s.confirmation_state != "payment_done":
        raise HTTPException(status_code=400, detail="Payer must click Payment Done before admin confirmation")
    if body.confirm:
        s.status = "confirmed"
        s.confirmation_state = "confirmed"
        s.confirmed_by_email = current.email.lower()
        s.confirmed_at = datetime.now(timezone.utc)
        s.paid_at = s.paid_at or datetime.now(timezone.utc)
        points, reason = await _apply_score(db, s.paid_by_email, s.due_at, s.paid_at)
        db.add(PayerScoreEvent(user_email=s.paid_by_email, settlement_id=s.id, points=points, reason=reason))
        payer_name = _display_name_from_email(s.paid_by_email)
        note_suffix = f" Note: {s.note}" if s.note else ""
        notification_body = f"{payer_name} paid ₹{float(s.amount):.2f}.{note_suffix}".strip()
        db.add(
            Notification(
                user_email=s.paid_to_email.lower(),
                group_id=s.group_id,
                type="payment_confirmed",
                title="Payment received",
                body=notification_body,
                due_at=s.due_at,
                dedupe_key=f"payment_confirmed:{s.id}:{s.paid_to_email.lower()}",
            )
        )
    else:
        s.status = "rejected"
        s.confirmation_state = "rejected"
        s.confirmed_by_email = current.email.lower()
        s.confirmed_at = datetime.now(timezone.utc)
    await db.flush()
    await db.refresh(s)
    return settlement_out(s)


@router.delete("/{settlement_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_settlement(
    settlement_id: UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current: Annotated[User, Depends(get_current_user)],
):
    r = await db.execute(select(Settlement).where(Settlement.id == settlement_id))
    s = r.scalar_one_or_none()
    if not s:
        raise HTTPException(status_code=404, detail="Settlement not found")
    await require_group_member(db, current, s.group_id)
    await db.delete(s)
    return None
