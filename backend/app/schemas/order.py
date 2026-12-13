from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel

from app.schemas.common import ORMModel


class ClientBase(BaseModel):
    full_name: str
    phone: str | None = None
    address: str | None = None
    source: str = "other"
    notes: str | None = None


class ClientCreate(ClientBase):
    pass


class ClientUpdate(BaseModel):
    full_name: str | None = None
    phone: str | None = None
    address: str | None = None
    source: str | None = None
    notes: str | None = None


class ClientOut(ClientBase, ORMModel):
    id: int
    created_at: datetime
    total_debt: Decimal = Decimal("0")


class OrderBase(BaseModel):
    client_id: int
    assigned_brigade_id: int | None = None
    external_brigade_name: str | None = None
    external_brigade_leader: str | None = None
    external_brigade_phone: str | None = None
    status: str = "new_measurement"
    style_name: str | None = None
    style_reference_url: str | None = None
    measurement_input_m: Decimal | None = None
    measurements_summary: str | None = None
    scheduled_start_date: date | None = None
    target_completion_date: date | None = None
    total_amount: Decimal = Decimal("0")
    advance_amount: Decimal = Decimal("0")
    notes: str | None = None


class OrderCreate(OrderBase):
    pass


class OrderUpdate(BaseModel):
    assigned_brigade_id: int | None = None
    external_brigade_name: str | None = None
    external_brigade_leader: str | None = None
    external_brigade_phone: str | None = None
    status: str | None = None
    style_name: str | None = None
    style_reference_url: str | None = None
    measurement_input_m: Decimal | None = None
    measurements_summary: str | None = None
    scheduled_start_date: date | None = None
    target_completion_date: date | None = None
    total_amount: Decimal | None = None
    advance_amount: Decimal | None = None
    debt_amount: Decimal | None = None
    notes: str | None = None


class OrderOut(OrderBase, ORMModel):
    id: int
    order_number: str
    paid_amount: Decimal
    debt_amount: Decimal
    completed_at: datetime | None
    created_by_id: int | None
    created_at: datetime
    updated_at: datetime
    awaiting_external_brigade: bool = False
    tunika_meter_m: Decimal | None = None
    client_name: str | None = None
    client_phone: str | None = None
    client_address: str | None = None
    brigade_name: str | None = None


class OrderPhotoCreate(BaseModel):
    stage: str
    file_url: str
    caption: str | None = None


class OrderPhotoOut(OrderPhotoCreate, ORMModel):
    id: int
    order_id: int
    uploaded_by_id: int | None
    created_at: datetime


class BrigadeTransferCreate(BaseModel):
    to_brigade_id: int
    reason: str | None = None


class BrigadeTransferOut(ORMModel):
    id: int
    order_id: int
    from_brigade_id: int | None
    to_brigade_id: int
    reason: str | None
    transferred_by_id: int | None
    created_at: datetime