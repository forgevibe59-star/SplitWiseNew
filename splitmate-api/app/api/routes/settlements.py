from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.entities import Settlement, User
from app.schemas.api_types import SettlementCreate
from app.services.access import group_ids_for_user, require_group_member
from app.services.serialize import settlement_out

router = APIRouter()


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
    await require_group_member(db, current, gid)
    s = Settlement(
        group_id=gid,
        paid_by_email=body.paid_by.lower(),
        paid_to_email=body.paid_to.lower(),
        amount=body.amount,
        currency=body.currency or "₹",
        note=(body.note or "").strip(),
    )
    db.add(s)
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
