"""
Create PostgreSQL role + database for Tunika ERP.

Usage (PowerShell):
  $env:POSTGRES_ADMIN_PASSWORD = 'your_postgres_password'
  .\\.venv\\Scripts\\python scripts\\setup_db.py
"""
import asyncio
import os
import sys

import asyncpg


ADMIN_USER = os.getenv("POSTGRES_ADMIN_USER", "postgres")
ADMIN_PASSWORD = os.getenv("POSTGRES_ADMIN_PASSWORD", "")
HOST = os.getenv("POSTGRES_HOST", "127.0.0.1")
PORT = int(os.getenv("POSTGRES_PORT", "5432"))

APP_USER = "tunika"
APP_PASSWORD = "tunika"
APP_DB = "tunika_erp"


async def main() -> None:
    if not ADMIN_PASSWORD:
        print(
            "Set POSTGRES_ADMIN_PASSWORD to your local postgres superuser password.",
            file=sys.stderr,
        )
        sys.exit(1)

    conn = await asyncpg.connect(
        host=HOST,
        port=PORT,
        user=ADMIN_USER,
        password=ADMIN_PASSWORD,
        database="postgres",
        ssl=False,
    )
    try:
        row = await conn.fetchval(
            "SELECT 1 FROM pg_roles WHERE rolname = $1", APP_USER
        )
        if not row:
            await conn.execute(
                f"CREATE ROLE {APP_USER} LOGIN PASSWORD '{APP_PASSWORD}'"
            )
            print(f"Created role {APP_USER}")
        else:
            await conn.execute(f"ALTER ROLE {APP_USER} PASSWORD '{APP_PASSWORD}'")
            print(f"Updated password for role {APP_USER}")

        exists = await conn.fetchval(
            "SELECT 1 FROM pg_database WHERE datname = $1", APP_DB
        )
        if not exists:
            await conn.execute(
                f"CREATE DATABASE {APP_DB} OWNER {APP_USER} ENCODING 'UTF8'"
            )
            print(f"Created database {APP_DB}")
        else:
            print(f"Database {APP_DB} already exists")
    finally:
        await conn.close()

    print("Done. Next: alembic upgrade head && python -m app.seed")


if __name__ == "__main__":
    asyncio.run(main())
