from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import write_audit
from app.models.payment import Payment
from app.models.warehouse import StockMovement
from app.services.finance_splitter import allocate_payment


class SyncResult:
    def __init__(self) -> None:
        self.processed: list[dict[str, Any]] = []
        self.duplicates: list[str] = []
        self.errors: list[dict[str, str]] = []


async def _movement_exists(db: AsyncSession, client_request_id: str) -> StockMovement | None:
    result = await db.execute(
        select(StockMovement).where(StockMovement.client_request_id == client_request_id)
    )
    return result.scalar_one_or_none()


async def _payment_exists(db: AsyncSession, client_request_id: str) -> Payment | None:
    result = await db.execute(
        select(Payment).where(Payment.client_request_id == client_request_id)
    )
    return result.scalar_one_or_none()


async def process_sync_batch(
    db: AsyncSession,
    *,
    user_id: int,
    items: list[dict[str, Any]],
) -> SyncResult:
    result = SyncResult()
    for item in items:
        op = item.get("operation")
        req_id = item.get("client_request_id")
        if not req_id:
            result.errors.append({"item": str(item), "error": "client_request_id required"})
            continue
        try:
            if op == "stock_movement":
                existing = await _movement_exists(db, req_id)
                if existing:
                    result.duplicates.append(req_id)
                    continue
                movement = StockMovement(**item["payload"])
                movement.client_request_id = req_id
                movement.created_by_id = user_id
                db.add(movement)
                await db.flush()
                result.processed.append({"type": "stock_movement", "id": movement.id})
            elif op == "payment":
                existing = await _payment_exists(db, req_id)
                if existing:
                    result.duplicates.append(req_id)
                    continue
                payment = Payment(**item["payload"])
                payment.client_request_id = req_id
                payment.created_by_id = user_id
                db.add(payment)
                await db.flush()
                await allocate_payment(db, payment)
                result.processed.append({"type": "payment", "id": payment.id})
            else:
                result.errors.append({"client_request_id": req_id, "error": f"Unknown op {op}"})
        except Exception as exc:
            result.errors.append({"client_request_id": req_id, "error": str(exc)})

    await write_audit(
        db,
        user_id=user_id,
        action="sync_batch",
        entity_type="sync",
        details={"processed": len(result.processed), "duplicates": len(result.duplicates)},
    )
    return result