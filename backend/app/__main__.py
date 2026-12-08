"""Run RELAY with `python -m app` from the backend directory."""

from __future__ import annotations

import os

import uvicorn

from .config import get_settings


def main() -> None:
    settings = get_settings()
    uvicorn.run(
        "app.main:app",
        host=settings.host,
        port=int(os.environ.get("RELAY_PORT", settings.port)),
        reload=os.environ.get("RELAY_RELOAD", "0") == "1",
        log_level="info",
    )


if __name__ == "__main__":
    main()
