from datetime import datetime, timedelta, timezone

UTC = timezone.utc
from decimal import Decimal, ROUND_HALF_UP

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import and_, case, func, select, text

import asyncio
from app.api.v1.settings import _settings_map
from app.core.audit import write_audit
from app.core.dependencies import CurrentUser, DbSession, require_any_role
from app.core.permissions import Role, WAREHOUSE_WRITE
from app.models.client import Client
from app.models.order import Order
from app.models.payment import Debt, Payment
from app.models.warehouse import StockMovement, WarehouseItem
from app.api.v1.categories import ensure_category_exists
from app.services.eskiz_sms import msg_pos_receipt, send_sms
from app.schemas.warehouse import (
    ALLOWED_UNITS,
    CalculateAreaRequest,
    CalculateAreaResponse,
    DirectSaleCreate,
    DirectSaleResult,
    OrderStockOutCreate,
    OrderStockOutResult,
    StockDeductRequest,
    StockMovementCreate,
    StockMovementOut,
    WarehouseItemCreate,
    WarehouseItemOut,
    WarehouseItemUpdate,
    WarehouseStatsBucket,
    WarehouseStatsDebtRow,
    WarehouseStatsItemRow,
    WarehouseStatsOut,
    WarehouseStatsOverview,
)
from app.services.receipt import generate_receipt_number
from app.services.stock_calculator import AreaCalculationInput, calculate_area

router = APIRouter(prefix="/warehouse", tags=["warehouse"])


async def ensure_warehouse_schema(conn) -> None:
    """Bir nakladnoy — ko'p qator: receipt_number unique cheklovini olib tashlash."""
    await conn.execute(
        text(
            "ALTER TABLE stock_movements "
            "DROP CONSTRAINT IF EXISTS uq_stock_movements_receipt_number"
        )
    )


@router.get("/items", response_model=list[WarehouseItemOut])
async def list_items(
    db: DbSession,
    user: CurrentUser,
    category: str | None = None,
    active_only: bool = True,
) -> list[WarehouseItem]:
    q = select(WarehouseItem)
    if category:
        q = q.where(WarehouseItem.category == category)
    if active_only:
        q = q.where(WarehouseItem.is_active.is_(True))
    result = await db.execute(q.order_by(WarehouseItem.name))
    items = list(result.scalars().all())
    if user.role == Role.BRIGADIER:
        for item in items:
            item.cost_price = Decimal("0")
    return items


def _validate_unit(unit: str) -> str:
    value = unit.strip().lower()
    if value not in ALLOWED_UNITS:
        raise HTTPException(
            status_code=400,
            detail=f"Birlik faqat: {', '.join(ALLOWED_UNITS)}",
        )
    return value


@router.post("/items", response_model=WarehouseItemOut, dependencies=[Depends(require_any_role(WAREHOUSE_WRITE))])
async def create_item(body: WarehouseItemCreate, db: DbSession, user: CurrentUser) -> WarehouseItem:
    data = body.model_dump()
    data["unit"] = _validate_unit(data["unit"])
    await ensure_category_exists(db, data["category"])
    item = WarehouseItem(**data)
    db.add(item)
    await db.flush()
    await write_audit(db, user_id=user.id, action="create", entity_type="warehouse_item", entity_id=str(item.id))
    await db.commit()
    await db.refresh(item)
    return item


