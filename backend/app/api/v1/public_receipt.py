from datetime import datetime
from decimal import Decimal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sqlalchemy import select

from app.api.v1.settings import _settings_map
from app.core.dependencies import DbSession
from app.models.client import Client
from app.models.order import Order
from app.models.warehouse import StockMovement, WarehouseItem

router = APIRouter(prefix="/public", tags=["public"])


class PublicReceiptLine(BaseModel):
    name: str
    qty: Decimal
    unit: str
    unit_price: Decimal
    total: Decimal


class PublicReceiptOut(BaseModel):
    kind: str  # "warehouse" | "order"
    code: str
    created_at: datetime
    company_name: str
    company_address: str = ""
    company_phone: str = ""
    footer_note: str = ""
    client_name: str | None = None
    style_name: str | None = None
    measurements: str | None = None
    payment_type: str | None = None
    total_amount: Decimal
    paid_amount: Decimal
    debt_amount: Decimal
    notes: str | None = None
    items: list[PublicReceiptLine] = []


@router.get("/receipt/{code}", response_model=PublicReceiptOut)
async def get_public_receipt(code: str, db: DbSession) -> PublicReceiptOut:
    cleaned = code.strip()
    if not cleaned:
        raise HTTPException(status_code=404, detail="Chek topilmadi")

    cfg = await _settings_map(db)

    # 1. Try warehouse / POS receipt_number
    mov_res = await db.execute(
        select(StockMovement, WarehouseItem.name, WarehouseItem.unit)
        .join(WarehouseItem, WarehouseItem.id == StockMovement.item_id)
        .where(StockMovement.receipt_number == cleaned)
        .order_by(StockMovement.id.asc())
    )
    mov_rows = mov_res.all()
    if mov_rows:
        first = mov_rows[0][0]
        client_name: str | None = first.figure_or_cut_spec
        if not client_name and first.client_id:
            c = await db.get(Client, first.client_id)
            if c:
                client_name = c.full_name

        items: list[PublicReceiptLine] = []
        total = Decimal("0")
        paid = Decimal("0")
        debt = Decimal("0")
        for m, item_name, unit in mov_rows:
            items.append(
                PublicReceiptLine(
                    name=str(item_name),
                    qty=m.total_qty,
                    unit=str(unit),
                    unit_price=m.unit_price,
                    total=m.total_amount,
                )
            )
            total += m.total_amount
            paid += m.paid_amount
            debt += m.debt_amount

        return PublicReceiptOut(
            kind="warehouse",
            code=cleaned,
            created_at=first.created_at,
            company_name=cfg.get("company_name", "Tunika Group"),
            company_address=cfg.get("company_address", ""),
            company_phone=cfg.get("company_phone", ""),
            footer_note=cfg.get("footer_note", ""),
            client_name=client_name,
            payment_type=first.payment_type,
            total_amount=total,
            paid_amount=paid,
            debt_amount=debt,
            notes=first.notes,
            items=items,
        )

    # 2. Try Order by order_number
    ord_res = await db.execute(
        select(Order, Client.full_name)
        .outerjoin(Client, Client.id == Order.client_id)
        .where(Order.order_number == cleaned)
        .limit(1)
    )
    ord_row = ord_res.first()
    if ord_row:
        order, client_name = ord_row
        return PublicReceiptOut(
            kind="order",
            code=order.order_number,
            created_at=order.created_at,
            company_name=cfg.get("company_name", "Tunika Group"),
            company_address=cfg.get("company_address", ""),
            company_phone=cfg.get("company_phone", ""),
            footer_note=cfg.get("footer_note", ""),
            client_name=client_name,
            style_name=order.style_name,
            measurements=order.measurements_summary,
            total_amount=order.total_amount,
            paid_amount=order.paid_amount,
            debt_amount=order.debt_amount,
            notes=order.notes,
            items=[],
        )

    raise HTTPException(status_code=404, detail="Chek topilmadi")
