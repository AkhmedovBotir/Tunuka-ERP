from datetime import datetime, timedelta, timezone

UTC = timezone.utc
from decimal import Decimal, ROUND_HALF_UP

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import and_, case, func, select, text
from sqlalchemy.orm import selectinload

import asyncio
from app.api.v1.settings import _settings_map
from app.core.audit import write_audit
from app.core.dependencies import CurrentUser, DbSession, require_any_role
from app.core.permissions import Role, WAREHOUSE_WRITE
from app.models.brigade import Brigade
from app.models.client import Client
from app.models.order import Order
from app.models.payment import Debt, Payment
from app.models.warehouse import (
    OrderMaterialRequest,
    OrderMaterialRequestLine,
    StockMovement,
    Supplier,
    SupplierDebt,
    WarehouseItem,
)
from app.api.v1.categories import ensure_category_exists
from app.services.eskiz_sms import msg_pos_receipt, send_sms
from app.schemas.warehouse import (
    ALLOWED_UNITS,
    CalculateAreaRequest,
    CalculateAreaResponse,
    DirectSaleCreate,
    DirectSaleResult,
    MaterialRequestCreate,
    MaterialRequestLineOut,
    MaterialRequestOut,
    MaterialRequestReturn,
    MaterialRequestUpdate,
    OrderStockOutCreate,
    OrderStockOutResult,
    StockDeductRequest,
    StockMovementCreate,
    StockMovementOut,
    StockMovementUpdate,
    SupplierCreate,
    SupplierDebtOut,
    SupplierDebtPaymentOut,
    SupplierDebtRepay,
    SupplierOut,
    SupplierUpdate,
    WarehouseItemCreate,
    WarehouseItemOut,
    WarehouseItemUpdate,
    WarehouseStatsBalance,
    WarehouseStatsBucket,
    WarehouseStatsDebtRow,
    WarehouseStatsItemRow,
    WarehouseStatsOut,
    WarehouseStatsOverview,
)
from app.models.finance import FinanceTransaction
from app.services.finance_summary import compute_balance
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
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS suppliers (
                id BIGSERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                phone VARCHAR(32),
                created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
            )
            """
        )
    )
    await conn.execute(
        text("CREATE INDEX IF NOT EXISTS ix_suppliers_name ON suppliers (name)")
    )
    await conn.execute(
        text("CREATE INDEX IF NOT EXISTS ix_suppliers_phone ON suppliers (phone)")
    )
    await conn.execute(
        text(
            "ALTER TABLE stock_movements "
            "ADD COLUMN IF NOT EXISTS supplier_id BIGINT "
            "REFERENCES suppliers(id) ON DELETE SET NULL"
        )
    )
    await conn.execute(
        text(
            "CREATE INDEX IF NOT EXISTS ix_stock_movements_supplier_id "
            "ON stock_movements (supplier_id)"
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS order_material_requests (
                id BIGSERIAL PRIMARY KEY,
                order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
                status VARCHAR(16) NOT NULL DEFAULT 'pending',
                notes TEXT,
                created_by_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
                confirmed_by_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
                confirmed_at TIMESTAMPTZ,
                receipt_number VARCHAR(64),
                created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            )
            """
        )
    )
    await conn.execute(
        text(
            "CREATE INDEX IF NOT EXISTS ix_order_material_requests_order_id "
            "ON order_material_requests (order_id)"
        )
    )
    await conn.execute(
        text(
            "CREATE INDEX IF NOT EXISTS ix_order_material_requests_status "
            "ON order_material_requests (status)"
        )
    )
    await conn.execute(
        text(
            "CREATE INDEX IF NOT EXISTS ix_order_material_requests_created_at "
            "ON order_material_requests (created_at)"
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS order_material_request_lines (
                id BIGSERIAL PRIMARY KEY,
                request_id BIGINT NOT NULL
                    REFERENCES order_material_requests(id) ON DELETE CASCADE,
                item_id BIGINT NOT NULL
                    REFERENCES warehouse_items(id) ON DELETE RESTRICT,
                qty NUMERIC(18, 4) NOT NULL,
                unit_price NUMERIC(18, 2) NOT NULL DEFAULT 0
            )
            """
        )
    )
    await conn.execute(
        text(
            "CREATE INDEX IF NOT EXISTS ix_order_material_request_lines_request_id "
            "ON order_material_request_lines (request_id)"
        )
    )
    await conn.execute(
        text(
            "CREATE INDEX IF NOT EXISTS ix_order_material_request_lines_item_id "
            "ON order_material_request_lines (item_id)"
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS supplier_debts (
                id BIGSERIAL PRIMARY KEY,
                supplier_id BIGINT NOT NULL
                    REFERENCES suppliers(id) ON DELETE CASCADE,
                stock_movement_id BIGINT
                    REFERENCES stock_movements(id) ON DELETE SET NULL,
                original_amount NUMERIC(18, 2) NOT NULL,
                remaining_amount NUMERIC(18, 2) NOT NULL,
                is_paid_off BOOLEAN NOT NULL DEFAULT FALSE,
                last_payment_at TIMESTAMPTZ,
                notes TEXT,
                created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            )
            """
        )
    )
    await conn.execute(
        text(
            "CREATE INDEX IF NOT EXISTS ix_supplier_debts_supplier_id "
            "ON supplier_debts (supplier_id)"
        )
    )
    await conn.execute(
        text(
            "CREATE INDEX IF NOT EXISTS ix_supplier_debts_is_paid_off "
            "ON supplier_debts (is_paid_off)"
        )
    )
    await conn.execute(
        text(
            "ALTER TABLE payments "
            "ADD COLUMN IF NOT EXISTS supplier_id BIGINT "
            "REFERENCES suppliers(id) ON DELETE SET NULL"
        )
    )
    await conn.execute(
        text(
            "ALTER TABLE payments "
            "ADD COLUMN IF NOT EXISTS supplier_debt_id BIGINT "
            "REFERENCES supplier_debts(id) ON DELETE SET NULL"
        )
    )
    await conn.execute(
        text(
            "CREATE INDEX IF NOT EXISTS ix_payments_supplier_id "
            "ON payments (supplier_id)"
        )
    )
    await conn.execute(
        text(
            "CREATE INDEX IF NOT EXISTS ix_payments_supplier_debt_id "
            "ON payments (supplier_debt_id)"
        )
    )


