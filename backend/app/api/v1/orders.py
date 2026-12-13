import uuid
from datetime import datetime, timezone

UTC = timezone.utc
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy import func, or_, select, text

from app.core.audit import write_audit
from app.core.config import settings
from app.core.dependencies import CurrentUser, DbSession, require_any_role
from app.core.permissions import Role, ORDERS_READ_ALL
from app.models.brigade import Brigade
from app.models.client import Client
from app.models.order import Order, OrderBrigadeTransfer, OrderPhoto
from app.models.payment import Debt, Payment
from app.models.settings import CompanySetting
from app.schemas.order import (
    BrigadeTransferCreate,
    BrigadeTransferOut,
    ClientCreate,
    ClientOut,
    ClientUpdate,
    OrderCreate,
    OrderOut,
    OrderPhotoOut,
    OrderUpdate,
)
from app.schemas.payment import DebtCreate, DebtOut, DebtRepayRequest, PaymentCreate, PaymentOut
import asyncio
from app.api.v1.settings import _settings_map
from app.services.eskiz_sms import (
    msg_advance_received,
    msg_debt_reminder,
    msg_order_created,
    msg_order_ready,
    send_sms,
)
from app.services.finance_splitter import FinanceSplitError, allocate_payment
from app.services.receipt import generate_order_number

DEFAULT_TUNIKA_METER_M = Decimal("1.25")

router = APIRouter(tags=["orders"])


def _has_external_brigade(payload: dict) -> bool:
    return bool(
        (payload.get("external_brigade_name") or "").strip()
        or (payload.get("external_brigade_leader") or "").strip()
        or (payload.get("external_brigade_phone") or "").strip()
    )


def _normalize_brigade_fields(payload: dict) -> dict:
    """Ichki brigada va tashqi kontakt birga kelmasin."""
    if payload.get("assigned_brigade_id"):
        payload["external_brigade_name"] = None
        payload["external_brigade_leader"] = None
        payload["external_brigade_phone"] = None
    elif _has_external_brigade(payload):
        payload["assigned_brigade_id"] = None
        for key in (
            "external_brigade_name",
            "external_brigade_leader",
            "external_brigade_phone",
        ):
            if key in payload and isinstance(payload[key], str):
                payload[key] = payload[key].strip() or None
    return payload


def _order_out(
    order: Order,
    tunika_meter: Decimal | None = None,
    *,
    client_name: str | None = None,
    client_phone: str | None = None,
    client_address: str | None = None,
    brigade_name: str | None = None,
) -> OrderOut:
    awaiting = order.assigned_brigade_id is None and bool(
        (order.external_brigade_name or "").strip()
        or (order.external_brigade_leader or "").strip()
        or (order.external_brigade_phone or "").strip()
    )
    return OrderOut.model_validate(order).model_copy(
        update={
            "awaiting_external_brigade": awaiting,
            "tunika_meter_m": tunika_meter,
            "client_name": client_name,
            "client_phone": client_phone,
            "client_address": client_address,
            "brigade_name": brigade_name,
        }
    )


PHOTO_TYPES = {"image/jpeg", "image/png", "image/webp", "image/gif"}
PHOTO_MAX_BYTES = 10 * 1024 * 1024


def _orders_upload_dir() -> Path:
    root = Path(settings.upload_dir)
    if not root.is_absolute():
        root = Path(__file__).resolve().parents[3] / root
    path = root / "orders"
    path.mkdir(parents=True, exist_ok=True)
    return path


async def _save_order_photo(file: UploadFile) -> str:
    content_type = (file.content_type or "").lower()
    if content_type not in PHOTO_TYPES:
        raise HTTPException(status_code=400, detail="Faqat rasm yuklash mumkin")
    ext = {
        "image/jpeg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
        "image/gif": ".gif",
    }.get(content_type, ".jpg")
    name = f"{uuid.uuid4().hex}{ext}"
    dest = _orders_upload_dir() / name
    data = await file.read()
    if len(data) > PHOTO_MAX_BYTES:
        raise HTTPException(status_code=400, detail="Rasm 10 MB dan katta bo'lmasin")
    dest.write_bytes(data)
    return f"/uploads/orders/{name}"


