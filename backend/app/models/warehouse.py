from datetime import datetime
from decimal import Decimal

from sqlalchemy import BigInteger, DateTime, ForeignKey, Numeric, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class WarehouseItem(Base):
    __tablename__ = "warehouse_items"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    category: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    tonika_type: Mapped[str | None] = mapped_column(String(64), nullable=True)
    thickness_mm: Mapped[Decimal | None] = mapped_column(Numeric(8, 2), nullable=True)
    color: Mapped[str | None] = mapped_column(String(64), nullable=True)
    factory_name: Mapped[str | None] = mapped_column(String(128), nullable=True)
    unit: Mapped[str] = mapped_column(String(16), nullable=False)
    default_width_m: Mapped[Decimal] = mapped_column(Numeric(8, 4), default=Decimal("1.25"))
    cost_price: Mapped[Decimal] = mapped_column(Numeric(18, 2), default=Decimal("0"))
    sell_price: Mapped[Decimal] = mapped_column(Numeric(18, 2), default=Decimal("0"))
    purchase_type: Mapped[str] = mapped_column(String(16), default="cash")
    stock_qty: Mapped[Decimal] = mapped_column(Numeric(18, 4), default=Decimal("0"))
    min_stock_alert: Mapped[Decimal] = mapped_column(Numeric(18, 4), default=Decimal("0"))
    is_active: Mapped[bool] = mapped_column(default=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    movements = relationship("StockMovement", back_populates="item")


class StockMovement(Base):
    __tablename__ = "stock_movements"
    __table_args__ = (
        UniqueConstraint("client_request_id", name="uq_stock_movements_client_request_id"),
        # receipt_number unique emas — bir nakladnoyda bir nechta qator bo'lishi mumkin
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    movement_type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    item_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("warehouse_items.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    order_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("orders.id", ondelete="SET NULL"), nullable=True, index=True
    )
    client_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("clients.id", ondelete="SET NULL"), nullable=True
    )
    brigade_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("brigades.id", ondelete="SET NULL"), nullable=True
    )
    figure_or_cut_spec: Mapped[str | None] = mapped_column(String(255), nullable=True)
    dimensions_text: Mapped[str | None] = mapped_column(String(255), nullable=True)
    input_qty: Mapped[Decimal] = mapped_column(Numeric(18, 4), nullable=False)
    waste_qty: Mapped[Decimal] = mapped_column(Numeric(18, 4), default=Decimal("0"))
    total_qty: Mapped[Decimal] = mapped_column(Numeric(18, 4), nullable=False)
    unit_price: Mapped[Decimal] = mapped_column(Numeric(18, 2), default=Decimal("0"))
    total_amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), default=Decimal("0"))
    paid_amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), default=Decimal("0"))
    debt_amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), default=Decimal("0"))
    payment_type: Mapped[str | None] = mapped_column(String(16), nullable=True)
    receipt_number: Mapped[str] = mapped_column(String(64), nullable=False)
    created_by_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    client_request_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
    )

    item = relationship("WarehouseItem", back_populates="movements")