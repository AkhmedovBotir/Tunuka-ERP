import json
import uuid
from decimal import Decimal, InvalidOperation
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.core.config import settings
from app.core.dependencies import CurrentUser, DbSession, require_any_role
from app.core.permissions import Role
from app.core.security import hash_password
from app.models.client import Client
from app.models.settings import CompanySetting
from app.models.user import User
from app.schemas.settings import (
    CompanySettingOut,
    CompanySettingsUpdate,
    PrintReceiptRequest,
    PrintReceiptResult,
    ReceiptSettingsOut,
    ReceiptSettingsUpdate,
    SystemPrinterOut,
    UserAdminOut,
    UserCreate,
    UserUpdate,
    WipeDataRequest,
    WipeDataResult,
)

from app.services.data_wipe import WIPE_CONFIRM_PHRASE, wipe_business_data
from app.services.system_printers import list_printers, print_receipt, print_text

router = APIRouter(prefix="/settings", tags=["settings"])

RECEIPT_KEYS = (
    "company_name",
    "company_address",
    "company_phone",
    "receipt_prefix",
    "footer_note",
    "tunika_meter_m",
    "tunika_price",
    "receipt_width_mm",
    "printer_name",
)

RECEIPT_DEFAULTS: dict[str, str] = {
    "company_name": "Tunika Group",
    "company_address": "",
    "company_phone": "",
    "receipt_prefix": "NKL",
    "footer_note": "",
    "tunika_meter_m": "1.25",
    "tunika_price": "0",
    "receipt_width_mm": "58",
    "printer_name": "",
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


def _validate_receipt_width_mm(raw: str) -> str:
    cleaned = raw.strip().replace(",", ".")
    try:
        value = Decimal(cleaned)
    except (InvalidOperation, AttributeError) as exc:
        raise HTTPException(
            status_code=400, detail="Chek eni millimetrda raqam bo'lishi kerak"
        ) from exc
    if value < 30 or value > 120:
        raise HTTPException(
            status_code=400, detail="Chek eni 30–120 mm oralig'ida bo'lishi kerak"
        )
    # Butun mm saqlaymiz (58, 78, 80...)
    as_int = int(value)
    if value != as_int:
        raise HTTPException(status_code=400, detail="Chek eni butun millimetr bo'lsin")
    return str(as_int)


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
        raise HTTPException(status_code=404, detail="Foydalanuvchi topilmadi")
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
        elif key == "receipt_width_mm" and value is not None:
            value = _validate_receipt_width_mm(value)
        updated.append(await _upsert_setting(db, key, value))
    await db.commit()
    for row in updated:
        await db.refresh(row)
    return updated


@router.get(
    "/printers",
    response_model=list[SystemPrinterOut],
    dependencies=[Depends(require_any_role({Role.ADMIN, Role.WAREHOUSE}))],
)
async def get_system_printers():
    """Kompyuterdagi o'rnatilgan printerlar ro'yxati."""
    return [SystemPrinterOut(**p) for p in list_printers()]


@router.post(
    "/print-receipt",
    response_model=PrintReceiptResult,
    dependencies=[Depends(require_any_role({Role.ADMIN, Role.WAREHOUSE}))],
)
async def print_receipt_to_printer(body: PrintReceiptRequest, db: DbSession):
    """Tanlangan (yoki sozlamadagi) printerga chek matnini yuboradi."""
    cfg = await _settings_map(db)
    printer = (body.printer_name or cfg.get("printer_name") or "").strip()
    if not printer:
        raise HTTPException(
            status_code=400,
            detail="Avval Sozlamalarda printerni tanlang",
        )
    width_raw = body.receipt_width_mm
    if width_raw is None:
        try:
            width_raw = int(str(cfg.get("receipt_width_mm") or "58"))
        except ValueError:
            width_raw = 58
    try:
        if body.receipt is not None:
            print_receipt(
                printer,
                body.receipt.model_dump(),
                width_mm=int(width_raw),
            )
        else:
            text = (body.text or "").strip()
            if not text:
                raise HTTPException(status_code=400, detail="Chop etish ma'lumoti bo'sh")
            print_text(printer, text, width_mm=int(width_raw))
    except HTTPException:
        raise
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return PrintReceiptResult(
        ok=True,
        printer_name=printer,
        message="Chek printerga yuborildi (1 lenta)",
    )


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
    if "receipt_width_mm" in payload and payload["receipt_width_mm"] is not None:
        payload["receipt_width_mm"] = _validate_receipt_width_mm(
            str(payload["receipt_width_mm"])
        )
    if "printer_name" in payload and payload["printer_name"] is not None:
        payload["printer_name"] = str(payload["printer_name"]).strip()[:120]
    for key, value in payload.items():
        if key not in RECEIPT_KEYS:
            continue
        await _upsert_setting(db, key, value)
    await db.commit()
    data = await _settings_map(db)
    return ReceiptSettingsOut(**data)


@router.post(
    "/wipe-data",
    response_model=WipeDataResult,
    dependencies=[Depends(require_any_role({Role.ADMIN}))],
)
async def wipe_all_business_data(
    body: WipeDataRequest,
    db: DbSession,
    user: CurrentUser,
):
    """
    Tozalash: buyurtma, mijoz, ombor, moliya, brigada, katalog.
    Saqlanadi: user profillar, kompaniya sozlamalari, foiz qoidalari.
    """
    phrase = (body.confirmation or "").strip().upper()
    if phrase != WIPE_CONFIRM_PHRASE:
        raise HTTPException(
            status_code=400,
            detail=f"Tasdiqlash uchun «{WIPE_CONFIRM_PHRASE}» deb yozing",
        )
    deleted = await wipe_business_data(db, user)
    return WipeDataResult(
        ok=True,
        message="Barcha ish ma'lumotlari tozalandi. Profilingiz saqlanib qoldi.",
        deleted=deleted,
    )


# ---------------------------------------------------------------------------
# Landing / Intro public config + Admin management + Public lead submission
# ---------------------------------------------------------------------------

class LandingStatItem(BaseModel):
    value: int = 0
    suffix: str = ""
    label: str = ""


class LandingTeamMember(BaseModel):
    name: str
    role: str = ""
    exp: str = ""
    bio: str = ""


class LandingHeroSlide(BaseModel):
    image_url: str = ""
    badge: str = ""
    title: str = ""
    subtitle: str = ""


class LandingSettingsPayload(BaseModel):
    company_name: str = "Tunika Group"
    phone: str = "+998 90 123 45 67"
    address: str = "Andijon viloyati, Tunika Group"
    instagram: str = ""
    telegram: str = ""
    hero_badge: str = "Ishlab chiqarishdan to'g'ridan-to'g'ri"
    hero_title: str = "Uyingiz uchun mustahkam va ko'rkam tom yopish xizmati"
    hero_subtitle: str = (
        "Metallocherepitsa, profnastil va zamonaviy tunika fasonlari. "
        "O'lchov olish, tayyorlash va professional brigadalar bilan o'rnatish — barchasi bitta joyda."
    )
    hero_slides: list[LandingHeroSlide] = Field(default_factory=list)
    stats: list[LandingStatItem] = Field(default_factory=list)
    team: list[LandingTeamMember] = Field(default_factory=list)


class LandingApplyRequest(BaseModel):
    full_name: str
    phone: str
    style_name: str = ""
    address: str = ""
    area: str = ""
    notes: str = ""


DEFAULT_LANDING_STATS = [
    {"value": 1200, "suffix": "+", "label": "Bitkazilgan obyektlar"},
    {"value": 8, "suffix": " yil", "label": "Bozordagi tajriba"},
    {"value": 14, "suffix": " ta", "label": "Usta brigadalar"},
    {"value": 100, "suffix": "%", "label": "Sifat kafolati"},
]

DEFAULT_LANDING_TEAM = [
    {
        "name": "Olimjon Karimov",
        "role": "Asoschi va rahbar",
        "exp": "9 yillik tajriba",
        "bio": "Ishlab chiqarish sifati, xomashyo nazorati va yirik loyihalarni boshqarish.",
    },
    {
        "name": "Sardorbek Rustamov",
        "role": "Bosh muhandis va o'lchovchi",
        "exp": "7 yillik tajriba",
        "bio": "Aniq o'lchov, material sarfini optimallashtirish va texnik nazorat.",
    },
    {
        "name": "Dilshod Tursunov",
        "role": "Ombor va logistika rahbari",
        "exp": "6 yillik tajriba",
        "bio": "Zaxira nazorati, tezkor kesish va obyektga o'z vaqtida yetkazib berish.",
    },
    {
        "name": "Jasur Mirzayev",
        "role": "Bosh brigadir",
        "exp": "8 yillik tajriba",
        "bio": "Murakkab tom konstruksiyalari va professional o'rnatish ishlari.",
    },
]


def _parse_json_list(raw: str | None, default: list[dict]) -> list[dict]:
    if not raw:
        return default
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, list):
            return parsed
    except Exception:
        pass
    return default


