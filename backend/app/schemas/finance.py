from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, Field

from app.schemas.common import ORMModel


class SplitRuleBase(BaseModel):
    category_key: str
    category_label: str
    percentage: Decimal = Field(ge=0, le=100)
    is_active: bool = True
    sort_order: int = 0


class SplitRuleCreate(SplitRuleBase):
    pass


class SplitRuleUpdate(BaseModel):
    category_label: str | None = None
    percentage: Decimal | None = Field(default=None, ge=0, le=100)
    is_active: bool | None = None
    sort_order: int | None = None


class SplitRuleOut(SplitRuleBase, ORMModel):
    id: int
    updated_at: datetime


class AllocationOut(ORMModel):
    id: int
    payment_id: int
    category_key: str
    amount: Decimal
    created_at: datetime


class FinanceTransactionCreate(BaseModel):
    transaction_type: str
    amount: Decimal
    category_key: str | None = None
    reference_type: str | None = None
    reference_id: int | None = None
    description: str | None = None


class FinanceTransactionOut(FinanceTransactionCreate, ORMModel):
    id: int
    created_by_id: int | None
    created_at: datetime


class SplitPreviewRequest(BaseModel):
    amount: Decimal


class SplitPreviewResponse(BaseModel):
    amount: Decimal
    splits: list[dict[str, Decimal | str]]