"""Dev konsol loglari — run.py tomonidan yuklanadi (app/ reloadiga bog‘lanmaydi)."""

from __future__ import annotations

import logging


# Brauzer / DevTools probe so‘rovlari — konsolni iflos qilmasin
_SKIP_ACCESS_PATHS = {
    "/",
    "/favicon.ico",
    "/json/version",
    "/json/list",
    "/.well-known/appspecific/com.chrome.devtools.json",
}


class SkipProbeAccessFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        # Uvicorn access: args = (client_addr, method, full_path, http_version, status_code)
        args = record.args
        if not isinstance(args, tuple) or len(args) < 5:
            return True
        path = str(args[2] or "").split("?", 1)[0]
        if path in _SKIP_ACCESS_PATHS:
            return False
        if path.endswith("/favicon.ico"):
            return False
        return True


LOGGING_CONFIG: dict = {
    "version": 1,
    "disable_existing_loggers": False,
    "filters": {
        "skip_probes": {
            "()": "dev_logging.SkipProbeAccessFilter",
        },
    },
    "formatters": {
        "default": {
            "()": "uvicorn.logging.DefaultFormatter",
            "fmt": "%(levelprefix)s%(asctime)s · %(message)s",
            "datefmt": "%H:%M:%S",
            "use_colors": True,
        },
        "access": {
            "()": "uvicorn.logging.AccessFormatter",
            "fmt": '%(levelprefix)s%(asctime)s · %(client_addr)s · "%(request_line)s" %(status_code)s',
            "datefmt": "%H:%M:%S",
            "use_colors": True,
        },
    },
    "handlers": {
        "default": {
            "formatter": "default",
            "class": "logging.StreamHandler",
            "stream": "ext://sys.stderr",
        },
        "access": {
            "formatter": "access",
            "filters": ["skip_probes"],
            "class": "logging.StreamHandler",
            "stream": "ext://sys.stdout",
        },
    },
    "loggers": {
        "uvicorn": {"handlers": ["default"], "level": "INFO", "propagate": False},
        "uvicorn.error": {"handlers": ["default"], "level": "INFO", "propagate": False},
        "uvicorn.access": {"handlers": ["access"], "level": "INFO", "propagate": False},
        "watchfiles": {"handlers": ["default"], "level": "WARNING", "propagate": False},
        "watchfiles.main": {"handlers": ["default"], "level": "WARNING", "propagate": False},
        "sqlalchemy.engine": {"handlers": ["default"], "level": "WARNING", "propagate": False},
        "asyncio": {"handlers": ["default"], "level": "WARNING", "propagate": False},
    },
}
