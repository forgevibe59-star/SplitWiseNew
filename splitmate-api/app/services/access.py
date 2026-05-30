from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.entities import Group, GroupMember, User


async def group_ids_for_user(db: AsyncSession, user: User) -> list[UUID]:
    r = await db.execute(
        select(GroupMember.group_id).where(GroupMember.email == user.email.lower())
    )
    return list({row[0] for row in r.all()})


async def require_group_member(db: AsyncSession, user: User, group_id: UUID) -> None:
    r = await db.execute(
        select(GroupMember.id).where(
            GroupMember.group_id == group_id,
            GroupMember.email == user.email.lower(),
        )
    )
    if r.scalar_one_or_none() is None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not a member of this group")


async def require_group_editor(db: AsyncSession, user: User, group_id: UUID) -> None:
    r = await db.execute(
        select(GroupMember.access_level).where(
            GroupMember.group_id == group_id,
            GroupMember.email == user.email.lower(),
        )
    )
    access_level = r.scalar_one_or_none()
    if access_level is None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not a member of this group")
    if access_level != "editor":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You have read-only access in this group")


async def require_group_admin(db: AsyncSession, user: User, group_id: UUID) -> None:
    r = await db.execute(select(Group.created_by_user_id).where(Group.id == group_id))
    owner_id = r.scalar_one_or_none()
    if owner_id is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found")
    if owner_id != user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only group admin can perform this action")