@router.get("/landing/public", response_model=LandingSettingsPayload)
async def get_public_landing_settings(db: DbSession):
    result = await db.execute(select(CompanySetting))
    rows = {row.key: (row.value or "") for row in result.scalars().all()}

    hero_slides_raw = _parse_json_list(rows.get("landing_hero_slides_json"), [])
    stats_raw = _parse_json_list(rows.get("landing_stats_json"), [])
    team_raw = _parse_json_list(rows.get("landing_team_json"), [])

    return LandingSettingsPayload(
        company_name=rows.get("landing_company_name") or rows.get("company_name") or "",
        phone=rows.get("landing_phone") or rows.get("company_phone") or "",
        address=rows.get("landing_address") or rows.get("company_address") or "",
        instagram=rows.get("landing_instagram") or "",
        telegram=rows.get("landing_telegram") or "",
        hero_badge=rows.get("landing_hero_badge") or "",
        hero_title=rows.get("landing_hero_title") or "",
        hero_subtitle=rows.get("landing_hero_subtitle") or "",
        hero_slides=[LandingHeroSlide(**s) for s in hero_slides_raw if isinstance(s, dict)],
        stats=[LandingStatItem(**s) for s in stats_raw if isinstance(s, dict)],
        team=[LandingTeamMember(**m) for m in team_raw if isinstance(m, dict)],
    )


