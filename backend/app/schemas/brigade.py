from datetime import date, datetime

from pydantic import BaseModel

from app.schemas.common import ORMModel


class BrigadeBase(BaseModel):
    name: str
    leader_name: str | None = None
    phone: str | None = None
    is_active: bool = True
    notes: str | None = None


class BrigadeMemberCreate(BaseModel):
    full_name: str
    phone: str | None = None
    role_title: str | None = None
    is_active: bool = True


class BrigadeCreate(BrigadeBase):
    members: list[BrigadeMemberCreate] = []


class BrigadeUpdate(BaseModel):
    name: str | None = None
    leader_name: str | None = None
    phone: str | None = None
    is_active: bool | None = None
    notes: str | None = None


class BrigadeOut(BrigadeBase, ORMModel):
    id: int
    created_at: datetime
    active_orders_count: int = 0
    busy_until: date | None = None
    free_from: date | None = None
    is_busy: bool = False


class BrigadeMemberUpdate(BaseModel):
    full_name: str | None = None
    phone: str | None = None
    role_title: str | None = None
    is_active: bool | None = None


class BrigadeMemberOut(BrigadeMemberCreate, ORMModel):
    id: int
    brigade_id: int


class BrigadeActiveOrderOut(BaseModel):
    id: int
    order_number: str
    status: str
    style_name: str | None = None
    scheduled_start_date: date | None = None
    target_completion_date: date | None = None
    client_name: str | None = None
