from fastapi import APIRouter, Depends

from app.core.dependencies import CurrentUser, DbSession, require_any_role
from app.core.permissions import WAREHOUSE_WRITE
from app.schemas.sync import SyncBatchRequest, SyncBatchResponse
from app.services.sync_service import process_sync_batch

router = APIRouter(prefix="/sync", tags=["sync"])


@router.post("/batch", response_model=SyncBatchResponse, dependencies=[Depends(require_any_role(WAREHOUSE_WRITE))])
async def sync_batch(body: SyncBatchRequest, db: DbSession, user: CurrentUser):
    result = await process_sync_batch(
        db,
        user_id=user.id,
        items=[i.model_dump() for i in body.items],
    )
    await db.commit()
    return SyncBatchResponse(
        processed=result.processed,
        duplicates=result.duplicates,
        errors=result.errors,
    )