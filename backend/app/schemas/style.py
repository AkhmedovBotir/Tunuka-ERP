from datetime import datetime
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, Field, computed_field, model_validator

from app.schemas.common import ORMModel


class StyleCreate(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    notes: str | None = None
    price_per_sqm: Decimal = Decimal("0")
    expense_per_sqm: Decimal = Decimal("0")


class StyleUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=128)
    notes: str | None = None
    price_per_sqm: Decimal | None = None
    expense_per_sqm: Decimal | None = None
    is_active: bool | None = None


class StyleOut(ORMModel):
    id: int
    name: str
    image_urls: list[str] = Field(default_factory=list)
    notes: str | None
    price_per_sqm: Decimal = Decimal("0")
    expense_per_sqm: Decimal = Decimal("0")
    is_active: bool
    created_at: datetime
    updated_at: datetime

    @model_validator(mode="before")
    @classmethod
    def _coalesce_images(cls, data: Any) -> Any:
        if isinstance(data, dict):
            urls = data.get("image_urls") or []
            legacy = data.get("image_url")
            if not urls and legacy:
                data = {**data, "image_urls": [legacy]}
            return data
        urls = list(getattr(data, "image_urls", None) or [])
        legacy = getattr(data, "image_url", None)
        if not urls and legacy:
            urls = [legacy]
        return {
            "id": data.id,
            "name": data.name,
            "image_urls": urls,
            "notes": data.notes,
            "price_per_sqm": getattr(data, "price_per_sqm", None) or Decimal("0"),
            "expense_per_sqm": getattr(data, "expense_per_sqm", None) or Decimal("0"),
            "is_active": data.is_active,
            "created_at": data.created_at,
            "updated_at": data.updated_at,
        }

    @computed_field  # type: ignore[prop-decorator]
    @property
    def image_url(self) -> str | None:
        return self.image_urls[0] if self.image_urls else None
