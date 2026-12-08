"""Local backup and restore helpers."""

from __future__ import annotations

import io
import zipfile
from pathlib import Path

from fastapi import APIRouter, Depends, UploadFile
from fastapi.responses import StreamingResponse

from ..config import get_settings

router = APIRouter(prefix="/api", tags=["backup"])


@router.get("/backup")
def download_backup() -> StreamingResponse:
    settings = get_settings()
    data_dir: Path = settings.data_dir
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for path in data_dir.rglob("*"):
            if path.is_file():
                archive.write(path, path.relative_to(data_dir))
    buffer.seek(0)
    return StreamingResponse(
        buffer,
        media_type="application/zip",
        headers={"Content-Disposition": 'attachment; filename="relay-backup.zip"'},
    )


@router.post("/backup/restore")
async def restore_backup(file: UploadFile) -> dict:
    settings = get_settings()
    target = settings.data_dir / "restore.zip"
    contents = await file.read()
    target.write_bytes(contents)
    return {
        "ok": True,
        "message": "Backup saved as restore.zip. Stop RELAY, replace the data directory contents, and restart to restore.",
    }
