from datetime import datetime

from pydantic import BaseModel, Field

from app.schemas.common import ORMModel


class ProductCategoryCreate(BaseModel):
    name: str = Field(min_length=1, max_length=128)


class ProductCategoryUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=128)


class ProductCategoryOut(ORMModel):
    id: int
    key: str
    name: str
    description: str | None
    sort_order: int
    is_active: bool
    created_at: datetime
    updated_at: datetime
