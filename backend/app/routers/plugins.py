"""Read-only plugin manifest registry.

A plugin is a JSON file in ``<data dir>/plugins`` that describes an integration
and the commands it exposes. RELAY only discovers manifests; it never executes
commands from them.
"""

from __future__ import annotations

import json

from fastapi import APIRouter

from ..config import get_settings

router = APIRouter(prefix="/api/plugins", tags=["plugins"])

MANIFEST_KEYS = {"name", "version", "description", "commands"}


@router.get("")
def list_plugins() -> dict:
    settings = get_settings()
    directory = settings.data_dir / "plugins"
    directory.mkdir(parents=True, exist_ok=True)
    plugins: list[dict] = []
    errors: list[dict] = []
    for path in sorted(directory.glob("*.json")):
        try:
            manifest = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            errors.append({"file": path.name, "error": str(exc)})
            continue
        if not isinstance(manifest, dict) or not manifest.get("name"):
            errors.append({"file": path.name, "error": "Manifest needs a name."})
            continue
        commands = manifest.get("commands")
        plugins.append(
            {
                "name": str(manifest["name"])[:120],
                "version": str(manifest.get("version", "0.0.0"))[:40],
                "description": str(manifest.get("description", ""))[:500],
                "commands": [
                    str(command)[:200]
                    for command in (commands if isinstance(commands, list) else [])
                ][:50],
                "file": path.name,
            }
        )
    return {"directory": str(directory), "plugins": plugins, "errors": errors}
