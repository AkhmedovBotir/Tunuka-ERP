import asyncio
import json
import logging
import re
from decimal import Decimal
from urllib import error as urlerror
from urllib import parse as urlparse
from urllib import request as urlrequest

from app.core.config import settings

logger = logging.getLogger("tunika.sms")

ESKIZ_BASE = "https://notify.eskiz.uz/api"
_cached_token: str | None = None

PAYMENT_TYPE_UZ = {
    "cash": "naqd",
    "transfer": "o'tkazma",
    "card": "karta",
    "nasiya": "nasiya",
}


def normalize_uz_phone(phone: str | None) -> str | None:
    """Normalize phone to Eskiz 12-digit format: 998901234567."""
    if not phone:
        return None
    digits = re.sub(r"\D", "", phone)
    if len(digits) == 9:
        return f"998{digits}"
    if len(digits) == 12 and digits.startswith("998"):
        return digits
    if len(digits) >= 12 and digits.endswith(digits[-12:]) and digits[-12:].startswith("998"):
        return digits[-12:]
    return None


def fmt_money_uz(val: Decimal | int | float | None) -> str:
    n = int(round(float(val or 0)))
    return f"{n:,}".replace(",", " ")


def build_receipt_link(code: str) -> str:
    base = settings.public_app_url.rstrip("/")
    return f"{base}/chek/{urlparse.quote(str(code).strip())}"


