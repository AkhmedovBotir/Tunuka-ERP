from datetime import datetime

from pydantic import BaseModel

from app.schemas.auth import UserOut
from app.schemas.common import ORMModel


class UserCreate(BaseModel):
    full_name: str
    phone: str | None = None
    username: str
    password: str
    role: str
    brigade_id: int | None = None


class UserUpdate(BaseModel):
    full_name: str | None = None
    phone: str | None = None
    role: str | None = None
    brigade_id: int | None = None
    is_active: bool | None = None
    password: str | None = None


class UserAdminOut(UserOut):
    pass


class CompanySettingOut(ORMModel):
    id: int
    key: str
    value: str | None
    updated_at: datetime


class CompanySettingsUpdate(BaseModel):
    settings: dict[str, str | None]


class ReceiptSettingsOut(BaseModel):
    company_name: str = "Tunika Group"
    company_address: str = ""
    company_phone: str = ""
    receipt_prefix: str = "NKL"
    footer_note: str = ""
    tunika_meter_m: str = "1.25"
    tunika_price: str = "0"


class ReceiptSettingsUpdate(BaseModel):
    company_name: str | None = None
    company_address: str | None = None
    company_phone: str | None = None
    receipt_prefix: str | None = None
    footer_note: str | None = None
    tunika_meter_m: str | None = None
    tunika_price: str | None = None