def _order_query_for_user(user):
    q = select(Order)
    if user.role == Role.BRIGADIER:
        if user.brigade_id is None:
            return q.where(Order.id == -1)
        q = q.where(Order.assigned_brigade_id == user.brigade_id)
    return q


async def _tunika_meter_m(db: DbSession) -> Decimal:
    result = await db.execute(
        select(CompanySetting.value).where(CompanySetting.key == "tunika_meter_m")
    )
    raw = result.scalar_one_or_none()
    try:
        value = Decimal(str(raw or DEFAULT_TUNIKA_METER_M).replace(",", "."))
        if value <= 0:
            return DEFAULT_TUNIKA_METER_M
        return value
    except (InvalidOperation, TypeError):
        return DEFAULT_TUNIKA_METER_M


def _parse_meters_input(raw: str | Decimal | None) -> Decimal | None:
    if raw is None:
        return None
    text_raw = (
        str(raw)
        .strip()
        .replace(",", ".")
        .replace("m²", "")
        .replace("m2", "")
        .replace("м", "")
        .rstrip("mM")
        .strip()
    )
    if not text_raw:
        return None
    try:
        value = Decimal(text_raw)
    except (InvalidOperation, ValueError) as exc:
        raise HTTPException(
            status_code=400,
            detail="O'lchov faqat metr (m) raqami bo'lishi kerak",
        ) from exc
    if value <= 0:
        raise HTTPException(
            status_code=400,
            detail="O'lchov 0 dan katta bo'lishi kerak",
        )
    return value


def _format_meters(value: Decimal) -> str:
    text = format(value.quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP).normalize(), "f")
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return text or "0"


def _apply_measurement_from_input(
    payload: dict,
    *,
    tunika_meter: Decimal,
    raw_value: str | Decimal | None,
) -> None:
    """Kirish o'lchovni sozlama eniga bo'lib chiqadigan metrnini yozadi."""
    meters_in = _parse_meters_input(raw_value)
    if meters_in is None:
        payload["measurement_input_m"] = None
        payload["measurements_summary"] = None
        return
    result = meters_in / tunika_meter
    payload["measurement_input_m"] = meters_in
    payload["measurements_summary"] = f"{_format_meters(result)} m"


async def ensure_orders_schema(conn) -> None:
    """Bootstrap order columns without full Alembic."""
    for stmt in (
        "ALTER TABLE orders ADD COLUMN IF NOT EXISTS external_brigade_name VARCHAR(128)",
        "ALTER TABLE orders ADD COLUMN IF NOT EXISTS external_brigade_leader VARCHAR(255)",
        "ALTER TABLE orders ADD COLUMN IF NOT EXISTS external_brigade_phone VARCHAR(32)",
        "ALTER TABLE orders ADD COLUMN IF NOT EXISTS measurement_input_m NUMERIC(18, 4)",
    ):
        await conn.execute(text(stmt))


@router.get("/clients", response_model=list[ClientOut])
async def list_clients(
    db: DbSession,
    user: CurrentUser,
    search: str | None = None,
    skip: int = 0,
    limit: int = 50,
):
    if user.role == Role.BRIGADIER:
        raise HTTPException(status_code=403, detail="Forbidden")
    q = select(Client)
    if search:
        term = f"%{search.strip()}%"
        q = q.where(or_(Client.full_name.ilike(term), Client.phone.ilike(term)))
    result = await db.execute(q.order_by(Client.id.desc()).offset(skip).limit(limit))
    clients = list(result.scalars().all())
    debt_map: dict[int, Decimal] = {}
    if clients:
        debt_rows = await db.execute(
            select(Debt.client_id, func.coalesce(func.sum(Debt.remaining_amount), 0))
            .where(
                Debt.client_id.in_([c.id for c in clients]),
                Debt.is_paid_off.is_(False),
            )
            .group_by(Debt.client_id)
        )
        debt_map = {row[0]: Decimal(str(row[1])) for row in debt_rows.all()}
    return [
        ClientOut.model_validate(c).model_copy(
            update={"total_debt": debt_map.get(c.id, Decimal("0"))}
        )
        for c in clients
    ]


