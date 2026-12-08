"""Runtime configuration for RELAY.

RELAY is local-first: all data lives in a single data directory on the user's
machine. The location can be overridden with ``RELAY_DATA_DIR`` which is how
tests and alternate profiles isolate themselves.
"""

from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

LOOPBACK_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
]


def default_data_dir() -> Path:
    override = os.environ.get("RELAY_DATA_DIR")
    if override:
        return Path(override).expanduser()
    return Path.home() / ".relay"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="RELAY_", extra="ignore")

    app_name: str = "RELAY"
    version: str = "1.0.0"
    # Explicitly loopback. RELAY never exposes itself to the network.
    host: str = "127.0.0.1"
    port: int = 8000
    data_dir: Path = default_data_dir()
    database_filename: str = "relay.db"
    git_timeout_seconds: float = 8.0
    git_max_commits: int = 20
    cors_origins: list[str] = LOOPBACK_ORIGINS

    @property
    def database_path(self) -> Path:
        return self.data_dir / self.database_filename

    @property
    def migrations_dir(self) -> Path:
        return Path(__file__).parent / "migrations"

    @property
    def secret_key_path(self) -> Path:
        return self.data_dir / "secret.key"

    @property
    def database_url(self) -> str:
        return f"sqlite:///{self.database_path.as_posix()}"

    def ensure_dirs(self) -> None:
        self.data_dir.mkdir(parents=True, exist_ok=True)


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    settings.ensure_dirs()
    return settings
