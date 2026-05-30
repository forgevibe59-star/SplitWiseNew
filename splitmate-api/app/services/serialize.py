"""Serialize ORM rows to the JSON shape the SplitMate UI expects."""
from datetime import date, datetime
from typing import Any
from uuid import UUID

from app.core.console_rbac import get_console_role, has_console_access, role_label
from app.core.platform_operator import is_platform_operator
from app.models.entities import Expense, Group, GroupAccessRequest, Notification, PayerScore, RecurringTemplate, Settlement, User


def _iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.isoformat() + "Z"
    return dt.isoformat()


def group_out(group: Group) -> dict[str, Any]:
    members = [m.email.lower() for m in sorted(group.members, key=lambda x: x.email)]
    member_names: dict[str, str] = {}
    member_access: dict[str, str] = {}
    for m in group.members:
        member_names[m.email.lower()] = m.display_name or m.email.split("@")[0]
        member_access[m.email.lower()] = m.access_level
    creator_email = group.creator.email.lower()
    return {
        "id": str(group.id),
        "name": group.name,
        "description": group.description or "",
        "category": group.category,
        "members": members,
        "member_names": member_names,
        "member_access": member_access,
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
        "incurred_at": _iso(e.incurred_at),
        "due_at": _iso(e.due_at),
        "status": e.status,
        "is_recurring": e.is_recurring,
        "recurring_template_id": str(e.recurring_template_id) if e.recurring_template_id else None,
        "reminder_days": e.reminder_days or [3, 1, 0],
        "currency": e.currency,
        "created_date": _iso(e.created_at),
    }


def settlement_out(s: Settlement) -> dict[str, Any]:
    return {
        "id": str(s.id),
        "group_id": str(s.group_id),
        "paid_by": s.paid_by_email.lower(),
        "paid_to": s.paid_to_email.lower(),
        "payee_upi_id": s.payee_upi_id,
        "amount": float(s.amount),
        "currency": s.currency,
        "note": s.note or "",
        "due_at": _iso(s.due_at),
        "status": s.status,
        "confirmation_state": s.confirmation_state,
        "paid_at": _iso(s.paid_at),
        "confirmed_by": s.confirmed_by_email,
        "confirmed_at": _iso(s.confirmed_at),
        "created_date": _iso(s.created_at),
    }


def user_out(u: User) -> dict[str, Any]:
    console_role = get_console_role(u)
    return {
        "id": str(u.id),
        "email": u.email.lower(),
        "full_name": u.full_name,
        "upi_id": u.upi_id,
        "role": u.role,
        "access_tier": int(getattr(u, "access_tier", 1) or 1),
        "is_active": bool(getattr(u, "is_active", True)),
        "platform_operator": is_platform_operator(u),
        "console_access": has_console_access(u),
        "console_role": console_role.value if console_role else None,
        "console_role_label": role_label(console_role),
        "mfa_enabled": bool(getattr(u, "mfa_enabled", False)),
        "last_login_at": _iso(getattr(u, "last_login_at", None)),
        "created_at": _iso(u.created_at),
    }


def group_access_request_out(row: GroupAccessRequest) -> dict[str, Any]:
    return {
        "id": str(row.id),
        "group_id": str(row.group_id),
        "requester_email": row.requester_email.lower(),
        "message": row.message or "",
        "status": row.status,
        "reviewed_by_email": row.reviewed_by_email.lower() if row.reviewed_by_email else None,
        "reviewed_at": _iso(row.reviewed_at),
        "created_date": _iso(row.created_at),
    }


def recurring_template_out(t: RecurringTemplate) -> dict[str, Any]:
    return {
        "id": str(t.id),
        "group_id": str(t.group_id),
        "title": t.title,
        "amount": float(t.amount),
        "currency": t.currency,
        "split_type": t.split_type,
        "splits": dict(t.splits or {}),
        "paid_by": t.paid_by_email.lower(),
        "frequency": t.frequency,
        "next_due_at": _iso(t.next_due_at),
        "reminder_days": t.reminder_days or [3, 1, 0],
        "active": t.active,
        "created_by": t.created_by_email.lower(),
        "created_date": _iso(t.created_at),
    }


def notification_out(n: Notification) -> dict[str, Any]:
    return {
        "id": str(n.id),
        "user_email": n.user_email.lower(),
        "group_id": str(n.group_id) if n.group_id else None,
        "type": n.type,
        "title": n.title,
        "body": n.body,
        "due_at": _iso(n.due_at),
        "read_at": _iso(n.read_at),
        "created_date": _iso(n.created_at),
    }


def payer_score_out(row: PayerScore) -> dict[str, Any]:
    return {
        "user_email": row.user_email.lower(),
        "score": row.score,
        "updated_at": _iso(row.updated_at),
    }