def _dec(value) -> Decimal:
    return Decimal(str(value or 0))


def _fmt_qty(value) -> str:
    """1.0000 → '1', 1.5000 → '1.5' (xabarlarda ortiqcha nol yo‘q)."""
    d = _dec(value).normalize()
    text = format(d, "f")
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return text or "0"


async def _returned_qty_by_item(
    db: DbSession, request_id: int, order_id: int
) -> dict[int, Decimal]:
    marker = f"MR#{request_id}"
    rows = (
        await db.execute(
            select(
                StockMovement.item_id,
                func.coalesce(func.sum(StockMovement.total_qty), 0),
            )
            .where(
                StockMovement.movement_type == "in_order_return",
                StockMovement.order_id == order_id,
                StockMovement.notes.contains(marker),
            )
            .group_by(StockMovement.item_id)
        )
    ).all()
    return {int(r[0]): _dec(r[1]) for r in rows if r[0] is not None}


async def _material_request_out(
    db: DbSession, req: OrderMaterialRequest
) -> MaterialRequestOut:
    order = await db.get(Order, req.order_id)
    client_name = None
    client_phone = None
    assigned_brigade_id = None
    brigade_name = None
    scheduled_start_date = None
    target_completion_date = None
    order_total_amount = None
    if order:
        order_total_amount = order.total_amount
        scheduled_start_date = order.scheduled_start_date
        target_completion_date = order.target_completion_date
        assigned_brigade_id = order.assigned_brigade_id
        if order.client_id:
            client = await db.get(Client, order.client_id)
            if client:
                client_name = client.full_name
                client_phone = client.phone
        if order.assigned_brigade_id:
            brigade = await db.get(Brigade, order.assigned_brigade_id)
            brigade_name = brigade.name if brigade else None
        elif (order.external_brigade_name or "").strip() or (
            order.external_brigade_leader or ""
        ).strip():
            brigade_name = (
                (order.external_brigade_name or "").strip()
                or (order.external_brigade_leader or "").strip()
                or "Tashqi"
            )

    returned_map = await _returned_qty_by_item(db, req.id, req.order_id)
    lines_out: list[MaterialRequestLineOut] = []
    total = Decimal("0")
    returned_amount = Decimal("0")
    for line in req.lines:
        item = await db.get(WarehouseItem, line.item_id)
        qty = _dec(line.qty)
        unit_price = _dec(line.unit_price)
        line_total = (qty * unit_price).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
        total += line_total
        returned_qty = returned_map.get(line.item_id, Decimal("0"))
        returnable = max(qty - returned_qty, Decimal("0"))
        returned_amount += (returned_qty * unit_price).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
        lines_out.append(
            MaterialRequestLineOut(
                id=line.id,
                item_id=line.item_id,
                item_name=item.name if item else None,
                item_unit=item.unit if item else None,
                qty=line.qty,
                unit_price=line.unit_price,
                line_total=line_total,
                returned_qty=returned_qty,
                returnable_qty=returnable,
            )
        )

    return MaterialRequestOut(
        id=req.id,
        order_id=req.order_id,
        order_number=order.order_number if order else None,
        client_name=client_name,
        client_phone=client_phone,
        assigned_brigade_id=assigned_brigade_id,
        brigade_name=brigade_name,
        scheduled_start_date=scheduled_start_date,
        target_completion_date=target_completion_date,
        status=req.status,
        notes=req.notes,
        receipt_number=req.receipt_number,
        created_at=req.created_at,
        confirmed_at=req.confirmed_at,
        lines=lines_out,
        total_amount=total,
        returned_amount=returned_amount,
        order_total_amount=order_total_amount,
    )


@router.post(
    "/material-requests",
    response_model=MaterialRequestOut,
    dependencies=[Depends(require_any_role(WAREHOUSE_WRITE))],
)
async def create_material_request(
    body: MaterialRequestCreate, db: DbSession, user: CurrentUser
) -> MaterialRequestOut:
    order = await db.get(Order, body.order_id)
    if order is None:
        raise HTTPException(status_code=404, detail="Buyurtma topilmadi")

    pending = await db.execute(
        select(OrderMaterialRequest).where(
            OrderMaterialRequest.order_id == body.order_id,
            OrderMaterialRequest.status == "pending",
        )
    )
    if pending.scalar_one_or_none():
        raise HTTPException(
            status_code=400,
            detail="Bu buyurtmada allaqachon tasdiq kutayotgan so‘rov bor",
        )

    req = OrderMaterialRequest(
        order_id=order.id,
        status="pending",
        notes=(body.notes or "").strip() or None,
        created_by_id=user.id,
    )
    db.add(req)
    await db.flush()

    for line in body.lines:
        qty = _dec(line.qty)
        if qty <= 0:
            raise HTTPException(status_code=400, detail="Miqdor 0 dan katta bo‘lishi kerak")
        item = await db.get(WarehouseItem, line.item_id)
        if item is None or not item.is_active:
            raise HTTPException(
                status_code=404, detail=f"Mahsulot topilmadi: {line.item_id}"
            )
        unit_price = (
            _dec(line.unit_price)
            if line.unit_price is not None
            else _dec(item.sell_price)
        )
        db.add(
            OrderMaterialRequestLine(
                request_id=req.id,
                item_id=item.id,
                qty=qty,
                unit_price=unit_price,
            )
        )

    if order.status in ("new_measurement", "advance_paid"):
        order.status = "cutting_in_warehouse"

    await write_audit(
        db,
        user_id=user.id,
        action="create",
        entity_type="order_material_request",
        entity_id=str(req.id),
    )
    await db.commit()
    res = await db.execute(
        select(OrderMaterialRequest)
        .options(selectinload(OrderMaterialRequest.lines))
        .where(OrderMaterialRequest.id == req.id)
    )
    return await _material_request_out(db, res.scalar_one())


