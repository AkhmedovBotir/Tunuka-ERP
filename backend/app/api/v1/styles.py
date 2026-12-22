import base64
import json
import uuid
from decimal import Decimal, InvalidOperation
from pathlib import Path

import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy import select, text

from app.core.config import settings
from app.core.dependencies import CurrentUser, DbSession, require_any_role
from app.core.permissions import Role
from app.models.settings import CompanySetting
from app.models.style import Style
from app.schemas.style import StyleOut

router = APIRouter(prefix="/styles", tags=["styles"])

ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp", "image/gif"}
MAX_IMAGES = 5
MAX_BYTES = 10 * 1024 * 1024
_OPENAI_BASE = "https://api.openai.com/v1"
_PREFERRED_OPENAI_IMAGE_MODELS = (
    "gpt-image-2.5-flare",
    "gpt-image-2.5-sunburst",
    "gpt-image-2.6-flare",
    "gpt-image-2.6-sunburst",
    "gpt-image-2",
    "gpt-image-1.5",
    "gpt-image-1",
)
_PREFERRED_OPENAI_TEXT_MODELS = (
    "gpt-6-luna",
    "gpt-5.6-luna",
    "gpt-5.4-mini",
    "gpt-5.4",
    "gpt-4o-mini",
    "gpt-4o",
)


class DesignRequest(BaseModel):
    style_id: int
    house_image_b64: str  # base64 encoded image
    house_mime: str = "image/jpeg"
    width: float
    height: float


class DesignResponse(BaseModel):
    ok: bool
    image_b64: str | None = None
    image_mime: str | None = None
    text_description: str | None = None
    error: str | None = None
    area_sqm: float
    total_price: float | None = None
    price_per_sqm: float | None = None


def _styles_dir() -> Path:
    root = Path(settings.upload_dir)
    if not root.is_absolute():
        root = Path(__file__).resolve().parents[3] / root
    path = root / "styles"
    path.mkdir(parents=True, exist_ok=True)
    return path


async def _save_image(file: UploadFile) -> str:
    content_type = (file.content_type or "").lower()
    if content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(status_code=400, detail="Faqat rasm yuklash mumkin (jpg/png/webp/gif)")
    ext = {
        "image/jpeg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
        "image/gif": ".gif",
    }.get(content_type, ".jpg")
    name = f"{uuid.uuid4().hex}{ext}"
    dest = _styles_dir() / name
    data = await file.read()
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=400, detail="Har bir rasm 10 MB dan katta bo'lmasin")
    dest.write_bytes(data)
    return f"/uploads/styles/{name}"


def _delete_image_file(image_url: str | None) -> None:
    if not image_url or not image_url.startswith("/uploads/styles/"):
        return
    filename = image_url.rsplit("/", 1)[-1]
    path = _styles_dir() / filename
    if path.is_file():
        path.unlink(missing_ok=True)


def _normalize_urls(urls: list[str] | None) -> list[str]:
    if not urls:
        return []
    out: list[str] = []
    for u in urls:
        u = (u or "").strip()
        if u and u not in out:
            out.append(u)
    return out[:MAX_IMAGES]


def _set_images(row: Style, urls: list[str]) -> None:
    urls = _normalize_urls(urls)
    row.image_urls = urls
    row.image_url = urls[0] if urls else None


def _parse_keep_urls(raw: str | None) -> list[str]:
    if not raw or not raw.strip():
        return []
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=400, detail="keep_urls noto'g'ri format") from exc
    if not isinstance(data, list):
        raise HTTPException(status_code=400, detail="keep_urls ro'yxat bo'lishi kerak")
    return [str(x) for x in data if x]


@router.get("/public", response_model=list[StyleOut])
async def list_public_styles(db: DbSession):
    """Ochiq katalog — faqat aktiv fasonlar (login shart emas)."""
    result = await db.execute(
        select(Style).where(Style.is_active.is_(True)).order_by(Style.name)
    )
    return list(result.scalars().all())


@router.get("/public/{style_id}", response_model=StyleOut)
async def get_public_style(style_id: int, db: DbSession):
    row = await db.get(Style, style_id)
    if row is None or not row.is_active:
        raise HTTPException(status_code=404, detail="Fason topilmadi")
    return row


