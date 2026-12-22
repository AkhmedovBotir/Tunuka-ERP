import asyncio
import logging

import httpx
from sqlalchemy import select

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.settings import CompanySetting

logger = logging.getLogger(__name__)

_poller_task: asyncio.Task | None = None
_active_token: str = ""
_active_username: str | None = None


async def _load_setting(key: str) -> str:
    try:
        async with SessionLocal() as db:
            row = (
                await db.execute(
                    select(CompanySetting).where(CompanySetting.key == key)
                )
            ).scalar_one_or_none()
            return (row.value or "").strip() if row else ""
    except Exception:
        return ""


async def _tg_post(
    client: httpx.AsyncClient,
    base: str,
    method: str,
    *,
    json_payload: dict | None = None,
) -> dict | None:
    try:
        resp = await client.post(
            f"{base}/{method}",
            json=json_payload,
        )
        payload = resp.json() if resp.content else {}
        if resp.status_code != 200 or not payload.get("ok", False):
            logger.warning(
                "Telegram %s failed (status=%s): %s",
                method,
                resp.status_code,
                payload.get("description") or resp.text[:200],
            )
            return None
        return payload
    except Exception as exc:
        logger.warning("Telegram %s exception: %s", method, exc)
        return None


async def _send_start_menu(client: httpx.AsyncClient, base: str, chat_id: int, first_name: str = "") -> None:
    greet = f"Assalomu alaykum{', ' + first_name if first_name else ''}!"
    mini_app_url = f"{settings.public_app_url}/fasonlar"
    await _tg_post(
        client,
        base,
        "sendMessage",
        json_payload={
            "chat_id": chat_id,
            "text": (
                f"{greet}\n\n"
                "Tunika ERP botiga xush kelibsiz.\n"
                "Fasonlar katalogini ko'rish va AI dizayn yaratish uchun "
                "quyidagi tugmani bosing:"
            ),
            "reply_markup": {
                "inline_keyboard": [
                    [
                        {
                            "text": "🏠 Fasonlar katalogi",
                            "web_app": {"url": mini_app_url}
                        }
                    ]
                ]
            },
        },
    )


async def check_telegram_token(token: str) -> tuple[bool, str | None, str]:
    token = token.strip()
    if not token:
        return False, None, "Telegram bot token kiritilmagan"
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(f"https://api.telegram.org/bot{token}/getMe")
            data = resp.json()
            if resp.status_code == 200 and data.get("ok"):
                uname = data.get("result", {}).get("username")
                return True, uname, f"Telegram bot faol (@{uname})" if uname else "Telegram bot faol"
            return False, None, data.get("description") or "Telegram token noto'g'ri"
    except Exception as exc:
        return False, None, f"Telegram bilan aloqa xatosi: {exc}"


async def _handle_update(client: httpx.AsyncClient, base: str, token: str, upd: dict) -> None:
    # Callback queries (inline button clicks)
    cb = upd.get("callback_query")
    if cb:
        cb_id = cb.get("id")
        chat_id = (cb.get("message") or {}).get("chat", {}).get("id")
        first_name = (cb.get("from") or {}).get("first_name") or ""
        if cb_id:
            await _tg_post(client, base, "answerCallbackQuery", json_payload={"callback_query_id": cb_id})
        if chat_id:
            await _send_start_menu(client, base, chat_id, first_name)
        return

    # Regular messages
    msg = upd.get("message") or {}
    chat_id = (msg.get("chat") or {}).get("id")
    if not chat_id:
        return
    text = (msg.get("text") or "").strip()
    first_name = (msg.get("from") or {}).get("first_name") or ""

    if text.startswith("/start") or text.startswith("/cancel") or text.startswith("/help"):
        await _send_start_menu(client, base, chat_id, first_name)
        return

    # Any other message - send start menu
    await _send_start_menu(client, base, chat_id, first_name)


async def _poll_loop(token: str, known_username: str | None = None) -> None:
    global _active_username
    if known_username is not None:
        _active_username = known_username
    else:
        ok, uname, _ = await check_telegram_token(token)
        if not ok:
            _active_username = None
            return
        _active_username = uname
    offset = 0
    base = f"https://api.telegram.org/bot{token}"
    async with httpx.AsyncClient(timeout=35.0) as client:
        try:
            await client.post(f"{base}/deleteWebhook", json={"drop_pending_updates": False})
        except Exception:
            pass
        while True:
            try:
                resp = await client.get(
                    f"{base}/getUpdates",
                    params={
                        "timeout": 20,
                        "offset": offset,
                        "allowed_updates": '["message","callback_query"]',
                    },
                )
                if resp.status_code == 409:
                    logger.warning("Telegram getUpdates conflict (409) — boshqa poller ishlamoqda")
                    await asyncio.sleep(10)
                    continue
                if resp.status_code != 200:
                    await asyncio.sleep(3)
                    continue
                payload = resp.json()
                if not payload.get("ok"):
                    await asyncio.sleep(3)
                    continue
                for upd in payload.get("result", []):
                    upd_id = upd.get("update_id")
                    if isinstance(upd_id, int):
                        offset = max(offset, upd_id + 1)
                    try:
                        await _handle_update(client, base, token, upd)
                    except Exception as exc:
                        logger.warning("Telegram update handler error: %s", exc)
            except asyncio.CancelledError:
                break
            except Exception as exc:
                logger.warning("Telegram poll error: %s", exc)
                await asyncio.sleep(3)


def get_bot_runtime_status() -> tuple[bool, str | None]:
    running = _poller_task is not None and not _poller_task.done() and bool(_active_token)
    return running, _active_username


async def restart_telegram_poller(token: str | None = None) -> None:
    global _poller_task, _active_token, _active_username
    if _poller_task is not None and not _poller_task.done():
        _poller_task.cancel()
        try:
            await _poller_task
        except asyncio.CancelledError:
            pass
    _poller_task = None
    _active_username = None
    resolved = (token if token is not None else await _load_setting("telegram_bot_token")).strip()
    _active_token = resolved
    if resolved:
        ok, uname, _ = await check_telegram_token(resolved)
        if ok:
            _active_username = uname
            _poller_task = asyncio.create_task(_poll_loop(resolved, uname))
        else:
            _active_token = ""


async def stop_telegram_poller() -> None:
    global _poller_task, _active_token, _active_username
    if _poller_task is not None and not _poller_task.done():
        _poller_task.cancel()
        try:
            await _poller_task
        except asyncio.CancelledError:
            pass
    _poller_task = None
    _active_token = ""
    _active_username = None