@router.patch(
    "/material-requests/{request_id}",
    response_model=MaterialRequestOut,
    dependencies=[Depends(require_any_role(WAREHOUSE_WRITE))],
)
async def update_material_request(
    request_id: int, body: MaterialRequestUpdate, db: DbSession, user: CurrentUser
) -> MaterialRequestOut:
    res = await db.execute(
        select(OrderMaterialRequest)
        .options(selectinload(OrderMaterialRequest.lines))
        .where(OrderMaterialRequest.id == request_id)
        .with_for_update()
    )
    req = res.scalar_one_or_none()
    if req is None:
        raise HTTPException(status_code=404, detail="So‘rov topilmadi")
    if req.status != "pending":
        raise HTTPException(
            status_code=400,
            detail="Faqat tasdiqlanmagan so‘rovni o‘zgartirish mumkin",
        )

    # Eski qatorlarni almashtirish
    for old in list(req.lines):
        await db.delete(old)
    await db.flush()

    for line in body.lines:
        qty = _dec(line.qty)
        if qty <= 0:
            raise HTTPException(status_code=400, detail="Miqdor 0 dan katta bo‘lishi kerak")
        item = await db.get(WarehouseItem, line.item_id)
        if item is None or not item.is_active:
            raise HTTPException(
                status_code=404, detail=f"Mahsulot topilmadi: {line.item_id}"
            )
        unit_price = (
            _dec(line.unit_price)
            if line.unit_price is not None
            else _dec(item.sell_price)
        )
        db.add(
            OrderMaterialRequestLine(
                request_id=req.id,
                item_id=item.id,
                qty=qty,
                unit_price=unit_price,
            )
        )

    if "notes" in body.model_dump(exclude_unset=True):
        req.notes = (body.notes or "").strip() or None

    await write_audit(
        db,
        user_id=user.id,
        action="update",
        entity_type="order_material_request",
        entity_id=str(req.id),
    )
    await db.commit()
    loaded = await db.execute(
        select(OrderMaterialRequest)
        .options(selectinload(OrderMaterialRequest.lines))
        .where(OrderMaterialRequest.id == req.id)
    )
    return await _material_request_out(db, loaded.scalar_one())


@router.get(
    "/material-requests",
    response_model=list[MaterialRequestOut],
    dependencies=[Depends(require_any_role(WAREHOUSE_WRITE))],
)
async def list_material_requests(
    db: DbSession,
    user: CurrentUser,
    status_filter: str | None = None,
    order_id: int | None = None,
    limit: int = 50,
) -> list[MaterialRequestOut]:
    q = (
        select(OrderMaterialRequest)
        .options(selectinload(OrderMaterialRequest.lines))
        .order_by(OrderMaterialRequest.created_at.desc())
    )
    if status_filter:
        q = q.where(OrderMaterialRequest.status == status_filter.strip().lower())
    if order_id is not None:
        q = q.where(OrderMaterialRequest.order_id == order_id)
    q = q.limit(min(max(limit, 1), 200))
    rows = list((await db.execute(q)).scalars().all())
    out: list[MaterialRequestOut] = []
    for req in rows:
        out.append(await _material_request_out(db, req))
    return out


@router.post(
    "/material-requests/{request_id}/confirm",
    response_model=MaterialRequestOut,
    dependencies=[Depends(require_any_role(WAREHOUSE_WRITE))],
)
async def confirm_material_request(
    request_id: int, db: DbSession, user: CurrentUser
) -> MaterialRequestOut:
    res = await db.execute(
        select(OrderMaterialRequest)
        .options(selectinload(OrderMaterialRequest.lines))
        .where(OrderMaterialRequest.id == request_id)
        .with_for_update()
    )
    req = res.scalar_one_or_none()
    if req is None:
        raise HTTPException(status_code=404, detail="So‘rov topilmadi")
    if req.status != "pending":
        raise HTTPException(status_code=400, detail="So‘rov allaqachon yopilgan")

    order = await db.get(Order, req.order_id)
    if order is None:
        raise HTTPException(status_code=404, detail="Buyurtma topilmadi")

    lines = list(req.lines)
    if not lines:
        raise HTTPException(status_code=400, detail="So‘rovda qator yo‘q")

    receipt = generate_receipt_number()
    with db.no_autoflush:
        for line in lines:
            qty = _dec(line.qty)
            item_res = await db.execute(
                select(WarehouseItem)
                .where(WarehouseItem.id == line.item_id)
                .with_for_update()
            )
            item = item_res.scalar_one_or_none()
            if item is None or not item.is_active:
                raise HTTPException(
                    status_code=404, detail=f"Mahsulot topilmadi: {line.item_id}"
                )
            if item.stock_qty < qty:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Yetarli zaxira yo‘q: {item.name} "
                        f"(kerak: {_fmt_qty(qty)} {item.unit}, "
                        f"bor: {_fmt_qty(item.stock_qty)} {item.unit})"
                    ),
                )
            item.stock_qty -= qty
            unit_price = _dec(line.unit_price)
            line_total = (qty * unit_price).quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            )
            db.add(
                StockMovement(
                    movement_type="out_order",
                    item_id=item.id,
                    order_id=order.id,
                    client_id=order.client_id,
                    brigade_id=order.assigned_brigade_id,
                    figure_or_cut_spec=None,
                    dimensions_text=f"{_fmt_qty(qty)} {item.unit}",
                    input_qty=qty,
                    waste_qty=Decimal("0"),
                    total_qty=qty,
                    unit_price=unit_price,
                    total_amount=line_total,
                    paid_amount=Decimal("0"),
                    debt_amount=Decimal("0"),
                    payment_type="cash",
                    receipt_number=receipt,
                    created_by_id=user.id,
                    notes=f"Material so‘rovi #{req.id} tasdiqlandi",
                )
            )

    req.status = "confirmed"
    req.confirmed_by_id = user.id
    req.confirmed_at = datetime.now(UTC)
    req.receipt_number = receipt
    if order.status in ("new_measurement", "advance_paid"):
        order.status = "cutting_in_warehouse"

    await write_audit(
        db,
        user_id=user.id,
        action="confirm",
        entity_type="order_material_request",
        entity_id=str(req.id),
    )
    await db.commit()
    loaded = await db.execute(
        select(OrderMaterialRequest)
        .options(selectinload(OrderMaterialRequest.lines))
        .where(OrderMaterialRequest.id == req.id)
    )
    return await _material_request_out(db, loaded.scalar_one())