_LANDING_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp", "image/gif"}
_LANDING_IMAGE_MAX_BYTES = 10 * 1024 * 1024


def _landing_upload_dir() -> Path:
    root = Path(settings.upload_dir)
    if not root.is_absolute():
        root = Path(__file__).resolve().parents[3] / root
    path = root / "landing"
    path.mkdir(parents=True, exist_ok=True)
    return path


@router.post(
    "/landing/upload",
    dependencies=[Depends(require_any_role({Role.ADMIN}))],
)
async def upload_landing_image(file: UploadFile = File(...)):
    """Landing hero karusel uchun rasm yuklash."""
    content_type = (file.content_type or "").lower()
    if content_type not in _LANDING_IMAGE_TYPES:
        raise HTTPException(
            status_code=400,
            detail="Faqat rasm yuklash mumkin (jpg/png/webp/gif)",
        )
    ext = {
        "image/jpeg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
        "image/gif": ".gif",
    }.get(content_type, ".jpg")
    data = await file.read()
    if len(data) > _LANDING_IMAGE_MAX_BYTES:
        raise HTTPException(
            status_code=400,
            detail="Rasm hajmi 10 MB dan oshmasin",
        )
    filename = f"{uuid.uuid4().hex}{ext}"
    dest = _landing_upload_dir() / filename
    dest.write_bytes(data)
    return {"url": f"/uploads/landing/{filename}"}