def _post_form(url: str, data: dict[str, str], token: str | None = None) -> tuple[int, dict]:
    encoded = urlparse.urlencode(data).encode("utf-8")
    headers = {"Content-Type": "application/x-www-form-urlencoded"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urlrequest.Request(url, data=encoded, headers=headers, method="POST")
    try:
        with urlrequest.urlopen(req, timeout=12) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return resp.status, json.loads(raw) if raw else {}
    except urlerror.HTTPError as exc:
        raw = exc.read().decode("utf-8", errors="replace")
        try:
            payload = json.loads(raw) if raw else {}
        except Exception:
            payload = {"raw": raw}
        return exc.code, payload


def _login_sync() -> str | None:
    global _cached_token
    if not settings.eskiz_email or not settings.eskiz_password:
        return None
    status, data = _post_form(
        f"{ESKIZ_BASE}/auth/login",
        {"email": settings.eskiz_email, "password": settings.eskiz_password},
    )
    if status == 200:
        token = (data.get("data") or {}).get("token")
        if token:
            _cached_token = str(token)
            return _cached_token
    logger.warning("Eskiz login failed (status=%s): %s", status, data)
    return None


def _send_sms_sync(phone: str, message: str) -> bool:
    global _cached_token
    if not settings.eskiz_enabled:
        return False
    normalized = normalize_uz_phone(phone)
    if not normalized:
        logger.info("SMS skipped — invalid phone: %r", phone)
        return False

    token = _cached_token or _login_sync()
    if not token:
        return False

    payload = {
        "mobile_phone": normalized,
        "message": message,
        "from": settings.eskiz_from or "4546",
    }
    status, data = _post_form(f"{ESKIZ_BASE}/message/sms/send", payload, token=token)

    # Refresh token once on 401
    if status == 401:
        _cached_token = None
        token = _login_sync()
        if not token:
            return False
        status, data = _post_form(f"{ESKIZ_BASE}/message/sms/send", payload, token=token)

    if 200 <= status < 300:
        logger.info("Eskiz SMS sent to %s", normalized)
        return True

    logger.warning(
        "Eskiz SMS failed (to=%s, status=%s, msg=%r): %s",
        normalized,
        status,
        message,
        data,
    )
    return False


async def send_sms(phone: str | None, message: str) -> bool:
    """Async non-throwing SMS sender."""
    if not phone or not settings.eskiz_enabled:
        return False
    try:
        return await asyncio.to_thread(_send_sms_sync, phone, message)
    except Exception as exc:
        logger.warning("Eskiz SMS exception: %s", exc)
        return False


# --- Approved Eskiz Templates (IDs 103518 - 103522) ---


def _clean_meters(meters: str | None) -> str:
    s = (meters or "0").strip()
    s = re.sub(r"\s*m$", "", s, flags=re.IGNORECASE).strip()
    return s or "0"


def _clean_phone(phone: str | None) -> str:
    return (phone or "").strip() or "+998901234567"


def msg_pos_receipt(
    *,
    client_name: str,
    receipt_number: str,
    product: str,
    qty_text: str,
    total_amount: Decimal,
    payment_type: str,
    paid_amount: Decimal,
    company_name: str,
) -> str:
    # Template 103518
    return (
        f"Hurmatli {(client_name or 'Mijoz').strip()}, xaridingiz uchun rahmat! "
        f"Chek: {receipt_number}. Mahsulot: {(product or 'Mahsulot').strip()}, {(qty_text or '1 dona').strip()}. "
        f"Jami: {fmt_money_uz(total_amount)} so'm. "
        f"To'landi: {PAYMENT_TYPE_UZ.get(payment_type, payment_type)} {fmt_money_uz(paid_amount)} so'm. "
        f"Elektron chek: {build_receipt_link(receipt_number)} {(company_name or 'Tunika Group').strip()}"
    )


def msg_order_ready(
    *,
    client_name: str,
    order_number: str,
    product: str,
    meters: str,
    style_name: str,
    debt_amount: Decimal,
    company_phone: str,
) -> str:
    # Template 103519
    return (
        f"Hurmatli {(client_name or 'Mijoz').strip()}, buyurtma {order_number} "
        f"({(product or 'Tunika').strip()}, {_clean_meters(meters)} m, {(style_name or 'Standart').strip()} fasoni) tayyor bo'ldi. "
        f"Qoldiq {fmt_money_uz(debt_amount)} so'm to'lanishi kerak. "
        f"Elektron chek: {build_receipt_link(order_number)} Tel: {_clean_phone(company_phone)}"
    )


def msg_debt_reminder(
    *,
    client_name: str,
    company_name: str,
    debt_amount: Decimal,
    due_text: str,
    receipt_code: str,
    company_phone: str,
) -> str:
    # Template 103520
    return (
        f"Hurmatli {(client_name or 'Mijoz').strip()}, {(company_name or 'Tunika Group').strip()}'dagi qoldiq qarzingiz "
        f"{fmt_money_uz(debt_amount)} so'm. Iltimos, {(due_text or 'yaqin kunlarda').strip()} gacha to'lovni amalga oshiring. "
        f"Elektron chek: {build_receipt_link(receipt_code)} Tel: {_clean_phone(company_phone)}"
    )


def msg_advance_received(
    *,
    client_name: str,
    company_name: str,
    order_number: str,
    advance_amount: Decimal,
    debt_amount: Decimal,
    company_phone: str,
) -> str:
    # Template 103521
    return (
        f"Hurmatli {(client_name or 'Mijoz').strip()}, {(company_name or 'Tunika Group').strip()}'ga buyurtma {order_number} bo'yicha "
        f"{fmt_money_uz(advance_amount)} so'm avans qabul qilindi. "
        f"Qoldiq summa: {fmt_money_uz(debt_amount)} so'm. "
        f"Elektron chek: {build_receipt_link(order_number)} Tel: {_clean_phone(company_phone)}"
    )


def msg_order_created(
    *,
    client_name: str,
    company_name: str,
    order_number: str,
    product: str,
    meters: str,
    style_name: str,
    total_amount: Decimal,
    advance_amount: Decimal,
    debt_amount: Decimal,
    company_phone: str,
) -> str:
    # Template 103522
    return (
        f"Hurmatli {(client_name or 'Mijoz').strip()}, {(company_name or 'Tunika Group').strip()}'da buyurtmangiz qabul qilindi. "
        f"Raqam: {order_number}. Mahsulot: {(product or 'Tunika').strip()}, {_clean_meters(meters)} m, {(style_name or 'Standart').strip()} fasoni. "
        f"Jami: {fmt_money_uz(total_amount)} so'm. "
        f"Avans: {fmt_money_uz(advance_amount)} so'm. "
        f"Qoldiq: {fmt_money_uz(debt_amount)} so'm. "
        f"Elektron chek: {build_receipt_link(order_number)} Tel: {_clean_phone(company_phone)}"
    )
