from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select

from app.core.dependencies import CurrentUser, DbSession, require_any_role
from app.core.permissions import FINANCE_ROLES
from app.models.finance import FinanceAllocation, FinanceSplitRule, FinanceTransaction
from app.models.order import Order
from app.models.payment import Payment
from app.schemas.finance import (
    AllocationOut,
    FinanceTransactionCreate,
    FinanceTransactionOut,
    SplitPreviewRequest,
    SplitPreviewResponse,
    SplitRuleCreate,
    SplitRuleOut,
    SplitRuleUpdate,
)
from app.schemas.payment import AllocationLine
from app.services.finance_splitter import (
    FinanceSplitError,
    allocate_payment,
    get_active_rules,
    split_amount,
    validate_rules_total,
)
from app.services.finance_summary import (
    compute_balance,
    get_finance_stats,
    get_order_finance_detail,
    get_orders_and_pos_summary,
)

router = APIRouter(prefix="/finance", tags=["finance"], dependencies=[Depends(require_any_role(FINANCE_ROLES))])


class BulkRulesUpdate(BaseModel):
    rules: list[dict]


class ManualAllocateRequest(BaseModel):
    allocations: list[AllocationLine] = Field(min_length=1)


@router.get("/rules", response_model=list[SplitRuleOut])
@router.get("/split-rules", response_model=list[SplitRuleOut], include_in_schema=False)
async def list_rules(db: DbSession):
    result = await db.execute(select(FinanceSplitRule).order_by(FinanceSplitRule.sort_order))
    return list(result.scalars().all())


@router.post("/rules", response_model=SplitRuleOut)
async def create_rule(body: SplitRuleCreate, db: DbSession, user: CurrentUser):
    rule = FinanceSplitRule(**body.model_dump())
    db.add(rule)
    await db.commit()
    await db.refresh(rule)
    return rule


@router.put("/rules", response_model=list[SplitRuleOut])
@router.put("/split-rules", response_model=list[SplitRuleOut], include_in_schema=False)
async def bulk_update_rules(body: BulkRulesUpdate, db: DbSession):
    """Buyurtma ortiqcha summasini foizlarga bo‘lish qoidalari (jami 100%)."""
    incoming: list[tuple[str, str, Decimal, bool, int]] = []
    for idx, item in enumerate(body.rules):
        category_key = str(item.get("category_key", "")).strip().lower()
        label = str(item.get("label") or item.get("category_label") or "").strip()
        if not category_key and label:
            # slug from label
            raw = "".join(ch if ch.isalnum() else "_" for ch in label.lower())
            category_key = "_".join(p for p in raw.split("_") if p)[:64] or f"cat_{idx+1}"
        if not category_key:
            continue
        if not label:
            label = category_key
        percent = Decimal(str(item.get("percent") or item.get("percentage") or 0))
        is_active = bool(item.get("is_active", True))
        sort_order = int(item.get("sort_order") or idx + 1)
        incoming.append((category_key, label, percent, is_active, sort_order))

    active_rows = [row for row in incoming if row[3]]
    if active_rows:
        active_pct = sum((row[2] for row in active_rows), Decimal("0"))
        if active_pct != Decimal("100"):
            raise HTTPException(
                status_code=400,
                detail=f"Faol foizlar jami 100% bo‘lishi kerak (hozir {active_pct})",
            )

    existing = list(
        (
            await db.execute(select(FinanceSplitRule).order_by(FinanceSplitRule.sort_order))
        ).scalars().all()
    )
    by_key = {r.category_key: r for r in existing}
    seen: set[str] = set()
    saved: list[FinanceSplitRule] = []
    for category_key, label, percent, is_active, sort_order in incoming:
        seen.add(category_key)
        rule = by_key.get(category_key)
        if rule is None:
            rule = FinanceSplitRule(
                category_key=category_key,
                category_label=label,
                percentage=percent,
                is_active=is_active,
                sort_order=sort_order,
            )
            db.add(rule)
        else:
            rule.category_label = label
            rule.percentage = percent
            rule.is_active = is_active
            rule.sort_order = sort_order
        saved.append(rule)

    # Ro‘yxatdan chiqarilganlar — nofaol (FK saqlanadi)
    for rule in existing:
        if rule.category_key not in seen:
            rule.is_active = False
            rule.percentage = Decimal("0")

    await db.flush()
    try:
        await validate_rules_total(db)
    except FinanceSplitError as exc:
        await db.rollback()
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    await db.commit()
    result = await db.execute(
        select(FinanceSplitRule)
        .where(FinanceSplitRule.is_active.is_(True))
        .order_by(FinanceSplitRule.sort_order, FinanceSplitRule.id)
    )
    return list(result.scalars().all())


