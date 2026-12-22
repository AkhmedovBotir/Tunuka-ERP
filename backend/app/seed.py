"""
Idempotent database seed. Run: python -m app.seed
"""
import asyncio
from decimal import Decimal

from sqlalchemy import select

from app.core.database import SessionLocal, init_db
from app.core.security import hash_password
from app.models.brigade import Brigade, BrigadeMember
from app.models.client import Client
from app.models.finance import FinanceSplitRule
from app.models.order import Order
from app.models.category import ProductCategory
from app.models.settings import CompanySetting
from app.models.user import User
from app.models.warehouse import WarehouseItem
from app.services.receipt import generate_order_number


async def _get_or_create_user(
    session,
    *,
    username: str,
    defaults: dict,
) -> User:
    result = await session.execute(select(User).where(User.username == username))
    user = result.scalar_one_or_none()
    if user:
        return user
    user = User(username=username, **defaults)
    session.add(user)
    await session.flush()
    return user


async def seed() -> None:
    await init_db()
    async with SessionLocal() as session:
        brigades: list[Brigade] = []
        for i in range(1, 5):
            name = f"{i}-brigada"
            result = await session.execute(select(Brigade).where(Brigade.name == name))
            brigade = result.scalar_one_or_none()
            if brigade is None:
                brigade = Brigade(name=name, leader_name=f"Leader {i}", phone=f"+9989000000{i:02d}")
                session.add(brigade)
                await session.flush()
            brigades.append(brigade)

        admin = await _get_or_create_user(
            session,
            username="admin",
            defaults={
                "full_name": "System Admin",
                "phone": "+998901234567",
                "password_hash": hash_password("admin123"),
                "role": "admin",
                "is_active": True,
            },
        )
        warehouse_user = await _get_or_create_user(
            session,
            username="omborchi",
            defaults={
                "full_name": "Warehouse Operator",
                "phone": "+998901234568",
                "password_hash": hash_password("omborchi123"),
                "role": "warehouse",
                "is_active": True,
            },
        )
        # Brigadir login yo'q — brigadalar admin panelidan boshqariladi
        for b in brigades[:2]:
            result = await session.execute(
                select(BrigadeMember).where(
                    BrigadeMember.brigade_id == b.id,
                    BrigadeMember.full_name == "Default Usta",
                )
            )
            if result.scalar_one_or_none() is None:
                session.add(
                    BrigadeMember(
                        brigade_id=b.id,
                        full_name="Default Usta",
                        phone="+998901111111",
                        role_title="Usta",
                    )
                )

        tonika_specs = [
            ("Tonika 0.45 White", "0.45", "Oq", "Zavod A", Decimal("1200")),
            ("Tonika 0.50 Brown", "0.50", "Jigarrang", "Zavod B", Decimal("980")),
            ("Tonika 0.40 Green", "0.40", "Yashil", "Zavod A", Decimal("750")),
            ("Tonika 0.55 Grey", "0.55", "Kulrang", "Zavod C", Decimal("600")),
            ("Tonika 0.45 Red", "0.45", "Qizil", "Zavod B", Decimal("500")),
        ]
        for name, thickness, color, factory, stock in tonika_specs:
            result = await session.execute(select(WarehouseItem).where(WarehouseItem.name == name))
            if result.scalar_one_or_none() is None:
                session.add(
                    WarehouseItem(
                        name=name,
                        category="tonika",
                        tonika_type=f"Type-{thickness}",
                        thickness_mm=Decimal(thickness),
                        color=color,
                        factory_name=factory,
                        unit="m2",
                        default_width_m=Decimal("1.25"),
                        cost_price=Decimal("45000"),
                        sell_price=Decimal("65000"),
                        purchase_type="cash",
                        stock_qty=stock,
                        min_stock_alert=Decimal("100"),
                    )
                )

        accessories = [
            ("Germetik silikon", "shtuk", Decimal("200")),
            ("Mix samorez", "pack", Decimal("80")),
            ("L-reyka", "meter", Decimal("500")),
        ]
        for name, unit, stock in accessories:
            result = await session.execute(select(WarehouseItem).where(WarehouseItem.name == name))
            if result.scalar_one_or_none() is None:
                session.add(
                    WarehouseItem(
                        name=name,
                        category="accessory",
                        unit=unit,
                        cost_price=Decimal("5000"),
                        sell_price=Decimal("8000"),
                        stock_qty=stock,
                        min_stock_alert=Decimal("20"),
                    )
                )

        split_rules = [
            ("tonika", "Tonika", Decimal("50"), 1),
            ("ustanovka", "Ustanovka", Decimal("20"), 2),
            ("foyda", "Foyda", Decimal("20"), 3),
            ("marketing", "Marketing", Decimal("10"), 4),
        ]
        for key, label, pct, order in split_rules:
            result = await session.execute(
                select(FinanceSplitRule).where(FinanceSplitRule.category_key == key)
            )
            if result.scalar_one_or_none() is None:
                session.add(
                    FinanceSplitRule(
                        category_key=key,
                        category_label=label,
                        percentage=pct,
                        is_active=True,
                        sort_order=order,
                    )
                )

        client_names = [
            ("Ali Karimov", "+998901122334", "instagram"),
            ("Dilnoza Rahimova", "+998903344556", "walk_in"),
        ]
        clients: list[Client] = []
        for full_name, phone, source in client_names:
            result = await session.execute(select(Client).where(Client.phone == phone))
            client = result.scalar_one_or_none()
            if client is None:
                client = Client(full_name=full_name, phone=phone, source=source)
                session.add(client)
                await session.flush()
            clients.append(client)

        result = await session.execute(select(Order).where(Order.order_number == "ORD-SEED-0001"))
        if result.scalar_one_or_none() is None:
            session.add(
                Order(
                    order_number=generate_order_number(1),
                    client_id=clients[0].id,
                    assigned_brigade_id=brigades[0].id,
                    status="advance_paid",
                    style_name="Klassik fason",
                    measurements_summary="4m x 5m, eni 1.25m",
                    total_amount=Decimal("10000000"),
                    advance_amount=Decimal("3000000"),
                    paid_amount=Decimal("3000000"),
                    debt_amount=Decimal("7000000"),
                    created_by_id=admin.id,
                )
            )

        for key, name, desc, order in (
            ("tonika", "Tunika", "Asosiy tunika mahsulotlari", 1),
            ("accessory", "Aksessuar", "Aksessuar va qo'shimcha materiallar", 2),
        ):
            exists = await session.execute(
                select(ProductCategory).where(ProductCategory.key == key)
            )
            if exists.scalar_one_or_none() is None:
                session.add(
                    ProductCategory(
                        key=key,
                        name=name,
                        description=desc,
                        sort_order=order,
                        is_active=True,
                    )
                )

        company_defaults = {
            "company_name": "Tunika Group",
            "receipt_header": "Nakladnoy",
            "receipt_prefix": "NKL",
            "company_phone": "+998901234567",
            "company_address": "Toshkent",
            "footer_note": "",
            "tunika_meter_m": "1.25",
            "receipt_width_mm": "58",
            "printer_name": "",
        }
        for key, value in company_defaults.items():
            result = await session.execute(select(CompanySetting).where(CompanySetting.key == key))
            if result.scalar_one_or_none() is None:
                session.add(CompanySetting(key=key, value=value))

        await session.commit()
        print(
            "Seed complete.",
            f"admin={admin.username}",
            f"omborchi={warehouse_user.username}",
        )


def main() -> None:
    asyncio.run(seed())


if __name__ == "__main__":
    main()