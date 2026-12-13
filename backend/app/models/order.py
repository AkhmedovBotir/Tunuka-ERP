from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import BigInteger, Date, DateTime, ForeignKey, Numeric, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class Order(Base):
    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    order_number: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    client_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("clients.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    assigned_brigade_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("brigades.id", ondelete="SET NULL"), nullable=True, index=True
    )
    # Tashqi (ro'yxatda yo'q) brigada — biriktirish kutilmoqda
    external_brigade_name: Mapped[str | None] = mapped_column(String(128), nullable=True)
    external_brigade_leader: Mapped[str | None] = mapped_column(String(255), nullable=True)
    external_brigade_phone: Mapped[str | None] = mapped_column(String(32), nullable=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    style_name: Mapped[str | None] = mapped_column(String(128), nullable=True)
    style_reference_url: Mapped[str | None] = mapped_column(String(512), nullable=True)
    # Foydalanuvchi kiritgan o'lchov; measurements_summary = kirish / tunika_meter_m
    measurement_input_m: Mapped[Decimal | None] = mapped_column(Numeric(18, 4), nullable=True)
    measurements_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    scheduled_start_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    target_completion_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    total_amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), default=Decimal("0"))
    advance_amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), default=Decimal("0"))
    paid_amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), default=Decimal("0"))
    debt_amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), default=Decimal("0"))
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    client = relationship("Client", back_populates="orders")
    photos = relationship("OrderPhoto", back_populates="order", cascade="all, delete-orphan")
    transfers = relationship("OrderBrigadeTransfer", back_populates="order", cascade="all, delete-orphan")


class OrderPhoto(Base):
    __tablename__ = "order_photos"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    order_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True
    )
    stage: Mapped[str] = mapped_column(String(32), nullable=False)
    file_url: Mapped[str] = mapped_column(String(512), nullable=False)
    caption: Mapped[str | None] = mapped_column(String(255), nullable=True)
    uploaded_by_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    order = relationship("Order", back_populates="photos")


class OrderBrigadeTransfer(Base):
    __tablename__ = "order_brigade_transfers"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    order_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True
    )
    from_brigade_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("brigades.id", ondelete="SET NULL"), nullable=True
    )
    to_brigade_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("brigades.id", ondelete="RESTRICT"), nullable=False
    )
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    transferred_by_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    order = relationship("Order", back_populates="transfers")