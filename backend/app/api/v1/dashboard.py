from datetime import datetime, timezone

UTC = timezone.utc
from decimal import Decimal

from fastapi import APIRouter, HTTPException
from sqlalchemy import func, select

from app.core.dependencies import CurrentUser, DbSession
from app.core.permissions import Role
from app.models.order import Order
from app.models.payment import Debt, Payment
from app.models.warehouse import StockMovement, WarehouseItem
from app.schemas.dashboard import DashboardStats

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


def _dec(value: object) -> Decimal:
    return Decimal(str(value or 0))


@router.get("", response_model=DashboardStats)
async def dashboard(db: DbSession, user: CurrentUser) -> DashboardStats:
    today = datetime.now(UTC).date()
    role = Role(user.role)

    if role == Role.ADMIN:
        revenue = await db.execute(
            select(func.coalesce(func.sum(Payment.amount), 0)).where(
                func.date(Payment.created_at) == today
            )
        )
        advances = await db.execute(
            select(func.coalesce(func.sum(Payment.amount), 0)).where(
                func.date(Payment.created_at) == today,
                Payment.payment_kind == "advance",
            )
        )
        debt_sum = await db.execute(
            select(func.coalesce(func.sum(Debt.remaining_amount), 0)).where(
                Debt.is_paid_off.is_(False)
            )
        )
        cut_m2 = await db.execute(
            select(func.coalesce(func.sum(StockMovement.total_qty), 0)).where(
                func.date(StockMovement.created_at) == today,
                StockMovement.movement_type.in_(["out_order", "out_direct_sale"]),
            )
        )
        low = await db.execute(
            select(func.count(WarehouseItem.id)).where(
                WarehouseItem.stock_qty <= WarehouseItem.min_stock_alert,
                WarehouseItem.is_active.is_(True),
            )
        )
        open_orders = await db.execute(
            select(func.count(Order.id)).where(Order.status != "completed")
        )
        return DashboardStats(
            role="admin",
            today_revenue=_dec(revenue.scalar_one()),
            today_advances=_dec(advances.scalar_one()),
            total_debt=_dec(debt_sum.scalar_one()),
            today_cut_m2=_dec(cut_m2.scalar_one()),
            low_stock_count=int(low.scalar_one()),
            open_orders=int(open_orders.scalar_one()),
        )

    if role == Role.WAREHOUSE:
        cut_m2 = await db.execute(
            select(func.coalesce(func.sum(StockMovement.total_qty), 0)).where(
                func.date(StockMovement.created_at) == today,
                StockMovement.movement_type.in_(["out_order", "out_direct_sale"]),
            )
        )
        low = await db.execute(
            select(func.count(WarehouseItem.id)).where(
                WarehouseItem.stock_qty <= WarehouseItem.min_stock_alert,
                WarehouseItem.is_active.is_(True),
            )
        )
        return DashboardStats(
            role="warehouse",
            today_cut_m2=_dec(cut_m2.scalar_one()),
            low_stock_count=int(low.scalar_one()),
        )

    if role == Role.BRIGADIER:
        if user.brigade_id is None:
            return DashboardStats(role="brigadier", assigned_jobs_today=0)
        assigned = await db.execute(
            select(func.count(Order.id)).where(
                Order.assigned_brigade_id == user.brigade_id,
                func.date(Order.scheduled_start_date) == today,
            )
        )
        return DashboardStats(
            role="brigadier",
            assigned_jobs_today=int(assigned.scalar_one()),
        )

    raise HTTPException(status_code=403, detail="Unknown role")
