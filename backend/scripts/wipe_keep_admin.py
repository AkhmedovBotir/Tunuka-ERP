"""Wipe business data; keep only admin user (+ minimal company settings)."""
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select, text

from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.settings import CompanySetting
from app.models.user import User

# DELETE order: children → parents (no TRUNCATE CASCADE — it would wipe users via brigades FK)
DELETE_TABLES = [
    "finance_allocations",
    "finance_transactions",
    "debts",
    "payments",
    "order_photos",
    "order_brigade_transfers",
    "orders",
    "stock_movements",
    "warehouse_items",
    "brigade_members",
    "audit_logs",
    "clients",
    "finance_split_rules",
    "product_categories",
    "brigades",
]


async def ensure_admin(session) -> User:
    admin = (
        await session.execute(select(User).where(User.username == "admin"))
    ).scalar_one_or_none()
    if admin is None:
        admin = User(
            full_name="Administrator",
            phone=None,
            username="admin",
            password_hash=hash_password("admin123"),
            role="admin",
            brigade_id=None,
            is_active=True,
        )
        session.add(admin)
        await session.flush()
        print("Created admin / admin123")
    else:
        admin.role = "admin"
        admin.is_active = True
        admin.brigade_id = None
        admin.password_hash = hash_password("admin123")
        if not admin.full_name:
            admin.full_name = "Administrator"
        print(f"Keeping admin id={admin.id}")
    return admin


async def main() -> None:
    async with SessionLocal() as session:
        await session.execute(text("UPDATE users SET brigade_id = NULL"))
        admin = await ensure_admin(session)
        admin_id = admin.id

        await session.execute(
            text("DELETE FROM users WHERE id <> :admin_id"),
            {"admin_id": admin_id},
        )

        for table in DELETE_TABLES:
            await session.execute(text(f"DELETE FROM {table}"))
            # Reset identity where present
            await session.execute(
                text(
                    "SELECT setval(pg_get_serial_sequence(:tbl, 'id'), 1, false)"
                ),
                {"tbl": table},
            )
            print(f"Cleared {table}")

        await session.execute(text("DELETE FROM company_settings"))
        for key, value in {
            "company_name": "Tunika Group",
            "company_address": "",
            "company_phone": "",
            "receipt_prefix": "NKL",
            "footer_note": "",
            "tunika_meter_m": "1.25",
        }.items():
            session.add(CompanySetting(key=key, value=value))

        await session.commit()

    async with SessionLocal() as check:
        users = (await check.execute(select(User.id, User.username, User.role))).all()
        print("Users left:", users)
        print("Done. Login: admin / admin123")


if __name__ == "__main__":
    asyncio.run(main())
