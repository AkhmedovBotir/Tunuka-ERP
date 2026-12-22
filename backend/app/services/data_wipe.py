"""Wipe all business data while keeping user profiles and company settings."""

from __future__ import annotations

import json
import shutil
from pathlib import Path

from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.audit import AuditLog
from app.models.brigade import Brigade, BrigadeMember
from app.models.category import ProductCategory
from app.models.client import Client
from app.models.finance import FinanceAllocation, FinanceTransaction
from app.models.order import Order, OrderBrigadeTransfer, OrderPhoto
from app.models.payment import Debt, Payment
from app.models.style import Style
from app.models.user import User
from app.models.warehouse import (
    OrderMaterialRequest,
    OrderMaterialRequestLine,
    StockMovement,
    Supplier,
    SupplierDebt,
    WarehouseItem,
)

WIPE_CONFIRM_PHRASE = "TOZALASH"


async def _count_and_delete(db: AsyncSession, model) -> int:
    total = int(
        (await db.execute(select(func.count()).select_from(model))).scalar_one() or 0
    )
    if total:
        await db.execute(delete(model))
    return total


def _collect_style_urls(image_url: str | None, image_urls) -> list[str]:
    urls: list[str] = []
    if image_url:
        urls.append(image_url)
    if isinstance(image_urls, list):
        urls.extend(str(u) for u in image_urls if u)
    return urls


async def wipe_business_data(db: AsyncSession, actor: User) -> dict[str, int]:
    """
    Delete operational ERP data.

    Kept: users (profiles), company_settings, finance_split_rules.
    """
    counts: dict[str, int] = {}

    # Collect file paths before DB delete
    photo_paths = list(
        (await db.execute(select(OrderPhoto.file_url))).scalars().all()
    )
    style_rows = list(
        (await db.execute(select(Style.image_url, Style.image_urls))).all()
    )

    counts["finance_allocations"] = await _count_and_delete(db, FinanceAllocation)
    counts["payments"] = await _count_and_delete(db, Payment)
    counts["finance_transactions"] = await _count_and_delete(db, FinanceTransaction)
    counts["debts"] = await _count_and_delete(db, Debt)
    counts["supplier_debts"] = await _count_and_delete(db, SupplierDebt)
    counts["material_request_lines"] = await _count_and_delete(
        db, OrderMaterialRequestLine
    )
    counts["material_requests"] = await _count_and_delete(db, OrderMaterialRequest)
    counts["stock_movements"] = await _count_and_delete(db, StockMovement)
    counts["order_photos"] = await _count_and_delete(db, OrderPhoto)
    counts["order_brigade_transfers"] = await _count_and_delete(
        db, OrderBrigadeTransfer
    )
    counts["orders"] = await _count_and_delete(db, Order)
    counts["clients"] = await _count_and_delete(db, Client)
    counts["warehouse_items"] = await _count_and_delete(db, WarehouseItem)
    counts["suppliers"] = await _count_and_delete(db, Supplier)
    counts["brigade_members"] = await _count_and_delete(db, BrigadeMember)

    await db.execute(update(User).values(brigade_id=None))
    counts["brigades"] = await _count_and_delete(db, Brigade)
    counts["styles"] = await _count_and_delete(db, Style)
    counts["categories"] = await _count_and_delete(db, ProductCategory)
    counts["audit_logs"] = await _count_and_delete(db, AuditLog)

    db.add(
        AuditLog(
            user_id=actor.id,
            action="wipe_business_data",
            entity_type="system",
            entity_id=None,
            details_json=json.dumps(counts, ensure_ascii=False),
        )
    )

    await db.commit()

    # Best-effort file cleanup (after commit so DB is clean even if files fail)
    upload_root = Path(settings.upload_dir)
    for rel in photo_paths:
        if not rel:
            continue
        path = Path(rel)
        if not path.is_absolute():
            path = upload_root / path
        try:
            if path.is_file():
                path.unlink(missing_ok=True)
        except OSError:
            pass

    for image_url, image_urls in style_rows:
        for url in _collect_style_urls(image_url, image_urls):
            rel = url.lstrip("/")
            if rel.startswith("uploads/"):
                rel = rel[len("uploads/") :]
            path = upload_root / rel
            try:
                if path.is_file():
                    path.unlink(missing_ok=True)
            except OSError:
                pass

    for sub in ("orders", "styles"):
        folder = upload_root / sub
        if folder.is_dir():
            try:
                shutil.rmtree(folder, ignore_errors=True)
                folder.mkdir(parents=True, exist_ok=True)
            except OSError:
                pass

    return counts