@router.patch("/rules/{rule_id}", response_model=SplitRuleOut)
async def update_rule(rule_id: int, body: SplitRuleUpdate, db: DbSession, user: CurrentUser):
    rule = await db.get(FinanceSplitRule, rule_id)
    if rule is None:
        raise HTTPException(status_code=404, detail="Taqsimot qoidasi topilmadi")
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(rule, k, v)
    await db.commit()
    await db.refresh(rule)
    try:
        await validate_rules_total(db)
    except FinanceSplitError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return rule


@router.post("/preview-split", response_model=SplitPreviewResponse)
@router.post("/split-preview", response_model=SplitPreviewResponse, include_in_schema=False)
async def preview_split(body: SplitPreviewRequest, db: DbSession):
    rules = await get_active_rules(db)
    try:
        parts = split_amount(body.amount, rules)
    except FinanceSplitError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return SplitPreviewResponse(
        amount=body.amount,
        splits=[
            {
                "category_key": r.category_key,
                "label": r.category_label,
                "percent": r.percentage,
                "amount": amt,
            }
            for r, amt in parts
        ],
    )


@router.post("/payments/{payment_id}/allocate", response_model=list[AllocationOut])
async def allocate_existing_payment(
    payment_id: int, body: ManualAllocateRequest, db: DbSession, user: CurrentUser
):
    payment = await db.get(Payment, payment_id)
    if payment is None:
        raise HTTPException(status_code=404, detail="To'lov topilmadi")
    existing = await db.execute(
        select(FinanceAllocation).where(FinanceAllocation.payment_id == payment_id)
    )
    for row in existing.scalars().all():
        await db.delete(row)
    await db.flush()
    try:
        allocs = await allocate_payment(
            db,
            payment,
            manual=[(a.category_key, a.amount) for a in body.allocations],
        )
    except FinanceSplitError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await db.commit()
    for a in allocs:
        await db.refresh(a)
    return allocs


@router.get("/payments/unallocated")
async def unallocated_payments(db: DbSession):
    allocated_ids = select(FinanceAllocation.payment_id).distinct()
    result = await db.execute(
        select(Payment)
        .where(~Payment.id.in_(allocated_ids))
        .order_by(Payment.id.desc())
        .limit(100)
    )
    payments = list(result.scalars().all())
    return [
        {
            "id": p.id,
            "amount": p.amount,
            "order_id": p.order_id,
            "client_id": p.client_id,
            "payment_kind": p.payment_kind,
            "created_at": p.created_at,
        }
        for p in payments
    ]


@router.get("/allocations", response_model=list[AllocationOut])
async def list_allocations(db: DbSession, payment_id: int | None = None, skip: int = 0, limit: int = 100):
    q = select(FinanceAllocation)
    if payment_id:
        q = q.where(FinanceAllocation.payment_id == payment_id)
    result = await db.execute(q.order_by(FinanceAllocation.id.desc()).offset(skip).limit(limit))
    return list(result.scalars().all())


@router.get("/transactions", response_model=list[FinanceTransactionOut])
async def list_transactions(db: DbSession, skip: int = 0, limit: int = 100):
    result = await db.execute(
        select(FinanceTransaction).order_by(FinanceTransaction.id.desc()).offset(skip).limit(limit)
    )
    return list(result.scalars().all())


@router.post("/transactions", response_model=FinanceTransactionOut)
async def create_transaction(body: FinanceTransactionCreate, db: DbSession, user: CurrentUser):
    tx = FinanceTransaction(**body.model_dump(), created_by_id=user.id)
    db.add(tx)
    await db.commit()
    await db.refresh(tx)
    return tx


