import asyncio
import traceback

import asyncpg


async def try_conn(label: str, **kwargs) -> None:
    try:
        conn = await asyncpg.connect(timeout=5, **kwargs)
        v = await conn.fetchval("select current_user || '@' || current_database()")
        await conn.close()
        print(f"OK {label} -> {v}")
    except Exception as e:
        print(f"NO {label} -> {type(e).__name__}: {e}")
        if "password" in str(e).lower() or "auth" in str(e).lower():
            traceback.print_exc()


async def main() -> None:
    await try_conn(
        "tunika",
        host="127.0.0.1",
        port=5432,
        user="tunika",
        password="tunika",
        database="postgres",
        ssl=False,
    )
    await try_conn(
        "postgres-empty",
        host="127.0.0.1",
        port=5432,
        user="postgres",
        password="",
        database="postgres",
        ssl=False,
    )


if __name__ == "__main__":
    asyncio.run(main())
