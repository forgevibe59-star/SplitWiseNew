from datetime import datetime, timezone
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.entities import Group, GroupAccessRequest, GroupMember, Notification, User
from app.schemas.api_types import GroupAccessRequestCreate, GroupCreate, GroupUpdate
from app.services.access import require_group_admin
from app.services.feature_flags import feature_enabled, load_feature_flags
from app.services.serialize import group_access_request_out, group_out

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


@router.get("/discover")
async def discover_groups(
    db: Annotated[AsyncSession, Depends(get_db)],
    current: Annotated[User, Depends(get_current_user)],
):
    flags = await load_feature_flags(db)
    if not feature_enabled(flags, "group_discovery"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Group discovery is disabled")
    result = await db.execute(
        select(Group)
        .options(selectinload(Group.members), selectinload(Group.creator))
        .order_by(Group.created_at.desc())
    )
    groups = result.scalars().unique().all()
    out = []
    me = current.email.lower()
    for g in groups:
        row = group_out(g)
        row["is_member"] = me in {m.email.lower() for m in g.members}
        out.append(row)
    return out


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
    created_event_ts = datetime.now(timezone.utc).isoformat()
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
        if email == current.email.lower():
            db.add(GroupMember(group_id=g.id, email=email, display_name=display, access_level="editor"))
        else:
            db.add(
                GroupAccessRequest(
                    group_id=g.id,
                    requester_email=email,
                    message=f"Invite for {display}",
                    status="invited",
                )
            )
            db.add(
                Notification(
                    user_email=email,
                    group_id=g.id,
                    type="group_invite",
                    title="Group invite",
                    body=f"You were invited to join group {g.name}. Accept to view this group.",
                    dedupe_key=f"group_member_added:{g.id}:{email}:{created_event_ts}",
                )
            )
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
    await require_group_admin(db, current, group_id)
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
        previous_member_emails = {m.email.lower() for m in g.members}
        await db.execute(delete(GroupMember).where(GroupMember.group_id == g.id))
        members_lower = [e.strip().lower() for e in body.members if e and e.strip()]
        if current.email.lower() not in members_lower:
            members_lower.insert(0, current.email.lower())
        names = body.member_names or {}
        update_event_ts = datetime.now(timezone.utc).isoformat()
        seen: set[str] = set()
        for email in members_lower:
            if email in seen:
                continue
            seen.add(email)
            display = names.get(email) or names.get(email.lower()) or email.split("@")[0]
            if email == current.email.lower():
                db.add(GroupMember(group_id=g.id, email=email, display_name=display, access_level="editor"))
            elif email in previous_member_emails:
                db.add(GroupMember(group_id=g.id, email=email, display_name=display, access_level="viewer"))
            else:
                db.add(
                    GroupAccessRequest(
                        group_id=g.id,
                        requester_email=email,
                        message=f"Invite for {display}",
                        status="invited",
                    )
                )
                db.add(
                    Notification(
                        user_email=email,
                        group_id=g.id,
                        type="group_invite",
                        title="Group invite",
                        body=f"You were invited to join group {g.name}. Accept to view this group.",
                        dedupe_key=f"group_member_added:{g.id}:{email}:{update_event_ts}",
                    )
                )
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
    await require_group_admin(db, current, group_id)
    g = await _get_group_for_user(db, current, group_id)
    await db.delete(g)
    return None


@router.get("/{group_id}/preview")
async def preview_group(
    group_id: UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current: Annotated[User, Depends(get_current_user)],
):
    result = await db.execute(
        select(Group)
        .options(selectinload(Group.members), selectinload(Group.creator))
        .where(Group.id == group_id)
    )
    group = result.scalar_one_or_none()
    if not group:
        raise HTTPException(status_code=404, detail="Group not found")
    out = group_out(group)
    member_emails = {m.email.lower() for m in group.members}
    out["is_member"] = current.email.lower() in member_emails
    out["admin_email"] = group.creator.email.lower()
    return out


@router.post("/{group_id}/access-requests", status_code=status.HTTP_201_CREATED)
async def create_access_request(
    group_id: UUID,
    body: GroupAccessRequestCreate,
    db: Annotated[AsyncSession, Depends(get_db)],
    current: Annotated[User, Depends(get_current_user)],
):
    result = await db.execute(
        select(Group)
        .options(selectinload(Group.members), selectinload(Group.creator))
        .where(Group.id == group_id)
    )
    group = result.scalar_one_or_none()
    if not group:
        raise HTTPException(status_code=404, detail="Group not found")
    requester = current.email.lower()
    if requester in {m.email.lower() for m in group.members}:
        raise HTTPException(status_code=400, detail="You are already a member")
    existing = await db.execute(
        select(GroupAccessRequest).where(
            GroupAccessRequest.group_id == group_id,
            GroupAccessRequest.requester_email == requester,
            GroupAccessRequest.status == "pending",
        )
    )
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Access request already pending")
    detail_message = (body.message or "").strip()
    row = GroupAccessRequest(
        group_id=group_id,
        requester_email=requester,
        message=detail_message,
    )
    db.add(row)
    db.add(
        Notification(
            user_email=group.creator.email.lower(),
            group_id=group_id,
            type="group_access_request",
            title="Group access request",
            body=f"{requester} requested access to {group.name}. {detail_message}".strip(),
            dedupe_key=f"group_access_request:{group_id}:{requester}",
        )
    )
    await db.flush()
    await db.refresh(row)
    return group_access_request_out(row)


@router.get("/{group_id}/access-requests")
async def list_access_requests(
    group_id: UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current: Annotated[User, Depends(get_current_user)],
):
    result = await db.execute(select(Group).options(selectinload(Group.creator)).where(Group.id == group_id))
    group = result.scalar_one_or_none()
    if not group:
        raise HTTPException(status_code=404, detail="Group not found")
    if group.creator.email.lower() != current.email.lower():
        raise HTTPException(status_code=403, detail="Only admin can view requests")
    rows = (
        await db.execute(
            select(GroupAccessRequest)
            .where(GroupAccessRequest.group_id == group_id)
            .order_by(GroupAccessRequest.created_at.desc())
        )
    ).scalars().all()
    return [group_access_request_out(r) for r in rows]


@router.post("/{group_id}/access-requests/{request_id}/approve")
async def approve_access_request(
    group_id: UUID,
    request_id: UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current: Annotated[User, Depends(get_current_user)],
):
    await require_group_admin(db, current, group_id)
    group_result = await db.execute(select(Group).options(selectinload(Group.creator)).where(Group.id == group_id))
    group = group_result.scalar_one_or_none()
    if not group:
        raise HTTPException(status_code=404, detail="Group not found")
    req_result = await db.execute(
        select(GroupAccessRequest).where(GroupAccessRequest.id == request_id, GroupAccessRequest.group_id == group_id)
    )
    req = req_result.scalar_one_or_none()
    if not req:
        raise HTTPException(status_code=404, detail="Request not found")
    if req.status != "pending":
        raise HTTPException(status_code=400, detail="Request already reviewed")
    already = await db.execute(
        select(GroupMember).where(GroupMember.group_id == group_id, GroupMember.email == req.requester_email.lower())
    )
    if not already.scalar_one_or_none():
        db.add(
            GroupMember(
                group_id=group_id,
                email=req.requester_email.lower(),
                display_name=req.requester_email.split("@")[0],
                access_level="viewer",
            )
        )
    req.status = "approved"
    req.reviewed_by_email = current.email.lower()
    req.reviewed_at = datetime.now(timezone.utc)
    db.add(
        Notification(
            user_email=req.requester_email.lower(),
            group_id=group_id,
            type="group_access_approved",
            title="Group access approved",
            body=f"Your request to join {group.name} was approved. You can now view the group.",
            dedupe_key=f"group_access_approved:{req.id}:{req.requester_email.lower()}",
        )
    )
    await db.flush()
    await db.refresh(req)
    return group_access_request_out(req)


@router.post("/{group_id}/accept-invite")
async def accept_group_invite(
    group_id: UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current: Annotated[User, Depends(get_current_user)],
):
    result = await db.execute(select(Group).where(Group.id == group_id))
    group = result.scalar_one_or_none()
    if not group:
        raise HTTPException(status_code=404, detail="Group not found")
    email = current.email.lower()
    already = await db.execute(
        select(GroupMember).where(GroupMember.group_id == group_id, GroupMember.email == email)
    )
    if already.scalar_one_or_none():
        return {"status": "already_member"}
    invite_result = await db.execute(
        select(GroupAccessRequest).where(
            GroupAccessRequest.group_id == group_id,
            GroupAccessRequest.requester_email == email,
            GroupAccessRequest.status == "invited",
        )
    )
    invite = invite_result.scalar_one_or_none()
    if not invite:
        raise HTTPException(status_code=404, detail="No pending invite found")
    db.add(
        GroupMember(
            group_id=group_id,
            email=email,
            display_name=email.split("@")[0],
            access_level="viewer",
        )
    )
    invite.status = "approved"
    invite.reviewed_by_email = email
    invite.reviewed_at = datetime.now(timezone.utc)
    await db.flush()
    return {"status": "accepted"}
