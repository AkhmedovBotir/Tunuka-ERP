from datetime import datetime, timedelta, timezone

UTC = timezone.utc
from decimal import Decimal

from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.client import Client
from app.models.finance import FinanceTransaction
from app.models.order import Order
from app.models.payment import Payment
from app.models.warehouse import StockMovement, WarehouseItem

ZERO = Decimal("0")

# Chiqim − qaytarish (ombor harajati net)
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


def _period_start(period: str) -> datetime | None:
    now = datetime.now(UTC)
    if period == "today":
        return now.replace(hour=0, minute=0, second=0, microsecond=0)
    if period == "week":
        return (now - timedelta(days=7)).replace(hour=0, minute=0, second=0, microsecond=0)
    if period == "month":
        return (now - timedelta(days=30)).replace(hour=0, minute=0, second=0, microsecond=0)
    return None


async def compute_balance(db: AsyncSession) -> dict[str, Decimal]:
    """
    Balance formula:
      orders_surplus  = sum(order.paid_amount) - sum(order warehouse out) - sum(order manual expenses)
      pos_paid_total  = sum(POS StockMovement.paid_amount where movement_type='out' and order_id IS NULL)
      manual_in_total = sum(FinanceTransaction.amount where transaction_type='balance_in')
      manual_out_total = sum(FinanceTransaction.amount where transaction_type='balance_out')
      current_balance = orders_surplus + pos_paid_total + manual_in_total - manual_out_total
    """
    orders_paid = (
        await db.execute(select(func.coalesce(func.sum(Order.paid_amount), 0)))
    ).scalar_one()

    orders_wh_cost = (
        await db.execute(
            select(_NET_WH_AMOUNT).where(
                StockMovement.movement_type.in_(_WH_TYPES),
                StockMovement.order_id.is_not(None),
            )
        )
    ).scalar_one()

    orders_manual_exp = (
        await db.execute(
            select(func.coalesce(func.sum(FinanceTransaction.amount), 0)).where(
                FinanceTransaction.transaction_type == "order_expense",
            )
        )
    ).scalar_one()

    pos_paid = (
        await db.execute(
            select(func.coalesce(func.sum(StockMovement.paid_amount), 0)).where(
                StockMovement.movement_type == "out_direct_sale",
            )
        )
    ).scalar_one()

    manual_in = (
        await db.execute(
            select(func.coalesce(func.sum(FinanceTransaction.amount), 0)).where(
                FinanceTransaction.transaction_type == "balance_in",
            )
        )
    ).scalar_one()

    manual_out = (
        await db.execute(
            select(func.coalesce(func.sum(FinanceTransaction.amount), 0)).where(
                FinanceTransaction.transaction_type == "balance_out",
            )
        )
    ).scalar_one()

    orders_paid_d = Decimal(str(orders_paid or 0))
    orders_wh_d = Decimal(str(orders_wh_cost or 0))
    orders_exp_d = Decimal(str(orders_manual_exp or 0))
    orders_surplus = orders_paid_d - orders_wh_d - orders_exp_d
    pos_paid_d = Decimal(str(pos_paid or 0))
    manual_in_d = Decimal(str(manual_in or 0))
    manual_out_d = Decimal(str(manual_out or 0))
    current_balance = (orders_paid_d - orders_exp_d) + pos_paid_d + manual_in_d - manual_out_d

    return {
        "orders_paid_total": orders_paid_d,
        "orders_warehouse_cost": orders_wh_d,
        "orders_manual_expenses": orders_exp_d,
        "orders_surplus": orders_surplus,
        "pos_paid_total": pos_paid_d,
        "manual_in_total": manual_in_d,
        "manual_out_total": manual_out_d,
        "current_balance": current_balance,
    }


