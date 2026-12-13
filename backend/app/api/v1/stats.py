from datetime import date

from fastapi import APIRouter, Depends

from app.core.dependencies import DbSession, require_any_role
from app.core.permissions import FINANCE_ROLES
from app.services.stats_service import get_full_statistics

router = APIRouter(
    prefix="/stats",
    tags=["stats"],
    dependencies=[Depends(require_any_role(FINANCE_ROLES))],
)


@router.get("/overview")
async def stats_overview(
    db: DbSession,
    from_date: date | None = None,
    to_date: date | None = None,
    order_status: str | None = None,
    payment_type: str | None = None,
):
    return await get_full_statistics(
        db,
        from_date=from_date,
        to_date=to_date,
        order_status=order_status or None,
        payment_type=payment_type or None,
    )
