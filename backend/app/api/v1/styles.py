import json
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy import select, text

from app.core.config import settings
from app.core.dependencies import CurrentUser, DbSession, require_any_role
from app.core.permissions import Role
from app.models.style import Style
from app.schemas.style import StyleOut

router = APIRouter(prefix="/styles", tags=["styles"])

ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp", "image/gif"}
MAX_IMAGES = 5
MAX_BYTES = 10 * 1024 * 1024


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


@router.post(
    "",
    response_model=StyleOut,
    dependencies=[Depends(require_any_role({Role.ADMIN}))],
)
async def create_style(
    db: DbSession,
    name: str = Form(...),
    notes: str | None = Form(None),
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
    row = Style(name=name, notes=(notes or "").strip() or None, is_active=True, image_urls=[])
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
