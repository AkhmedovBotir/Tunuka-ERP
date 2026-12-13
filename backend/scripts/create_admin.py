"""
Create (or reset) the default admin user.

Usage:
  .\\.venv\\Scripts\\python scripts\\create_admin.py
  .\\.venv\\Scripts\\python scripts\\create_admin.py --username admin --password admin123
"""
import argparse
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select

from app.core.database import SessionLocal, init_db
from app.core.security import hash_password
from app.models.user import User


async def create_admin(username: str, password: str, full_name: str) -> None:
    await init_db()
    async with SessionLocal() as session:
        result = await session.execute(select(User).where(User.username == username))
        user = result.scalar_one_or_none()
        if user is None:
            user = User(
                username=username,
                full_name=full_name,
                phone=None,
                password_hash=hash_password(password),
                role="admin",
                is_active=True,
            )
            session.add(user)
            await session.commit()
            print(f"Created admin user: {username}")
        else:
            user.password_hash = hash_password(password)
            user.role = "admin"
            user.is_active = True
            user.full_name = full_name
            await session.commit()
            print(f"Updated admin user: {username}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Create Tunika ERP admin user")
    parser.add_argument("--username", default="admin")
    parser.add_argument("--password", default="admin123")
    parser.add_argument("--full-name", default="System Admin")
    args = parser.parse_args()
    asyncio.run(create_admin(args.username, args.password, args.full_name))


if __name__ == "__main__":
    main()