@router.post("/clients", response_model=ClientOut, dependencies=[Depends(require_any_role(ORDERS_READ_ALL))])
async def create_client(body: ClientCreate, db: DbSession, user: CurrentUser):
    client = Client(**body.model_dump())
    db.add(client)
    await db.flush()
    await write_audit(db, user_id=user.id, action="create", entity_type="client", entity_id=str(client.id))
    await db.commit()
    await db.refresh(client)
    return ClientOut.model_validate(client).model_copy(update={"total_debt": Decimal("0")})


@router.patch("/clients/{client_id}", response_model=ClientOut, dependencies=[Depends(require_any_role(ORDERS_READ_ALL))])
async def update_client(client_id: int, body: ClientUpdate, db: DbSession, user: CurrentUser):
    client = await db.get(Client, client_id)
    if client is None:
        raise HTTPException(status_code=404, detail="Client not found")
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(client, k, v)
    await db.commit()
    await db.refresh(client)
    return ClientOut.model_validate(client)


@router.delete("/clients/{client_id}", dependencies=[Depends(require_any_role({Role.ADMIN}))])
async def delete_client(client_id: int, db: DbSession, user: CurrentUser):
    client = await db.get(Client, client_id)
    if client is None:
        raise HTTPException(status_code=404, detail="Client not found")
    open_orders = await db.execute(
        select(func.count(Order.id)).where(
            Order.client_id == client_id,
            Order.status.notin_(("completed",)),
        )
    )
    if int(open_orders.scalar_one() or 0) > 0:
        raise HTTPException(status_code=400, detail="Mijozda ochiq buyurtmalar bor")
    await db.delete(client)
    await write_audit(db, user_id=user.id, action="delete", entity_type="client", entity_id=str(client_id))
    await db.commit()
    return {"ok": True}


@router.get("/orders", response_model=list[OrderOut])
async def list_orders(
    db: DbSession,
    user: CurrentUser,
    status_filter: str | None = None,
    awaiting_external: bool = False,
    search: str | None = None,
    phone: str | None = None,
    skip: int = 0,
    limit: int = 50,
):
    q = (
        _order_query_for_user(user)
        .outerjoin(Client, Client.id == Order.client_id)
        .outerjoin(Brigade, Brigade.id == Order.assigned_brigade_id)
    )
    if status_filter:
        q = q.where(Order.status == status_filter)
    if awaiting_external:
        q = q.where(
            Order.assigned_brigade_id.is_(None),
            or_(
                func.coalesce(Order.external_brigade_name, "") != "",
                func.coalesce(Order.external_brigade_leader, "") != "",
                func.coalesce(Order.external_brigade_phone, "") != "",
            ),
        )
    term = (phone or search or "").strip()
    if term:
        like = f"%{term}%"
        digits = "".join(ch for ch in term if ch.isdigit())
        phone_clause = [Client.phone.ilike(like), Client.full_name.ilike(like), Order.order_number.ilike(like)]
        if digits:
            phone_clause.append(Client.phone.ilike(f"%{digits}%"))
        q = q.where(or_(*phone_clause))
    result = await db.execute(
        q.add_columns(Client.full_name, Client.phone, Client.address, Brigade.name)
        .order_by(Order.id.desc())
        .offset(skip)
        .limit(limit)
    )
    out: list[OrderOut] = []
    for order, client_name, client_phone, client_address, brigade_name in result.all():
        out.append(
            _order_out(
                order,
                client_name=client_name,
                client_phone=client_phone,
                client_address=client_address,
                brigade_name=brigade_name,
            )
        )
    return out


