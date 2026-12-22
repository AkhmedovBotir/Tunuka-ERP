from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select

from app.core.dependencies import CurrentUser, DbSession, require_any_role
from app.core.permissions import Role
from app.models.brigade import Brigade, BrigadeMember
from app.models.order import Order
from app.models.client import Client
from app.schemas.brigade import (
    BrigadeActiveOrderOut,
    BrigadeCreate,
    BrigadeMemberCreate,
    BrigadeMemberOut,
    BrigadeMemberUpdate,
    BrigadeOut,
    BrigadeUpdate,
)
from app.services.kpi_service import brigade_kpi

router = APIRouter(prefix="/brigades", tags=["brigades"])

ACTIVE_ORDER_STATUSES = (
    "new_measurement",
    "advance_paid",
    "cutting_in_warehouse",
    "installing",
    "debt_pending",
)


async def _availability_map(db: DbSession) -> dict[int, dict]:
    today = date.today()
    result = await db.execute(
        select(
            Order.assigned_brigade_id,
            func.count(Order.id),
            func.max(Order.target_completion_date),
        )
        .where(
            Order.assigned_brigade_id.is_not(None),
            Order.status.in_(ACTIVE_ORDER_STATUSES),
        )
        .group_by(Order.assigned_brigade_id)
    )
    out: dict[int, dict] = {}
    for brigade_id, count, busy_until in result.all():
        if brigade_id is None:
            continue
        free_from = (busy_until + timedelta(days=1)) if busy_until else today
        out[int(brigade_id)] = {
            "active_orders_count": int(count or 0),
            "busy_until": busy_until,
            "free_from": free_from,
            "is_busy": bool(count and (busy_until is None or busy_until >= today)),
        }
    return out


def _to_brigade_out(brigade: Brigade, avail: dict | None = None) -> BrigadeOut:
    a = avail or {}
    return BrigadeOut.model_validate(brigade).model_copy(
        update={
            "active_orders_count": a.get("active_orders_count", 0),
            "busy_until": a.get("busy_until"),
            "free_from": a.get("free_from"),
            "is_busy": a.get("is_busy", False),
        }
    )


@router.get("", response_model=list[BrigadeOut])
async def list_brigades(db: DbSession, user: CurrentUser, active_only: bool = True):
    q = select(Brigade)
    if active_only:
        q = q.where(Brigade.is_active.is_(True))
    result = await db.execute(q.order_by(Brigade.name))
    brigades = list(result.scalars().all())
    avail = await _availability_map(db)
    return [_to_brigade_out(b, avail.get(b.id)) for b in brigades]


@router.post("", response_model=BrigadeOut, dependencies=[Depends(require_any_role({Role.ADMIN}))])
async def create_brigade(body: BrigadeCreate, db: DbSession, user: CurrentUser):
    data = body.model_dump()
    members_data = data.pop("members", []) or []
    brigade = Brigade(**data)
    db.add(brigade)
    await db.flush()
    for m in members_data:
        name = (m.get("full_name") or "").strip()
        if not name:
            continue
        db.add(
            BrigadeMember(
                brigade_id=brigade.id,
                full_name=name,
                phone=(m.get("phone") or None),
                role_title=(m.get("role_title") or None),
                is_active=bool(m.get("is_active", True)),
            )
        )
    await db.commit()
    await db.refresh(brigade)
    return _to_brigade_out(brigade)


@router.get("/{brigade_id}", response_model=BrigadeOut)
async def get_brigade(brigade_id: int, db: DbSession, user: CurrentUser):
    brigade = await db.get(Brigade, brigade_id)
    if brigade is None:
        raise HTTPException(status_code=404, detail="Brigada topilmadi")
    avail = await _availability_map(db)
    return _to_brigade_out(brigade, avail.get(brigade.id))


@router.patch("/{brigade_id}", response_model=BrigadeOut, dependencies=[Depends(require_any_role({Role.ADMIN}))])
async def update_brigade(brigade_id: int, body: BrigadeUpdate, db: DbSession, user: CurrentUser):
    brigade = await db.get(Brigade, brigade_id)
    if brigade is None:
        raise HTTPException(status_code=404, detail="Brigada topilmadi")
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(brigade, k, v)
    await db.commit()
    await db.refresh(brigade)
    avail = await _availability_map(db)
    return _to_brigade_out(brigade, avail.get(brigade.id))