@router.post(
    "/material-requests/{request_id}/cancel",
    response_model=MaterialRequestOut,
    dependencies=[Depends(require_any_role(WAREHOUSE_WRITE))],
)
async def cancel_material_request(
    request_id: int, db: DbSession, user: CurrentUser
) -> MaterialRequestOut:
    res = await db.execute(
        select(OrderMaterialRequest)
        .options(selectinload(OrderMaterialRequest.lines))
        .where(OrderMaterialRequest.id == request_id)
        .with_for_update()
    )
    req = res.scalar_one_or_none()
    if req is None:
        raise HTTPException(status_code=404, detail="So‘rov topilmadi")
    if req.status != "pending":
        raise HTTPException(status_code=400, detail="Faqat kutayotgan so‘rov bekor qilinadi")
    req.status = "cancelled"
    await write_audit(
        db,
        user_id=user.id,
        action="cancel",
        entity_type="order_material_request",
        entity_id=str(req.id),
    )
    await db.commit()
    loaded = await db.execute(
        select(OrderMaterialRequest)
        .options(selectinload(OrderMaterialRequest.lines))
        .where(OrderMaterialRequest.id == req.id)
    )
    return await _material_request_out(db, loaded.scalar_one())


@router.post(
    "/material-requests/{request_id}/return",
    response_model=MaterialRequestOut,
    dependencies=[Depends(require_any_role(WAREHOUSE_WRITE))],
)
async def return_material_request(
    request_id: int, body: MaterialRequestReturn, db: DbSession, user: CurrentUser
) -> MaterialRequestOut:
    """Tasdiqlangan materialni omborga qaytarish.

    Buyurtma summasi (`order.total_amount`) va qarz (`order.debt_amount`)
    o‘zgarmaydi — qaytgan material summasi `in_order_return` harakati orqali
    ombor harajatidan ayriladi va buyurtmadan ortib qoladigan summaga qo‘shiladi.
    """
    res = await db.execute(
        select(OrderMaterialRequest)
        .options(selectinload(OrderMaterialRequest.lines))
        .where(OrderMaterialRequest.id == request_id)
        .with_for_update()
    )
    req = res.scalar_one_or_none()
    if req is None:
        raise HTTPException(status_code=404, detail="So‘rov topilmadi")
    if req.status not in ("confirmed", "returned"):
        raise HTTPException(
            status_code=400,
            detail="Faqat tasdiqlangan so‘rovdan qaytarish mumkin",
        )

    order = await db.get(Order, req.order_id)
    if order is None:
        raise HTTPException(status_code=404, detail="Buyurtma topilmadi")

    line_by_item = {line.item_id: line for line in req.lines}
    returned_map = await _returned_qty_by_item(db, req.id, req.order_id)
    receipt = generate_receipt_number()
    marker = f"MR#{req.id}"
    returned_total = Decimal("0")

    with db.no_autoflush:
        for raw in body.lines:
            qty = _dec(raw.qty)
            if qty <= 0:
                raise HTTPException(
                    status_code=400, detail="Miqdor 0 dan katta bo‘lishi kerak"
                )
            src = line_by_item.get(raw.item_id)
            if src is None:
                raise HTTPException(
                    status_code=400,
                    detail=f"So‘rovda bunday mahsulot yo‘q: {raw.item_id}",
                )
            already = returned_map.get(raw.item_id, Decimal("0"))
            returnable = _dec(src.qty) - already
            if qty > returnable:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Qaytarish limiti oshdi (qolgan: {returnable})"
                    ),
                )

            item_res = await db.execute(
                select(WarehouseItem)
                .where(WarehouseItem.id == raw.item_id)
                .with_for_update()
            )
            item = item_res.scalar_one_or_none()
            if item is None or not item.is_active:
                raise HTTPException(
                    status_code=404, detail=f"Mahsulot topilmadi: {raw.item_id}"
                )

            unit_price = (
                _dec(raw.unit_price)
                if raw.unit_price is not None
                else _dec(src.unit_price)
            )
            line_total = (qty * unit_price).quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            )
            returned_total += line_total
            item.stock_qty += qty
            returned_map[raw.item_id] = already + qty

            note_bits = [f"{marker} qaytarish"]
            if (body.notes or "").strip():
                note_bits.append((body.notes or "").strip())
            db.add(
                StockMovement(
                    movement_type="in_order_return",
                    item_id=item.id,
                    order_id=order.id,
                    client_id=order.client_id,
                    brigade_id=order.assigned_brigade_id,
                    figure_or_cut_spec=marker,
                    dimensions_text=f"{qty} {item.unit}",
                    input_qty=qty,
                    waste_qty=Decimal("0"),
                    total_qty=qty,
                    unit_price=unit_price,
                    total_amount=line_total,
                    paid_amount=Decimal("0"),
                    debt_amount=Decimal("0"),
                    payment_type="cash",
                    receipt_number=receipt,
                    created_by_id=user.id,
                    notes=" · ".join(note_bits),
                )
            )

    # Barcha qatorlar to‘liq qaytarilgan bo‘lsa — holat
    fully = True
    for line in req.lines:
        ret = returned_map.get(line.item_id, Decimal("0"))
        if ret + Decimal("0.0001") < _dec(line.qty):
            fully = False
            break
    if fully:
        req.status = "returned"

    await write_audit(
        db,
        user_id=user.id,
        action="return",
        entity_type="order_material_request",
        entity_id=str(req.id),
        details={"returned_total": str(returned_total), "receipt": receipt},
    )
    await db.commit()
    loaded = await db.execute(
        select(OrderMaterialRequest)
        .options(selectinload(OrderMaterialRequest.lines))
        .where(OrderMaterialRequest.id == req.id)
    )
    return await _material_request_out(db, loaded.scalar_one())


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
        raise HTTPException(status_code=404, detail="Mahsulot topilmadi")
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
        raise HTTPException(status_code=404, detail="Mahsulot topilmadi")
    item.is_active = False
    await write_audit(db, user_id=user.id, action="delete", entity_type="warehouse_item", entity_id=str(item_id))
    await db.commit()
    return {"ok": True}