async def get_order_finance_detail(db: AsyncSession, order_id: int) -> dict | None:
    row = (
        await db.execute(
            select(Order, Client.full_name, Client.phone)
            .outerjoin(Client, Client.id == Order.client_id)
            .where(Order.id == order_id)
        )
    ).first()
    if row is None:
        return None

    order, client_name, client_phone = row

    pay_rows = (
        await db.execute(
            select(Payment)
            .where(Payment.order_id == order_id)
            .order_by(Payment.created_at.desc(), Payment.id.desc())
        )
    ).scalars().all()

    wh_rows = (
        await db.execute(
            select(StockMovement, WarehouseItem.name, WarehouseItem.unit)
            .join(WarehouseItem, WarehouseItem.id == StockMovement.item_id)
            .where(
                StockMovement.order_id == order_id,
                StockMovement.movement_type.in_(_WH_TYPES),
            )
            .order_by(StockMovement.created_at.desc(), StockMovement.id.desc())
        )
    ).all()

    exp_rows = (
        await db.execute(
            select(FinanceTransaction)
            .where(
                FinanceTransaction.transaction_type == "order_expense",
                FinanceTransaction.reference_type == "order",
                FinanceTransaction.reference_id == order_id,
            )
            .order_by(FinanceTransaction.created_at.desc(), FinanceTransaction.id.desc())
        )
    ).scalars().all()

    warehouse_items = [
        {
            "id": m.id,
            "item_name": str(item_name),
            "unit": str(unit),
            "movement_type": m.movement_type,
            "total_qty": m.total_qty,
            "unit_price": m.unit_price,
            "total_amount": m.total_amount,
            "receipt_number": m.receipt_number,
            "created_at": m.created_at,
        }
        for m, item_name, unit in wh_rows
    ]
    warehouse_total = sum(
        (
            i["total_amount"]
            if i["movement_type"] == "out_order"
            else -i["total_amount"]
            for i in warehouse_items
        ),
        ZERO,
    )

    expenses = [
        {
            "id": tx.id,
            "amount": tx.amount,
            "category_key": tx.category_key or "boshqa",
            "description": tx.description,
            "created_at": tx.created_at,
        }
        for tx in exp_rows
    ]
    expenses_total = sum((e["amount"] for e in expenses), ZERO)
    total_cost = warehouse_total + expenses_total

    return {
        "order": {
            "id": order.id,
            "order_number": order.order_number,
            "client_id": order.client_id,
            "client_name": client_name,
            "client_phone": client_phone,
            "status": order.status,
            "total_amount": order.total_amount,
            "advance_amount": order.advance_amount,
            "paid_amount": order.paid_amount,
            "debt_amount": order.debt_amount,
        },
        "payments": [
            {
                "id": p.id,
                "amount": p.amount,
                "payment_method": p.payment_method,
                "payment_kind": p.payment_kind,
                "notes": p.notes,
                "created_at": p.created_at,
            }
            for p in pay_rows
        ],
        "warehouse_items": warehouse_items,
        "warehouse_total": warehouse_total,
        "expenses": expenses,
        "expenses_total": expenses_total,
        "total_cost": total_cost,
        "net_surplus": order.paid_amount - total_cost,
        "expected_surplus": order.total_amount - total_cost,
    }


