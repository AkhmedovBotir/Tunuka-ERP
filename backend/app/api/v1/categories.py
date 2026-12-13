import re

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select

from app.core.dependencies import CurrentUser, DbSession, require_any_role
from app.core.permissions import Role
from app.models.category import ProductCategory
from app.models.warehouse import WarehouseItem
from app.schemas.category import ProductCategoryCreate, ProductCategoryOut, ProductCategoryUpdate

router = APIRouter(prefix="/categories", tags=["categories"])


def _slugify(value: str) -> str:
    raw = value.strip().lower().replace(" ", "_")
    raw = re.sub(r"[^a-z0-9_\-]", "", raw)
    return raw[:64]


@router.get("", response_model=list[ProductCategoryOut])
async def list_categories(
    db: DbSession,
    user: CurrentUser,
    active_only: bool = False,
):
    q = select(ProductCategory)
    if active_only or user.role != Role.ADMIN:
        q = q.where(ProductCategory.is_active.is_(True))
    result = await db.execute(q.order_by(ProductCategory.sort_order, ProductCategory.name))
    return list(result.scalars().all())


@router.post(
    "",
    response_model=ProductCategoryOut,
    dependencies=[Depends(require_any_role({Role.ADMIN}))],
)
async def create_category(body: ProductCategoryCreate, db: DbSession):
    name = body.name.strip()
    key = _slugify(name)
    if not key:
        # Cyrillic/Uzbek names: fall back to unique id-based key
        key = f"cat_{int(await db.scalar(select(func.count(ProductCategory.id))) or 0) + 1}"
    base_key = key
    n = 2
    while True:
        exists = await db.execute(select(ProductCategory).where(ProductCategory.key == key))
        if exists.scalar_one_or_none() is None:
            break
        key = f"{base_key}_{n}"
        n += 1
    row = ProductCategory(
        key=key,
        name=name,
        description=None,
        sort_order=0,
        is_active=True,
    )
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return row


@router.patch(
    "/{category_id}",
    response_model=ProductCategoryOut,
    dependencies=[Depends(require_any_role({Role.ADMIN}))],
)
async def update_category(category_id: int, body: ProductCategoryUpdate, db: DbSession):
    row = await db.get(ProductCategory, category_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Kategoriya topilmadi")
    if body.name is None:
        return row
    name = body.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Nom bo'sh bo'lishi mumkin emas")
    row.name = name
    await db.commit()
    await db.refresh(row)
    return row


@router.delete("/{category_id}", dependencies=[Depends(require_any_role({Role.ADMIN}))])
async def delete_category(category_id: int, db: DbSession):
    row = await db.get(ProductCategory, category_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Kategoriya topilmadi")
    used = await db.execute(
        select(func.count(WarehouseItem.id)).where(
            WarehouseItem.category == row.key,
            WarehouseItem.is_active.is_(True),
        )
    )
    if int(used.scalar_one() or 0) > 0:
        raise HTTPException(
            status_code=400,
            detail="Kategoriya omborda ishlatilmoqda — avval tovarlarni o'zgartiring",
        )
    row.is_active = False
    await db.commit()
    return {"ok": True}


async def ensure_category_exists(db: DbSession, key: str) -> ProductCategory:
    result = await db.execute(select(ProductCategory).where(ProductCategory.key == key))
    row = result.scalar_one_or_none()
    if row is None or not row.is_active:
        raise HTTPException(status_code=400, detail=f"Noma'lum kategoriya: {key}")
    return row


# Used by warehouse create/update validation
__all__ = ["router", "ensure_category_exists"]