@router.post("/debts/{debt_id}/remind-sms")
async def send_debt_reminder_sms(
    debt_id: int,
    db: DbSession,
    user: CurrentUser,
    due_text: str | None = None,
):
    if user.role == Role.BRIGADIER:
        raise HTTPException(status_code=403, detail="Forbidden")
    debt = await db.get(Debt, debt_id)
    if debt is None:
        raise HTTPException(status_code=404, detail="Qarz topilmadi")
    client = await db.get(Client, debt.client_id)
    if not client or not client.phone:
        raise HTTPException(status_code=400, detail="Mijoz telefoni kiritilmagan")

    receipt_code = f"DEBT-{debt.id}"
    if debt.order_id:
        ord_obj = await db.get(Order, debt.order_id)
        if ord_obj:
            receipt_code = ord_obj.order_number

    cfg = await _settings_map(db)
    due = (due_text or "").strip() or (
        debt.due_date.strftime("%d.%m.%Y") if debt.due_date else "yaqin kunlarda"
    )
    sms_text = msg_debt_reminder(
        client_name=client.full_name,
        company_name=cfg.get("company_name", "Tunika Group"),
        debt_amount=debt.remaining_amount,
        due_text=due,
        receipt_code=receipt_code,
        company_phone=cfg.get("company_phone", ""),
    )
    sent = await send_sms(client.phone, sms_text)
    if not sent:
        raise HTTPException(status_code=502, detail="SMS yuborishda xatolik yuz berdi")
    return {"ok": True}


@router.post("/orders", response_model=OrderOut, dependencies=[Depends(require_any_role(ORDERS_READ_ALL))])
async def create_order(body: OrderCreate, db: DbSession, user: CurrentUser):
    payload = _normalize_brigade_fields(body.model_dump())
    if payload.get("scheduled_start_date") and payload.get("target_completion_date"):
        if payload["target_completion_date"] < payload["scheduled_start_date"]:
            raise HTTPException(
                status_code=400,
                detail="Tugash sanasi boshlanish sanasidan oldin bo'lishi mumkin emas",
            )
    tunika_meter = await _tunika_meter_m(db)
    raw_measure = payload.get("measurement_input_m")
    if raw_measure is None:
        raw_measure = payload.get("measurements_summary")
    if raw_measure is not None and str(raw_measure).strip() != "":
        _apply_measurement_from_input(
            payload, tunika_meter=tunika_meter, raw_value=raw_measure
        )
    else:
        payload["measurement_input_m"] = None
        payload["measurements_summary"] = None
    if payload.get("assigned_brigade_id") and payload.get("scheduled_start_date"):
        busy = await db.execute(
            select(func.max(Order.target_completion_date)).where(
                Order.assigned_brigade_id == payload["assigned_brigade_id"],
                Order.status.in_(
                    (
                        "new_measurement",
                        "advance_paid",
                        "cutting_in_warehouse",
                        "installing",
                        "debt_pending",
                    )
                ),
            )
        )
        busy_until = busy.scalar_one_or_none()
        if busy_until and payload["scheduled_start_date"] <= busy_until:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Brigada {busy_until} gacha band. "
                    f"Boshlanish sanasi {busy_until} dan keyin bo'lishi kerak"
                ),
            )
    existing_nums = await db.execute(select(Order.order_number))
    max_num = 0
    for num in existing_nums.scalars().all():
        if str(num).isdigit():
            max_num = max(max_num, int(num))
    if max_num == 0:
        total = await db.execute(select(func.count(Order.id)))
        max_num = int(total.scalar_one() or 0)
    order_number = generate_order_number(max_num + 1)
    debt_amount = body.total_amount - body.advance_amount
    order = Order(
        **payload,
        order_number=order_number,
        paid_amount=body.advance_amount,
        debt_amount=debt_amount if debt_amount > 0 else Decimal("0"),
        created_by_id=user.id,
    )
    db.add(order)
    await db.flush()
    if body.advance_amount > 0:
        payment = Payment(
            client_id=body.client_id,
            order_id=order.id,
            amount=body.advance_amount,
            payment_method="cash",
            payment_kind="advance",
            created_by_id=user.id,
        )
        db.add(payment)
        await db.flush()
        # Admin allocates later from Finance / order payment modal
    if debt_amount > 0:
        db.add(
            Debt(
                client_id=body.client_id,
                order_id=order.id,
                original_amount=debt_amount,
                remaining_amount=debt_amount,
                notes=f"Buyurtma {order_number}",
            )
        )
    await write_audit(db, user_id=user.id, action="create", entity_type="order", entity_id=str(order.id))
    await db.commit()
    await db.refresh(order)
    # Eskiz SMS: Buyurtma qabul qilindi (Template 103522)
    client = await db.get(Client, order.client_id)
    if client and client.phone:
        cfg = await _settings_map(db)
        sms_text = msg_order_created(
            client_name=client.full_name,
            company_name=cfg.get("company_name", "Tunika Group"),
            order_number=order.order_number,
            product="Tunika",
            meters=str(order.measurements_summary or order.measurement_input_m or "0"),
            style_name=order.style_name or "Standart",
            total_amount=order.total_amount,
            advance_amount=order.advance_amount,
            debt_amount=order.debt_amount,
            company_phone=cfg.get("company_phone", ""),
        )
        asyncio.create_task(send_sms(client.phone, sms_text))

    return _order_out(order, tunika_meter)