@router.delete("/{brigade_id}", dependencies=[Depends(require_any_role({Role.ADMIN}))])
async def delete_brigade(brigade_id: int, db: DbSession):
    brigade = await db.get(Brigade, brigade_id)
    if brigade is None:
        raise HTTPException(status_code=404, detail="Brigada topilmadi")
    active = await db.execute(
        select(func.count(Order.id)).where(
            Order.assigned_brigade_id == brigade_id,
            Order.status.in_(ACTIVE_ORDER_STATUSES),
        )
    )
    if int(active.scalar_one() or 0) > 0:
        raise HTTPException(
            status_code=400,
            detail="Band brigadani o'chirib bo'lmaydi — avval buyurtmalarni yakunlang yoki qayta biriktiring",
        )
    brigade.is_active = False
    await db.commit()
    return {"ok": True}


@router.get("/{brigade_id}/active-orders", response_model=list[BrigadeActiveOrderOut])
async def list_brigade_active_orders(brigade_id: int, db: DbSession, user: CurrentUser):
    if await db.get(Brigade, brigade_id) is None:
        raise HTTPException(status_code=404, detail="Brigada topilmadi")
    result = await db.execute(
        select(
            Order.id,
            Order.order_number,
            Order.status,
            Order.style_name,
            Order.scheduled_start_date,
            Order.target_completion_date,
            Client.full_name,
        )
        .outerjoin(Client, Client.id == Order.client_id)
        .where(
            Order.assigned_brigade_id == brigade_id,
            Order.status.in_(ACTIVE_ORDER_STATUSES),
        )
        .order_by(Order.target_completion_date.asc().nulls_last(), Order.id.desc())
    )
    return [
        BrigadeActiveOrderOut(
            id=row[0],
            order_number=row[1],
            status=row[2],
            style_name=row[3],
            scheduled_start_date=row[4],
            target_completion_date=row[5],
            client_name=row[6],
        )
        for row in result.all()
    ]


@router.get("/{brigade_id}/members", response_model=list[BrigadeMemberOut])
async def list_members(brigade_id: int, db: DbSession, user: CurrentUser):
    result = await db.execute(select(BrigadeMember).where(BrigadeMember.brigade_id == brigade_id))
    return list(result.scalars().all())


@router.post(
    "/{brigade_id}/members",
    response_model=BrigadeMemberOut,
    dependencies=[Depends(require_any_role({Role.ADMIN}))],
)
async def add_member(brigade_id: int, body: BrigadeMemberCreate, db: DbSession, user: CurrentUser):
    if await db.get(Brigade, brigade_id) is None:
        raise HTTPException(status_code=404, detail="Brigada topilmadi")
    member = BrigadeMember(brigade_id=brigade_id, **body.model_dump())
    db.add(member)
    await db.commit()
    await db.refresh(member)
    return member


@router.patch(
    "/{brigade_id}/members/{member_id}",
    response_model=BrigadeMemberOut,
    dependencies=[Depends(require_any_role({Role.ADMIN}))],
)
async def update_member(
    brigade_id: int,
    member_id: int,
    body: BrigadeMemberUpdate,
    db: DbSession,
):
    member = await db.get(BrigadeMember, member_id)
    if member is None or member.brigade_id != brigade_id:
        raise HTTPException(status_code=404, detail="Brigada a'zosi topilmadi")
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(member, k, v)
    await db.commit()
    await db.refresh(member)
    return member


@router.delete(
    "/{brigade_id}/members/{member_id}",
    dependencies=[Depends(require_any_role({Role.ADMIN}))],
)
async def delete_member(brigade_id: int, member_id: int, db: DbSession):
    member = await db.get(BrigadeMember, member_id)
    if member is None or member.brigade_id != brigade_id:
        raise HTTPException(status_code=404, detail="Brigada a'zosi topilmadi")
    await db.delete(member)
    await db.commit()
    return {"ok": True}


@router.get("/{brigade_id}/kpi")
async def brigade_kpi_endpoint(brigade_id: int, db: DbSession, user: CurrentUser):
    kpi = await brigade_kpi(db, brigade_id)
    if user.role != Role.ADMIN:
        kpi.pop("total_revenue_collected", None)
    if "total_revenue_collected" in kpi:
        kpi["revenue"] = kpi["total_revenue_collected"]
    kpi.setdefault("issues_count", 0)
    avail = await _availability_map(db)
    kpi.update(avail.get(brigade_id, {"active_orders_count": 0, "is_busy": False}))
    return kpi
