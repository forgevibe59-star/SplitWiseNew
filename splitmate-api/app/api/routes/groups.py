from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.entities import Group, GroupMember, User
from app.schemas.api_types import GroupCreate, GroupUpdate
from app.services.serialize import group_out

router = APIRouter()


async def _get_group_for_user(db: AsyncSession, user: User, group_id: UUID) -> Group:
    result = await db.execute(
        select(Group)
        .options(selectinload(Group.members), selectinload(Group.creator))
        .where(Group.id == group_id)
    )
    group = result.scalar_one_or_none()
    if not group:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found")
    emails = {m.email.lower() for m in group.members}
    if user.email.lower() not in emails:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not a member of this group")
    return group


@router.get("")
async def list_groups(
    db: Annotated[AsyncSession, Depends(get_db)],
    current: Annotated[User, Depends(get_current_user)],
):
    result = await db.execute(
        select(Group)
        .options(selectinload(Group.members), selectinload(Group.creator))
        .join(GroupMember, GroupMember.group_id == Group.id)
        .where(GroupMember.email == current.email.lower())
        .order_by(Group.created_at.desc())
    )
    groups = result.scalars().unique().all()
    return [group_out(g) for g in groups]


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_group(
    body: GroupCreate,
    db: Annotated[AsyncSession, Depends(get_db)],
    current: Annotated[User, Depends(get_current_user)],
):
    g = Group(
        name=body.name.strip(),
        description=(body.description or "").strip(),
        category=body.category or "friends",
        currency=body.currency or "₹",
        created_by_user_id=current.id,
    )
    db.add(g)
    await db.flush()
    members_lower = [e.strip().lower() for e in body.members if e and e.strip()]
    if current.email.lower() not in members_lower:
        members_lower.insert(0, current.email.lower())
    seen: set[str] = set()
    for email in members_lower:
        if email in seen:
            continue
        seen.add(email)
        display = (body.member_names or {}).get(email) or (body.member_names or {}).get(email.lower())
        if not display:
            display = email.split("@")[0]
        db.add(GroupMember(group_id=g.id, email=email, display_name=display))
    await db.flush()
    res = await db.execute(
        select(Group)
        .options(selectinload(Group.members), selectinload(Group.creator))
        .where(Group.id == g.id)
    )
    g_loaded = res.scalar_one()
    return group_out(g_loaded)


@router.patch("/{group_id}")
async def update_group(
    group_id: UUID,
    body: GroupUpdate,
    db: Annotated[AsyncSession, Depends(get_db)],
    current: Annotated[User, Depends(get_current_user)],
):
    g = await _get_group_for_user(db, current, group_id)
    if body.name is not None:
        g.name = body.name.strip()
    if body.description is not None:
        g.description = body.description.strip()
    if body.category is not None:
        g.category = body.category
    if body.currency is not None:
        g.currency = body.currency
    if body.members is not None:
        await db.execute(delete(GroupMember).where(GroupMember.group_id == g.id))
        members_lower = [e.strip().lower() for e in body.members if e and e.strip()]
        if current.email.lower() not in members_lower:
            members_lower.insert(0, current.email.lower())
        names = body.member_names or {}
        seen: set[str] = set()
        for email in members_lower:
            if email in seen:
                continue
            seen.add(email)
            display = names.get(email) or names.get(email.lower()) or email.split("@")[0]
            db.add(GroupMember(group_id=g.id, email=email, display_name=display))
        res = await db.execute(
            select(Group)
            .options(selectinload(Group.members), selectinload(Group.creator))
            .where(Group.id == g.id)
        )
        g = res.scalar_one()
    else:
        await db.refresh(g, ["members", "creator"])
    return group_out(g)


@router.delete("/{group_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_group(
    group_id: UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current: Annotated[User, Depends(get_current_user)],
):
    g = await _get_group_for_user(db, current, group_id)
    await db.delete(g)
    return None
