from typing import Any

from pydantic import BaseModel


class SyncBatchItem(BaseModel):
    operation: str
    client_request_id: str
    payload: dict[str, Any]


class SyncBatchRequest(BaseModel):
    items: list[SyncBatchItem]


class SyncBatchResponse(BaseModel):
    processed: list[dict[str, Any]]
    duplicates: list[str]
    errors: list[dict[str, str]]