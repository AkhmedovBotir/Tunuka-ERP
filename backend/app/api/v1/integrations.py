import base64
import hashlib
import secrets
from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.core.dependencies import CurrentUser, DbSession, require_any_role
from app.core.permissions import Role
from app.models.api_key import ApiKey
from app.models.client import Client

UTC = timezone.utc

router = APIRouter(tags=["integrations"])


def _hash_key(raw_key: str) -> str:
    return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()


def _extract_raw_api_key(
    x_api_key: str | None,
    authorization: str | None,
) -> str | None:
    if x_api_key and x_api_key.strip():
        return x_api_key.strip()
    if authorization and authorization.strip():
        auth = authorization.strip()
        if auth.lower().startswith("bearer "):
            return auth[7:].strip()
        if auth.lower().startswith("basic "):
            try:
                decoded = base64.b64decode(auth[6:].strip()).decode("utf-8")
                if ":" in decoded:
                    user_part, pass_part = decoded.split(":", 1)
                    # Support both --user "api:tk_live_..." and --user "tk_live_...:"
                    if pass_part.strip().startswith("tk_"):
                        return pass_part.strip()
                    if user_part.strip().startswith("tk_"):
                        return user_part.strip()
                    return pass_part.strip() or user_part.strip()
            except Exception:
                return None
    return None


async def verify_api_key(
    db: DbSession,
    x_api_key: Annotated[str | None, Header(alias="X-API-Key")] = None,
    authorization: Annotated[str | None, Header()] = None,
) -> ApiKey:
    raw = _extract_raw_api_key(x_api_key, authorization)
    if not raw:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="API kalit yuborilmadi (X-API-Key yoki Basic Auth)",
        )
    key_hash = _hash_key(raw)
    res = await db.execute(select(ApiKey).where(ApiKey.key_hash == key_hash))
    api_key = res.scalar_one_or_none()
    if api_key is None or not api_key.is_active or api_key.revoked_at is not None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="API kalit noto'g'ri yoki bekor qilingan",
        )
    api_key.last_used_at = datetime.now(UTC)
    return api_key


class ApiKeyCreate(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    scopes: list[str] = Field(default_factory=lambda: ["leads:write"])


class ApiKeyOut(BaseModel):
    id: int
    name: str
    key_prefix: str
    api_key: str | None = None
    scopes: list[str]
    is_active: bool
    last_used_at: datetime | None
    revoked_at: datetime | None
    created_at: datetime

    model_config = {"from_attributes": True}


class ApiKeyCreatedOut(ApiKeyOut):
    api_key: str


class TargetLeadIn(BaseModel):
    client_full_name: str = Field(min_length=1, max_length=255)
    customer_phone: str = Field(min_length=5, max_length=64)
    stream_id: int | str | None = None
    notes: str | None = Field(default=None, max_length=500)


class TargetLeadOut(BaseModel):
    ok: bool = True
    lead_id: int
    client_full_name: str
    customer_phone: str
    source: str = "target"
    stream_id: int | str | None = None


@router.get(
    "/settings/api-keys",
    response_model=list[ApiKeyOut],
    dependencies=[Depends(require_any_role({Role.ADMIN}))],
)
async def list_api_keys(db: DbSession):
    res = await db.execute(select(ApiKey).order_by(ApiKey.id.desc()))
    rows = list(res.scalars().all())
    return [
        ApiKeyOut(
            id=r.id,
            name=r.name,
            key_prefix=r.key_prefix,
            api_key=r.raw_key if r.is_active else None,
            scopes=list(r.scopes or []),
            is_active=r.is_active,
            last_used_at=r.last_used_at,
            revoked_at=r.revoked_at,
            created_at=r.created_at,
        )
        for r in rows
    ]


@router.post(
    "/settings/api-keys",
    response_model=ApiKeyCreatedOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_any_role({Role.ADMIN}))],
)
async def create_api_key(body: ApiKeyCreate, db: DbSession, user: CurrentUser):
    raw_secret = f"tk_live_{secrets.token_urlsafe(32)}"
    prefix = raw_secret[:14]
    row = ApiKey(
        name=body.name.strip(),
        key_prefix=prefix,
        key_hash=_hash_key(raw_secret),
        raw_key=raw_secret,
        scopes=body.scopes or ["leads:write"],
        is_active=True,
        created_by_id=user.id,
    )
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return ApiKeyCreatedOut(
        id=row.id,
        name=row.name,
        key_prefix=row.key_prefix,
        scopes=list(row.scopes or []),
        is_active=row.is_active,
        last_used_at=row.last_used_at,
        revoked_at=row.revoked_at,
        created_at=row.created_at,
        api_key=raw_secret,
    )


@router.delete(
    "/settings/api-keys/{key_id}",
    dependencies=[Depends(require_any_role({Role.ADMIN}))],
)
async def revoke_api_key(key_id: int, db: DbSession, permanent: bool = False):
    row = await db.get(ApiKey, key_id)
    if row is None:
        raise HTTPException(status_code=404, detail="API kalit topilmadi")
    if permanent or not row.is_active:
        await db.delete(row)
    else:
        row.is_active = False
        row.revoked_at = datetime.now(UTC)
    await db.commit()
    return {"ok": True}


@router.post(
    "/integrations/target-leads",
    response_model=TargetLeadOut,
    status_code=status.HTTP_201_CREATED,
)
async def receive_target_lead(
    body: TargetLeadIn,
    db: DbSession,
    api_key: Annotated[ApiKey, Depends(verify_api_key)],
):
    """Yuboraman va boshqa target platformalardan lead qabul qilish."""
    full_name = body.client_full_name.strip()
    phone = body.customer_phone.strip()

    note_parts = [f"Manba: {api_key.name}"]
    if body.stream_id is not None and str(body.stream_id).strip():
        note_parts.append(f"Oqim: #{body.stream_id}")
    if body.notes and body.notes.strip():
        note_parts.append(body.notes.strip())
    note_text = " · ".join(note_parts)

    existing = (
        await db.execute(select(Client).where(Client.phone == phone).limit(1))
    ).scalar_one_or_none()
    if existing:
        existing.full_name = full_name or existing.full_name
        existing.source = "target"
        existing.notes = note_text
        client = existing
    else:
        client = Client(
            full_name=full_name,
            phone=phone,
            source="target",
            notes=note_text,
        )
        db.add(client)

    await db.commit()
    await db.refresh(client)
    return TargetLeadOut(
        ok=True,
        lead_id=client.id,
        client_full_name=client.full_name,
        customer_phone=client.phone,
        source=client.source or "target",
        stream_id=body.stream_id,
    )
