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


class WipeDataRequest(BaseModel):
    """Must match WIPE_CONFIRM_PHRASE exactly (case-insensitive)."""

    confirmation: str


class WipeDataResult(BaseModel):
    ok: bool = True
    message: str
    deleted: dict[str, int]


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
    # Termal chek eni (mm): 58, 78, 80 yoki custom
    receipt_width_mm: str = "58"
    # Brauzer chop etish oynasida tanlanadigan printer eslatmasi
    printer_name: str = ""


class ReceiptSettingsUpdate(BaseModel):
    company_name: str | None = None
    company_address: str | None = None
    company_phone: str | None = None
    receipt_prefix: str | None = None
    footer_note: str | None = None
    tunika_meter_m: str | None = None
    tunika_price: str | None = None
    receipt_width_mm: str | None = None
    printer_name: str | None = None


class SystemPrinterOut(BaseModel):
    name: str
    port: str = ""
    status: str = ""


class PrintReceiptItem(BaseModel):
    name: str = "Mahsulot"
    qty: float = 0
    unit: str = "dona"
    unit_price: float = 0
    total: float = 0

    model_config = {"extra": "ignore"}


class PrintReceiptDebt(BaseModel):
    label: str = ""
    amount: float = 0

    model_config = {"extra": "ignore"}


class PrintReceiptPayload(BaseModel):
    company: str | None = "TUNIKA GROUP"
    address: str | None = ""
    phone: str | None = ""
    receipt_number: str | None = ""
    date: str | None = ""
    client_name: str | None = ""
    client_phone: str | None = ""
    brigade_name: str | None = ""
    status_label: str | None = ""
    footer: str | None = "Xaridingiz uchun rahmat!"
    items: list[PrintReceiptItem] = []
    total_amount: float = 0
    advance_amount: float = 0
    paid_amount: float = 0
    debt_amount: float = 0
    other_debts_total: float = 0
    total_client_debt: float = 0
    debts: list[PrintReceiptDebt] = []

    model_config = {"extra": "ignore"}


class PrintReceiptRequest(BaseModel):
    """Tanlangan printerga termal chek (RAW ESC/POS) yuborish."""

    printer_name: str | None = None
    receipt_width_mm: int | float | None = None
    # Yangi: strukturali chek (tavsiya)
    receipt: PrintReceiptPayload | None = None
    # Eski: oddiy matn (fallback)
    text: str | None = None

    model_config = {"extra": "ignore"}


class PrintReceiptResult(BaseModel):
    ok: bool = True
    printer_name: str
    message: str = "Chop etishga yuborildi"