@router.get("", response_model=list[StyleOut])
async def list_styles(
    db: DbSession,
    user: CurrentUser,
    active_only: bool = False,
):
    q = select(Style)
    if active_only or user.role != Role.ADMIN:
        q = q.where(Style.is_active.is_(True))
    result = await db.execute(q.order_by(Style.name))
    return list(result.scalars().all())


def _parse_money(raw: str | None) -> Decimal:
    if raw is None or not str(raw).strip():
        return Decimal("0")
    cleaned = str(raw).replace(" ", "").replace(",", ".")
    try:
        val = Decimal(cleaned)
    except InvalidOperation as exc:
        raise HTTPException(status_code=400, detail="Summa noto'g'ri formatda") from exc
    if val < 0:
        raise HTTPException(status_code=400, detail="Summa manfiy bo'lishi mumkin emas")
    return val


@router.post(
    "",
    response_model=StyleOut,
    dependencies=[Depends(require_any_role({Role.ADMIN}))],
)
async def create_style(
    db: DbSession,
    name: str = Form(...),
    notes: str | None = Form(None),
    price_per_sqm: str | None = Form(None),
    expense_per_sqm: str | None = Form(None),
    images: list[UploadFile] | None = File(None),
):
    name = name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Nom majburiy")
    files = [f for f in (images or []) if f is not None and f.filename]
    if len(files) > MAX_IMAGES:
        raise HTTPException(status_code=400, detail=f"Ko'pi bilan {MAX_IMAGES} ta rasm yuklash mumkin")
    urls: list[str] = []
    for f in files:
        urls.append(await _save_image(f))
    row = Style(
        name=name,
        notes=(notes or "").strip() or None,
        price_per_sqm=_parse_money(price_per_sqm),
        expense_per_sqm=_parse_money(expense_per_sqm),
        is_active=True,
        image_urls=[],
    )
    _set_images(row, urls)
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return row


