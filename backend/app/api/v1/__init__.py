from fastapi import APIRouter

from app.api.v1 import (
    auth,
    brigades,
    categories,
    dashboard,
    exports,
    finance,
    health,
    integrations,
    orders,
    public_receipt,
    settings,
    stats,
    styles,
    sync,
    warehouse,
)

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(public_receipt.router)
api_router.include_router(auth.router)
api_router.include_router(stats.router)
api_router.include_router(dashboard.router)
api_router.include_router(warehouse.router)
api_router.include_router(categories.router)
api_router.include_router(styles.router)
api_router.include_router(orders.router)
api_router.include_router(brigades.router)
api_router.include_router(finance.router)
api_router.include_router(settings.router)
api_router.include_router(integrations.router)
api_router.include_router(sync.router)
api_router.include_router(exports.router)