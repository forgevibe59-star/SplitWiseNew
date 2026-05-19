from typing import Any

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
    currency: str = "₹"


class ExpenseUpdate(BaseModel):
    description: str | None = None
    amount: float | None = None
    paid_by: str | None = None
    split_type: str | None = None
    splits: dict[str, float] | None = None
    date: str | None = None
    currency: str | None = None


class SettlementCreate(BaseModel):
    group_id: str
    paid_by: str
    paid_to: str
    amount: float
    currency: str = "₹"
    note: str = ""