@router.patch("/items/{item_id}", response_model=WarehouseItemOut, dependencies=[Depends(require_any_role(WAREHOUSE_WRITE))])
async def update_item(
    item_id: int, body: WarehouseItemUpdate, db: DbSession, user: CurrentUser
) -> WarehouseItem:
    item = await db.get(WarehouseItem, item_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Item not found")
    data = body.model_dump(exclude_unset=True)
    if "unit" in data and data["unit"] is not None:
        data["unit"] = _validate_unit(str(data["unit"]))
    if "category" in data and data["category"] is not None:
        await ensure_category_exists(db, str(data["category"]))
    for k, v in data.items():
        setattr(item, k, v)
    await write_audit(db, user_id=user.id, action="update", entity_type="warehouse_item", entity_id=str(item_id))
    await db.commit()
    await db.refresh(item)
    return item


@router.delete("/items/{item_id}", dependencies=[Depends(require_any_role(WAREHOUSE_WRITE))])
async def delete_item(item_id: int, db: DbSession, user: CurrentUser):
    item = await db.get(WarehouseItem, item_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Item not found")
    item.is_active = False
    await write_audit(db, user_id=user.id, action="delete", entity_type="warehouse_item", entity_id=str(item_id))
    await db.commit()
    return {"ok": True}


@router.post("/calculate-area", response_model=CalculateAreaResponse)
async def calculate_area_endpoint(body: CalculateAreaRequest) -> CalculateAreaResponse:
    try:
        result = calculate_area(body)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return CalculateAreaResponse.model_validate(result.model_dump())


def _dec(value: object) -> Decimal:
    return Decimal(str(value or 0))


def _period_bounds(period: str) -> tuple[str, datetime | None, datetime | None]:
    now = datetime.now(UTC)
    key = (period or "today").strip().lower()
    if key in ("all", "hammasi"):
        return "all", None, None
    if key in ("week", "7d", "hafta"):
        start = (now - timedelta(days=6)).replace(hour=0, minute=0, second=0, microsecond=0)
        return "week", start, now
    if key in ("month", "oy"):
        start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        return "month", start, now
    # today
    start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    return "today", start, now


_MOVEMENT_LABELS = {
    "in_factory": "Kirim (zavod)",
    "out_order": "Buyurtma chiqimi",
    "out_direct_sale": "Sotuv (POS)",
    "adjustment": "Tuzatish",
}

_PAYMENT_LABELS = {
    "cash": "Naqd",
    "transfer": "O'tkazma",
    "nasiya": "Nasiya",
}


@router.get("/stats", response_model=WarehouseStatsOut)
async def warehouse_stats(
    db: DbSession,
    user: CurrentUser,
    period: str = "today",
) -> WarehouseStatsOut:
    if user.role == Role.BRIGADIER:
        raise HTTPException(status_code=403, detail="Forbidden")

    period_key, date_from, date_to = _period_bounds(period)
    mov_filters = []
    if date_from is not None:
        mov_filters.append(StockMovement.created_at >= date_from)
    if date_to is not None:
        mov_filters.append(StockMovement.created_at <= date_to)

    # Overview aggregates
    overview_q = select(
        func.count(StockMovement.id),
        func.count(func.distinct(StockMovement.receipt_number)),
        func.coalesce(
            func.sum(
                case(
                    (StockMovement.movement_type == "in_factory", StockMovement.total_qty),
                    else_=0,
                )
            ),
            0,
        ),
        func.coalesce(
            func.sum(
                case(
                    (
                        StockMovement.movement_type == "in_factory",
                        StockMovement.total_amount,
                    ),
                    else_=0,
                )
            ),
            0,
        ),
        func.coalesce(
            func.sum(
                case(
                    (StockMovement.movement_type == "out_order", StockMovement.total_qty),
                    else_=0,
                )
            ),
            0,
        ),
        func.coalesce(
            func.sum(
                case(
                    (
                        StockMovement.movement_type == "out_order",
                        StockMovement.total_amount,
                    ),
                    else_=0,
                )
            ),
            0,
        ),
        func.coalesce(
            func.sum(
                case(
                    (
                        StockMovement.movement_type == "out_direct_sale",
                        StockMovement.total_qty,
                    ),
                    else_=0,
                )
            ),
            0,
        ),
        func.coalesce(
            func.sum(
                case(
                    (
                        StockMovement.movement_type == "out_direct_sale",
                        StockMovement.total_amount,
                    ),
                    else_=0,
                )
            ),
            0,
        ),
        func.coalesce(
            func.sum(
                case(
                    (
                        StockMovement.movement_type.in_(
                            ["out_order", "out_direct_sale"]
                        ),
                        StockMovement.total_amount,
                    ),
                    else_=0,
                )
            ),
            0,
        ),
        func.coalesce(
            func.sum(
                case(
                    (
                        StockMovement.movement_type.in_(
                            ["out_order", "out_direct_sale"]
                        ),
                        StockMovement.paid_amount,
                    ),
                    else_=0,
                )
            ),
            0,
        ),
        func.coalesce(
            func.sum(
                case(
                    (
                        StockMovement.movement_type.in_(
                            ["out_order", "out_direct_sale"]
                        ),
                        StockMovement.debt_amount,
                    ),
                    else_=0,
                )
            ),
            0,
        ),
    )
    if mov_filters:
        overview_q = overview_q.where(and_(*mov_filters))
    ov = (await db.execute(overview_q)).one()

    open_debt_row = (
        await db.execute(
            select(
                func.coalesce(func.sum(Debt.remaining_amount), 0),
                func.count(Debt.id),
            ).where(Debt.is_paid_off.is_(False))
        )
    ).one()

    repay_filters = [Payment.payment_kind.in_(["debt_repayment", "debt_repay"])]
    if date_from is not None:
        repay_filters.append(Payment.created_at >= date_from)
    if date_to is not None:
        repay_filters.append(Payment.created_at <= date_to)
    repaid = (
        await db.execute(
            select(func.coalesce(func.sum(Payment.amount), 0)).where(and_(*repay_filters))
        )
    ).scalar_one()

    low_count = (
        await db.execute(
            select(func.count(WarehouseItem.id)).where(
                WarehouseItem.is_active.is_(True),
                WarehouseItem.stock_qty <= WarehouseItem.min_stock_alert,
            )
        )
    ).scalar_one()
    active_count = (
        await db.execute(
            select(func.count(WarehouseItem.id)).where(WarehouseItem.is_active.is_(True))
        )
    ).scalar_one()

    overview = WarehouseStatsOverview(
        movement_count=int(ov[0] or 0),
        receipt_count=int(ov[1] or 0),
        stock_in_qty=_dec(ov[2]),
        stock_in_amount=_dec(ov[3]),
        order_out_qty=_dec(ov[4]),
        order_out_amount=_dec(ov[5]),
        pos_qty=_dec(ov[6]),
        pos_amount=_dec(ov[7]),
        total_sales_amount=_dec(ov[8]),
        paid_amount=_dec(ov[9]),
        debt_amount=_dec(ov[10]),
        open_debt_total=_dec(open_debt_row[0]),
        open_debt_count=int(open_debt_row[1] or 0),
        debt_repaid_period=_dec(repaid),
        low_stock_count=int(low_count or 0),
        active_items=int(active_count or 0),
    )

    # By movement type
    type_q = select(
        StockMovement.movement_type,
        func.count(StockMovement.id),
        func.coalesce(func.sum(StockMovement.total_qty), 0),
        func.coalesce(func.sum(StockMovement.total_amount), 0),
        func.coalesce(func.sum(StockMovement.paid_amount), 0),
        func.coalesce(func.sum(StockMovement.debt_amount), 0),
    ).group_by(StockMovement.movement_type)
    if mov_filters:
        type_q = type_q.where(and_(*mov_filters))
    by_movement_type = [
        WarehouseStatsBucket(
            key=str(row[0] or "other"),
            label=_MOVEMENT_LABELS.get(str(row[0]), str(row[0] or "Boshqa")),
            count=int(row[1] or 0),
            qty=_dec(row[2]),
            total_amount=_dec(row[3]),
            paid_amount=_dec(row[4]),
            debt_amount=_dec(row[5]),
        )
        for row in (await db.execute(type_q)).all()
    ]
    by_movement_type.sort(key=lambda b: b.total_amount, reverse=True)

    # By payment type (only outs)
    pay_filters = list(mov_filters) + [
        StockMovement.movement_type.in_(["out_order", "out_direct_sale"])
    ]
    pay_q = (
        select(
            StockMovement.payment_type,
            func.count(StockMovement.id),
            func.coalesce(func.sum(StockMovement.total_qty), 0),
            func.coalesce(func.sum(StockMovement.total_amount), 0),
            func.coalesce(func.sum(StockMovement.paid_amount), 0),
            func.coalesce(func.sum(StockMovement.debt_amount), 0),
        )
        .where(and_(*pay_filters))
        .group_by(StockMovement.payment_type)
    )
    pay_merged: dict[str, WarehouseStatsBucket] = {}
    for row in (await db.execute(pay_q)).all():
        key = str(row[0] or "cash")
        bucket = pay_merged.get(key)
        if bucket is None:
            pay_merged[key] = WarehouseStatsBucket(
                key=key,
                label=_PAYMENT_LABELS.get(key, key),
                count=int(row[1] or 0),
                qty=_dec(row[2]),
                total_amount=_dec(row[3]),
                paid_amount=_dec(row[4]),
                debt_amount=_dec(row[5]),
            )
        else:
            bucket.count += int(row[1] or 0)
            bucket.qty += _dec(row[2])
            bucket.total_amount += _dec(row[3])
            bucket.paid_amount += _dec(row[4])
            bucket.debt_amount += _dec(row[5])
    by_payment_type = sorted(
        pay_merged.values(), key=lambda b: b.total_amount, reverse=True
    )

    # Top items out
    top_filters = list(mov_filters) + [
        StockMovement.movement_type.in_(["out_order", "out_direct_sale"])
    ]
    top_q = (
        select(
            WarehouseItem.id,
            WarehouseItem.name,
            WarehouseItem.unit,
            WarehouseItem.category,
            func.coalesce(func.sum(StockMovement.total_qty), 0),
            func.coalesce(func.sum(StockMovement.total_amount), 0),
            WarehouseItem.stock_qty,
            WarehouseItem.min_stock_alert,
        )
        .join(WarehouseItem, WarehouseItem.id == StockMovement.item_id)
        .where(and_(*top_filters))
        .group_by(
            WarehouseItem.id,
            WarehouseItem.name,
            WarehouseItem.unit,
            WarehouseItem.category,
            WarehouseItem.stock_qty,
            WarehouseItem.min_stock_alert,
        )
        .order_by(func.sum(StockMovement.total_amount).desc())
        .limit(15)
    )
    top_items_out = [
        WarehouseStatsItemRow(
            item_id=int(row[0]),
            name=str(row[1]),
            unit=str(row[2]),
            category=str(row[3]),
            qty_out=_dec(row[4]),
            amount_out=_dec(row[5]),
            stock_qty=_dec(row[6]),
            min_stock_alert=_dec(row[7]),
            is_low=_dec(row[6]) <= _dec(row[7]),
        )
        for row in (await db.execute(top_q)).all()
    ]

    low_q = (
        select(WarehouseItem)
        .where(
            WarehouseItem.is_active.is_(True),
            WarehouseItem.stock_qty <= WarehouseItem.min_stock_alert,
        )
        .order_by(WarehouseItem.stock_qty.asc())
        .limit(30)
    )
    low_stock_items = [
        WarehouseStatsItemRow(
            item_id=item.id,
            name=item.name,
            unit=item.unit,
            category=item.category,
            stock_qty=item.stock_qty,
            min_stock_alert=item.min_stock_alert,
            is_low=True,
        )
        for item in (await db.execute(low_q)).scalars().all()
    ]

    debt_q = (
        select(Debt, Client.full_name, Client.phone, Order.order_number)
        .outerjoin(Client, Client.id == Debt.client_id)
        .outerjoin(Order, Order.id == Debt.order_id)
        .where(Debt.is_paid_off.is_(False))
        .order_by(Debt.remaining_amount.desc())
        .limit(40)
    )
    open_debts = [
        WarehouseStatsDebtRow(
            id=debt.id,
            client_id=debt.client_id,
            client_name=client_name,
            client_phone=client_phone,
            order_number=order_number,
            original_amount=debt.original_amount,
            remaining_amount=debt.remaining_amount,
            notes=debt.notes,
            created_at=debt.created_at,
        )
        for debt, client_name, client_phone, order_number in (await db.execute(debt_q)).all()
    ]

    return WarehouseStatsOut(
        period=period_key,
        date_from=date_from,
        date_to=date_to,
        overview=overview,
        by_movement_type=by_movement_type,
        by_payment_type=by_payment_type,
        top_items_out=top_items_out,
        low_stock_items=low_stock_items,
        open_debts=open_debts,
    )


@router.get("/movements", response_model=list[StockMovementOut])
async def list_movements(
    db: DbSession,
    user: CurrentUser,
    skip: int = 0,
    limit: int = 100,
    movement_type: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
) -> list[StockMovement]:
    q = select(StockMovement)
    if movement_type:
        q = q.where(StockMovement.movement_type == movement_type)
    if date_from:
        try:
            start = datetime.fromisoformat(date_from)
            if start.tzinfo is None:
                start = start.replace(tzinfo=UTC)
            q = q.where(StockMovement.created_at >= start)
        except ValueError:
            q = q.where(func.date(StockMovement.created_at) >= date_from)
    if date_to:
        try:
            end = datetime.fromisoformat(date_to)
            if end.tzinfo is None:
                end = end.replace(tzinfo=UTC)
            q = q.where(StockMovement.created_at <= end)
        except ValueError:
            q = q.where(func.date(StockMovement.created_at) <= date_to)
    result = await db.execute(
        q.order_by(StockMovement.created_at.desc()).offset(skip).limit(limit)
    )
    return list(result.scalars().all())


@router.post(
    "/movements/out-order",
    response_model=OrderStockOutResult,
    dependencies=[Depends(require_any_role(WAREHOUSE_WRITE))],
)
async def create_order_stock_out(
    body: OrderStockOutCreate, db: DbSession, user: CurrentUser
) -> OrderStockOutResult:
    payment_type = (body.payment_type or "cash").strip().lower()
    if payment_type not in ("cash", "transfer", "nasiya"):
        raise HTTPException(
            status_code=400,
            detail="payment_type: cash | transfer | nasiya",
        )

    if body.client_request_id:
        dup = await db.execute(
            select(StockMovement).where(
                StockMovement.client_request_id == body.client_request_id
            )
        )
        existing = list(dup.scalars().all())
        if existing:
            total = sum((m.total_amount for m in existing), Decimal("0"))
            paid = sum((m.paid_amount for m in existing), Decimal("0"))
            return OrderStockOutResult(
                receipt_number=existing[0].receipt_number,
                order_id=body.order_id,
                total_amount=total,
                paid_amount=paid,
                debt_amount=max(total - paid, Decimal("0")),
                payment_type=existing[0].payment_type or payment_type,
                movements=[StockMovementOut.model_validate(m) for m in existing],
            )

    order = await db.get(Order, body.order_id)
    if order is None:
        raise HTTPException(status_code=404, detail="Buyurtma topilmadi")

    computed_lines: list[tuple] = []
    computed_total = Decimal("0")
    for line in body.lines:
        qty = Decimal(line.qty)
        if qty <= 0:
            raise HTTPException(status_code=400, detail="Miqdor 0 dan katta bo'lishi kerak")
        unit_price = Decimal(line.unit_price or 0)
        line_total = (
            Decimal(line.line_total)
            if line.line_total is not None
            else (qty * unit_price).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        )
        if line_total < 0:
            raise HTTPException(status_code=400, detail="Qator summasi manfiy bo'lmasin")
        computed_lines.append((line.item_id, qty, unit_price, line_total))
        computed_total += line_total

    override_total = body.total_amount
    if override_total is not None:
        override_total = Decimal(override_total).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
        if override_total < 0:
            raise HTTPException(status_code=400, detail="Umumiy summa manfiy bo'lmasin")

    # Agar umumiy summa qo'lda berilsa — qatorlarga proporsional taqsimlash
    final_lines: list[tuple] = []
    if override_total is not None and computed_total > 0 and override_total != computed_total:
        allocated = Decimal("0")
        for i, (item_id, qty, unit_price, line_total) in enumerate(computed_lines):
            if i == len(computed_lines) - 1:
                adj = override_total - allocated
            else:
                share = (line_total / computed_total * override_total).quantize(
                    Decimal("0.01"), rounding=ROUND_HALF_UP
                )
                adj = share
                allocated += adj
            final_lines.append((item_id, qty, unit_price, adj))
        grand_total = override_total
    elif override_total is not None and computed_total == 0:
        # Barcha narx 0 — oxirgi qatorga umumiy summani yozamiz
        final_lines = []
        for i, (item_id, qty, unit_price, _line_total) in enumerate(computed_lines):
            adj = override_total if i == len(computed_lines) - 1 else Decimal("0")
            final_lines.append((item_id, qty, unit_price, adj))
        grand_total = override_total
    else:
        final_lines = computed_lines
        grand_total = computed_total

    if payment_type == "nasiya":
        paid_amount = Decimal("0")
    else:
        paid_amount = (
            Decimal(body.paid_amount).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            if body.paid_amount is not None
            else grand_total
        )
    if paid_amount < 0:
        raise HTTPException(status_code=400, detail="To'lov summasi manfiy bo'lmasin")
    if paid_amount > grand_total + Decimal("0.01"):
        raise HTTPException(
            status_code=400, detail="To'lov umumiy summadan katta bo'lmasin"
        )
    debt_amount = max(grand_total - paid_amount, Decimal("0"))

    receipt = generate_receipt_number()
    movements: list[StockMovement] = []
    line_count = len(final_lines)
    paid_allocated = Decimal("0")
    debt_allocated = Decimal("0")
    note_bits = [f"Buyurtma chiqimi · {payment_type}"]
    if body.notes and body.notes.strip():
        note_bits.append(body.notes.strip())
    movement_notes = " · ".join(note_bits)

    with db.no_autoflush:
        for idx, (item_id, qty, unit_price, line_total) in enumerate(final_lines):
            result = await db.execute(
                select(WarehouseItem)
                .where(WarehouseItem.id == item_id)
                .with_for_update()
            )
            item = result.scalar_one_or_none()
            if item is None or not item.is_active:
                raise HTTPException(
                    status_code=404, detail=f"Mahsulot topilmadi: {item_id}"
                )
            if item.stock_qty < qty:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Yetarli zaxira yo'q: {item.name} "
                        f"(bor: {item.stock_qty} {item.unit})"
                    ),
                )
            item.stock_qty -= qty

            if grand_total > 0:
                if idx == line_count - 1:
                    line_paid = paid_amount - paid_allocated
                    line_debt = debt_amount - debt_allocated
                else:
                    line_paid = (line_total / grand_total * paid_amount).quantize(
                        Decimal("0.01"), rounding=ROUND_HALF_UP
                    )
                    line_debt = (line_total / grand_total * debt_amount).quantize(
                        Decimal("0.01"), rounding=ROUND_HALF_UP
                    )
                    paid_allocated += line_paid
                    debt_allocated += line_debt
            else:
                line_paid = Decimal("0")
                line_debt = Decimal("0")

            movement = StockMovement(
                movement_type="out_order",
                item_id=item_id,
                order_id=order.id,
                client_id=order.client_id,
                brigade_id=order.assigned_brigade_id,
                figure_or_cut_spec=None,
                dimensions_text=f"{qty} {item.unit}",
                input_qty=qty,
                waste_qty=Decimal("0"),
                total_qty=qty,
                unit_price=unit_price,
                total_amount=line_total,
                paid_amount=line_paid,
                debt_amount=line_debt,
                payment_type=payment_type,
                receipt_number=receipt,
                created_by_id=user.id,
                client_request_id=body.client_request_id if idx == 0 else None,
                notes=movement_notes,
            )
            db.add(movement)
            movements.append(movement)

    # Buyurtmani omborda kesish holatiga o'tkazish (agar hali erta bosqichda)
    if order.status in ("new_measurement", "advance_paid"):
        order.status = "cutting_in_warehouse"

    if debt_amount > 0 and order.client_id:
        debt_res = await db.execute(
            select(Debt)
            .where(
                Debt.order_id == order.id,
                Debt.is_paid_off.is_(False),
            )
            .with_for_update()
        )
        debt = debt_res.scalar_one_or_none()
        if debt:
            debt.original_amount = debt.original_amount + debt_amount
            debt.remaining_amount = debt.remaining_amount + debt_amount
            debt.notes = (
                f"{debt.notes or ''} · Ombor chiqim {receipt} nasiya".strip(" ·")
            )
        else:
            db.add(
                Debt(
                    client_id=order.client_id,
                    order_id=order.id,
                    original_amount=debt_amount,
                    remaining_amount=debt_amount,
                    notes=f"Ombor chiqim · {receipt} · {payment_type}",
                )
            )
        order.debt_amount = max(order.debt_amount + debt_amount, Decimal("0"))

    await write_audit(
        db,
        user_id=user.id,
        action="out_order",
        entity_type="stock_movement",
        entity_id=receipt,
    )
    await db.commit()
    for m in movements:
        await db.refresh(m)

    return OrderStockOutResult(
        receipt_number=receipt,
        order_id=order.id,
        total_amount=grand_total,
        paid_amount=paid_amount,
        debt_amount=debt_amount,
        payment_type=payment_type,
        movements=[StockMovementOut.model_validate(m) for m in movements],
    )