@router.get("/orders/{order_id}", response_model=OrderOut)
async def get_order(order_id: int, db: DbSession, user: CurrentUser):
    order = await db.get(Order, order_id)
    if order is None:
        raise HTTPException(status_code=404, detail="Order not found")
    if user.role == Role.BRIGADIER and order.assigned_brigade_id != user.brigade_id:
        raise HTTPException(status_code=403, detail="Forbidden")
    client = await db.get(Client, order.client_id)
    brigade_name = None
    if order.assigned_brigade_id:
        brigade = await db.get(Brigade, order.assigned_brigade_id)
        brigade_name = brigade.name if brigade else None
    return _order_out(
        order,
        await _tunika_meter_m(db),
        client_name=client.full_name if client else None,
        client_phone=client.phone if client else None,
        client_address=client.address if client else None,
        brigade_name=brigade_name,
    )


@router.patch("/orders/{order_id}", response_model=OrderOut)
async def update_order(order_id: int, body: OrderUpdate, db: DbSession, user: CurrentUser):
    order = await db.get(Order, order_id)
    if order is None:
        raise HTTPException(status_code=404, detail="Order not found")
    if user.role == Role.BRIGADIER:
        raise HTTPException(status_code=403, detail="Forbidden")
    data = body.model_dump(exclude_unset=True)
    # Partial update: merge with current values for mutual exclusion
    merged = {
        "assigned_brigade_id": data.get(
            "assigned_brigade_id", order.assigned_brigade_id
        ),
        "external_brigade_name": data.get(
            "external_brigade_name", order.external_brigade_name
        ),
        "external_brigade_leader": data.get(
            "external_brigade_leader", order.external_brigade_leader
        ),
        "external_brigade_phone": data.get(
            "external_brigade_phone", order.external_brigade_phone
        ),
    }
    if any(
        k in data
        for k in (
            "assigned_brigade_id",
            "external_brigade_name",
            "external_brigade_leader",
            "external_brigade_phone",
        )
    ):
        _normalize_brigade_fields(merged)
        data.update(merged)
    tunika_meter = await _tunika_meter_m(db)
    if "measurement_input_m" in data or "measurements_summary" in data:
        raw_measure = data.get("measurement_input_m", data.get("measurements_summary"))
        if raw_measure is not None and str(raw_measure).strip() != "":
            _apply_measurement_from_input(
                data, tunika_meter=tunika_meter, raw_value=raw_measure
            )
        else:
            data["measurement_input_m"] = None
            data["measurements_summary"] = None
    start = data.get("scheduled_start_date", order.scheduled_start_date)
    end = data.get("target_completion_date", order.target_completion_date)
    if start and end and end < start:
        raise HTTPException(
            status_code=400,
            detail="Tugash sanasi boshlanish sanasidan oldin bo'lishi mumkin emas",
        )
    prev_status = order.status
    for k, v in data.items():
        setattr(order, k, v)
    if data.get("status") == "completed":
        order.completed_at = datetime.now(UTC)
    await db.commit()
    await db.refresh(order)

    # Eskiz SMS: Buyurtma tayyor bo'ldi (Template 103519)
    if prev_status != "completed" and order.status == "completed":
        client = await db.get(Client, order.client_id)
        if client and client.phone:
            cfg = await _settings_map(db)
            sms_text = msg_order_ready(
                client_name=client.full_name,
                order_number=order.order_number,
                product="Tunika",
                meters=str(order.measurements_summary or order.measurement_input_m or "0"),
                style_name=order.style_name or "Standart",
                debt_amount=order.debt_amount,
                company_phone=cfg.get("company_phone", ""),
            )
            asyncio.create_task(send_sms(client.phone, sms_text))

    return _order_out(order, tunika_meter)


