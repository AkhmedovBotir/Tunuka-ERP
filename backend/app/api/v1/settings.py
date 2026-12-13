from decimal import Decimal, InvalidOperation

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select

from app.core.dependencies import CurrentUser, DbSession, require_any_role
from app.core.permissions import Role
from app.core.security import hash_password
from app.models.settings import CompanySetting
from app.models.user import User
from app.schemas.settings import (
    CompanySettingOut,
    CompanySettingsUpdate,
    ReceiptSettingsOut,
    ReceiptSettingsUpdate,
    UserAdminOut,
    UserCreate,
    UserUpdate,
)

router = APIRouter(prefix="/settings", tags=["settings"])

RECEIPT_KEYS = (
    "company_name",
    "company_address",
    "company_phone",
    "receipt_prefix",
    "footer_note",
    "tunika_meter_m",
    "tunika_price",
)

RECEIPT_DEFAULTS: dict[str, str] = {
    "company_name": "Tunika Group",
    "company_address": "",
    "company_phone": "",
    "receipt_prefix": "NKL",
    "footer_note": "",
    "tunika_meter_m": "1.25",
    "tunika_price": "0",
}


async def _settings_map(db: DbSession) -> dict[str, str]:
    result = await db.execute(select(CompanySetting))
    rows = {row.key: (row.value or "") for row in result.scalars().all()}
    return {**RECEIPT_DEFAULTS, **{k: rows[k] for k in RECEIPT_KEYS if k in rows}}


async def _upsert_setting(db: DbSession, key: str, value: str | None) -> CompanySetting:
    result = await db.execute(select(CompanySetting).where(CompanySetting.key == key))
    row = result.scalar_one_or_none()
    if row is None:
        row = CompanySetting(key=key, value=value)
        db.add(row)
    else:
        row.value = value
    return row


def _validate_tunika_meter(raw: str) -> str:
    try:
        value = Decimal(raw.strip().replace(",", "."))
    except (InvalidOperation, AttributeError) as exc:
        raise HTTPException(status_code=400, detail="Tunika metri raqam bo'lishi kerak") from exc
    if value <= 0:
        raise HTTPException(status_code=400, detail="Tunika metri 0 dan katta bo'lishi kerak")
    return format(value.normalize(), "f")


def _validate_tunika_price(raw: str) -> str:
    cleaned = raw.strip().replace(" ", "").replace(",", ".")
    if not cleaned:
        return "0"
    try:
        value = Decimal(cleaned)
    except (InvalidOperation, AttributeError) as exc:
        raise HTTPException(status_code=400, detail="Tunika narxi raqam bo'lishi kerak") from exc
    if value < 0:
        raise HTTPException(status_code=400, detail="Tunika narxi manfiy bo'lmasin")
    return format(value.normalize(), "f")


@router.get("/users", response_model=list[UserAdminOut], dependencies=[Depends(require_any_role({Role.ADMIN}))])
async def list_users(db: DbSession):
    result = await db.execute(select(User).order_by(User.id))
    return list(result.scalars().all())


ALLOWED_ROLES = {Role.ADMIN.value, Role.WAREHOUSE.value}


def _normalize_role_assignment(role: str, brigade_id: int | None) -> tuple[str, int | None]:
    if role not in ALLOWED_ROLES:
        raise HTTPException(
            status_code=400,
            detail="Faqat admin yoki omborchi roli mumkin (brigadir login yo'q)",
        )
    # Brigade membership is managed in Brigadalar, not via user login role
    return role, None


@router.post("/users", response_model=UserAdminOut, dependencies=[Depends(require_any_role({Role.ADMIN}))])
async def create_user(body: UserCreate, db: DbSession, user: CurrentUser):
    existing = await db.execute(select(User).where(User.username == body.username))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Username taken")
    if len(body.password) < 6:
        raise HTTPException(status_code=400, detail="Parol kamida 6 belgidan iborat bo'lishi kerak")
    role, brigade_id = _normalize_role_assignment(body.role, body.brigade_id)
    new_user = User(
        full_name=body.full_name.strip(),
        phone=body.phone,
        username=body.username.strip().lower(),
        password_hash=hash_password(body.password),
        role=role,
        brigade_id=brigade_id,
        is_active=True,
    )
    db.add(new_user)
    await db.commit()
    await db.refresh(new_user)
    return new_user


@router.patch("/users/{user_id}", response_model=UserAdminOut, dependencies=[Depends(require_any_role({Role.ADMIN}))])
async def update_user(user_id: int, body: UserUpdate, db: DbSession):
    target = await db.get(User, user_id)
    if target is None:
        raise HTTPException(status_code=404, detail="User not found")
    data = body.model_dump(exclude_unset=True)
    password = data.pop("password", None)
    next_role = data.get("role", target.role)
    next_brigade = data.get("brigade_id", target.brigade_id) if "brigade_id" in data or "role" in data else target.brigade_id
    if "role" in data or "brigade_id" in data:
        next_role, next_brigade = _normalize_role_assignment(str(next_role), next_brigade)
        data["role"] = next_role
        data["brigade_id"] = next_brigade
    for k, v in data.items():
        setattr(target, k, v)
    if password:
        if len(password) < 6:
            raise HTTPException(status_code=400, detail="Parol kamida 6 belgidan iborat bo'lishi kerak")
        target.password_hash = hash_password(password)
    await db.commit()
    await db.refresh(target)
    return target


@router.get("/company", response_model=list[CompanySettingOut], dependencies=[Depends(require_any_role({Role.ADMIN}))])
async def get_company_settings(db: DbSession):
    result = await db.execute(select(CompanySetting).order_by(CompanySetting.key))
    return list(result.scalars().all())


@router.put("/company", response_model=list[CompanySettingOut], dependencies=[Depends(require_any_role({Role.ADMIN}))])
async def update_company_settings(body: CompanySettingsUpdate, db: DbSession):
    updated: list[CompanySetting] = []
    for key, value in body.settings.items():
        if key == "tunika_meter_m" and value is not None:
            value = _validate_tunika_meter(value)
        elif key == "tunika_price" and value is not None:
            value = _validate_tunika_price(value)
        updated.append(await _upsert_setting(db, key, value))
    await db.commit()
    for row in updated:
        await db.refresh(row)
    return updated


@router.get(
    "/receipt",
    response_model=ReceiptSettingsOut,
    dependencies=[Depends(require_any_role({Role.ADMIN, Role.WAREHOUSE}))],
)
async def get_receipt_settings(db: DbSession):
    data = await _settings_map(db)
    return ReceiptSettingsOut(**data)


@router.put(
    "/receipt",
    response_model=ReceiptSettingsOut,
    dependencies=[Depends(require_any_role({Role.ADMIN}))],
)
async def update_receipt_settings(body: ReceiptSettingsUpdate, db: DbSession):
    payload = body.model_dump(exclude_unset=True)
    if "tunika_meter_m" in payload and payload["tunika_meter_m"] is not None:
        payload["tunika_meter_m"] = _validate_tunika_meter(str(payload["tunika_meter_m"]))
    if "tunika_price" in payload and payload["tunika_price"] is not None:
        payload["tunika_price"] = _validate_tunika_price(str(payload["tunika_price"]))
    for key, value in payload.items():
        if key not in RECEIPT_KEYS:
            continue
        await _upsert_setting(db, key, value)
    await db.commit()
    data = await _settings_map(db)
    return ReceiptSettingsOut(**data)