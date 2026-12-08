"""Safe path validation and local filesystem access helpers."""

from __future__ import annotations

import os
from pathlib import Path

from ..errors import bad_request


def validate_directory(raw_path: str) -> Path:
    """Resolve a user-supplied directory path without touching its contents.

    RELAY accepts arbitrary project locations (that is the point of registering
    existing projects), but it never writes to them and never follows a path it
    cannot read.
    """
    text = (raw_path or "").strip().strip('"')
    if not text:
        raise bad_request("Repository path is required.", "invalid_path")
    candidate = Path(text).expanduser()
    if not candidate.is_absolute():
        raise bad_request(
            "Repository path must be absolute (for example C:/code/my-app or /home/me/my-app).",
            "path_not_absolute",
        )
    try:
        resolved = candidate.resolve(strict=True)
    except (OSError, RuntimeError):
        raise bad_request(f"Path does not exist or cannot be resolved: {text}", "path_not_found")
    if not resolved.is_dir():
        raise bad_request(f"Path is not a directory: {resolved}", "path_not_directory")
    try:
        os.listdir(resolved)
    except PermissionError:
        raise bad_request(f"Permission denied while reading: {resolved}", "path_permission_denied")
    except OSError as exc:
        raise bad_request(f"Directory is not accessible: {exc}", "path_inaccessible")
    return resolved


def path_state(raw_path: str) -> str:
    """Cheap state used in list views: ok | missing | inaccessible."""
    try:
        candidate = Path(raw_path)
        if not candidate.exists():
            return "missing"
        if not candidate.is_dir():
            return "invalid"
        os.listdir(candidate)
        return "ok"
    except PermissionError:
        return "inaccessible"
    except OSError:
        return "missing"
