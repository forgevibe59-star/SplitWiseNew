"""Serialize ORM rows to the JSON shape the SplitMate UI expects."""
from datetime import date, datetime
from typing import Any
from uuid import UUID

from app.models.entities import Expense, Group, GroupMember, Settlement, User


def _iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.isoformat() + "Z"
    return dt.isoformat()


def group_out(group: Group) -> dict[str, Any]:
    members = [m.email.lower() for m in sorted(group.members, key=lambda x: x.email)]
    member_names: dict[str, str] = {}
    for m in group.members:
        member_names[m.email.lower()] = m.display_name or m.email.split("@")[0]
    creator_email = group.creator.email.lower()
    return {
        "id": str(group.id),
        "name": group.name,
        "description": group.description or "",
        "category": group.category,
        "members": members,
        "member_names": member_names,
        "currency": group.currency,
        "created_by": creator_email,
        "created_date": _iso(group.created_at),
    }


def expense_out(e: Expense) -> dict[str, Any]:
    splits = dict(e.splits) if e.splits else {}
    return {
        "id": str(e.id),
        "group_id": str(e.group_id),
        "description": e.description,
        "amount": float(e.amount),
        "paid_by": e.paid_by_email.lower(),
        "split_type": e.split_type,
        "splits": splits,
        "date": e.expense_date.isoformat() if isinstance(e.expense_date, date) else str(e.expense_date),
        "currency": e.currency,
        "created_date": _iso(e.created_at),
    }


def settlement_out(s: Settlement) -> dict[str, Any]:
    return {
        "id": str(s.id),
        "group_id": str(s.group_id),
        "paid_by": s.paid_by_email.lower(),
        "paid_to": s.paid_to_email.lower(),
        "amount": float(s.amount),
        "currency": s.currency,
        "note": s.note or "",
        "created_date": _iso(s.created_at),
    }


def user_out(u: User) -> dict[str, Any]:
    return {
        "id": str(u.id),
        "email": u.email.lower(),
        "full_name": u.full_name,
        "role": u.role,
    }
