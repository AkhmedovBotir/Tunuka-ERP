from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from app.api.v1 import api_router
from app.api.v1.orders import ensure_orders_schema
from app.api.v1.styles import ensure_styles_schema
from app.api.v1.warehouse import ensure_warehouse_schema
from app.core.config import settings
from app.core.database import engine, init_db
from app.services.telegram_bot import restart_telegram_poller, stop_telegram_poller


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db()
    # Serialize bootstrap across Gunicorn workers.
    async with engine.begin() as conn:
        await conn.execute(text("SELECT pg_advisory_xact_lock(874320261)"))
        await ensure_styles_schema(conn)
        await ensure_orders_schema(conn)
        await ensure_warehouse_schema(conn)
    upload_root = Path(settings.upload_dir)
    if not upload_root.is_absolute():
        upload_root = Path(__file__).resolve().parents[1] / upload_root
    (upload_root / "styles").mkdir(parents=True, exist_ok=True)
    (upload_root / "landing").mkdir(parents=True, exist_ok=True)
    await restart_telegram_poller()
    try:
        yield
    finally:
        await stop_telegram_poller()
        # Reload / shutdownda connection poolni toza yopish (Windows pending task ogohlantirishini kamaytiradi)
        await engine.dispose()


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.app_name,
        debug=settings.debug,
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(api_router, prefix=settings.api_prefix)

    @app.get("/", include_in_schema=False)
    async def root() -> dict[str, str]:
        return {
            "service": settings.app_name,
            "api": settings.api_prefix,
            "docs": "/docs",
            "health": f"{settings.api_prefix}/health",
        }

    upload_root = Path(settings.upload_dir)
    if not upload_root.is_absolute():
        upload_root = Path(__file__).resolve().parents[1] / upload_root
    upload_root.mkdir(parents=True, exist_ok=True)
    app.mount("/uploads", StaticFiles(directory=str(upload_root)), name="uploads")

    return app


app = create_app()