@router.put(
    "/landing",
    response_model=LandingSettingsPayload,
    dependencies=[Depends(require_any_role({Role.ADMIN}))],
)
async def update_landing_settings(
    body: LandingSettingsPayload,
    db: DbSession,
    _user: CurrentUser,
):
    clean_slides = [
        {
            "image_url": s.image_url.strip(),
            "badge": s.badge.strip(),
            "title": s.title.strip(),
            "subtitle": s.subtitle.strip(),
        }
        for s in body.hero_slides
        if s.image_url.strip() or s.title.strip()
    ]
    pairs = {
        "landing_company_name": body.company_name.strip() or "Tunika Group",
        "landing_phone": body.phone.strip(),
        "landing_address": body.address.strip(),
        "landing_instagram": body.instagram.strip(),
        "landing_telegram": body.telegram.strip(),
        "landing_hero_badge": body.hero_badge.strip(),
        "landing_hero_title": body.hero_title.strip(),
        "landing_hero_subtitle": body.hero_subtitle.strip(),
        "landing_hero_slides_json": json.dumps(clean_slides, ensure_ascii=False),
        "landing_stats_json": json.dumps([s.model_dump() for s in body.stats], ensure_ascii=False),
        "landing_team_json": json.dumps([m.model_dump() for m in body.team], ensure_ascii=False),
    }
    for k, v in pairs.items():
        await _upsert_setting(db, k, v)
    if body.phone.strip():
        await _upsert_setting(db, "company_phone", body.phone.strip())
    if body.address.strip():
        await _upsert_setting(db, "company_address", body.address.strip())
    await db.commit()
    return await get_public_landing_settings(db)


@router.post("/landing/apply")
async def submit_landing_application(body: LandingApplyRequest, db: DbSession):
    name = body.full_name.strip()
    phone = body.phone.strip()
    if not name or len(phone) < 7:
        raise HTTPException(status_code=400, detail="Ism va telefon raqamni to'liq kiriting")

    addr = body.address.strip()
    note_parts = []
    if body.style_name.strip():
        note_parts.append(f"Fason: {body.style_name.strip()}")
    if body.area.strip():
        note_parts.append(f"Maydon: {body.area.strip()} m²")
    if body.notes.strip():
        note_parts.append(body.notes.strip())
    notes_text = " · ".join(note_parts) if note_parts else "Landing orqali ariza"

    client = Client(
        full_name=name,
        phone=phone,
        address=addr or None,
        source="landing",
        notes=notes_text,
    )
    db.add(client)
    await db.commit()
    await db.refresh(client)
    return {
        "ok": True,
        "client_id": client.id,
        "message": "Arizangiz qabul qilindi! Tez orada bog'lanamiz.",
    }


# --- Telegram Bot & OpenAI (ChatGPT) AI settings ---


class BotAiSettingsOut(BaseModel):
    telegram_configured: bool
    telegram_token_masked: str
    telegram_bot_active: bool
    telegram_bot_username: str | None = None
    openai_configured: bool
    openai_key_masked: str
    openai_active: bool
    openai_status_message: str | None = None


class BotAiSettingsUpdate(BaseModel):
    telegram_bot_token: str | None = None
    openai_api_key: str | None = None


class BotAiTestOut(BaseModel):
    telegram_ok: bool
    telegram_username: str | None = None
    telegram_message: str
    openai_ok: bool
    openai_message: str


def _mask_secret(val: str) -> str:
    s = val.strip()
    if not s:
        return ""
    if len(s) <= 8:
        return "•" * len(s)
    return f"{s[:6]}••••••{s[-4:]}"


async def _get_setting_val(db: DbSession, key: str) -> str:
    row = (
        await db.execute(select(CompanySetting).where(CompanySetting.key == key))
    ).scalar_one_or_none()
    return (row.value or "").strip() if row else ""


