"""
Tunika ERP backend (dev).

Ishga tushirish:
  .\\.venv\\Scripts\\python run.py

Faqat `app/` kuzatiladi, reload debounce bor, konsol loglari toza.
"""

from __future__ import annotations

import os
import sys
import warnings
from pathlib import Path

# Windows reloadda uvicorn child process ogohlantirishlari
warnings.filterwarnings("ignore", category=RuntimeWarning, module=r"uvicorn\..*")
warnings.filterwarnings(
    "ignore",
    message=r".*Server\.serve.*never awaited.*",
)
warnings.filterwarnings(
    "ignore",
    message=r".*coroutine 'Server\.serve' was never awaited.*",
)
os.environ.setdefault("PYTHONWARNINGS", "ignore::RuntimeWarning")

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


def main() -> None:
    import uvicorn

    from app.core.config import settings
    from dev_logging import LOGGING_CONFIG

    app_dir = ROOT / "app"
    uvicorn.run(
        "app.main:app",
        host=settings.server_host,
        port=settings.server_port,
        reload=True,
        reload_dirs=[str(app_dir)],
        reload_includes=["*.py"],
        reload_excludes=[
            "*/__pycache__/*",
            "*.pyc",
            "*.pyo",
            ".venv/*",
            "uploads/*",
            "alembic/*",
            "scripts/*",
        ],
        # Ko‘p fayl birga saqlanganda ketma-ket reloadni yumshatadi
        reload_delay=0.75,
        log_config=LOGGING_CONFIG,
        access_log=True,
        use_colors=True,
    )


if __name__ == "__main__":
    main()