@router.get("/reports/summary")
async def finance_report(db: DbSession, from_date: date | None = None, to_date: date | None = None):
    pay_q = select(func.coalesce(func.sum(Payment.amount), 0))
    if from_date:
        pay_q = pay_q.where(func.date(Payment.created_at) >= from_date)
    if to_date:
        pay_q = pay_q.where(func.date(Payment.created_at) <= to_date)
    payments_total = await db.execute(pay_q)

    alloc_q = select(FinanceAllocation.category_key, func.sum(FinanceAllocation.amount)).group_by(
        FinanceAllocation.category_key
    )
    alloc_rows = await db.execute(alloc_q)
    by_category = {row[0]: row[1] for row in alloc_rows.all()}

    return {
        "payments_total": payments_total.scalar_one(),
        "allocations_by_category": by_category,
    }


class OrderExpenseCreate(BaseModel):
    amount: Decimal = Field(gt=0)
    category_key: str = Field(default="boshqa", min_length=1, max_length=64)
    description: str | None = None


class CashflowEntryCreate(BaseModel):
    entry_type: str = Field(pattern="^(in|out)$")
    amount: Decimal = Field(gt=0)
    category_key: str = Field(default="boshqa", min_length=1, max_length=64)
    description: str | None = None


@router.get("/orders/{order_id}")
async def order_finance_detail(order_id: int, db: DbSession):
    data = await get_order_finance_detail(db, order_id)
    if data is None:
        raise HTTPException(status_code=404, detail="Buyurtma topilmadi")
    return data


@router.post("/orders/{order_id}/expenses", response_model=FinanceTransactionOut)
async def create_order_expense(
    order_id: int,
    body: OrderExpenseCreate,
    db: DbSession,
    user: CurrentUser,
):
    order = await db.get(Order, order_id)
    if order is None:
        raise HTTPException(status_code=404, detail="Buyurtma topilmadi")
    tx = FinanceTransaction(
        transaction_type="order_expense",
        amount=body.amount,
        category_key=body.category_key.strip(),
        reference_type="order",
        reference_id=order_id,
        description=(body.description or "").strip() or None,
        created_by_id=user.id,
    )
    db.add(tx)
    await db.commit()
    await db.refresh(tx)
    return tx


@router.delete("/transactions/{tx_id}")
async def delete_finance_transaction(tx_id: int, db: DbSession):
    tx = await db.get(FinanceTransaction, tx_id)
    if tx is None:
        raise HTTPException(status_code=404, detail="Yozuv topilmadi")
    if tx.transaction_type not in {"order_expense", "balance_in", "balance_out"}:
        raise HTTPException(status_code=400, detail="Bu yozuvni o'chirish mumkin emas")
    await db.delete(tx)
    await db.commit()
    return {"ok": True}


@router.get("/stats")
async def finance_stats(db: DbSession, period: str = "all"):
    if period not in {"today", "week", "month", "all"}:
        period = "all"
    return await get_finance_stats(db, period=period)


@router.get("/orders-summary")
async def finance_orders_summary(db: DbSession):
    return await get_orders_and_pos_summary(db)


@router.get("/cashflow")
async def finance_cashflow(db: DbSession):
    balance = await compute_balance(db)
    in_rows = (
        await db.execute(
            select(FinanceTransaction)
            .where(FinanceTransaction.transaction_type == "balance_in")
            .order_by(FinanceTransaction.created_at.desc(), FinanceTransaction.id.desc())
            .limit(200)
        )
    ).scalars().all()
    out_rows = (
        await db.execute(
            select(FinanceTransaction)
            .where(FinanceTransaction.transaction_type == "balance_out")
            .order_by(FinanceTransaction.created_at.desc(), FinanceTransaction.id.desc())
            .limit(200)
        )
    ).scalars().all()
    return {
        "balance": balance,
        "in_entries": [FinanceTransactionOut.model_validate(r) for r in in_rows],
        "out_entries": [FinanceTransactionOut.model_validate(r) for r in out_rows],
    }


@router.post("/cashflow", response_model=FinanceTransactionOut)
async def create_cashflow_entry(
    body: CashflowEntryCreate,
    db: DbSession,
    user: CurrentUser,
):
    tx_type = "balance_in" if body.entry_type == "in" else "balance_out"
    tx = FinanceTransaction(
        transaction_type=tx_type,
        amount=body.amount,
        category_key=body.category_key.strip(),
        reference_type="balance",
        description=(body.description or "").strip() or None,
        created_by_id=user.id,
    )
    db.add(tx)
    await db.commit()
    await db.refresh(tx)
    return tx