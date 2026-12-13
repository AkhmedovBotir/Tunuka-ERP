from datetime import datetime, timezone

UTC = timezone.utc
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.order import Order
from app.models.payment import Payment
from app.models.warehouse import StockMovement


async def brigade_kpi(db: AsyncSession, brigade_id: int) -> dict:
    completed = await db.execute(
        select(func.count(Order.id)).where(
            Order.assigned_brigade_id == brigade_id,
            Order.status == "completed",
        )
    )
    active = await db.execute(
        select(func.count(Order.id)).where(
            Order.assigned_brigade_id == brigade_id,
            Order.status.not_in(["completed", "debt_pending"]),
        )
    )
    revenue = await db.execute(
        select(func.coalesce(func.sum(Order.paid_amount), 0)).where(
            Order.assigned_brigade_id == brigade_id
        )
    )
    cut_area = await db.execute(
        select(func.coalesce(func.sum(StockMovement.total_qty), 0)).where(
            StockMovement.brigade_id == brigade_id,
            StockMovement.movement_type.in_(["out_order", "out_direct_sale"]),
        )
    )
    return {
        "brigade_id": brigade_id,
        "completed_orders": int(completed.scalar_one()),
        "active_orders": int(active.scalar_one()),
        "total_revenue_collected": Decimal(str(revenue.scalar_one())),
        "total_area_m2": Decimal(str(cut_area.scalar_one())),
    }


async def company_kpi_summary(db: AsyncSession) -> dict:
    today = datetime.now(UTC).date()
    payments_today = await db.execute(
        select(func.coalesce(func.sum(Payment.amount), 0)).where(
            func.date(Payment.created_at) == today
        )
    )
    open_orders = await db.execute(
        select(func.count(Order.id)).where(Order.status != "completed")
    )
    return {
        "payments_today": Decimal(str(payments_today.scalar_one())),
        "open_orders": int(open_orders.scalar_one()),
    }