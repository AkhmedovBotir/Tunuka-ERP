from decimal import Decimal, ROUND_HALF_UP

from pydantic import BaseModel, Field


class AreaCalculationInput(BaseModel):
    length_m: Decimal | None = None
    width_m: Decimal | None = None
    raw_area_m2: Decimal | None = None
    waste_percent: Decimal = Field(default=Decimal("0"), ge=0)
    fold_allowance_m2: Decimal = Field(default=Decimal("0"), ge=0)


class AreaCalculationResult(BaseModel):
    raw_area_m2: Decimal
    waste_area_m2: Decimal
    waste_percent: Decimal
    total_deduct_m2: Decimal


def _q(value: Decimal, places: str = "0.0001") -> Decimal:
    return value.quantize(Decimal(places), rounding=ROUND_HALF_UP)


def calculate_area(data: AreaCalculationInput) -> AreaCalculationResult:
    if data.raw_area_m2 is not None:
        raw = data.raw_area_m2
    elif data.length_m is not None and data.width_m is not None:
        raw = data.length_m * data.width_m
    else:
        raise ValueError("Provide raw_area_m2 or both length_m and width_m")

    raw = _q(raw)
    waste_from_percent = _q(raw * (data.waste_percent / Decimal("100")))
    waste_area = _q(waste_from_percent + data.fold_allowance_m2)
    total = _q(raw + waste_area)
    effective_percent = _q((waste_area / raw * Decimal("100")) if raw > 0 else Decimal("0"), "0.01")

    return AreaCalculationResult(
        raw_area_m2=raw,
        waste_area_m2=waste_area,
        waste_percent=effective_percent,
        total_deduct_m2=total,
    )