async def _set_setting_val(db: DbSession, key: str, value: str) -> None:
    row = (
        await db.execute(select(CompanySetting).where(CompanySetting.key == key))
    ).scalar_one_or_none()
    if row:
        row.value = value
    else:
        db.add(CompanySetting(key=key, value=value))


@router.get(
    "/bot-ai",
    response_model=BotAiSettingsOut,
    dependencies=[Depends(require_any_role({Role.ADMIN}))],
)
async def get_bot_ai_settings(db: DbSession):
    from app.services.telegram_bot import get_bot_runtime_status

    tg_token = await _get_setting_val(db, "telegram_bot_token")
    oai_key = await _get_setting_val(db, "openai_api_key")
    oai_ok = await _get_setting_val(db, "openai_api_verified") == "true"
    oai_msg = await _get_setting_val(db, "openai_api_status_message")
    tg_running, tg_username = get_bot_runtime_status()
    return BotAiSettingsOut(
        telegram_configured=bool(tg_token),
        telegram_token_masked=_mask_secret(tg_token),
        telegram_bot_active=tg_running,
        telegram_bot_username=tg_username,
        openai_configured=bool(oai_key),
        openai_key_masked=_mask_secret(oai_key),
        openai_active=bool(oai_key) and oai_ok,
        openai_status_message=oai_msg or None,
    )


@router.put(
    "/bot-ai",
    response_model=BotAiSettingsOut,
    dependencies=[Depends(require_any_role({Role.ADMIN}))],
)
async def update_bot_ai_settings(body: BotAiSettingsUpdate, db: DbSession):
    from app.services.telegram_bot import (
        get_bot_runtime_status,
        restart_telegram_poller,
    )

    if body.telegram_bot_token is not None:
        tg_val = body.telegram_bot_token.strip()
        await _set_setting_val(db, "telegram_bot_token", tg_val)
    if body.openai_api_key is not None:
        oai_val = body.openai_api_key.strip()
        await _set_setting_val(db, "openai_api_key", oai_val)

    await db.commit()

    tg_token = await _get_setting_val(db, "telegram_bot_token")
    oai_key = await _get_setting_val(db, "openai_api_key")

    if body.telegram_bot_token is not None:
        await restart_telegram_poller(tg_token)

    tg_running, tg_uname = get_bot_runtime_status()
    return BotAiSettingsOut(
        telegram_configured=bool(tg_token),
        telegram_token_masked=_mask_secret(tg_token),
        telegram_bot_active=tg_running,
        telegram_bot_username=tg_uname,
        openai_configured=bool(oai_key),
        openai_key_masked=_mask_secret(oai_key),
        openai_active=bool(oai_key) and oai_ok,
        openai_status_message=oai_msg or None,
    )


@router.post(
    "/bot-ai/test",
    response_model=BotAiTestOut,
    dependencies=[Depends(require_any_role({Role.ADMIN}))],
)
async def test_bot_ai_settings(db: DbSession):
    from app.services.telegram_bot import (
        check_telegram_token,
        restart_telegram_poller,
    )

    tg_token = await _get_setting_val(db, "telegram_bot_token")
    oai_key = await _get_setting_val(db, "openai_api_key")

    tg_ok, tg_uname, tg_msg = await check_telegram_token(tg_token)
    oai_ok = bool(oai_key.strip()) if oai_key else False
    oai_msg = "OpenAI API key kiritilgan" if oai_ok else "OpenAI API key kiritilmagan"

    await _set_setting_val(db, "openai_api_verified", "true" if oai_ok else "false")
    await _set_setting_val(db, "openai_api_status_message", oai_msg)
    await db.commit()

    if tg_ok:
        await restart_telegram_poller(tg_token)

    return BotAiTestOut(
        telegram_ok=tg_ok,
        telegram_username=tg_uname,
        telegram_message=tg_msg,
        openai_ok=oai_ok,
        openai_message=oai_msg,
    )