async def get_finance_stats(db: AsyncSession, period: str = "all") -> dict:
    since = _period_start(period)
    balance = await compute_balance(db)

    ord_q = select(
        func.count(Order.id),
        func.coalesce(func.sum(Order.total_amount), 0),
        func.coalesce(func.sum(Order.paid_amount), 0),
        func.coalesce(func.sum(Order.debt_amount), 0),
    )
    if since:
        ord_q = ord_q.where(Order.created_at >= since)
    ord_count, ord_total, ord_paid, ord_debt = (await db.execute(ord_q)).one()

    wh_q = select(_NET_WH_AMOUNT).where(
        StockMovement.movement_type.in_(_WH_TYPES),
        StockMovement.order_id.is_not(None),
    )
    if since:
        wh_q = wh_q.where(StockMovement.created_at >= since)
    ord_wh_cost = Decimal(str((await db.execute(wh_q)).scalar_one() or 0))

    ord_exp_q = select(func.coalesce(func.sum(FinanceTransaction.amount), 0)).where(
        FinanceTransaction.transaction_type == "order_expense",
    )
    if since:
        ord_exp_q = ord_exp_q.where(FinanceTransaction.created_at >= since)
    ord_manual_exp = Decimal(str((await db.execute(ord_exp_q)).scalar_one() or 0))

    pos_q = select(
        func.count(StockMovement.id),
        func.coalesce(func.sum(StockMovement.total_amount), 0),
        func.coalesce(func.sum(StockMovement.paid_amount), 0),
        func.coalesce(func.sum(StockMovement.debt_amount), 0),
    ).where(
        StockMovement.movement_type == "out_direct_sale",
    )
    if since:
        pos_q = pos_q.where(StockMovement.created_at >= since)
    pos_count, pos_total, pos_paid, pos_debt = (await db.execute(pos_q)).one()

    in_q = select(func.coalesce(func.sum(FinanceTransaction.amount), 0)).where(
        FinanceTransaction.transaction_type == "balance_in",
    )
    if since:
        in_q = in_q.where(FinanceTransaction.created_at >= since)
    manual_in = Decimal(str((await db.execute(in_q)).scalar_one() or 0))

    out_q = select(func.coalesce(func.sum(FinanceTransaction.amount), 0)).where(
        FinanceTransaction.transaction_type == "balance_out",
    )
    if since:
        out_q = out_q.where(FinanceTransaction.created_at >= since)
    manual_out = Decimal(str((await db.execute(out_q)).scalar_one() or 0))

    cat_expr = func.coalesce(FinanceTransaction.category_key, "boshqa")
    cat_q = (
        select(
            cat_expr.label("cat"),
            FinanceTransaction.transaction_type,
            func.count(FinanceTransaction.id),
            func.coalesce(func.sum(FinanceTransaction.amount), 0),
        )
        .where(FinanceTransaction.transaction_type.in_(["order_expense", "balance_out"]))
        .group_by(cat_expr, FinanceTransaction.transaction_type)
    )
    if since:
        cat_q = cat_q.where(FinanceTransaction.created_at >= since)
    cat_rows = (await db.execute(cat_q)).all()

    ord_paid_d = Decimal(str(ord_paid or 0))
    return {
        "period": period,
        "balance": balance,
        "orders_count": int(ord_count or 0),
        "orders_total_amount": Decimal(str(ord_total or 0)),
        "orders_paid_amount": ord_paid_d,
        "orders_debt_amount": Decimal(str(ord_debt or 0)),
        "orders_warehouse_cost": ord_wh_cost,
        "orders_manual_expenses": ord_manual_exp,
        "orders_surplus": ord_paid_d - ord_wh_cost - ord_manual_exp,
        "pos_sales_count": int(pos_count or 0),
        "pos_total_amount": Decimal(str(pos_total or 0)),
        "pos_paid_amount": Decimal(str(pos_paid or 0)),
        "pos_debt_amount": Decimal(str(pos_debt or 0)),
        "manual_in_amount": manual_in,
        "manual_out_amount": manual_out,
        "expenses_by_category": [
            {
                "category_key": str(r[0]),
                "transaction_type": str(r[1]),
                "count": int(r[2]),
                "amount": Decimal(str(r[3] or 0)),
            }
            for r in cat_rows
        ],
    }


