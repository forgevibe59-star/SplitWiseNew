from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class GroupCreate(BaseModel):
    name: str
    description: str = ""
    category: str = "friends"
    members: list[str] = Field(default_factory=list)
    member_names: dict[str, str] = Field(default_factory=dict)
    currency: str = "₹"


class GroupUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    category: str | None = None
    members: list[str] | None = None
    member_names: dict[str, str] | None = None
    currency: str | None = None


class ExpenseCreate(BaseModel):
    group_id: str
    description: str
    amount: float
    paid_by: str
    split_type: str = "equal"
    splits: dict[str, float] = Field(default_factory=dict)
    date: str  # yyyy-MM-dd
    due_at: datetime | None = None
    reminder_days: list[int] = Field(default_factory=lambda: [3, 1, 0])
    is_recurring: bool = False
    currency: str = "₹"


class ExpenseUpdate(BaseModel):
    description: str | None = None
    amount: float | None = None
    paid_by: str | None = None
    split_type: str | None = None
    splits: dict[str, float] | None = None
    date: str | None = None
    due_at: datetime | None = None
    reminder_days: list[int] | None = None
    status: str | None = None
    is_recurring: bool | None = None
    currency: str | None = None


class SettlementCreate(BaseModel):
    group_id: str
    paid_by: str
    paid_to: str
    amount: float
    payee_upi_id: str | None = None
    currency: str = "₹"
    note: str = ""
    paid_at: datetime | None = None
    due_at: datetime | None = None


class GroupAccessRequestCreate(BaseModel):
    message: str = ""


class SettlementConfirm(BaseModel):
    confirm: bool


class SettlementMarkDone(BaseModel):
    amount: float


class RecurringTemplateCreate(BaseModel):
    group_id: str
    title: str
    amount: float
    currency: str = "₹"
    split_type: str = "equal"
    splits: dict[str, float] = Field(default_factory=dict)
    paid_by: str
    frequency: Literal["weekly", "monthly"] = "monthly"
    next_due_at: datetime
    reminder_days: list[int] = Field(default_factory=lambda: [3, 1, 0])
    active: bool = True


class RecurringTemplateUpdate(BaseModel):
    title: str | None = None
    amount: float | None = None
    currency: str | None = None
    split_type: str | None = None
    splits: dict[str, float] | None = None
    paid_by: str | None = None
    frequency: Literal["weekly", "monthly"] | None = None
    next_due_at: datetime | None = None
    reminder_days: list[int] | None = None
    active: bool | None = None


class ConsoleOverview(BaseModel):
    total_users: int
    total_groups: int
    total_memberships: int
    total_expense_amount: float
    total_settlement_amount: float
    active_users: int
    suspended_users: int
    new_users_7d: int
    new_groups_7d: int


class ConsoleUserRow(BaseModel):
    id: str
    email: str
    full_name: str
    role: str
    access_tier: int
    console_role: str | None = None
    is_active: bool = True
    groups_created: int
    total_group_members: int
    total_spend_amount: float
    last_login_at: datetime | None = None
    created_at: datetime


class ConsoleGroupRow(BaseModel):
    id: str
    name: str
    created_by: str
    created_at: datetime
    member_count: int
    expense_count: int
    settlement_count: int
    total_expense_amount: float
    total_settlement_amount: float


class ConsoleGroupDetail(BaseModel):
    group: ConsoleGroupRow
    split_type_distribution: dict[str, int]
    recent_expenses: list[dict[str, Any]]
    recent_settlements: list[dict[str, Any]]


class ConsolePagedUsers(BaseModel):
    items: list[ConsoleUserRow]
    total: int
    offset: int
    limit: int


class ConsolePagedGroups(BaseModel):
    items: list[ConsoleGroupRow]
    total: int
    offset: int
    limit: int


class ConsoleRevealPIIRequest(BaseModel):
    target_type: Literal["user", "group", "settlement"]
    target_id: str
    field: Literal["email", "upi_id", "all"] = "all"


class ConsoleGrowthPoint(BaseModel):
    date: str
    users: int
    groups: int


class ConsoleAnalytics(BaseModel):
    growth: list[ConsoleGrowthPoint]
    active_users_30d: int


class ConsoleActivityItem(BaseModel):
    id: str
    type: str
    title: str
    subtitle: str | None = None
    created_at: datetime


class ConsoleAuditLogRow(BaseModel):
    id: str
    admin_email: str
    action: str
    target_type: str
    target_id: str
    metadata_json: dict[str, Any]
    created_at: datetime


class ConsolePagedAuditLogs(BaseModel):
    items: list[ConsoleAuditLogRow]
    total: int
    offset: int
    limit: int


class ConsoleUserDetail(BaseModel):
    user: ConsoleUserRow
    login_history: list[dict[str, Any]]
    audit_timeline: list[ConsoleAuditLogRow]
    groups: list[ConsoleGroupRow]


class ConsoleUserUpdateBody(BaseModel):
    is_active: bool | None = None
    access_tier: int | None = Field(default=None, ge=1, le=9)
    full_name: str | None = Field(default=None, min_length=1, max_length=255)


class ConsoleSettingsBody(BaseModel):
    feature_flags: dict[str, bool] | None = None
    announcement: dict[str, Any] | None = None
    platform: dict[str, Any] | None = None
