"""Secret storage.

API keys are encrypted with a locally generated Fernet key before they touch
the database. The key lives in the RELAY data directory with owner-only
permissions where the platform supports it. Keys are never returned by the API.
"""

from __future__ import annotations

import logging
import os
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken

from ..config import get_settings

logger = logging.getLogger("relay.secrets")
_cached_key: bytes | None = None


def _read_or_create_key(path: Path) -> bytes:
    global _cached_key
    if _cached_key is not None:
        return _cached_key
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        key = path.read_bytes().strip()
    else:
        key = Fernet.generate_key()
        path.write_bytes(key)
        try:
            os.chmod(path, 0o600)
        except OSError:  # pragma: no cover - platform dependent
            logger.warning("could not restrict permissions on secret key file")
    _cached_key = key
    return key


def _fernet() -> Fernet:
    settings = get_settings()
    return Fernet(_read_or_create_key(settings.secret_key_path))


def encrypt_secret(value: str) -> str:
    return _fernet().encrypt(value.encode("utf-8")).decode("ascii")


def decrypt_secret(ciphertext: str | None) -> str | None:
    if not ciphertext:
        return None
    try:
        return _fernet().decrypt(ciphertext.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError):
        logger.warning("stored AI credential could not be decrypted; re-enter it in Settings")
        return None


def reset_cache() -> None:
    global _cached_key
    _cached_key = None
