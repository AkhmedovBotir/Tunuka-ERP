from decimal import Decimal, ROUND_HALF_UP

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.finance import FinanceAllocation, FinanceSplitRule
from app.models.payment import Payment


class FinanceSplitError(Exception):
    pass


async def get_active_rules(db: AsyncSession) -> list[FinanceSplitRule]:
    result = await db.execute(
        select(FinanceSplitRule)
        .where(FinanceSplitRule.is_active.is_(True))
        .order_by(FinanceSplitRule.sort_order, FinanceSplitRule.id)
    )
    return list(result.scalars().all())


async def validate_rules_total(db: AsyncSession) -> Decimal:
    rules = await get_active_rules(db)
    total = sum((r.percentage for r in rules), start=Decimal("0"))
    if rules and total != Decimal("100"):
        raise FinanceSplitError(f"Active split rules must total 100%, got {total}")
    return total


def split_amount(amount: Decimal, rules: list[FinanceSplitRule]) -> list[tuple[FinanceSplitRule, Decimal]]:
    if not rules:
        return []
    total_pct = sum(r.percentage for r in rules)
    if total_pct != Decimal("100"):
        raise FinanceSplitError(f"Rules must total 100%, got {total_pct}")

    parts: list[tuple[FinanceSplitRule, Decimal]] = []
    allocated = Decimal("0")
    for i, rule in enumerate(rules):
        if i == len(rules) - 1:
            share = amount - allocated
        else:
            share = (amount * rule.percentage / Decimal("100")).quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            )
            allocated += share
        parts.append((rule, share))
    return parts


async def allocate_payment(
    db: AsyncSession,
    payment: Payment,
    manual: list[tuple[str, Decimal]] | None = None,
) -> list[FinanceAllocation]:
    """
    Allocate a payment into finance buckets.
    If `manual` is provided, admin-defined lines are used (must sum to payment.amount).
    Otherwise no automatic allocation is written — admin must allocate later.
    """
    allocations: list[FinanceAllocation] = []

    if manual:
        total = sum((amt for _, amt in manual), start=Decimal("0")).quantize(Decimal("0.01"))
        if total != payment.amount.quantize(Decimal("0.01")):
            raise FinanceSplitError(
                f"Taqsimot jami {total} to'lov summasiga ({payment.amount}) teng emas"
            )
        for category_key, amount in manual:
            alloc = FinanceAllocation(
                payment_id=payment.id,
                rule_id=await _resolve_rule_id(db, category_key),
                category_key=category_key,
                amount=amount,
            )
            db.add(alloc)
            allocations.append(alloc)
        return allocations

    return allocations


async def _resolve_rule_id(db: AsyncSession, category_key: str) -> int:
    result = await db.execute(
        select(FinanceSplitRule).where(FinanceSplitRule.category_key == category_key)
    )
    rule = result.scalar_one_or_none()
    if rule is None:
        # Create a lightweight rule so FK stays valid for ad-hoc admin categories
        rule = FinanceSplitRule(
            category_key=category_key,
            category_label=category_key,
            percentage=Decimal("0"),
            is_active=False,
            sort_order=99,
        )
        db.add(rule)
        await db.flush()
    return rule.id