@router.get("/suppliers", response_model=list[SupplierOut])
async def list_suppliers(db: DbSession) -> list[Supplier]:
    result = await db.execute(select(Supplier).order_by(Supplier.name))
    return list(result.scalars().all())


@router.post(
    "/suppliers",
    response_model=SupplierOut,
    dependencies=[Depends(require_any_role(WAREHOUSE_WRITE))],
)
async def create_supplier(
    body: SupplierCreate, db: DbSession, user: CurrentUser
) -> Supplier:
    name = body.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Nom majburiy")
    phone = (body.phone or "").strip() or None
    supplier = Supplier(name=name, phone=phone)
    db.add(supplier)
    await db.flush()
    await write_audit(
        db,
        user_id=user.id,
        action="create",
        entity_type="supplier",
        entity_id=str(supplier.id),
    )
    await db.commit()
    await db.refresh(supplier)
    return supplier


@router.patch(
    "/suppliers/{supplier_id}",
    response_model=SupplierOut,
    dependencies=[Depends(require_any_role(WAREHOUSE_WRITE))],
)
async def update_supplier(
    supplier_id: int, body: SupplierUpdate, db: DbSession, user: CurrentUser
) -> Supplier:
    supplier = await db.get(Supplier, supplier_id)
    if supplier is None:
        raise HTTPException(status_code=404, detail="Yetkazib beruvchi topilmadi")
    data = body.model_dump(exclude_unset=True)
    if "name" in data and data["name"] is not None:
        name = str(data["name"]).strip()
        if not name:
            raise HTTPException(status_code=400, detail="Nom majburiy")
        data["name"] = name
    if "phone" in data and data["phone"] is not None:
        phone = str(data["phone"]).strip()
        data["phone"] = phone or None
    for k, v in data.items():
        setattr(supplier, k, v)
    await write_audit(
        db,
        user_id=user.id,
        action="update",
        entity_type="supplier",
        entity_id=str(supplier_id),
    )
    await db.commit()
    await db.refresh(supplier)
    return supplier


@router.delete(
    "/suppliers/{supplier_id}",
    dependencies=[Depends(require_any_role(WAREHOUSE_WRITE))],
)
async def delete_supplier(supplier_id: int, db: DbSession, user: CurrentUser):
    supplier = await db.get(Supplier, supplier_id)
    if supplier is None:
        raise HTTPException(status_code=404, detail="Yetkazib beruvchi topilmadi")
    await db.delete(supplier)
    await write_audit(
        db,
        user_id=user.id,
        action="delete",
        entity_type="supplier",
        entity_id=str(supplier_id),
    )
    await db.commit()
    return {"ok": True}


@router.get("/supplier-debts", response_model=list[SupplierDebtOut])
async def list_supplier_debts(
    db: DbSession,
    user: CurrentUser,
    unpaid_only: bool = True,
):
    if user.role == Role.BRIGADIER:
        raise HTTPException(status_code=403, detail="Bu amalni bajarish uchun ruxsat yo'q")
    q = (
        select(SupplierDebt, Supplier, StockMovement, WarehouseItem)
        .join(Supplier, Supplier.id == SupplierDebt.supplier_id)
        .outerjoin(StockMovement, StockMovement.id == SupplierDebt.stock_movement_id)
        .outerjoin(WarehouseItem, WarehouseItem.id == StockMovement.item_id)
    )
    if unpaid_only:
        q = q.where(SupplierDebt.is_paid_off.is_(False))
    result = await db.execute(
        q.order_by(SupplierDebt.remaining_amount.desc(), SupplierDebt.id.desc())
    )
    rows: list[SupplierDebtOut] = []
    for debt, supplier, movement, item in result.all():
        rows.append(
            SupplierDebtOut(
                id=debt.id,
                supplier_id=debt.supplier_id,
                supplier_name=supplier.name if supplier else None,
                supplier_phone=supplier.phone if supplier else None,
                stock_movement_id=debt.stock_movement_id,
                receipt_number=movement.receipt_number if movement else None,
                item_name=item.name if item else None,
                original_amount=debt.original_amount,
                remaining_amount=debt.remaining_amount,
                is_paid_off=debt.is_paid_off,
                notes=debt.notes,
                created_at=debt.created_at,
                last_payment_at=debt.last_payment_at,
            )
        )
    return rows


@router.get(
    "/supplier-debts/{debt_id}/payments",
    response_model=list[SupplierDebtPaymentOut],
)
async def list_supplier_debt_payments(
    debt_id: int, db: DbSession, user: CurrentUser
):
    if user.role == Role.BRIGADIER:
        raise HTTPException(status_code=403, detail="Bu amalni bajarish uchun ruxsat yo'q")
    debt = await db.get(SupplierDebt, debt_id)
    if debt is None:
        raise HTTPException(status_code=404, detail="Qarz topilmadi")
    result = await db.execute(
        select(Payment)
        .where(Payment.supplier_debt_id == debt_id)
        .order_by(Payment.created_at.desc(), Payment.id.desc())
    )
    return list(result.scalars().all())