@router.delete("/orders/{order_id}", dependencies=[Depends(require_any_role({Role.ADMIN}))])
async def delete_order(order_id: int, db: DbSession, user: CurrentUser):
    order = await db.get(Order, order_id)
    if order is None:
        raise HTTPException(status_code=404, detail="Order not found")
    await db.delete(order)
    await write_audit(db, user_id=user.id, action="delete", entity_type="order", entity_id=str(order_id))
    await db.commit()
    return {"ok": True}


@router.post("/orders/{order_id}/photos", response_model=OrderPhotoOut)
async def add_order_photo(
    order_id: int,
    db: DbSession,
    user: CurrentUser,
    stage: str = Form(...),
    file: UploadFile = File(...),
    caption: str | None = Form(None),
):
    order = await db.get(Order, order_id)
    if order is None:
        raise HTTPException(status_code=404, detail="Order not found")
    if user.role == Role.BRIGADIER and order.assigned_brigade_id != user.brigade_id:
        raise HTTPException(status_code=403, detail="Forbidden")
    if stage not in ("before", "after", "style_ref"):
        raise HTTPException(status_code=400, detail="stage: before | after | style_ref")
    file_url = await _save_order_photo(file)
    photo = OrderPhoto(
        order_id=order_id,
        stage=stage,
        file_url=file_url,
        caption=(caption or "").strip() or None,
        uploaded_by_id=user.id,
    )
    db.add(photo)
    await db.commit()
    await db.refresh(photo)
    return photo


@router.get("/orders/{order_id}/photos", response_model=list[OrderPhotoOut])
async def list_order_photos(order_id: int, db: DbSession, user: CurrentUser):
    order = await db.get(Order, order_id)
    if order is None:
        raise HTTPException(status_code=404, detail="Order not found")
    if user.role == Role.BRIGADIER and order.assigned_brigade_id != user.brigade_id:
        raise HTTPException(status_code=403, detail="Forbidden")
    result = await db.execute(select(OrderPhoto).where(OrderPhoto.order_id == order_id))
    return list(result.scalars().all())


