from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.entities import Expense, User
from app.schemas.api_types import ExpenseCreate, ExpenseUpdate
from app.services.access import group_ids_for_user, require_group_member
from app.services.serialize import expense_out

router = APIRouter()


@router.get("")
async def list_expenses(
    db: Annotated[AsyncSession, Depends(get_db)],
    current: Annotated[User, Depends(get_current_user)],
    limit: int = 500,
):
    gids = await group_ids_for_user(db, current)
    if not gids:
        return []
    result = await db.execute(
        select(Expense)
        .where(Expense.group_id.in_(gids))
        .order_by(Expense.created_at.desc())
        .limit(min(limit, 2000))
    )
    rows = result.scalars().all()
    return [expense_out(e) for e in rows]


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_expense(
    body: ExpenseCreate,
    db: Annotated[AsyncSession, Depends(get_db)],
    current: Annotated[User, Depends(get_current_user)],
):
    try:
        gid = UUID(body.group_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid group_id")
    await require_group_member(db, current, gid)
    try:
        exp_date = datetime.strptime(body.date, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format, use YYYY-MM-DD")
    splits = {k.lower(): float(v) for k, v in (body.splits or {}).items()}
    e = Expense(
        group_id=gid,
        description=body.description.strip(),
        amount=body.amount,
        paid_by_email=body.paid_by.lower(),
        split_type=body.split_type,
        splits=splits,
        expense_date=exp_date,
        currency=body.currency or "₹",
    )
    db.add(e)
    await db.flush()
    await db.refresh(e)
    return expense_out(e)


@router.patch("/{expense_id}")
async def update_expense(
    expense_id: UUID,
    body: ExpenseUpdate,
    db: Annotated[AsyncSession, Depends(get_db)],
    current: Annotated[User, Depends(get_current_user)],
):
    r = await db.execute(select(Expense).where(Expense.id == expense_id))
    e = r.scalar_one_or_none()
    if not e:
        raise HTTPException(status_code=404, detail="Expense not found")
    await require_group_member(db, current, e.group_id)
    if body.description is not None:
        e.description = body.description.strip()
    if body.amount is not None:
        e.amount = body.amount
    if body.paid_by is not None:
        e.paid_by_email = body.paid_by.lower()
    if body.split_type is not None:
        e.split_type = body.split_type
    if body.splits is not None:
        e.splits = {k.lower(): float(v) for k, v in body.splits.items()}
    if body.date is not None:
        try:
            e.expense_date = datetime.strptime(body.date, "%Y-%m-%d").date()
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid date")
    if body.currency is not None:
        e.currency = body.currency
    await db.refresh(e)
    return expense_out(e)


@router.delete("/{expense_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_expense(
    expense_id: UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current: Annotated[User, Depends(get_current_user)],
):
    r = await db.execute(select(Expense).where(Expense.id == expense_id))
    e = r.scalar_one_or_none()
    if not e:
        raise HTTPException(status_code=404, detail="Expense not found")
    await require_group_member(db, current, e.group_id)
    await db.delete(e)
    return None
