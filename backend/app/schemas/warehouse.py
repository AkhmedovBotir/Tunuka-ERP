from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, Field

from app.schemas.common import ORMModel
from app.services.stock_calculator import AreaCalculationInput, AreaCalculationResult


class WarehouseItemBase(BaseModel):
    name: str
    category: str
    tonika_type: str | None = None
    thickness_mm: Decimal | None = None
    color: str | None = None
    factory_name: str | None = None
    unit: str
    default_width_m: Decimal = Decimal("1.25")
    cost_price: Decimal = Decimal("0")
    sell_price: Decimal = Decimal("0")
    purchase_type: str = "cash"
    stock_qty: Decimal = Decimal("0")
    min_stock_alert: Decimal = Decimal("0")
    is_active: bool = True


class WarehouseItemCreate(WarehouseItemBase):
    pass


ALLOWED_UNITS = ("metr", "kg", "dona")


class WarehouseItemUpdate(BaseModel):
    name: str | None = None
    category: str | None = None
    unit: str | None = None
    default_width_m: Decimal | None = None
    cost_price: Decimal | None = None
    sell_price: Decimal | None = None
    stock_qty: Decimal | None = None
    min_stock_alert: Decimal | None = None
    is_active: bool | None = None
    purchase_type: str | None = None


class WarehouseItemOut(WarehouseItemBase, ORMModel):
    id: int
    updated_at: datetime


class StockMovementCreate(BaseModel):
    movement_type: str
    item_id: int
    order_id: int | None = None
    client_id: int | None = None
    brigade_id: int | None = None
    figure_or_cut_spec: str | None = None
    dimensions_text: str | None = None
    input_qty: Decimal
    waste_qty: Decimal = Decimal("0")
    total_qty: Decimal | None = None
    unit_price: Decimal = Decimal("0")
    total_amount: Decimal = Decimal("0")
    paid_amount: Decimal = Decimal("0")
    debt_amount: Decimal = Decimal("0")
    payment_type: str | None = None
    notes: str | None = None
    client_request_id: str | None = None


class StockDeductRequest(BaseModel):
    item_id: int
    raw_area_m2: Decimal | None = None
    length_m: Decimal | None = None
    width_m: Decimal | None = None
    waste_percent: Decimal = Decimal("0")
    fold_allowance_m2: Decimal = Decimal("0")
    movement_type: str = "out_order"
    order_id: int | None = None
    client_id: int | None = None
    brigade_id: int | None = None
    figure_or_cut_spec: str | None = None
    dimensions_text: str | None = None
    unit_price: Decimal | None = None
    paid_amount: Decimal = Decimal("0")
    payment_type: str | None = "cash"
    notes: str | None = None
    client_request_id: str | None = None


class StockMovementOut(ORMModel):
    id: int
    movement_type: str
    item_id: int
    order_id: int | None
    client_id: int | None
    brigade_id: int | None
    figure_or_cut_spec: str | None
    dimensions_text: str | None
    input_qty: Decimal
    waste_qty: Decimal
    total_qty: Decimal
    unit_price: Decimal
    total_amount: Decimal
    paid_amount: Decimal
    debt_amount: Decimal
    payment_type: str | None
    receipt_number: str
    client_request_id: str | None
    notes: str | None
    created_at: datetime


class CalculateAreaRequest(AreaCalculationInput):
    pass


class CalculateAreaResponse(AreaCalculationResult):
    pass


class OrderStockOutLine(BaseModel):
    item_id: int
    qty: Decimal = Field(..., gt=0)
    unit_price: Decimal = Field(default=Decimal("0"), ge=0)
    line_total: Decimal | None = None


class OrderStockOutCreate(BaseModel):
    order_id: int
    lines: list[OrderStockOutLine] = Field(..., min_length=1)
    total_amount: Decimal | None = None
    payment_type: str = "cash"
    paid_amount: Decimal | None = None
    notes: str | None = None
    client_request_id: str | None = None


class OrderStockOutResult(BaseModel):
    receipt_number: str
    order_id: int
    total_amount: Decimal
    paid_amount: Decimal = Decimal("0")
    debt_amount: Decimal = Decimal("0")
    payment_type: str = "cash"
    movements: list[StockMovementOut]


class DirectSaleCreate(BaseModel):
    """Tashqi (POS) sotuv — buyurtmasiz ombordan chiqim."""

    lines: list[OrderStockOutLine] = Field(..., min_length=1)
    customer_name: str | None = None
    customer_phone: str | None = None
    payment_type: str = "cash"
    paid_amount: Decimal | None = None
    total_amount: Decimal | None = None
    notes: str | None = None
    client_request_id: str | None = None


class DirectSaleResult(BaseModel):
    receipt_number: str
    total_amount: Decimal
    paid_amount: Decimal
    debt_amount: Decimal
    customer_name: str | None = None
    customer_phone: str | None = None
    payment_type: str
    movements: list[StockMovementOut]


class WarehouseStatsBucket(BaseModel):
    key: str
    label: str
    count: int = 0
    qty: Decimal = Decimal("0")
    total_amount: Decimal = Decimal("0")
    paid_amount: Decimal = Decimal("0")
    debt_amount: Decimal = Decimal("0")


class WarehouseStatsItemRow(BaseModel):
    item_id: int
    name: str
    unit: str
    category: str
    qty_out: Decimal = Decimal("0")
    amount_out: Decimal = Decimal("0")
    stock_qty: Decimal = Decimal("0")
    min_stock_alert: Decimal = Decimal("0")
    is_low: bool = False


class WarehouseStatsDebtRow(BaseModel):
    id: int
    client_id: int
    client_name: str | None = None
    client_phone: str | None = None
    order_number: str | None = None
    original_amount: Decimal
    remaining_amount: Decimal
    notes: str | None = None
    created_at: datetime


class WarehouseStatsOverview(BaseModel):
    receipt_count: int = 0
    movement_count: int = 0
    stock_in_qty: Decimal = Decimal("0")
    stock_in_amount: Decimal = Decimal("0")
    order_out_qty: Decimal = Decimal("0")
    order_out_amount: Decimal = Decimal("0")
    pos_qty: Decimal = Decimal("0")
    pos_amount: Decimal = Decimal("0")
    total_sales_amount: Decimal = Decimal("0")
    paid_amount: Decimal = Decimal("0")
    debt_amount: Decimal = Decimal("0")
    open_debt_total: Decimal = Decimal("0")
    open_debt_count: int = 0
    debt_repaid_period: Decimal = Decimal("0")
    low_stock_count: int = 0
    active_items: int = 0


class WarehouseStatsOut(BaseModel):
    period: str
    date_from: datetime | None = None
    date_to: datetime | None = None
    overview: WarehouseStatsOverview
    by_movement_type: list[WarehouseStatsBucket]
    by_payment_type: list[WarehouseStatsBucket]
    top_items_out: list[WarehouseStatsItemRow]
    low_stock_items: list[WarehouseStatsItemRow]
    open_debts: list[WarehouseStatsDebtRow]