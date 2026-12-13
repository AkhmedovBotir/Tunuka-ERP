from decimal import Decimal

from pydantic import BaseModel, Field


class DashboardStats(BaseModel):
    """Unified dashboard payload for all roles (unused fields stay zero)."""

    role: str
    today_revenue: Decimal = Field(default=Decimal("0"))
    today_advances: Decimal = Field(default=Decimal("0"))
    total_debt: Decimal = Field(default=Decimal("0"))
    today_cut_m2: Decimal = Field(default=Decimal("0"))
    low_stock_count: int = 0
    assigned_jobs_today: int = 0
    open_orders: int = 0
