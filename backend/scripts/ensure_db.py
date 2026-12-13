"""Create PostgreSQL database if missing (connects to postgres maintenance DB)."""
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import asyncpg

from app.core.config import settings


async def main() -> None:
    conn = await asyncpg.connect(
        host=settings.db_host,
        port=settings.db_port,
        user=settings.db_user,
        password=settings.db_password,
        database="postgres",
        ssl=False,
    )
    try:
        exists = await conn.fetchval(
            "SELECT 1 FROM pg_database WHERE datname = $1", settings.db_name
        )
        if exists:
            print(f"Database already exists: {settings.db_name}")
        else:
            await conn.execute(f'CREATE DATABASE "{settings.db_name}" OWNER "{settings.db_user}"')
            print(f"Created database: {settings.db_name}")
    finally:
        await conn.close()


if __name__ == "__main__":
    asyncio.run(main())