async def _transfer_brigade_impl(
    order_id: int, body: BrigadeTransferCreate, db: DbSession, user: CurrentUser
):
    if user.role == Role.BRIGADIER:
        raise HTTPException(status_code=403, detail="Only admin/warehouse can transfer")
    order = await db.get(Order, order_id)
    if order is None:
        raise HTTPException(status_code=404, detail="Order not found")
    transfer = OrderBrigadeTransfer(
        order_id=order_id,
        from_brigade_id=order.assigned_brigade_id,
        to_brigade_id=body.to_brigade_id,
        reason=body.reason,
        transferred_by_id=user.id,
    )
    order.assigned_brigade_id = body.to_brigade_id
    order.external_brigade_name = None
    order.external_brigade_leader = None
    order.external_brigade_phone = None
    db.add(transfer)
    await write_audit(db, user_id=user.id, action="transfer", entity_type="order", entity_id=str(order_id))
    await db.commit()
    await db.refresh(transfer)
    return transfer


@router.post("/orders/{order_id}/transfer-brigade", response_model=BrigadeTransferOut)
async def transfer_brigade(
    order_id: int, body: BrigadeTransferCreate, db: DbSession, user: CurrentUser
):
    return await _transfer_brigade_impl(order_id, body, db, user)


@router.post("/orders/{order_id}/reassign-brigade", response_model=BrigadeTransferOut)
async def reassign_brigade(
    order_id: int, body: BrigadeTransferCreate, db: DbSession, user: CurrentUser
):
    return await _transfer_brigade_impl(order_id, body, db, user)


@router.get("/payments", response_model=list[PaymentOut])
async def list_payments(
    db: DbSession,
    user: CurrentUser,
    order_id: int | None = None,
    client_id: int | None = None,
    skip: int = 0,
    limit: int = 50,
):
    if user.role == Role.BRIGADIER:
        raise HTTPException(status_code=403, detail="Forbidden")
    q = select(Payment)
    if order_id is not None:
        q = q.where(Payment.order_id == order_id)
    if client_id is not None:
        q = q.where(Payment.client_id == client_id)
    result = await db.execute(q.order_by(Payment.created_at.desc(), Payment.id.desc()).offset(skip).limit(limit))
    return list(result.scalars().all())


@router.post("/payments", response_model=PaymentOut)
async def create_payment(body: PaymentCreate, db: DbSession, user: CurrentUser):
    if user.role == Role.BRIGADIER:
        raise HTTPException(status_code=403, detail="Forbidden")
    if body.client_request_id:
        dup = await db.execute(
            select(Payment).where(Payment.client_request_id == body.client_request_id)
        )
        if dup.scalar_one_or_none():
            raise HTTPException(status_code=409, detail="Duplicate client_request_id")

    payload = body.model_dump(exclude={"allocations"})
    if body.order_id:
        result = await db.execute(select(Order).where(Order.id == body.order_id).with_for_update())
        order = result.scalar_one_or_none()
        if order is None:
            raise HTTPException(status_code=404, detail="Order not found")
        order.paid_amount += body.amount
        order.debt_amount = max(order.total_amount - order.paid_amount, 0)
        # Reduce linked open debt if present
        debt_res = await db.execute(
            select(Debt)
            .where(Debt.order_id == body.order_id, Debt.is_paid_off.is_(False))
            .with_for_update()
        )
        debt = debt_res.scalar_one_or_none()
        if debt:
            debt.remaining_amount = max(debt.remaining_amount - body.amount, Decimal("0"))
            if debt.remaining_amount <= 0:
                debt.is_paid_off = True
                debt.remaining_amount = Decimal("0")
            debt.last_payment_at = datetime.now(UTC)

    payment = Payment(**payload, created_by_id=user.id)
    db.add(payment)
    await db.flush()
    try:
        manual = [(a.category_key, a.amount) for a in body.allocations] or None
        await allocate_payment(db, payment, manual=manual)
    except FinanceSplitError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await write_audit(db, user_id=user.id, action="payment", entity_type="payment", entity_id=str(payment.id))
    await db.commit()
    await db.refresh(payment)

    # Eskiz SMS: Avans / to'lov qabul qilindi (Template 103521)
    if payment.order_id:
        ord_obj = await db.get(Order, payment.order_id)
        if ord_obj:
            client = await db.get(Client, ord_obj.client_id)
            if client and client.phone:
                cfg = await _settings_map(db)
                sms_text = msg_advance_received(
                    client_name=client.full_name,
                    company_name=cfg.get("company_name", "Tunika Group"),
                    order_number=ord_obj.order_number,
                    advance_amount=payment.amount,
                    debt_amount=ord_obj.debt_amount,
                    company_phone=cfg.get("company_phone", ""),
                )
                asyncio.create_task(send_sms(client.phone, sms_text))

    return payment


