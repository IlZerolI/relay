"""Blocker tracking endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from ..db import get_db, utcnow
from ..errors import not_found
from ..models import Blocker, Project
from ..schemas import BlockerCreate, BlockerUpdate, ResolveBlocker
from ..services.serialize import blocker_dict
from ..services.timeline import record_event
from .deps import ensure_session_belongs, project_or_404

router = APIRouter(prefix="/api/blockers", tags=["blockers"])


@router.get("")
def list_blockers(
    project_id: str | None = Query(default=None),
    status: str | None = Query(default=None),
    severity: str | None = Query(default=None),
    session_id: str | None = Query(default=None),
    limit: int = Query(default=200, ge=1, le=500),
    db: DbSession = Depends(get_db),
) -> dict:
    stmt = select(Blocker)
    if project_id:
        project_or_404(db, project_id)
        stmt = stmt.where(Blocker.project_id == project_id)
    if status:
        stmt = stmt.where(Blocker.status == status)
    if severity:
        stmt = stmt.where(Blocker.severity == severity)
    if session_id:
        stmt = stmt.where(Blocker.session_id == session_id)
    blockers = list(db.execute(stmt.order_by(Blocker.created_at.desc()).limit(limit)).scalars())
    names = {p.id: p.name for p in db.execute(select(Project)).scalars()}
    return {"blockers": [blocker_dict(b, names.get(b.project_id)) for b in blockers]}


@router.post("", status_code=201)
def create_blocker(payload: BlockerCreate, db: DbSession = Depends(get_db)) -> dict:
    project = project_or_404(db, payload.project_id)
    ensure_session_belongs(db, project.id, payload.session_id)
    now = utcnow()
    blocker = Blocker(
        project_id=project.id,
        session_id=payload.session_id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        severity=payload.severity,
        status=payload.status,
        files=payload.files,
        resolution_notes=payload.resolution_notes.strip(),
        ticket_url=payload.ticket_url.strip(),
        resolved_at=now if payload.status == "resolved" else None,
    )
    db.add(blocker)
    db.flush()
    record_event(
        db,
        project.id,
        "blocker_opened",
        f"Blocker: {blocker.title}",
        detail=f"Severity: {blocker.severity}",
        entity_type="blocker",
        entity_id=blocker.id,
    )
    db.commit()
    return blocker_dict(blocker, project.name)


@router.get("/{blocker_id}")
def get_blocker(blocker_id: str, db: DbSession = Depends(get_db)) -> dict:
    blocker = db.get(Blocker, blocker_id)
    if not blocker:
        raise not_found("Blocker")
    project = db.get(Project, blocker.project_id)
    return blocker_dict(blocker, project.name if project else None)


@router.patch("/{blocker_id}")
def update_blocker(blocker_id: str, payload: BlockerUpdate, db: DbSession = Depends(get_db)) -> dict:
    blocker = db.get(Blocker, blocker_id)
    if not blocker:
        raise not_found("Blocker")
    if payload.session_id is not None:
        ensure_session_belongs(db, blocker.project_id, payload.session_id)
        blocker.session_id = payload.session_id
    for field in ("title", "description", "severity", "resolution_notes", "ticket_url"):
        value = getattr(payload, field)
        if value is not None:
            setattr(blocker, field, value.strip() if isinstance(value, str) else value)
    if payload.files is not None:
        blocker.files = payload.files
    if payload.status is not None and payload.status != blocker.status:
        blocker.status = payload.status
        blocker.resolved_at = utcnow() if payload.status == "resolved" else None
        record_event(
            db,
            blocker.project_id,
            "blocker_resolved" if payload.status == "resolved" else "blocker_reopened",
            f"Blocker {'resolved' if payload.status == 'resolved' else 'reopened'}: {blocker.title}",
            entity_type="blocker",
            entity_id=blocker.id,
        )
    db.commit()
    project = db.get(Project, blocker.project_id)
    return blocker_dict(blocker, project.name if project else None)


@router.post("/{blocker_id}/resolve")
def resolve_blocker(blocker_id: str, payload: ResolveBlocker, db: DbSession = Depends(get_db)) -> dict:
    blocker = db.get(Blocker, blocker_id)
    if not blocker:
        raise not_found("Blocker")
    if blocker.status != "resolved":
        blocker.status = "resolved"
        blocker.resolved_at = utcnow()
        if payload.resolution_notes.strip():
            blocker.resolution_notes = payload.resolution_notes.strip()
        record_event(
            db,
            blocker.project_id,
            "blocker_resolved",
            f"Blocker resolved: {blocker.title}",
            detail=payload.resolution_notes.strip()[:500],
            entity_type="blocker",
            entity_id=blocker.id,
        )
        db.commit()
    project = db.get(Project, blocker.project_id)
    return blocker_dict(blocker, project.name if project else None)


@router.post("/{blocker_id}/reopen")
def reopen_blocker(blocker_id: str, db: DbSession = Depends(get_db)) -> dict:
    blocker = db.get(Blocker, blocker_id)
    if not blocker:
        raise not_found("Blocker")
    if blocker.status != "open":
        blocker.status = "open"
        blocker.resolved_at = None
        record_event(
            db,
            blocker.project_id,
            "blocker_reopened",
            f"Blocker reopened: {blocker.title}",
            entity_type="blocker",
            entity_id=blocker.id,
        )
        db.commit()
    project = db.get(Project, blocker.project_id)
    return blocker_dict(blocker, project.name if project else None)


@router.delete("/{blocker_id}", status_code=204)
def delete_blocker(blocker_id: str, db: DbSession = Depends(get_db)) -> Response:
    blocker = db.get(Blocker, blocker_id)
    if not blocker:
        raise not_found("Blocker")
    db.delete(blocker)
    db.commit()
    return Response(status_code=204)