async def get_orders_and_pos_summary(db: AsyncSession) -> dict:
    orders_rows = (
        await db.execute(
            select(Order, Client.full_name, Client.phone)
            .outerjoin(Client, Client.id == Order.client_id)
            .order_by(Order.created_at.desc(), Order.id.desc())
            .limit(300)
        )
    ).all()

    wh_by_order_rows = (
        await db.execute(
            select(
                StockMovement.order_id,
                _NET_WH_AMOUNT,
            )
            .where(
                StockMovement.movement_type.in_(_WH_TYPES),
                StockMovement.order_id.is_not(None),
            )
            .group_by(StockMovement.order_id)
        )
    ).all()
    wh_map = {int(r[0]): Decimal(str(r[1] or 0)) for r in wh_by_order_rows if r[0] is not None}

    exp_by_order_rows = (
        await db.execute(
            select(
                FinanceTransaction.reference_id,
                func.coalesce(func.sum(FinanceTransaction.amount), 0),
            )
            .where(
                FinanceTransaction.transaction_type == "order_expense",
                FinanceTransaction.reference_type == "order",
                FinanceTransaction.reference_id.is_not(None),
            )
            .group_by(FinanceTransaction.reference_id)
        )
    ).all()
    exp_map = {int(r[0]): Decimal(str(r[1] or 0)) for r in exp_by_order_rows if r[0] is not None}

    orders_list = []
    o_total = ZERO
    o_paid = ZERO
    o_debt = ZERO
    o_wh = ZERO
    o_exp = ZERO
    o_surplus = ZERO

    for order, client_name, client_phone in orders_rows:
        wh_cost = wh_map.get(order.id, ZERO)
        man_exp = exp_map.get(order.id, ZERO)
        total_cost = wh_cost + man_exp
        surplus = order.paid_amount - total_cost

        o_total += order.total_amount
        o_paid += order.paid_amount
        o_debt += order.debt_amount
        o_wh += wh_cost
        o_exp += man_exp
        o_surplus += surplus

        orders_list.append(
            {
                "id": order.id,
                "order_number": order.order_number,
                "client_name": client_name,
                "client_phone": client_phone,
                "status": order.status,
                "created_at": order.created_at,
                "total_amount": order.total_amount,
                "advance_amount": order.advance_amount,
                "paid_amount": order.paid_amount,
                "debt_amount": order.debt_amount,
                "warehouse_cost": wh_cost,
                "manual_expenses": man_exp,
                "total_cost": total_cost,
                "net_surplus": surplus,
            }
        )

    pos_rows = (
        await db.execute(
            select(StockMovement, WarehouseItem.name, Client.full_name)
            .join(WarehouseItem, WarehouseItem.id == StockMovement.item_id)
            .outerjoin(Client, Client.id == StockMovement.client_id)
            .where(
                StockMovement.movement_type == "out_direct_sale",
            )
            .order_by(StockMovement.created_at.desc(), StockMovement.id.desc())
            .limit(300)
        )
    ).all()

    grouped: dict[str, dict] = {}
    for m, item_name, client_name in pos_rows:
        key = m.receipt_number or f"MOV-{m.id}"
        if key not in grouped:
            grouped[key] = {
                "receipt_number": m.receipt_number or f"#{m.id}",
                "created_at": m.created_at,
                "client_name": client_name or m.figure_or_cut_spec,
                "payment_type": m.payment_type,
                "items_summary": [str(item_name)],
                "items_count": 1,
                "total_amount": m.total_amount,
                "paid_amount": m.paid_amount,
                "debt_amount": m.debt_amount,
            }
        else:
            g = grouped[key]
            g["items_count"] += 1
            if str(item_name) not in g["items_summary"]:
                g["items_summary"].append(str(item_name))
            g["total_amount"] += m.total_amount
            g["paid_amount"] += m.paid_amount
            g["debt_amount"] += m.debt_amount

    pos_sales = list(grouped.values())
    pos_total = sum((p["total_amount"] for p in pos_sales), ZERO)
    pos_paid = sum((p["paid_amount"] for p in pos_sales), ZERO)
    pos_debt = sum((p["debt_amount"] for p in pos_sales), ZERO)

    return {
        "orders": orders_list,
        "orders_totals": {
            "count": len(orders_list),
            "total_amount": o_total,
            "paid_amount": o_paid,
            "debt_amount": o_debt,
            "warehouse_cost": o_wh,
            "manual_expenses": o_exp,
            "total_cost": o_wh + o_exp,
            "net_surplus": o_surplus,
        },
        "pos_sales": pos_sales,
        "pos_totals": {
            "count": len(pos_sales),
            "total_amount": pos_total,
            "paid_amount": pos_paid,
            "debt_amount": pos_debt,
        },
    }
