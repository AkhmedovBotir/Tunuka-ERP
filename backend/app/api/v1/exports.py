"""Excel (.xlsx) exports for main tables."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from sqlalchemy import func, or_, select
from sqlalchemy.orm import selectinload

from app.core.dependencies import CurrentUser, DbSession, require_any_role
from app.core.permissions import ORDERS_READ_ALL, Role, WAREHOUSE_WRITE
from app.models.brigade import Brigade, BrigadeMember
from app.models.category import ProductCategory
from app.models.client import Client
from app.models.order import Order
from app.models.payment import Debt
from app.models.style import Style
from app.models.user import User
from app.models.warehouse import (
    OrderMaterialRequest,
    StockMovement,
    Supplier,
    WarehouseItem,
)
from app.services.excel_export import build_xlsx

router = APIRouter(prefix="/exports", tags=["exports"])


def _xlsx_response(content: bytes, filename: str) -> Response:
    safe = filename.replace('"', "")
    encoded = quote(safe)
    return Response(
        content=content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": f"attachment; filename=\"{safe}\"; filename*=UTF-8''{encoded}"
        },
    )


def _dt(v: datetime | None) -> str:
    if v is None:
        return ""
    return v.astimezone().strftime("%Y-%m-%d %H:%M") if v.tzinfo else v.strftime("%Y-%m-%d %H:%M")


def _dec(v) -> float | str:
    if v is None:
        return ""
    return float(Decimal(str(v)))


@router.get("/orders.xlsx", dependencies=[Depends(require_any_role(ORDERS_READ_ALL))])
async def export_orders(
    db: DbSession,
    user: CurrentUser,
    status_filter: str | None = None,
    search: str | None = None,
    awaiting_external: bool = False,
    sort: str | None = None,
    order: str = "desc",
):
    q = (
        select(Order, Client.full_name, Client.phone, Brigade.name)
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
    term = (search or "").strip()
    if term:
        like = f"%{term}%"
        q = q.where(
            or_(
                Client.phone.ilike(like),
                Client.full_name.ilike(like),
                Order.order_number.ilike(like),
            )
        )

    sort_map = {
        "created_at": Order.created_at,
        "total_amount": Order.total_amount,
        "status": Order.status,
        "order_number": Order.order_number,
        "deadline": Order.target_completion_date,
    }
    col = sort_map.get(sort or "", Order.id)
    q = q.order_by(col.asc() if order == "asc" else col.desc())

    rows_db = (await db.execute(q.limit(5000))).all()
    headers = [
        "Raqam",
        "Mijoz",
        "Telefon",
        "Holat",
        "Brigada",
        "Jami",
        "To'langan",
        "Qarz",
        "Muddat",
        "Yaratilgan",
    ]
    rows = [
        [
            o.order_number,
            client_name or "",
            client_phone or "",
            o.status,
            brigade_name or o.external_brigade_name or "",
            _dec(o.total_amount),
            _dec(o.paid_amount),
            _dec(o.debt_amount),
            o.target_completion_date.isoformat() if o.target_completion_date else "",
            _dt(o.created_at),
        ]
        for o, client_name, client_phone, brigade_name in rows_db
    ]
    return _xlsx_response(build_xlsx(headers, rows, sheet_name="Buyurtmalar"), "buyurtmalar.xlsx")


@router.get("/clients.xlsx", dependencies=[Depends(require_any_role(ORDERS_READ_ALL))])
async def export_clients(
    db: DbSession,
    user: CurrentUser,
    search: str | None = None,
):
    q = select(Client)
    term = (search or "").strip()
    if term:
        like = f"%{term}%"
        q = q.where(or_(Client.full_name.ilike(like), Client.phone.ilike(like)))
    clients = list((await db.execute(q.order_by(Client.id.desc()).limit(5000))).scalars().all())
    headers = ["ID", "Ism", "Telefon", "Manzil", "Manba", "Yaratilgan"]
    rows = [
        [
            c.id,
            c.full_name,
            c.phone or "",
            c.address or "",
            c.source or "",
            _dt(c.created_at),
        ]
        for c in clients
    ]
    return _xlsx_response(build_xlsx(headers, rows, sheet_name="Mijozlar"), "mijozlar.xlsx")


@router.get("/debts.xlsx", dependencies=[Depends(require_any_role(ORDERS_READ_ALL))])
async def export_debts(
    db: DbSession,
    user: CurrentUser,
    unpaid_only: bool = True,
    search: str | None = None,
):
    if user.role == Role.BRIGADIER:
        raise HTTPException(status_code=403, detail="Bu amalni bajarish uchun ruxsat yo'q")
    q = (
        select(Debt, Client.full_name, Client.phone, Order.order_number)
        .outerjoin(Client, Client.id == Debt.client_id)
        .outerjoin(Order, Order.id == Debt.order_id)
    )
    if unpaid_only:
        q = q.where(Debt.is_paid_off.is_(False))
    term = (search or "").strip()
    if term:
        like = f"%{term}%"
        q = q.where(
            or_(
                Client.full_name.ilike(like),
                Client.phone.ilike(like),
                Order.order_number.ilike(like),
            )
        )
    rows_db = (
        await db.execute(q.order_by(Debt.remaining_amount.desc()).limit(5000))
    ).all()
    headers = [
        "ID",
        "Mijoz",
        "Telefon",
        "Buyurtma",
        "Asl qarz",
        "Qolgan",
        "To'langanmi",
        "Izoh",
        "Yaratilgan",
    ]
    rows = [
        [
            d.id,
            name or "",
            phone or "",
            order_number or "",
            _dec(d.original_amount),
            _dec(d.remaining_amount),
            d.is_paid_off,
            d.notes or "",
            _dt(d.created_at),
        ]
        for d, name, phone, order_number in rows_db
    ]
    return _xlsx_response(build_xlsx(headers, rows, sheet_name="Qarzlar"), "qarzlar.xlsx")


@router.get(
    "/warehouse/kirim.xlsx",
    dependencies=[Depends(require_any_role(WAREHOUSE_WRITE))],
)
async def export_kirim(
    db: DbSession,
    user: CurrentUser,
    search: str | None = None,
    supplier: str | None = None,
    nasiya: str | None = None,
):
    q = (
        select(StockMovement, WarehouseItem.name, WarehouseItem.unit, Supplier.name)
        .join(WarehouseItem, WarehouseItem.id == StockMovement.item_id)
        .outerjoin(Supplier, Supplier.id == StockMovement.supplier_id)
        .where(StockMovement.movement_type == "in_factory")
    )
    term = (search or "").strip()
    if term:
        q = q.where(WarehouseItem.name.ilike(f"%{term}%"))
    sup = (supplier or "").strip()
    if sup:
        q = q.where(Supplier.name.ilike(f"%{sup}%"))
    if nasiya == "1":
        q = q.where(StockMovement.debt_amount > 0)
    elif nasiya == "0":
        q = q.where(func.coalesce(StockMovement.debt_amount, 0) <= 0)

    rows_db = (
        await db.execute(q.order_by(StockMovement.created_at.desc()).limit(5000))
    ).all()
    headers = [
        "Vaqt",
        "Mahsulot",
        "Yetkazib beruvchi",
        "Miqdor",
        "Birlik",
        "Narx",
        "Summa",
        "To'lov",
        "Nasiya",
        "Chek",
    ]
    rows = [
        [
            _dt(m.created_at),
            item_name or "",
            supplier_name or "",
            _dec(m.total_qty),
            unit or "",
            _dec(m.unit_price),
            _dec(m.total_amount),
            m.payment_type or "",
            _dec(m.debt_amount),
            m.receipt_number or "",
        ]
        for m, item_name, unit, supplier_name in rows_db
    ]
    return _xlsx_response(build_xlsx(headers, rows, sheet_name="Kirim"), "kirim.xlsx")


@router.get(
    "/warehouse/suppliers.xlsx",
    dependencies=[Depends(require_any_role(WAREHOUSE_WRITE))],
)
async def export_suppliers(
    db: DbSession,
    user: CurrentUser,
    search: str | None = None,
):
    q = select(Supplier)
    term = (search or "").strip()
    if term:
        like = f"%{term}%"
        q = q.where(or_(Supplier.name.ilike(like), Supplier.phone.ilike(like)))
    suppliers = list(
        (await db.execute(q.order_by(Supplier.name).limit(5000))).scalars().all()
    )
    headers = ["ID", "Nomi", "Telefon", "Yaratilgan"]
    rows = [
        [s.id, s.name, s.phone or "", _dt(s.created_at)] for s in suppliers
    ]
    return _xlsx_response(
        build_xlsx(headers, rows, sheet_name="Yetkazib beruvchilar"),
        "yetkazib_beruvchilar.xlsx",
    )


@router.get(
    "/warehouse/material-requests.xlsx",
    dependencies=[Depends(require_any_role(WAREHOUSE_WRITE))],
)
async def export_material_requests(
    db: DbSession,
    user: CurrentUser,
    status_filter: str | None = None,
    name: str | None = None,
    phone: str | None = None,
):
    q = (
        select(OrderMaterialRequest)
        .options(selectinload(OrderMaterialRequest.lines))
        .order_by(OrderMaterialRequest.created_at.desc())
    )
    if status_filter:
        q = q.where(OrderMaterialRequest.status == status_filter.strip().lower())
    reqs = list((await db.execute(q.limit(2000))).scalars().all())

    # Enrich with order/client
    order_ids = {r.order_id for r in reqs}
    orders_map: dict[int, Order] = {}
    clients_map: dict[int, Client] = {}
    brigades_map: dict[int, str] = {}
    if order_ids:
        for o in (
            await db.execute(select(Order).where(Order.id.in_(order_ids)))
        ).scalars().all():
            orders_map[o.id] = o
        client_ids = {o.client_id for o in orders_map.values() if o.client_id}
        if client_ids:
            for c in (
                await db.execute(select(Client).where(Client.id.in_(client_ids)))
            ).scalars().all():
                clients_map[c.id] = c
        brigade_ids = {
            o.assigned_brigade_id
            for o in orders_map.values()
            if o.assigned_brigade_id
        }
        if brigade_ids:
            for b in (
                await db.execute(select(Brigade).where(Brigade.id.in_(brigade_ids)))
            ).scalars().all():
                brigades_map[b.id] = b.name

    name_q = (name or "").strip().lower()
    phone_q = (phone or "").strip().lower()

    headers = [
        "ID",
        "Buyurtma",
        "Mijoz",
        "Telefon",
        "Brigada",
        "Holat",
        "Jami",
        "Yaratilgan",
        "Tasdiqlangan",
    ]
    rows = []
    for r in reqs:
        o = orders_map.get(r.order_id)
        c = clients_map.get(o.client_id) if o and o.client_id else None
        cname = c.full_name if c else ""
        cphone = c.phone if c else ""
        if name_q and name_q not in cname.lower():
            continue
        if phone_q and phone_q not in (cphone or "").lower():
            continue
        bname = ""
        if o and o.assigned_brigade_id:
            bname = brigades_map.get(o.assigned_brigade_id, "")
        total = sum(
            (float(ln.qty or 0) * float(ln.unit_price or 0) for ln in (r.lines or [])),
            0.0,
        )
        rows.append(
            [
                r.id,
                o.order_number if o else r.order_id,
                cname,
                cphone or "",
                bname,
                r.status,
                total,
                _dt(r.created_at),
                _dt(r.confirmed_at),
            ]
        )
    return _xlsx_response(
        build_xlsx(headers, rows, sheet_name="Material sorovlar"),
        "material_sorovlar.xlsx",
    )


@router.get("/brigades.xlsx", dependencies=[Depends(require_any_role({Role.ADMIN}))])
async def export_brigades(
    db: DbSession,
    user: CurrentUser,
    search: str | None = None,
    active_only: bool = True,
):
    q = select(Brigade)
    if active_only:
        q = q.where(Brigade.is_active.is_(True))
    term = (search or "").strip()
    if term:
        like = f"%{term}%"
        q = q.where(
            or_(
                Brigade.name.ilike(like),
                Brigade.leader_name.ilike(like),
                Brigade.phone.ilike(like),
            )
        )
    brigades = list((await db.execute(q.order_by(Brigade.name).limit(2000))).scalars().all())
    counts = dict(
        (
            await db.execute(
                select(BrigadeMember.brigade_id, func.count(BrigadeMember.id))
                .where(BrigadeMember.is_active.is_(True))
                .group_by(BrigadeMember.brigade_id)
            )
        ).all()
    )
    headers = ["ID", "Nomi", "Rahbar", "Telefon", "A'zolar", "Faol", "Izoh"]
    rows = [
        [
            b.id,
            b.name,
            b.leader_name or "",
            b.phone or "",
            int(counts.get(b.id, 0)),
            b.is_active,
            b.notes or "",
        ]
        for b in brigades
    ]
    return _xlsx_response(build_xlsx(headers, rows, sheet_name="Brigadalar"), "brigadalar.xlsx")


@router.get(
    "/categories.xlsx",
    dependencies=[Depends(require_any_role({Role.ADMIN, Role.WAREHOUSE}))],
)
async def export_categories(
    db: DbSession,
    user: CurrentUser,
    search: str | None = None,
    active_only: bool = True,
):
    q = select(ProductCategory)
    if active_only:
        q = q.where(ProductCategory.is_active.is_(True))
    term = (search or "").strip()
    if term:
        like = f"%{term}%"
        q = q.where(
            or_(ProductCategory.name.ilike(like), ProductCategory.key.ilike(like))
        )
    cats = list(
        (await db.execute(q.order_by(ProductCategory.sort_order, ProductCategory.name).limit(2000))).scalars().all()
    )
    headers = ["ID", "Kalit", "Nomi", "Tavsif", "Tartib", "Faol"]
    rows = [
        [c.id, c.key, c.name, c.description or "", c.sort_order, c.is_active]
        for c in cats
    ]
    return _xlsx_response(build_xlsx(headers, rows, sheet_name="Kategoriyalar"), "kategoriyalar.xlsx")


@router.get(
    "/products.xlsx",
    dependencies=[Depends(require_any_role(WAREHOUSE_WRITE))],
)
async def export_products(
    db: DbSession,
    user: CurrentUser,
    search: str | None = None,
    category: str | None = None,
    active_only: bool = True,
):
    q = select(WarehouseItem)
    if active_only:
        q = q.where(WarehouseItem.is_active.is_(True))
    term = (search or "").strip()
    if term:
        q = q.where(WarehouseItem.name.ilike(f"%{term}%"))
    cat = (category or "").strip()
    if cat:
        q = q.where(WarehouseItem.category == cat)
    items = list(
        (await db.execute(q.order_by(WarehouseItem.name).limit(5000))).scalars().all()
    )
    headers = [
        "ID",
        "Nomi",
        "Kategoriya",
        "Birlik",
        "Kirim narxi",
        "Sotuv narxi",
        "Zaxira",
        "Faol",
    ]
    rows = [
        [
            i.id,
            i.name,
            i.category or "",
            i.unit or "",
            _dec(i.cost_price),
            _dec(i.sell_price),
            _dec(i.stock_qty),
            i.is_active,
        ]
        for i in items
    ]
    return _xlsx_response(build_xlsx(headers, rows, sheet_name="Mahsulotlar"), "mahsulotlar.xlsx")


@router.get(
    "/styles.xlsx",
    dependencies=[Depends(require_any_role({Role.ADMIN, Role.WAREHOUSE}))],
)
async def export_styles(
    db: DbSession,
    user: CurrentUser,
    search: str | None = None,
    active_only: bool = True,
):
    q = select(Style)
    if active_only:
        q = q.where(Style.is_active.is_(True))
    term = (search or "").strip()
    if term:
        like = f"%{term}%"
        q = q.where(or_(Style.name.ilike(like), Style.notes.ilike(like)))
    styles = list(
        (await db.execute(q.order_by(Style.name).limit(2000))).scalars().all()
    )
    headers = ["ID", "Nomi", "Izoh", "Rasmlar soni", "Faol"]
    rows = [
        [
            s.id,
            s.name,
            s.notes or "",
            len(s.image_urls or []) if isinstance(s.image_urls, list) else (1 if s.image_url else 0),
            s.is_active,
        ]
        for s in styles
    ]
    return _xlsx_response(build_xlsx(headers, rows, sheet_name="Fasonlar"), "fasonlar.xlsx")


@router.get(
    "/staff.xlsx",
    dependencies=[Depends(require_any_role({Role.ADMIN}))],
)
async def export_staff(
    db: DbSession,
    user: CurrentUser,
    role: str | None = None,
    search: str | None = None,
):
    q = select(User, Brigade.name).outerjoin(Brigade, Brigade.id == User.brigade_id)
    if role:
        q = q.where(User.role == role)
    term = (search or "").strip()
    if term:
        like = f"%{term}%"
        q = q.where(
            or_(
                User.full_name.ilike(like),
                User.username.ilike(like),
                User.phone.ilike(like),
            )
        )
    rows_db = (
        await db.execute(q.order_by(User.full_name).limit(2000))
    ).all()
    headers = ["ID", "F.I.Sh.", "Telefon", "Login", "Rol", "Brigada", "Faol"]
    rows = [
        [
            u.id,
            u.full_name,
            u.phone or "",
            u.username,
            u.role,
            brigade_name or "",
            u.is_active,
        ]
        for u, brigade_name in rows_db
    ]
    return _xlsx_response(build_xlsx(headers, rows, sheet_name="Xodimlar"), "xodimlar.xlsx")