@router.post(
    "/supplier-debts/{debt_id}/repay",
    response_model=SupplierDebtPaymentOut,
    dependencies=[Depends(require_any_role(WAREHOUSE_WRITE))],
)
async def repay_supplier_debt(
    debt_id: int, body: SupplierDebtRepay, db: DbSession, user: CurrentUser
):
    result = await db.execute(
        select(SupplierDebt).where(SupplierDebt.id == debt_id).with_for_update()
    )
    debt = result.scalar_one_or_none()
    if debt is None or debt.is_paid_off:
        raise HTTPException(status_code=404, detail="Qarz topilmadi yoki to‘langan")

    amount = _dec(body.amount).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    if amount <= 0:
        raise HTTPException(status_code=400, detail="Summa 0 dan katta bo‘lishi kerak")
    if amount > _dec(debt.remaining_amount) + Decimal("0.01"):
        raise HTTPException(
            status_code=400, detail="Summa qolgan qarzdan katta bo‘lmasin"
        )

    method = (body.payment_method or "cash").strip().lower()
    if method not in ("cash", "transfer"):
        raise HTTPException(status_code=400, detail="To‘lov: naqd yoki o‘tkazma")

    debt.remaining_amount = max(_dec(debt.remaining_amount) - amount, Decimal("0"))
    if debt.remaining_amount <= 0:
        debt.is_paid_off = True
        debt.remaining_amount = Decimal("0")
    debt.last_payment_at = datetime.now(UTC)

    # Linked kirim movement paid/debt sync
    if debt.stock_movement_id:
        mov_res = await db.execute(
            select(StockMovement)
            .where(StockMovement.id == debt.stock_movement_id)
            .with_for_update()
        )
        movement = mov_res.scalar_one_or_none()
        if movement is not None:
            movement.paid_amount = _dec(movement.paid_amount) + amount
            movement.debt_amount = max(
                _dec(movement.total_amount) - _dec(movement.paid_amount),
                Decimal("0"),
            )
            if movement.debt_amount <= 0:
                movement.payment_type = method

    payment = Payment(
        supplier_id=debt.supplier_id,
        supplier_debt_id=debt.id,
        stock_movement_id=debt.stock_movement_id,
        amount=amount,
        payment_method=method,
        payment_kind="supplier_debt_repayment",
        notes=body.notes,
        created_by_id=user.id,
    )
    db.add(payment)
    await write_audit(
        db,
        user_id=user.id,
        action="repay",
        entity_type="supplier_debt",
        entity_id=str(debt_id),
        details={"amount": str(amount), "method": method},
    )
    await db.commit()
    await db.refresh(payment)
    return payment


@router.post("/calculate-area", response_model=CalculateAreaResponse)
async def calculate_area_endpoint(body: CalculateAreaRequest) -> CalculateAreaResponse:
    try:
        result = calculate_area(body)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return CalculateAreaResponse.model_validate(result.model_dump())


def _parse_stats_day(raw: str | None, *, end_of_day: bool = False) -> datetime | None:
    if not raw:
        return None
    text = raw.strip()
    if not text:
        return None
    try:
        if len(text) <= 10:
            day = datetime.strptime(text[:10], "%Y-%m-%d").replace(tzinfo=UTC)
        else:
            day = datetime.fromisoformat(text.replace("Z", "+00:00"))
            if day.tzinfo is None:
                day = day.replace(tzinfo=UTC)
            else:
                day = day.astimezone(UTC)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Sana formati noto‘g‘ri (YYYY-MM-DD)") from exc
    if end_of_day:
        return day.replace(hour=23, minute=59, second=59, microsecond=999999)
    return day.replace(hour=0, minute=0, second=0, microsecond=0)


