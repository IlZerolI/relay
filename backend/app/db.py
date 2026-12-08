"""Database engine, session factory and migration runner."""

from __future__ import annotations

import logging
from collections.abc import Iterator
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import String, create_engine, event, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.types import TypeDecorator

from .config import get_settings

logger = logging.getLogger("relay.db")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class UTCDateTime(TypeDecorator):
    """Timezone-safe timestamps stored as ISO-8601 strings in SQLite.

    SQLite has no native timezone type; storing UTC ISO strings keeps ordering
    correct and guarantees clients receive an explicit UTC offset.
    """

    impl = String(40)
    cache_ok = True

    def process_bind_param(self, value: datetime | None, dialect) -> str | None:  # noqa: ANN001
        if value is None:
            return None
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc).isoformat()

    def process_result_value(self, value: str | None, dialect) -> datetime | None:  # noqa: ANN001
        if value is None:
            return None
        parsed = datetime.fromisoformat(value)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(timezone.utc)


class Base(DeclarativeBase):
    pass


_engine: Engine | None = None
_SessionLocal: sessionmaker[Session] | None = None


def _configure_sqlite(dbapi_connection, connection_record) -> None:  # noqa: ANN001
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.execute("PRAGMA journal_mode=WAL")
    cursor.close()


def get_engine() -> Engine:
    global _engine
    if _engine is None:
        settings = get_settings()
        settings.ensure_dirs()
        _engine = create_engine(
            settings.database_url,
            connect_args={"check_same_thread": False, "timeout": 15},
            future=True,
        )
        event.listen(_engine, "connect", _configure_sqlite)
    return _engine


def get_session_factory() -> sessionmaker[Session]:
    global _SessionLocal
    if _SessionLocal is None:
        _SessionLocal = sessionmaker(bind=get_engine(), autoflush=False, expire_on_commit=False)
    return _SessionLocal


def get_db() -> Iterator[Session]:
    session = get_session_factory()()
    try:
        yield session
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def reset_engine() -> None:
    """Used by tests after switching RELAY_DATA_DIR."""
    global _engine, _SessionLocal
    if _engine is not None:
        _engine.dispose()
    _engine = None
    _SessionLocal = None


def run_migrations() -> list[str]:
    """Apply numbered SQL migrations exactly once, in order."""
    settings = get_settings()
    applied: list[str] = []
    engine = get_engine()
    with engine.begin() as conn:
        conn.execute(
            text(
                "CREATE TABLE IF NOT EXISTS schema_migrations ("
                "version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)"
            )
        )
        known = {row[0] for row in conn.execute(text("SELECT version FROM schema_migrations"))}
        migration_dir = settings.migrations_dir
        if not migration_dir.exists():
            raise RuntimeError(f"migrations directory missing: {migration_dir}")
        for path in sorted(migration_dir.glob("*.sql")):
            if path.name in known:
                continue
            logger.info("applying migration %s", path.name)
            sql = Path(path).read_text(encoding="utf-8")
            for statement in _split_statements(sql):
                conn.execute(text(statement))
            conn.execute(
                text("INSERT INTO schema_migrations (version, applied_at) VALUES (:v, :t)"),
                {"v": path.name, "t": utcnow().isoformat()},
            )
            applied.append(path.name)
    return applied


def _split_statements(sql: str) -> list[str]:
    """Split a migration on semicolons outside string literals.

    Migrations are ours, but this keeps multi-statement files honest without
    depending on a database-specific splitter.
    """
    statements: list[str] = []
    buf: list[str] = []
    in_single = False
    i = 0
    while i < len(sql):
        char = sql[i]
        if char == "'":
            if in_single and i + 1 < len(sql) and sql[i + 1] == "'":
                buf.append("''")
                i += 2
                continue
            in_single = not in_single
        if char == ";" and not in_single:
            statement = "".join(buf).strip()
            if statement:
                statements.append(statement)
            buf = []
        else:
            buf.append(char)
        i += 1
    tail = "".join(buf).strip()
    if tail:
        statements.append(tail)
    return statements


def init_db() -> None:
    applied = run_migrations()
    if applied:
        logger.info("database ready, applied %s", ", ".join(applied))
