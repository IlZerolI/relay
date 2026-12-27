"""RELAY FastAPI application entrypoint."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from logging.handlers import RotatingFileHandler
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from . import __version__
from .config import get_settings
from .db import get_engine, get_session_factory, init_db
from .errors import register_error_handlers
from .routers import (
    actions,
    ai,
    backup,
    blockers,
    decisions,
    handoffs,
    overview,
    plugins,
    projects,
    search,
    sessions,
    sync,
    tests,
    timeline,
)

logger = logging.getLogger("relay")


def setup_logging() -> None:
    settings = get_settings()
    settings.ensure_dirs()
    handlers: list[logging.Handler] = [logging.StreamHandler()]
    try:
        handlers.append(
            RotatingFileHandler(settings.data_dir / "relay.log", maxBytes=1_000_000, backupCount=3, encoding="utf-8")
        )
    except OSError:
        pass
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
        handlers=handlers,
        force=True,
    )
    logging.getLogger("httpx").setLevel(logging.WARNING)


@asynccontextmanager
async def lifespan(app: FastAPI):
    setup_logging()
    init_db()
    logger.info("RELAY %s started (data: %s)", __version__, get_settings().data_dir)
    yield
    logger.info("RELAY stopped")


app = FastAPI(
    title="RELAY",
    description="Local-first development session continuity platform.",
    version=__version__,
    lifespan=lifespan,
)

settings = get_settings()

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Accept"],
    allow_credentials=False,
)

ALLOWED_HOSTS = {"127.0.0.1", "localhost", "::1", "testserver"}


def _hostname(host_header: str) -> str:
    host = (host_header or "").strip()
    if host.startswith("["):
        return host[1 : host.find("]")] if "]" in host else host
    return host.split(":")[0]


@app.middleware("http")
async def local_access_guard(request: Request, call_next):
    """Reject DNS-rebinding and cross-origin browser requests.

    RELAY binds to loopback and is intended for a single local user. Checking
    Host and Origin blocks rogue web pages from reaching the local API.
    """
    if _hostname(request.headers.get("host", "")) not in ALLOWED_HOSTS:
        return JSONResponse(
            status_code=403,
            content={"error": {"code": "forbidden_host", "message": "RELAY only accepts loopback requests.", "details": {}}},
        )
    origin = request.headers.get("origin")
    if origin and origin not in settings.cors_origins:
        return JSONResponse(
            status_code=403,
            content={"error": {"code": "forbidden_origin", "message": "Origin is not allowed.", "details": {}}},
        )
    return await call_next(request)


register_error_handlers(app)

for router in (
    overview.router,
    projects.router,
    sessions.router,
    decisions.router,
    blockers.router,
    actions.router,
    handoffs.router,
    timeline.router,
    search.router,
    ai.router,
    backup.router,
    tests.router,
    plugins.router,
    sync.router,
):
    app.include_router(router)


@app.get("/api/health")
def health() -> dict:
    with get_engine().connect() as conn:
        conn.execute(text("SELECT 1"))
    return {"status": "ok", "version": __version__, "database": "ok"}


@app.get("/api/diagnostics")
def diagnostics() -> dict:
    settings = get_settings()
    session = get_session_factory()()
    try:
        tables = session.execute(
            text("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
        ).scalars()
        return {
            "version": __version__,
            "data_dir": str(settings.data_dir),
            "database_path": str(settings.database_path),
            "tables": list(tables),
        }
    finally:
        session.close()


# Serve the built frontend when present (production-style local launch).
_dist = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if _dist.is_dir():
    assets = _dist / "assets"
    if assets.is_dir():
        app.mount("/assets", StaticFiles(directory=assets), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def spa(full_path: str):
        if full_path.startswith("api/"):
            return JSONResponse(
                status_code=404,
                content={"error": {"code": "not_found", "message": "Endpoint not found", "details": {}}},
            )
        candidate = (_dist / full_path).resolve()
        if _dist in candidate.parents and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(_dist / "index.html")