@router.get("/debts", response_model=list[DebtOut])
async def list_debts(db: DbSession, user: CurrentUser, unpaid_only: bool = True):
    if user.role == Role.BRIGADIER:
        raise HTTPException(status_code=403, detail="Forbidden")
    q = (
        select(Debt, Client.full_name, Client.phone, Order.order_number)
        .outerjoin(Client, Client.id == Debt.client_id)
        .outerjoin(Order, Order.id == Debt.order_id)
    )
    if unpaid_only:
        q = q.where(Debt.is_paid_off.is_(False))
    result = await db.execute(q.order_by(Debt.remaining_amount.desc()))
    rows = []
    for debt, client_name, client_phone, order_number in result.all():
        rows.append(
            DebtOut.model_validate(debt).model_copy(
                update={
                    "client_name": client_name,
                    "client_phone": client_phone,
                    "order_number": order_number,
                }
            )
        )
    return rows


@router.post("/debts", response_model=DebtOut, dependencies=[Depends(require_any_role({Role.ADMIN, Role.WAREHOUSE}))])
async def create_debt(body: DebtCreate, db: DbSession, user: CurrentUser):
    debt = Debt(
        client_id=body.client_id,
        order_id=body.order_id,
        original_amount=body.original_amount,
        remaining_amount=body.original_amount,
        due_date=body.due_date,
        notes=body.notes,
    )
    db.add(debt)
    await db.commit()
    await db.refresh(debt)
    return debt


@router.post("/debts/{debt_id}/repay", response_model=PaymentOut)
async def repay_debt(debt_id: int, body: DebtRepayRequest, db: DbSession, user: CurrentUser):
    if user.role == Role.BRIGADIER:
        raise HTTPException(status_code=403, detail="Forbidden")
    result = await db.execute(select(Debt).where(Debt.id == debt_id).with_for_update())
    debt = result.scalar_one_or_none()
    if debt is None or debt.is_paid_off:
        raise HTTPException(status_code=404, detail="Debt not found or paid off")
    if body.amount > debt.remaining_amount:
        raise HTTPException(status_code=400, detail="Amount exceeds remaining debt")

    debt.remaining_amount -= body.amount
    if debt.remaining_amount <= 0:
        debt.is_paid_off = True
        debt.remaining_amount = 0
    debt.last_payment_at = datetime.now(UTC)

    if debt.order_id:
        order_res = await db.execute(select(Order).where(Order.id == debt.order_id).with_for_update())
        order = order_res.scalar_one_or_none()
        if order:
            order.paid_amount += body.amount
            order.debt_amount = max(order.total_amount - order.paid_amount, Decimal("0"))

    payment = Payment(
        client_id=debt.client_id,
        order_id=debt.order_id,
        amount=body.amount,
        payment_method=body.payment_method,
        payment_kind="debt_repayment",
        created_by_id=user.id,
        client_request_id=body.client_request_id,
    )
    db.add(payment)
    await db.flush()
    try:
        manual = [(a.category_key, a.amount) for a in body.allocations] or None
        await allocate_payment(db, payment, manual=manual)
    except FinanceSplitError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await db.commit()
    await db.refresh(payment)
    return payment