@router.post(
    "/movements/direct-sale",
    response_model=DirectSaleResult,
    dependencies=[Depends(require_any_role(WAREHOUSE_WRITE))],
)
async def create_direct_sale(
    body: DirectSaleCreate, db: DbSession, user: CurrentUser
) -> DirectSaleResult:
    payment_type = (body.payment_type or "cash").strip().lower()
    if payment_type not in ("cash", "transfer", "nasiya"):
        raise HTTPException(
            status_code=400,
            detail="payment_type: cash | transfer | nasiya",
        )

    if body.client_request_id:
        dup = await db.execute(
            select(StockMovement).where(
                StockMovement.client_request_id == body.client_request_id
            )
        )
        existing = list(dup.scalars().all())
        if existing:
            total = sum((m.total_amount for m in existing), Decimal("0"))
            paid = sum((m.paid_amount for m in existing), Decimal("0"))
            return DirectSaleResult(
                receipt_number=existing[0].receipt_number,
                total_amount=total,
                paid_amount=paid,
                debt_amount=max(total - paid, Decimal("0")),
                customer_name=body.customer_name,
                customer_phone=body.customer_phone,
                payment_type=existing[0].payment_type or payment_type,
                movements=[StockMovementOut.model_validate(m) for m in existing],
            )

    computed_lines: list[tuple] = []
    computed_total = Decimal("0")
    for line in body.lines:
        qty = Decimal(line.qty)
        if qty <= 0:
            raise HTTPException(status_code=400, detail="Miqdor 0 dan katta bo'lishi kerak")
        unit_price = Decimal(line.unit_price or 0)
        line_total = (
            Decimal(line.line_total)
            if line.line_total is not None
            else (qty * unit_price).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        )
        if line_total < 0:
            raise HTTPException(status_code=400, detail="Qator summasi manfiy bo'lmasin")
        computed_lines.append((line.item_id, qty, unit_price, line_total))
        computed_total += line_total

    override_total = body.total_amount
    if override_total is not None:
        override_total = Decimal(override_total).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
        if override_total < 0:
            raise HTTPException(status_code=400, detail="Umumiy summa manfiy bo'lmasin")

    final_lines: list[tuple] = []
    if override_total is not None and computed_total > 0 and override_total != computed_total:
        allocated = Decimal("0")
        for i, (item_id, qty, unit_price, line_total) in enumerate(computed_lines):
            if i == len(computed_lines) - 1:
                adj = override_total - allocated
            else:
                share = (line_total / computed_total * override_total).quantize(
                    Decimal("0.01"), rounding=ROUND_HALF_UP
                )
                adj = share
                allocated += adj
            final_lines.append((item_id, qty, unit_price, adj))
        grand_total = override_total
    elif override_total is not None and computed_total == 0:
        final_lines = []
        for i, (item_id, qty, unit_price, _line_total) in enumerate(computed_lines):
            adj = override_total if i == len(computed_lines) - 1 else Decimal("0")
            final_lines.append((item_id, qty, unit_price, adj))
        grand_total = override_total
    else:
        final_lines = computed_lines
        grand_total = computed_total

    customer_name = (body.customer_name or "").strip() or None
    customer_phone = (body.customer_phone or "").strip() or None

    if payment_type == "nasiya":
        if not customer_name or not customer_phone:
            raise HTTPException(
                status_code=400,
                detail="Nasiya uchun mijoz ismi va telefoni majburiy",
            )
        paid_amount = Decimal("0")
    else:
        paid_amount = (
            Decimal(body.paid_amount).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            if body.paid_amount is not None
            else grand_total
        )
    if paid_amount < 0:
        raise HTTPException(status_code=400, detail="To'lov summasi manfiy bo'lmasin")
    if paid_amount > grand_total + Decimal("0.01"):
        raise HTTPException(
            status_code=400, detail="To'lov umumiy summadan katta bo'lmasin"
        )
    debt_amount = max(grand_total - paid_amount, Decimal("0"))

    extra_notes = (body.notes or "").strip() or None
    note_parts = ["POS sotuv", payment_type]
    if customer_name:
        note_parts.append(customer_name)
    if customer_phone:
        note_parts.append(customer_phone)
    if extra_notes:
        note_parts.append(extra_notes)
    movement_notes = " · ".join(note_parts)

    client_id: int | None = None
    if customer_name:
        client: Client | None = None
        if customer_phone:
            found = await db.execute(
                select(Client).where(Client.phone == customer_phone).limit(1)
            )
            client = found.scalar_one_or_none()
        if client is None:
            client = Client(
                full_name=customer_name,
                phone=customer_phone,
                source="pos",
                notes="POS sotuv orqali",
            )
            db.add(client)
            await db.flush()
        client_id = client.id

    receipt = generate_receipt_number()
    movements: list[StockMovement] = []
    line_count = len(final_lines)
    paid_allocated = Decimal("0")
    debt_allocated = Decimal("0")

    with db.no_autoflush:
        for idx, (item_id, qty, unit_price, line_total) in enumerate(final_lines):
            result = await db.execute(
                select(WarehouseItem)
                .where(WarehouseItem.id == item_id)
                .with_for_update()
            )
            item = result.scalar_one_or_none()
            if item is None or not item.is_active:
                raise HTTPException(
                    status_code=404, detail=f"Mahsulot topilmadi: {item_id}"
                )
            if item.stock_qty < qty:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Yetarli zaxira yo'q: {item.name} "
                        f"(bor: {item.stock_qty} {item.unit})"
                    ),
                )
            item.stock_qty -= qty

            if grand_total > 0:
                if idx == line_count - 1:
                    line_paid = paid_amount - paid_allocated
                    line_debt = debt_amount - debt_allocated
                else:
                    line_paid = (line_total / grand_total * paid_amount).quantize(
                        Decimal("0.01"), rounding=ROUND_HALF_UP
                    )
                    line_debt = (line_total / grand_total * debt_amount).quantize(
                        Decimal("0.01"), rounding=ROUND_HALF_UP
                    )
                    paid_allocated += line_paid
                    debt_allocated += line_debt
            else:
                line_paid = Decimal("0")
                line_debt = Decimal("0")

            movement = StockMovement(
                movement_type="out_direct_sale",
                item_id=item_id,
                order_id=None,
                client_id=client_id,
                brigade_id=None,
                figure_or_cut_spec=customer_name,
                dimensions_text=f"{qty} {item.unit}",
                input_qty=qty,
                waste_qty=Decimal("0"),
                total_qty=qty,
                unit_price=unit_price,
                total_amount=line_total,
                paid_amount=line_paid,
                debt_amount=line_debt,
                payment_type=payment_type,
                receipt_number=receipt,
                created_by_id=user.id,
                client_request_id=body.client_request_id if idx == 0 else None,
                notes=movement_notes,
            )
            db.add(movement)
            movements.append(movement)

    if payment_type == "nasiya" and client_id and debt_amount > 0:
        db.add(
            Debt(
                client_id=client_id,
                order_id=None,
                original_amount=debt_amount,
                remaining_amount=debt_amount,
                notes=f"POS nasiya · {receipt}",
            )
        )

    await write_audit(
        db,
        user_id=user.id,
        action="out_direct_sale",
        entity_type="stock_movement",
        entity_id=receipt,
    )
    await db.commit()
    for m in movements:
        await db.refresh(m)

    # Eskiz SMS: Sotuv cheki (POS - Template 103518)
    if customer_phone:
        cfg = await _settings_map(db)
        first_item = await db.get(WarehouseItem, movements[0].item_id) if movements else None
        prod_name = first_item.name if first_item else "Mahsulot"
        qty_txt = (
            f"{movements[0].total_qty} {first_item.unit}"
            if len(movements) == 1 and first_item
            else f"{len(movements)} turdagi mahsulot"
        )
        sms_text = msg_pos_receipt(
            client_name=customer_name or "Mijoz",
            receipt_number=receipt,
            product=prod_name,
            qty_text=qty_txt,
            total_amount=grand_total,
            payment_type=payment_type,
            paid_amount=paid_amount,
            company_name=cfg.get("company_name", "Tunika Group"),
        )
        asyncio.create_task(send_sms(customer_phone, sms_text))

    return DirectSaleResult(
        receipt_number=receipt,
        total_amount=grand_total,
        paid_amount=paid_amount,
        debt_amount=debt_amount,
        customer_name=customer_name,
        customer_phone=customer_phone,
        payment_type=payment_type,
        movements=[StockMovementOut.model_validate(m) for m in movements],
    )


