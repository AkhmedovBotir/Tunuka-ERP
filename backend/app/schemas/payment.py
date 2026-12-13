from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, Field

from app.schemas.common import ORMModel


class AllocationLine(BaseModel):
    category_key: str
    amount: Decimal = Field(gt=0)


class PaymentCreate(BaseModel):
    client_id: int | None = None
    order_id: int | None = None
    stock_movement_id: int | None = None
    amount: Decimal
    payment_method: str = "cash"
    payment_kind: str = "advance"
    notes: str | None = None
    client_request_id: str | None = None
    allocations: list[AllocationLine] = Field(default_factory=list)


class PaymentOut(ORMModel):
    id: int
    client_id: int | None
    order_id: int | None
    stock_movement_id: int | None
    amount: Decimal
    payment_method: str
    payment_kind: str
    notes: str | None
    client_request_id: str | None
    created_at: datetime


class DebtCreate(BaseModel):
    client_id: int
    order_id: int | None = None
    original_amount: Decimal
    notes: str | None = None
    due_date: datetime | None = None


class DebtRepayRequest(BaseModel):
    amount: Decimal
    payment_method: str = "cash"
    client_request_id: str | None = None
    allocations: list[AllocationLine] = Field(default_factory=list)


class DebtOut(ORMModel):
    id: int
    client_id: int
    order_id: int | None
    original_amount: Decimal
    remaining_amount: Decimal
    is_paid_off: bool
    due_date: datetime | None
    last_payment_at: datetime | None
    notes: str | None
    created_at: datetime
    client_name: str | None = None
    client_phone: str | None = None
    order_number: str | None = None