def _period_bounds(
    period: str,
    *,
    date_from: str | None = None,
    date_to: str | None = None,
) -> tuple[str, datetime | None, datetime | None]:
    custom_from = _parse_stats_day(date_from, end_of_day=False)
    custom_to = _parse_stats_day(date_to, end_of_day=True)
    if custom_from is not None or custom_to is not None:
        if custom_from is not None and custom_to is not None and custom_from > custom_to:
            raise HTTPException(
                status_code=400,
                detail="Boshlanish sanasi tugash sanasidan katta bo‘lmasligi kerak",
            )
        return "custom", custom_from, custom_to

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
    "in_order_return": "Buyurtmadan qaytarish",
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
    date_from: str | None = None,
    date_to: str | None = None,
) -> WarehouseStatsOut:
    if user.role == Role.BRIGADIER:
        raise HTTPException(status_code=403, detail="Bu amalni bajarish uchun ruxsat yo'q")

    period_key, bound_from, bound_to = _period_bounds(
        period, date_from=date_from, date_to=date_to
    )
    mov_filters = []
    if bound_from is not None:
        mov_filters.append(StockMovement.created_at >= bound_from)
    if bound_to is not None:
        mov_filters.append(StockMovement.created_at <= bound_to)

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
    if bound_from is not None:
        repay_filters.append(Payment.created_at >= bound_from)
    if bound_to is not None:
        repay_filters.append(Payment.created_at <= bound_to)
    repaid = (
        await db.execute(
            select(func.coalesce(func.sum(Payment.amount), 0)).where(and_(*repay_filters))
        )
    ).scalar_one()

    advance_filters = [Payment.payment_kind == "advance"]
    if bound_from is not None:
        advance_filters.append(Payment.created_at >= bound_from)
    if bound_to is not None:
        advance_filters.append(Payment.created_at <= bound_to)
    order_advance_total = (
        await db.execute(
            select(func.coalesce(func.sum(Payment.amount), 0)).where(
                and_(*advance_filters)
            )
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

    bal_in_filters = [FinanceTransaction.transaction_type == "balance_in"]
    bal_out_filters = [FinanceTransaction.transaction_type == "balance_out"]
    if bound_from is not None:
        bal_in_filters.append(FinanceTransaction.created_at >= bound_from)
        bal_out_filters.append(FinanceTransaction.created_at >= bound_from)
    if bound_to is not None:
        bal_in_filters.append(FinanceTransaction.created_at <= bound_to)
        bal_out_filters.append(FinanceTransaction.created_at <= bound_to)
    balance_in_total = (
        await db.execute(
            select(func.coalesce(func.sum(FinanceTransaction.amount), 0)).where(
                and_(*bal_in_filters)
            )
        )
    ).scalar_one()
    balance_out_total = (
        await db.execute(
            select(func.coalesce(func.sum(FinanceTransaction.amount), 0)).where(
                and_(*bal_out_filters)
            )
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
        order_advance_total=_dec(order_advance_total),
        open_debt_total=_dec(open_debt_row[0]),
        open_debt_count=int(open_debt_row[1] or 0),
        debt_repaid_period=_dec(repaid),
        low_stock_count=int(low_count or 0),
        active_items=int(active_count or 0),
        balance_in_total=_dec(balance_in_total),
        balance_out_total=_dec(balance_out_total),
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

    # By payment type — POS only (out_order.paid_amount=0, to‘lov Order/Payment da)
    pay_filters = list(mov_filters) + [
        StockMovement.movement_type == "out_direct_sale"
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

    stock_q = (
        select(WarehouseItem)
        .where(WarehouseItem.is_active.is_(True))
        .order_by(WarehouseItem.name.asc())
    )
    stock_items = [
        WarehouseStatsItemRow(
            item_id=item.id,
            name=item.name,
            unit=item.unit,
            category=item.category,
            stock_qty=item.stock_qty,
            min_stock_alert=item.min_stock_alert,
            is_low=item.stock_qty <= item.min_stock_alert,
        )
        for item in (await db.execute(stock_q)).scalars().all()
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

    balance_raw = await compute_balance(db)
    balance = WarehouseStatsBalance(
        orders_paid_total=_dec(balance_raw["orders_paid_total"]),
        orders_warehouse_cost=_dec(balance_raw["orders_warehouse_cost"]),
        orders_manual_expenses=_dec(balance_raw["orders_manual_expenses"]),
        orders_surplus=_dec(balance_raw["orders_surplus"]),
        pos_paid_total=_dec(balance_raw["pos_paid_total"]),
        manual_in_total=_dec(balance_raw["manual_in_total"]),
        manual_out_total=_dec(balance_raw["manual_out_total"]),
        current_balance=_dec(balance_raw["current_balance"]),
    )

    return WarehouseStatsOut(
        period=period_key,
        date_from=bound_from,
        date_to=bound_to,
        overview=overview,
        balance=balance,
        by_movement_type=by_movement_type,
        by_payment_type=by_payment_type,
        top_items_out=top_items_out,
        low_stock_items=low_stock_items,
        stock_items=stock_items,
        open_debts=open_debts,
    )


@router.get("/movements", response_model=list[StockMovementOut])
async def list_movements(
    db: DbSession,
    user: CurrentUser,
    skip: int = 0,
    limit: int = 100,
    movement_type: str | None = None,
    supplier_id: int | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
) -> list[StockMovement]:
    q = select(StockMovement)
    if movement_type:
        q = q.where(StockMovement.movement_type == movement_type)
    if supplier_id is not None:
        q = q.where(StockMovement.supplier_id == supplier_id)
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
                        f"(kerak: {_fmt_qty(qty)} {item.unit}, "
                        f"bor: {_fmt_qty(item.stock_qty)} {item.unit})"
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
        order.debt_amount = max(order.debt_amount + debt_amount, Decimal("0"))
        # Ish bitguncha nasiya hisoblanadi; faqat yakunlangan buyurtmada Qarz daftariga yoziladi
        if order.status in ("completed", "debt_pending"):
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
        paid_amount = (
            Decimal(body.paid_amount).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            if body.paid_amount is not None
            else Decimal("0")
        )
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
                        f"(kerak: {_fmt_qty(qty)} {item.unit}, "
                        f"bor: {_fmt_qty(item.stock_qty)} {item.unit})"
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
            raise HTTPException(status_code=409, detail="Bu so'rov allaqachon yuborilgan")

    total_qty = body.total_qty
    if total_qty is None:
        total_qty = body.input_qty + body.waste_qty

    result = await db.execute(
        select(WarehouseItem).where(WarehouseItem.id == body.item_id).with_for_update()
    )
    item = result.scalar_one_or_none()
    if item is None:
        raise HTTPException(status_code=404, detail="Mahsulot topilmadi")

    payment_type = (body.payment_type or "cash").strip().lower()
    if payment_type not in ("cash", "transfer", "nasiya"):
        raise HTTPException(status_code=400, detail="To‘lov turi noto‘g‘ri")

    total_amount = _dec(body.total_amount)
    if total_amount <= 0:
        total_amount = (_dec(body.unit_price) * _dec(total_qty)).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )

    if payment_type == "nasiya":
        paid_amount = Decimal("0")
        debt_amount = total_amount
    else:
        paid_amount = (
            _dec(body.paid_amount)
            if body.paid_amount is not None and _dec(body.paid_amount) > 0
            else total_amount
        )
        if paid_amount > total_amount + Decimal("0.01"):
            raise HTTPException(
                status_code=400, detail="To‘lov umumiy summadan katta bo‘lmasin"
            )
        debt_amount = max(total_amount - paid_amount, Decimal("0"))
        if debt_amount > 0:
            # Qisman to‘lov — qolgani nasiya
            payment_type = "nasiya"

    if body.movement_type == "in_factory":
        if body.supplier_id is None:
            raise HTTPException(
                status_code=400, detail="Yetkazib beruvchini tanlang"
            )
        supplier = await db.get(Supplier, body.supplier_id)
        if supplier is None:
            raise HTTPException(
                status_code=404, detail="Yetkazib beruvchi topilmadi"
            )
        item.stock_qty += total_qty
        item.cost_price = _dec(body.unit_price)
        if body.sell_price is not None:
            item.sell_price = body.sell_price
    elif body.movement_type in ("out_order", "out_direct_sale"):
        if item.stock_qty < total_qty:
            raise HTTPException(status_code=400, detail="Insufficient stock")
        item.stock_qty -= total_qty
    elif body.movement_type == "adjustment":
        item.stock_qty += total_qty

    receipt = generate_receipt_number()
    payload = body.model_dump(exclude={"total_qty", "sell_price"})
    payload["payment_type"] = payment_type
    payload["paid_amount"] = paid_amount
    payload["debt_amount"] = debt_amount
    payload["total_amount"] = total_amount
    movement = StockMovement(
        **payload,
        total_qty=total_qty,
        receipt_number=receipt,
        created_by_id=user.id,
    )
    db.add(movement)
    await db.flush()

    if (
        body.movement_type == "in_factory"
        and debt_amount > 0
        and body.supplier_id is not None
    ):
        db.add(
            SupplierDebt(
                supplier_id=body.supplier_id,
                stock_movement_id=movement.id,
                original_amount=debt_amount,
                remaining_amount=debt_amount,
                is_paid_off=False,
                notes=f"Kirim {receipt} · {item.name}",
            )
        )

    await write_audit(db, user_id=user.id, action="movement", entity_type="stock_movement", entity_id=receipt)
    await db.commit()
    await db.refresh(movement)
    return movement


@router.patch(
    "/movements/{movement_id}",
    response_model=StockMovementOut,
    dependencies=[Depends(require_any_role(WAREHOUSE_WRITE))],
)
async def update_movement(
    movement_id: int, body: StockMovementUpdate, db: DbSession, user: CurrentUser
) -> StockMovement:
    movement = await db.get(StockMovement, movement_id)
    if movement is None:
        raise HTTPException(status_code=404, detail="Kirim topilmadi")
    if movement.movement_type != "in_factory":
        raise HTTPException(status_code=400, detail="Faqat kirim yozuvi tahrirlanadi")

    data = body.model_dump(exclude_unset=True)
    sell_price = data.pop("sell_price", None)

    new_item_id = int(data.get("item_id", movement.item_id))
    new_qty = data.get("total_qty")
    if new_qty is None and data.get("input_qty") is not None:
        new_qty = data["input_qty"]
    if new_qty is None:
        new_qty = movement.total_qty
    new_qty = _dec(new_qty)
    if new_qty <= 0:
        raise HTTPException(status_code=400, detail="Miqdor 0 dan katta bo‘lishi kerak")

    if "supplier_id" in data:
        if data["supplier_id"] is None:
            raise HTTPException(status_code=400, detail="Yetkazib beruvchini tanlang")
        supplier = await db.get(Supplier, int(data["supplier_id"]))
        if supplier is None:
            raise HTTPException(status_code=404, detail="Yetkazib beruvchi topilmadi")

    old_item = await db.execute(
        select(WarehouseItem)
        .where(WarehouseItem.id == movement.item_id)
        .with_for_update()
    )
    old_item_row = old_item.scalar_one_or_none()
    if old_item_row is None:
        raise HTTPException(status_code=404, detail="Mahsulot topilmadi")

    if new_item_id != movement.item_id:
        new_item_res = await db.execute(
            select(WarehouseItem)
            .where(WarehouseItem.id == new_item_id)
            .with_for_update()
        )
        new_item_row = new_item_res.scalar_one_or_none()
        if new_item_row is None:
            raise HTTPException(status_code=404, detail="Mahsulot topilmadi")
        # Eski mahsulotdan kirimni qaytarish
        if old_item_row.stock_qty < movement.total_qty:
            raise HTTPException(
                status_code=400,
                detail="Zaxira yetarli emas — kirimni boshqa mahsulotga o‘tkazib bo‘lmaydi",
            )
        old_item_row.stock_qty -= movement.total_qty
        new_item_row.stock_qty += new_qty
        target_item = new_item_row
    else:
        delta = new_qty - movement.total_qty
        next_stock = old_item_row.stock_qty + delta
        if next_stock < 0:
            raise HTTPException(
                status_code=400,
                detail="Zaxira yetarli emas — miqdorni kamaytirib bo‘lmaydi",
            )
        old_item_row.stock_qty = next_stock
        target_item = old_item_row

    movement.item_id = new_item_id
    movement.total_qty = new_qty
    movement.input_qty = new_qty
    if "supplier_id" in data:
        movement.supplier_id = int(data["supplier_id"])
    if "unit_price" in data and data["unit_price"] is not None:
        movement.unit_price = _dec(data["unit_price"])
    if "total_amount" in data and data["total_amount"] is not None:
        movement.total_amount = _dec(data["total_amount"])
    else:
        movement.total_amount = (movement.unit_price * movement.total_qty).quantize(
            Decimal("0.01")
        )
    if "notes" in data:
        movement.notes = data["notes"]
    if sell_price is not None:
        target_item.sell_price = _dec(sell_price)

    # Oxirgi kirim bo‘lsa — mahsulot kirim narxini yangilash
    latest_res = await db.execute(
        select(StockMovement.id)
        .where(
            StockMovement.item_id == movement.item_id,
            StockMovement.movement_type == "in_factory",
        )
        .order_by(StockMovement.created_at.desc(), StockMovement.id.desc())
        .limit(1)
    )
    latest_id = latest_res.scalar_one_or_none()
    if latest_id == movement.id:
        target_item.cost_price = _dec(movement.unit_price)

    await write_audit(
        db,
        user_id=user.id,
        action="update",
        entity_type="stock_movement",
        entity_id=str(movement_id),
    )
    await db.commit()
    await db.refresh(movement)
    return movement


@router.delete(
    "/movements/{movement_id}",
    dependencies=[Depends(require_any_role(WAREHOUSE_WRITE))],
)
async def delete_movement(
    movement_id: int, db: DbSession, user: CurrentUser
):
    movement = await db.get(StockMovement, movement_id)
    if movement is None:
        raise HTTPException(status_code=404, detail="Kirim topilmadi")
    if movement.movement_type != "in_factory":
        raise HTTPException(status_code=400, detail="Faqat kirim yozuvi o‘chiriladi")

    item_res = await db.execute(
        select(WarehouseItem)
        .where(WarehouseItem.id == movement.item_id)
        .with_for_update()
    )
    item = item_res.scalar_one_or_none()
    if item is None:
        raise HTTPException(status_code=404, detail="Mahsulot topilmadi")
    if item.stock_qty < movement.total_qty:
        raise HTTPException(
            status_code=400,
            detail="Zaxira yetarli emas — bu kirimni o‘chirib bo‘lmaydi",
        )
    item.stock_qty -= movement.total_qty
    await db.delete(movement)
    await write_audit(
        db,
        user_id=user.id,
        action="delete",
        entity_type="stock_movement",
        entity_id=str(movement_id),
    )
    await db.commit()
    return {"ok": True}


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
        raise HTTPException(status_code=404, detail="Mahsulot topilmadi")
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