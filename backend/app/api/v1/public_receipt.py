from datetime import datetime
from decimal import Decimal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sqlalchemy import select

from app.api.v1.settings import _settings_map
from app.core.dependencies import DbSession
from app.models.brigade import Brigade
from app.models.client import Client
from app.models.order import Order
from app.models.payment import Debt, Payment
from app.models.warehouse import StockMovement, WarehouseItem

router = APIRouter(prefix="/public", tags=["public"])


class PublicReceiptLine(BaseModel):
    name: str
    qty: Decimal
    unit: str
    unit_price: Decimal
    total: Decimal


class PublicReceiptPayment(BaseModel):
    id: int
    amount: Decimal
    payment_method: str
    payment_kind: str
    notes: str | None = None
    created_at: datetime


class PublicReceiptDebt(BaseModel):
    id: int
    order_id: int | None = None
    order_number: str | None = None
    original_amount: Decimal
    remaining_amount: Decimal
    due_date: datetime | None = None
    notes: str | None = None
    created_at: datetime
    is_current: bool = False


class PublicReceiptOut(BaseModel):
    kind: str  # "warehouse" | "order"
    code: str
    created_at: datetime
    company_name: str
    company_address: str = ""
    company_phone: str = ""
    footer_note: str = ""
    client_name: str | None = None
    client_phone: str | None = None
    brigade_name: str | None = None
    status: str | None = None
    style_name: str | None = None
    measurements: str | None = None
    payment_type: str | None = None
    total_amount: Decimal
    advance_amount: Decimal = Decimal("0")
    paid_amount: Decimal
    debt_amount: Decimal
    total_client_debt: Decimal = Decimal("0")
    notes: str | None = None
    items: list[PublicReceiptLine] = []
    payments: list[PublicReceiptPayment] = []
    open_debts: list[PublicReceiptDebt] = []


async def _load_client_open_debts(
    db: DbSession,
    client_id: int | None,
    *,
    current_order_id: int | None = None,
) -> tuple[list[PublicReceiptDebt], Decimal]:
    if not client_id:
        return [], Decimal("0")
    rows = (
        await db.execute(
            select(Debt, Order.order_number)
            .outerjoin(Order, Order.id == Debt.order_id)
            .where(
                Debt.client_id == client_id,
                Debt.is_paid_off.is_(False),
                Debt.remaining_amount > 0,
            )
            .order_by(Debt.created_at.desc(), Debt.id.desc())
        )
    ).all()
    debts: list[PublicReceiptDebt] = []
    total = Decimal("0")
    for debt, order_number in rows:
        rem = Decimal(str(debt.remaining_amount or 0))
        total += rem
        debts.append(
            PublicReceiptDebt(
                id=debt.id,
                order_id=debt.order_id,
                order_number=order_number,
                original_amount=Decimal(str(debt.original_amount or 0)),
                remaining_amount=rem,
                due_date=debt.due_date,
                notes=debt.notes,
                created_at=debt.created_at,
                is_current=(
                    current_order_id is not None and debt.order_id == current_order_id
                ),
            )
        )
    return debts, total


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
        client_phone: str | None = None
        if first.client_id:
            c = await db.get(Client, first.client_id)
            if c:
                client_name = client_name or c.full_name
                client_phone = c.phone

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

        open_debts, total_client_debt = await _load_client_open_debts(
            db, first.client_id
        )
        if debt > total_client_debt:
            total_client_debt = debt

        return PublicReceiptOut(
            kind="warehouse",
            code=cleaned,
            created_at=first.created_at,
            company_name=cfg.get("company_name", "Tunika Group"),
            company_address=cfg.get("company_address", ""),
            company_phone=cfg.get("company_phone", ""),
            footer_note=cfg.get("footer_note", ""),
            client_name=client_name,
            client_phone=client_phone,
            payment_type=first.payment_type,
            total_amount=total,
            paid_amount=paid,
            debt_amount=debt,
            total_client_debt=total_client_debt,
            notes=first.notes,
            items=items,
            open_debts=open_debts,
        )

    # 2. Try Order by order_number
    ord_res = await db.execute(
        select(Order, Client.full_name, Client.phone, Brigade.name)
        .outerjoin(Client, Client.id == Order.client_id)
        .outerjoin(Brigade, Brigade.id == Order.assigned_brigade_id)
        .where(Order.order_number == cleaned)
        .limit(1)
    )
    ord_row = ord_res.first()
    if ord_row:
        order, client_name, client_phone, brigade_name = ord_row
        ext_brigade = (
            (order.external_brigade_name or "").strip()
            or (order.external_brigade_leader or "").strip()
            or None
        )
        pay_rows = (
            await db.execute(
                select(Payment)
                .where(Payment.order_id == order.id)
                .order_by(Payment.created_at.asc(), Payment.id.asc())
            )
        ).scalars().all()
        payments = [
            PublicReceiptPayment(
                id=p.id,
                amount=Decimal(str(p.amount or 0)),
                payment_method=p.payment_method,
                payment_kind=p.payment_kind,
                notes=p.notes,
                created_at=p.created_at,
            )
            for p in pay_rows
        ]
        open_debts, total_client_debt = await _load_client_open_debts(
            db, order.client_id, current_order_id=order.id
        )
        order_debt = Decimal(str(order.debt_amount or 0))
        has_current_debt_row = any(d.is_current for d in open_debts)
        if order_debt > 0 and not has_current_debt_row:
            total_client_debt += order_debt

        measure_qty = (
            Decimal(str(order.measurement_input_m))
            if order.measurement_input_m and order.measurement_input_m > 0
            else Decimal("1")
        )
        total_amt = Decimal(str(order.total_amount or 0))
        unit_price = (total_amt / measure_qty).quantize(Decimal("0.01")) if measure_qty > 0 else total_amt
        item_name = (
            f"Tunika ({order.style_name})" if order.style_name else "Tunika buyurtma"
        )
        summary_items = [
            PublicReceiptLine(
                name=item_name,
                qty=measure_qty,
                unit="m" if order.measurement_input_m and order.measurement_input_m > 0 else "dona",
                unit_price=unit_price,
                total=total_amt,
            )
        ]

        return PublicReceiptOut(
            kind="order",
            code=order.order_number,
            created_at=order.completed_at or order.updated_at or order.created_at,
            company_name=cfg.get("company_name", "Tunika Group"),
            company_address=cfg.get("company_address", ""),
            company_phone=cfg.get("company_phone", ""),
            footer_note=cfg.get("footer_note", ""),
            client_name=client_name,
            client_phone=client_phone,
            brigade_name=brigade_name or ext_brigade,
            status=order.status,
            style_name=order.style_name,
            measurements=order.measurements_summary,
            total_amount=total_amt,
            advance_amount=Decimal(str(order.advance_amount or 0)),
            paid_amount=Decimal(str(order.paid_amount or 0)),
            debt_amount=order_debt,
            total_client_debt=total_client_debt,
            notes=order.notes,
            items=summary_items,
            payments=payments,
            open_debts=open_debts,
        )

    raise HTTPException(status_code=404, detail="Chek topilmadi")
