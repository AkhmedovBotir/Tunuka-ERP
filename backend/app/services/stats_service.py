from datetime import date
from decimal import Decimal

from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.brigade import Brigade
from app.models.client import Client
from app.models.finance import FinanceTransaction
from app.models.order import Order
from app.models.warehouse import StockMovement, WarehouseItem
from app.services.finance_summary import compute_balance

ZERO = Decimal("0")

_NET_WH_AMOUNT = func.coalesce(
    func.sum(
        case(
            (
                StockMovement.movement_type == "out_order",
                StockMovement.total_amount,
            ),
            (
                StockMovement.movement_type == "in_order_return",
                -StockMovement.total_amount,
            ),
            else_=0,
        )
    ),
    0,
)
_WH_TYPES = ("out_order", "in_order_return")


async def get_full_statistics(
    db: AsyncSession,
    *,
    from_date: date | None = None,
    to_date: date | None = None,
    order_status: str | None = None,
    payment_type: str | None = None,
) -> dict:
    balance = await compute_balance(db)

    # Counts
    clients_count = int(
        (await db.execute(select(func.count(Client.id)))).scalar_one() or 0
    )
    brigades_count = int(
        (await db.execute(select(func.count(Brigade.id)))).scalar_one() or 0
    )
    low_stock_count = int(
        (
            await db.execute(
                select(func.count(WarehouseItem.id)).where(
                    WarehouseItem.is_active.is_(True),
                    WarehouseItem.stock_qty <= WarehouseItem.min_stock_alert,
                )
            )
        ).scalar_one()
        or 0
    )

    # 1. Orders query with filters
    ord_q = (
        select(Order, Client.full_name, Client.phone, Brigade.name)
        .outerjoin(Client, Client.id == Order.client_id)
        .outerjoin(Brigade, Brigade.id == Order.assigned_brigade_id)
        .order_by(Order.created_at.desc(), Order.id.desc())
    )
    if from_date:
        ord_q = ord_q.where(func.date(Order.created_at) >= from_date)
    if to_date:
        ord_q = ord_q.where(func.date(Order.created_at) <= to_date)
    if order_status:
        ord_q = ord_q.where(Order.status == order_status)

    order_rows = (await db.execute(ord_q.limit(500))).all()
    order_ids = [o.id for o, _, _, _ in order_rows]

    wh_map: dict[int, Decimal] = {}
    exp_map: dict[int, Decimal] = {}
    if order_ids:
        wh_rows = (
            await db.execute(
                select(
                    StockMovement.order_id,
                    _NET_WH_AMOUNT,
                )
                .where(
                    StockMovement.movement_type.in_(_WH_TYPES),
                    StockMovement.order_id.in_(order_ids),
                )
                .group_by(StockMovement.order_id)
            )
        ).all()
        wh_map = {int(r[0]): Decimal(str(r[1] or 0)) for r in wh_rows if r[0] is not None}

        exp_rows = (
            await db.execute(
                select(
                    FinanceTransaction.reference_id,
                    func.coalesce(func.sum(FinanceTransaction.amount), 0),
                )
                .where(
                    FinanceTransaction.transaction_type == "order_expense",
                    FinanceTransaction.reference_type == "order",
                    FinanceTransaction.reference_id.in_(order_ids),
                )
                .group_by(FinanceTransaction.reference_id)
            )
        ).all()
        exp_map = {int(r[0]): Decimal(str(r[1] or 0)) for r in exp_rows if r[0] is not None}

    orders_list = []
    status_agg: dict[str, dict] = {}
    o_total = ZERO
    o_paid = ZERO
    o_debt = ZERO
    o_wh = ZERO
    o_exp = ZERO
    o_surplus = ZERO

    for order, client_name, client_phone, brigade_name in order_rows:
        wh_cost = wh_map.get(order.id, ZERO)
        man_exp = exp_map.get(order.id, ZERO)
        surplus = order.paid_amount - wh_cost - man_exp

        o_total += order.total_amount
        o_paid += order.paid_amount
        o_debt += order.debt_amount
        o_wh += wh_cost
        o_exp += man_exp
        o_surplus += surplus

        st = str(order.status)
        if st not in status_agg:
            status_agg[st] = {
                "status": st,
                "count": 0,
                "total_amount": ZERO,
                "paid_amount": ZERO,
                "debt_amount": ZERO,
            }
        status_agg[st]["count"] += 1
        status_agg[st]["total_amount"] += order.total_amount
        status_agg[st]["paid_amount"] += order.paid_amount
        status_agg[st]["debt_amount"] += order.debt_amount

        orders_list.append(
            {
                "id": order.id,
                "order_number": order.order_number,
                "created_at": order.created_at,
                "client_name": client_name,
                "client_phone": client_phone,
                "brigade_name": brigade_name
                or (
                    order.external_brigade_leader
                    or order.external_brigade_name
                    or ("Tashqi" if order.awaiting_external_brigade else None)
                ),
                "status": st,
                "total_amount": order.total_amount,
                "advance_amount": order.advance_amount,
                "paid_amount": order.paid_amount,
                "debt_amount": order.debt_amount,
                "warehouse_cost": wh_cost,
                "manual_expenses": man_exp,
                "net_surplus": surplus,
            }
        )

    # 2. POS Sales with filters
    pos_q = (
        select(StockMovement, WarehouseItem.name, Client.full_name)
        .join(WarehouseItem, WarehouseItem.id == StockMovement.item_id)
        .outerjoin(Client, Client.id == StockMovement.client_id)
        .where(StockMovement.movement_type == "out_direct_sale")
        .order_by(StockMovement.created_at.desc(), StockMovement.id.desc())
    )
    if from_date:
        pos_q = pos_q.where(func.date(StockMovement.created_at) >= from_date)
    if to_date:
        pos_q = pos_q.where(func.date(StockMovement.created_at) <= to_date)
    if payment_type:
        pos_q = pos_q.where(StockMovement.payment_type == payment_type)

    pos_rows = (await db.execute(pos_q.limit(500))).all()
    grouped_pos: dict[str, dict] = {}
    for m, item_name, client_name in pos_rows:
        key = m.receipt_number or f"MOV-{m.id}"
        if key not in grouped_pos:
            grouped_pos[key] = {
                "receipt_number": m.receipt_number or f"#{m.id}",
                "created_at": m.created_at,
                "client_name": client_name or m.figure_or_cut_spec,
                "payment_type": m.payment_type,
                "items_summary": [str(item_name)],
                "total_amount": m.total_amount,
                "paid_amount": m.paid_amount,
                "debt_amount": m.debt_amount,
            }
        else:
            g = grouped_pos[key]
            if str(item_name) not in g["items_summary"]:
                g["items_summary"].append(str(item_name))
            g["total_amount"] += m.total_amount
            g["paid_amount"] += m.paid_amount
            g["debt_amount"] += m.debt_amount

    pos_sales = list(grouped_pos.values())
    pos_total = sum((p["total_amount"] for p in pos_sales), ZERO)
    pos_paid = sum((p["paid_amount"] for p in pos_sales), ZERO)
    pos_debt = sum((p["debt_amount"] for p in pos_sales), ZERO)

    # 3. Warehouse stock-in total in period
    wh_in_q = select(func.coalesce(func.sum(StockMovement.total_amount), 0)).where(
        StockMovement.movement_type == "in_factory"
    )
    if from_date:
        wh_in_q = wh_in_q.where(func.date(StockMovement.created_at) >= from_date)
    if to_date:
        wh_in_q = wh_in_q.where(func.date(StockMovement.created_at) <= to_date)
    wh_in_total = Decimal(str((await db.execute(wh_in_q)).scalar_one() or 0))

    # 4. Top outgoing warehouse items in period
    top_q = (
        select(
            WarehouseItem.name,
            WarehouseItem.unit,
            func.coalesce(func.sum(StockMovement.total_qty), 0),
            func.coalesce(func.sum(StockMovement.total_amount), 0),
        )
        .join(WarehouseItem, WarehouseItem.id == StockMovement.item_id)
        .where(StockMovement.movement_type.in_(["out_order", "out_direct_sale"]))
        .group_by(WarehouseItem.id, WarehouseItem.name, WarehouseItem.unit)
        .order_by(func.coalesce(func.sum(StockMovement.total_amount), 0).desc())
        .limit(10)
    )
    if from_date:
        top_q = top_q.where(func.date(StockMovement.created_at) >= from_date)
    if to_date:
        top_q = top_q.where(func.date(StockMovement.created_at) <= to_date)
    top_rows = (await db.execute(top_q)).all()
    top_items = [
        {
            "item_name": str(r[0]),
            "unit": str(r[1]),
            "total_qty": Decimal(str(r[2] or 0)),
            "total_amount": Decimal(str(r[3] or 0)),
        }
        for r in top_rows
    ]

    # 5. Finance transactions in period
    tx_q = select(FinanceTransaction).where(
        FinanceTransaction.transaction_type.in_(
            ["order_expense", "balance_in", "balance_out"]
        )
    )
    if from_date:
        tx_q = tx_q.where(func.date(FinanceTransaction.created_at) >= from_date)
    if to_date:
        tx_q = tx_q.where(func.date(FinanceTransaction.created_at) <= to_date)
    tx_rows = (
        await db.execute(
            tx_q.order_by(FinanceTransaction.created_at.desc(), FinanceTransaction.id.desc()).limit(500)
        )
    ).scalars().all()

    balance_in_total = sum(
        (t.amount for t in tx_rows if t.transaction_type == "balance_in"), ZERO
    )
    balance_out_total = sum(
        (t.amount for t in tx_rows if t.transaction_type == "balance_out"), ZERO
    )

    exp_cat_map: dict[tuple[str, str], dict] = {}
    for t in tx_rows:
        if t.transaction_type not in {"order_expense", "balance_out"}:
            continue
        key = (t.category_key or "boshqa", t.transaction_type)
        if key not in exp_cat_map:
            exp_cat_map[key] = {
                "category_key": key[0],
                "transaction_type": key[1],
                "count": 0,
                "amount": ZERO,
            }
        exp_cat_map[key]["count"] += 1
        exp_cat_map[key]["amount"] += t.amount

    return {
        "balance": balance,
        "summary": {
            "orders_count": len(orders_list),
            "orders_total": o_total,
            "orders_paid": o_paid,
            "orders_debt": o_debt,
            "orders_warehouse_cost": o_wh,
            "orders_manual_expenses": o_exp,
            "orders_surplus": o_surplus,
            "pos_count": len(pos_sales),
            "pos_total": pos_total,
            "pos_paid": pos_paid,
            "pos_debt": pos_debt,
            "warehouse_in_total": wh_in_total,
            "low_stock_count": low_stock_count,
            "clients_count": clients_count,
            "brigades_count": brigades_count,
            "balance_in_total": balance_in_total,
            "balance_out_total": balance_out_total,
        },
        "orders_by_status": list(status_agg.values()),
        "top_items": top_items,
        "expenses_by_category": list(exp_cat_map.values()),
        "orders": orders_list,
        "pos_sales": pos_sales,
        "transactions": [
            {
                "id": t.id,
                "created_at": t.created_at,
                "transaction_type": t.transaction_type,
                "category_key": t.category_key or "boshqa",
                "amount": t.amount,
                "description": t.description,
            }
            for t in tx_rows
        ],
    }