@router.patch(
    "/{style_id}",
    response_model=StyleOut,
    dependencies=[Depends(require_any_role({Role.ADMIN}))],
)
async def update_style(
    style_id: int,
    db: DbSession,
    name: str | None = Form(None),
    notes: str | None = Form(None),
    price_per_sqm: str | None = Form(None),
    expense_per_sqm: str | None = Form(None),
    keep_urls: str | None = Form(None),
    images: list[UploadFile] | None = File(None),
):
    row = await db.get(Style, style_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Fason topilmadi")
    if name is not None:
        name = name.strip()
        if not name:
            raise HTTPException(status_code=400, detail="Nom bo'sh bo'lishi mumkin emas")
        row.name = name
    if notes is not None:
        row.notes = notes.strip() or None
    if price_per_sqm is not None:
        row.price_per_sqm = _parse_money(price_per_sqm)
    if expense_per_sqm is not None:
        row.expense_per_sqm = _parse_money(expense_per_sqm)

    existing = _normalize_urls(list(row.image_urls or []) or ([row.image_url] if row.image_url else []))
    kept = _parse_keep_urls(keep_urls) if keep_urls is not None else existing
    kept = [u for u in kept if u in existing]

    files = [f for f in (images or []) if f is not None and f.filename]
    if len(kept) + len(files) > MAX_IMAGES:
        raise HTTPException(
            status_code=400,
            detail=f"Ko'pi bilan {MAX_IMAGES} ta rasm bo'lishi mumkin",
        )

    new_urls: list[str] = []
    for f in files:
        new_urls.append(await _save_image(f))

    final = kept + new_urls
    removed = [u for u in existing if u not in final]
    for u in removed:
        _delete_image_file(u)
    _set_images(row, final)

    await db.commit()
    await db.refresh(row)
    return row


@router.delete("/{style_id}", dependencies=[Depends(require_any_role({Role.ADMIN}))])
async def delete_style(style_id: int, db: DbSession):
    row = await db.get(Style, style_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Fason topilmadi")
    urls = _normalize_urls(list(row.image_urls or []) or ([row.image_url] if row.image_url else []))
    for u in urls:
        _delete_image_file(u)
    _set_images(row, [])
    row.is_active = False
    await db.commit()
    return {"ok": True}


async def ensure_styles_schema(conn) -> None:
    """Bootstrap / migrate styles.image_urls without full Alembic."""
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS styles (
                id BIGSERIAL PRIMARY KEY,
                name VARCHAR(128) NOT NULL,
                image_url VARCHAR(512),
                image_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
                notes TEXT,
                is_active BOOLEAN DEFAULT TRUE,
                created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            ALTER TABLE styles
            ADD COLUMN IF NOT EXISTS image_urls JSONB NOT NULL DEFAULT '[]'::jsonb
            """
        )
    )
    needs = await conn.execute(
        text(
            """
            SELECT EXISTS (
              SELECT 1 FROM styles
              WHERE image_url IS NOT NULL
                AND image_url <> ''
                AND (image_urls IS NULL OR image_urls = '[]'::jsonb)
              LIMIT 1
            )
            """
        )
    )
    if needs.scalar():
        await conn.execute(
            text(
                """
                UPDATE styles
                SET image_urls = jsonb_build_array(image_url)
                WHERE image_url IS NOT NULL
                  AND image_url <> ''
                  AND (image_urls IS NULL OR image_urls = '[]'::jsonb)
                """
            )
        )


def _detect_image_mime(raw: bytes, default: str = "image/png") -> str:
    if raw.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if raw.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if raw.startswith(b"RIFF") and raw[8:12] == b"WEBP":
        return "image/webp"
    return default


def _mime_to_ext(mime: str) -> str:
    return {
        "image/jpeg": ".jpg",
        "image/jpg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
    }.get((mime or "").lower(), ".png")


def _read_local_upload(url: str | None) -> tuple[bytes, str] | None:
    if not url or not url.startswith("/uploads/"):
        return None
    root = Path(settings.upload_dir)
    if not root.is_absolute():
        root = Path(__file__).resolve().parents[3] / root
    root = root.resolve()
    rel = url.removeprefix("/uploads/").lstrip("/")
    p = (root / rel).resolve()
    if not p.is_relative_to(root) or not p.is_file():
        return None
    ext = p.suffix.lower()
    mime = {
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp",
    }.get(ext, "image/jpeg")
    return p.read_bytes(), mime


def _rank_models(names: list[str], preferred: tuple[str, ...]) -> list[str]:
    pref_index = {name: i for i, name in enumerate(preferred)}
    unique = list(dict.fromkeys(names))
    return sorted(unique, key=lambda n: (pref_index.get(n, len(preferred)), n))


def _is_openai_image_model(name: str) -> bool:
    low = name.lower()
    return low.startswith("gpt-image-")


def _is_openai_text_model(name: str) -> bool:
    low = name.lower()
    if any(
        skip in low
        for skip in (
            "image",
            "transcribe",
            "tts",
            "realtime",
            "audio",
            "search",
            "codex",
            "embedding",
            "moderation",
            "healthcare",
        )
    ):
        return False
    return low.startswith("gpt-6") or low.startswith("gpt-5") or low.startswith("gpt-4o")


def _extract_openai_error(resp: httpx.Response) -> tuple[str, str]:
    try:
        err = resp.json().get("error") or {}
        return str(err.get("code") or err.get("type") or "").strip(), str(err.get("message") or "").strip()
    except Exception:
        return "", resp.text[:200].strip()


def _extract_responses_text(data: dict) -> str:
    texts: list[str] = []
    if isinstance(data.get("output_text"), str) and data["output_text"].strip():
        return data["output_text"].strip()
    for item in data.get("output") or []:
        if item.get("type") == "message":
            for c in item.get("content") or []:
                if c.get("type") in ("output_text", "text") and c.get("text"):
                    texts.append(str(c["text"]))
    return "\n".join(texts).strip()


def _extract_responses_image(data: dict) -> bytes | None:
    for item in data.get("output") or []:
        if item.get("type") == "image_generation_call" and item.get("result"):
            try:
                return base64.b64decode(item["result"])
            except Exception:
                continue
    return None


def _build_edit_prompt(style_name: str, has_ref: bool, size_label: str) -> str:
    return (
        "You are an expert architectural visualizer specializing in sheet-metal (tunika) roofing and ceiling cladding. "
        "Edit the FIRST image (the customer's actual house, roof, or ceiling) so that the tunika/roof/ceiling cladding "
        f"is redesigned to match the '{style_name}' style"
        + (
            " shown in the SECOND reference image — accurately transfer its pattern, panel geometry, ribs, trims, "
            "edges, and color finish onto the first image's roof/ceiling surface."
            if has_ref
            else "."
        )
        + f" Preserve the camera angle, perspective, walls, windows, sky, lighting, shadows, and surroundings of "
        f"the first image unchanged. Estimated area: {size_label}. "
        "Do NOT return the reference image alone; output a single photorealistic edited version of the first image."
    )


async def _discover_openai_models(
    client: httpx.AsyncClient,
    api_key: str,
) -> tuple[list[str], list[str], str]:
    """Return (image_models, text_models, error_message)."""
    try:
        m_resp = await client.get(
            f"{_OPENAI_BASE}/models",
            headers={"Authorization": f"Bearer {api_key}"},
        )
        if m_resp.status_code != 200:
            code, msg = _extract_openai_error(m_resp)
            return [], [], f"OpenAI models endpoint failed (HTTP {m_resp.status_code}): {msg[:100]}"
        ids = [str(m.get("id") or "") for m in m_resp.json().get("data", []) if m.get("id")]
        img_found = [i for i in ids if _is_openai_image_model(i)]
        txt_found = [i for i in ids if _is_openai_text_model(i)]
        return (
            _rank_models(img_found, _PREFERRED_OPENAI_IMAGE_MODELS),
            _rank_models(txt_found, _PREFERRED_OPENAI_TEXT_MODELS),
            "",
        )
    except Exception as exc:
        return [], [], f"OpenAI bilan aloqa xatosi: {exc}"


async def _generate_openai_design(
    api_key: str,
    house_bytes: bytes,
    house_mime: str,
    style_name: str,
    style_image_url: str | None,
    size_label: str,
) -> tuple[bytes | None, str, str, str]:
    """Generate a redesigned house image using OpenAI.

    Returns (image_bytes, image_mime, text_fallback, error_reason).
    """
    ref_img = _read_local_upload(style_image_url)
    prompt = _build_edit_prompt(style_name, ref_img is not None, size_label)
    headers = {"Authorization": f"Bearer {api_key}"}

    house_ext = _mime_to_ext(house_mime)
    files: list[tuple[str, tuple[str, bytes, str]]] = [
        ("image[]", (f"house{house_ext}", house_bytes, house_mime)),
    ]
    if ref_img:
        ref_ext = _mime_to_ext(ref_img[1])
        files.append(("image[]", (f"style{ref_ext}", ref_img[0], ref_img[1])))

    last_err = ""
    credit_err = ""

    async with httpx.AsyncClient(timeout=120.0) as client:
        image_models, text_models, disc_err = await _discover_openai_models(client, api_key)
        if disc_err and not image_models:
            last_err = disc_err
        if not image_models:
            image_models = list(_PREFERRED_OPENAI_IMAGE_MODELS[:3])

        # 1) Primary: POST /v1/images/edits (multi-image reference editing)
        for model in image_models[:4]:
            try:
                resp = await client.post(
                    f"{_OPENAI_BASE}/images/edits",
                    headers=headers,
                    data={
                        "model": model,
                        "prompt": prompt,
                        "size": "auto",
                        "quality": "medium",
                    },
                    files=files,
                )
                if resp.status_code != 200:
                    code, raw_msg = _extract_openai_error(resp)
                    err_line = f"{model} (HTTP {resp.status_code}): {raw_msg[:120]}"
                    if resp.status_code == 429 and ("credit" in raw_msg.lower() or "quota" in raw_msg.lower()):
                        credit_err = err_line
                        last_err = err_line
                        break
                    if resp.status_code != 404 or not last_err:
                        last_err = err_line
                    continue

                data = resp.json()
                items = data.get("data") or []
                if items:
                    first = items[0]
                    if first.get("b64_json"):
                        raw_img = base64.b64decode(first["b64_json"])
                        return raw_img, _detect_image_mime(raw_img), "", ""
                    if first.get("url"):
                        dl = await client.get(str(first["url"]))
                        if dl.status_code == 200 and dl.content:
                            return dl.content, _detect_image_mime(dl.content), "", ""
                last_err = f"{model}: rasm qaytmadi"
            except Exception as exc:
                last_err = f"{model}: {exc}"

        # 2) Secondary: POST /v1/responses with image_generation tool
        vision_model = text_models[0] if text_models else _PREFERRED_OPENAI_TEXT_MODELS[0]
        input_content: list[dict] = [
            {
                "type": "input_image",
                "image_url": f"data:{house_mime};base64,{base64.b64encode(house_bytes).decode('ascii')}",
            }
        ]
        if ref_img:
            input_content.append(
                {
                    "type": "input_image",
                    "image_url": f"data:{ref_img[1]};base64,{base64.b64encode(ref_img[0]).decode('ascii')}",
                }
            )

        if not credit_err:
            try:
                r_img = await client.post(
                    f"{_OPENAI_BASE}/responses",
                    headers={**headers, "Content-Type": "application/json"},
                    json={
                        "model": vision_model,
                        "input": [
                            {
                                "role": "user",
                                "content": [
                                    *input_content,
                                    {"type": "input_text", "text": prompt},
                                ],
                            }
                        ],
                        "tools": [{"type": "image_generation"}],
                    },
                )
                if r_img.status_code == 200:
                    img_data = r_img.json()
                    raw_img = _extract_responses_image(img_data)
                    if raw_img:
                        return raw_img, _detect_image_mime(raw_img), "", ""
                    txt = _extract_responses_text(img_data)
                    if txt:
                        return None, "", txt, last_err or f"{vision_model}: rasm qaytmadi"
                else:
                    code, raw_msg = _extract_openai_error(r_img)
                    last_err = f"{vision_model} (HTTP {r_img.status_code}): {raw_msg[:120]}"
            except Exception as exc:
                last_err = last_err or f"{vision_model}: {exc}"

        # 3) Fallback: Vision text description in Uzbek
        try:
            r_txt = await client.post(
                f"{_OPENAI_BASE}/responses",
                headers={**headers, "Content-Type": "application/json"},
                json={
                    "model": vision_model,
                    "input": [
                        {
                            "role": "user",
                            "content": [
                                *input_content,
                                {
                                    "type": "input_text",
                                    "text": (
                                        f"Ushbu uy rasmini tahlil qiling va '{style_name}' fasonida ({size_label}) "
                                        "tunika/tom bezagi qanday ko'rinishda bo'lishini qisqa (2-3 gapda) "
                                        "o'zbek tilida tasvirlab bering."
                                    ),
                                },
                            ],
                        }
                    ],
                },
            )
            if r_txt.status_code == 200:
                txt = _extract_responses_text(r_txt.json())
                if txt:
                    return None, "", txt, last_err
        except Exception:
            pass

    return None, "", "", last_err


@router.post("/public/design", response_model=DesignResponse)
async def generate_design(body: DesignRequest, db: DbSession):
    """OpenAI AI dizayn generatsiyasi — login shart emas."""
    # Load style
    style = await db.get(Style, body.style_id)
    if style is None or not style.is_active:
        raise HTTPException(status_code=404, detail="Fason topilmadi")

    # Decode base64 image
    try:
        house_bytes = base64.b64decode(body.house_image_b64)
    except Exception:
        raise HTTPException(status_code=400, detail="Rasm base64 formatida noto'g'ri")

    if len(house_bytes) > 15 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Rasm hajmi 15 MB dan katta bo'lmasin")

    # Calculate area
    area = round(body.width * body.height, 2)
    size_label = f"{body.width} × {body.height} m = {area} m²"

    # Load OpenAI key from settings
    openai_key_row = await db.execute(
        select(CompanySetting).where(CompanySetting.key == "openai_api_key")
    )
    setting = openai_key_row.scalar_one_or_none()
    openai_key = setting.value if setting else ""

    if not openai_key:
        return DesignResponse(
            ok=False,
            error="OpenAI API key sozlamalarda kiritilmagan",
            area_sqm=area,
            total_price=float(style.price_per_sqm or 0) * area if style.price_per_sqm else None,
            price_per_sqm=float(style.price_per_sqm or 0) if style.price_per_sqm else None,
        )

    # Generate design
    design_img, design_mime, ai_note, ai_err = await _generate_openai_design(
        api_key=openai_key,
        house_bytes=house_bytes,
        house_mime=body.house_mime,
        style_name=style.name,
        style_image_url=style.image_url,
        size_label=size_label,
    )

    result = DesignResponse(
        ok=True,
        area_sqm=area,
        total_price=float(style.price_per_sqm or 0) * area if style.price_per_sqm else None,
        price_per_sqm=float(style.price_per_sqm or 0) if style.price_per_sqm else None,
    )

    if design_img:
        result.image_b64 = base64.b64encode(design_img).decode("ascii")
        result.image_mime = design_mime
    if ai_note:
        result.text_description = ai_note
    if ai_err:
        result.error = ai_err

    return result