@router.post("/movements", response_model=StockMovementOut, dependencies=[Depends(require_any_role(WAREHOUSE_WRITE))])
async def create_movement(
    body: StockMovementCreate, db: DbSession, user: CurrentUser
) -> StockMovement:
    if body.client_request_id:
        dup = await db.execute(
            select(StockMovement).where(StockMovement.client_request_id == body.client_request_id)
        )
        if dup.scalar_one_or_none():
            raise HTTPException(status_code=409, detail="Duplicate client_request_id")

    total_qty = body.total_qty
    if total_qty is None:
        total_qty = body.input_qty + body.waste_qty

    result = await db.execute(
        select(WarehouseItem).where(WarehouseItem.id == body.item_id).with_for_update()
    )
    item = result.scalar_one_or_none()
    if item is None:
        raise HTTPException(status_code=404, detail="Item not found")

    if body.movement_type == "in_factory":
        item.stock_qty += total_qty
    elif body.movement_type in ("out_order", "out_direct_sale"):
        if item.stock_qty < total_qty:
            raise HTTPException(status_code=400, detail="Insufficient stock")
        item.stock_qty -= total_qty
    elif body.movement_type == "adjustment":
        item.stock_qty += total_qty

    receipt = generate_receipt_number()
    movement = StockMovement(
        **body.model_dump(exclude={"total_qty"}),
        total_qty=total_qty,
        receipt_number=receipt,
        created_by_id=user.id,
    )
    db.add(movement)

    await write_audit(db, user_id=user.id, action="movement", entity_type="stock_movement", entity_id=receipt)
    await db.commit()
    await db.refresh(movement)
    return movement


