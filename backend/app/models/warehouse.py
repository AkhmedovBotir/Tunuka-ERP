from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class Supplier(Base):
    __tablename__ = "suppliers"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    phone: Mapped[str | None] = mapped_column(String(32), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    debts = relationship("SupplierDebt", back_populates="supplier")


class SupplierDebt(Base):
    """Yetkazib beruvchidan nasiya (kirim) qarzlari."""

    __tablename__ = "supplier_debts"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    supplier_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("suppliers.id", ondelete="CASCADE"), nullable=False, index=True
    )
    stock_movement_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("stock_movements.id", ondelete="SET NULL"), nullable=True, index=True
    )
    original_amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    remaining_amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    is_paid_off: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    last_payment_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
    )

    supplier = relationship("Supplier", back_populates="debts")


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
    supplier_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("suppliers.id", ondelete="SET NULL"), nullable=True, index=True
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
    supplier = relationship("Supplier")


class OrderMaterialRequest(Base):
    """Buyurtma yaratilgach omborga yuboriladigan material so‘rovi."""

    __tablename__ = "order_material_requests"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    order_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True
    )
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="pending", index=True
    )  # pending | confirmed | cancelled
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    confirmed_by_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    confirmed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    receipt_number: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
    )

    lines = relationship(
        "OrderMaterialRequestLine",
        back_populates="request",
        cascade="all, delete-orphan",
        order_by="OrderMaterialRequestLine.id",
    )


class OrderMaterialRequestLine(Base):
    __tablename__ = "order_material_request_lines"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    request_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("order_material_requests.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    item_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("warehouse_items.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    qty: Mapped[Decimal] = mapped_column(Numeric(18, 4), nullable=False)
    unit_price: Mapped[Decimal] = mapped_column(Numeric(18, 2), default=Decimal("0"))

    request = relationship("OrderMaterialRequest", back_populates="lines")
    item = relationship("WarehouseItem")