@router.post("/deduct", response_model=StockMovementOut, dependencies=[Depends(require_any_role(WAREHOUSE_WRITE))])
async def deduct_stock(body: StockDeductRequest, db: DbSession, user: CurrentUser) -> StockMovement:
    calc = calculate_area(
        AreaCalculationInput(
            length_m=body.length_m,
            width_m=body.width_m,
            raw_area_m2=body.raw_area_m2,
            waste_percent=body.waste_percent,
            fold_allowance_m2=body.fold_allowance_m2,
        )
    )
    if body.client_request_id:
        dup = await db.execute(
            select(StockMovement).where(StockMovement.client_request_id == body.client_request_id)
        )
        existing = dup.scalar_one_or_none()
        if existing:
            return existing

    result = await db.execute(
        select(WarehouseItem).where(WarehouseItem.id == body.item_id).with_for_update()
    )
    item = result.scalar_one_or_none()
    if item is None:
        raise HTTPException(status_code=404, detail="Item not found")
    total = calc.total_deduct_m2
    if item.stock_qty < total:
        raise HTTPException(status_code=400, detail="Insufficient stock")

    item.stock_qty -= total
    unit_price = body.unit_price if body.unit_price is not None else item.sell_price
    total_amount = (unit_price * total).quantize(Decimal("0.01"))
    debt_amount = total_amount - body.paid_amount
    receipt = generate_receipt_number()

    movement = StockMovement(
        movement_type=body.movement_type,
        item_id=body.item_id,
        order_id=body.order_id,
        client_id=body.client_id,
        brigade_id=body.brigade_id,
        figure_or_cut_spec=body.figure_or_cut_spec,
        dimensions_text=body.dimensions_text,
        input_qty=calc.raw_area_m2,
        waste_qty=calc.waste_area_m2,
        total_qty=total,
        unit_price=unit_price,
        total_amount=total_amount,
        paid_amount=body.paid_amount,
        debt_amount=debt_amount,
        payment_type=body.payment_type,
        receipt_number=receipt,
        created_by_id=user.id,
        client_request_id=body.client_request_id,
        notes=body.notes,
    )
    db.add(movement)
    await write_audit(db, user_id=user.id, action="deduct", entity_type="stock_movement", entity_id=receipt)
    await db.commit()
    await db.refresh(movement)
    return movement