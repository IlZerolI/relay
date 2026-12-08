"""Handoff generation, editing and Markdown export."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from ..db import get_db
from ..errors import not_found
from ..models import Blocker, Handoff, Project, Session
from ..schemas import HandoffCreate, HandoffImport, HandoffUpdate
from ..services.handoff import build_handoff
from ..services.serialize import blocker_dict, handoff_dict, iso, session_dict
from ..services.timeline import record_event
from .deps import ensure_session_belongs, project_or_404

router = APIRouter(prefix="/api/handoffs", tags=["handoffs"])


@router.get("")
def list_handoffs(
    project_id: str | None = Query(default=None),
    session_id: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    db: DbSession = Depends(get_db),
) -> dict:
    stmt = select(Handoff)
    if project_id:
        project_or_404(db, project_id)
        stmt = stmt.where(Handoff.project_id == project_id)
    if session_id:
        stmt = stmt.where(Handoff.session_id == session_id)
    handoffs = list(db.execute(stmt.order_by(Handoff.created_at.desc()).limit(limit)).scalars())
    return {"handoffs": [handoff_dict(h, include_content=False) for h in handoffs]}


@router.post("", status_code=201)
def create_handoff(payload: HandoffCreate, db: DbSession = Depends(get_db)) -> dict:
    project = project_or_404(db, payload.project_id)
    session = ensure_session_belongs(db, project.id, payload.session_id)
    if not session:
        session = db.scalar(
            select(Session)
            .where(Session.project_id == project.id)
            .order_by(Session.created_at.desc())
            .limit(1)
        )
    options = {
        "title": payload.title,
        "include_commits": payload.include_commits,
        "commit_limit": payload.commit_limit,
        "include_git_status": payload.include_git_status,
        "include_decisions": payload.include_decisions,
        "include_blockers": payload.include_blockers,
        "include_actions": payload.include_actions,
        "include_handoffs_history": payload.include_handoffs_history,
    }
    title, content, context = build_handoff(db, project, session, options)
    handoff = Handoff(
        project_id=project.id,
        session_id=session.id if session else None,
        title=title,
        content_markdown=content,
        generated_by="template",
        context=context,
    )
    db.add(handoff)
    db.flush()
    record_event(
        db,
        project.id,
        "handoff_generated",
        f"Handoff generated: {handoff.title}",
        detail="Deterministic template, verified Git facts and recorded context",
        entity_type="handoff",
        entity_id=handoff.id,
    )
    db.commit()
    return handoff_dict(handoff)


@router.post("/import", status_code=201)
def import_handoff(payload: HandoffImport, db: DbSession = Depends(get_db)) -> dict:
    project = project_or_404(db, payload.project_id)
    ensure_session_belongs(db, project.id, payload.session_id)
    handoff = Handoff(
        project_id=project.id,
        session_id=payload.session_id,
        title=payload.title.strip(),
        content_markdown=payload.content_markdown.strip() + "\n",
        generated_by=payload.generated_by,
        context={"generated_by": payload.generated_by, "imported_at": iso(datetime.now(timezone.utc))},
        edited=True,
    )
    db.add(handoff)
    db.flush()
    record_event(
        db,
        project.id,
        "handoff_generated",
        f"Handoff saved: {handoff.title}",
        detail=f"Source: {payload.generated_by}",
        entity_type="handoff",
        entity_id=handoff.id,
    )
    db.commit()
    return handoff_dict(handoff)


@router.get("/{handoff_id}")
def get_handoff(handoff_id: str, db: DbSession = Depends(get_db)) -> dict:
    handoff = db.get(Handoff, handoff_id)
    if not handoff:
        raise not_found("Handoff")
    data = handoff_dict(handoff)
    project = db.get(Project, handoff.project_id)
    data["project_name"] = project.name if project else None
    if handoff.session_id:
        session = db.get(Session, handoff.session_id)
        if session:
            data["session"] = session_dict(session, project.name if project else None)
    open_blockers = db.execute(
        select(Blocker).where(Blocker.project_id == handoff.project_id, Blocker.status == "open")
    ).scalars()
    data["live_context"] = {
        "open_blockers": [blocker_dict(b, project.name if project else None) for b in open_blockers],
    }
    return data


@router.patch("/{handoff_id}")
def update_handoff(handoff_id: str, payload: HandoffUpdate, db: DbSession = Depends(get_db)) -> dict:
    handoff = db.get(Handoff, handoff_id)
    if not handoff:
        raise not_found("Handoff")
    if payload.title is not None:
        handoff.title = payload.title.strip()
    if payload.content_markdown is not None:
        handoff.content_markdown = payload.content_markdown
        handoff.edited = True
    db.commit()
    return handoff_dict(handoff)


@router.get("/{handoff_id}/export")
def export_handoff(handoff_id: str, db: DbSession = Depends(get_db)) -> Response:
    handoff = db.get(Handoff, handoff_id)
    if not handoff:
        raise not_found("Handoff")
    project = db.get(Project, handoff.project_id)
    base = _slug(project.name if project else "relay")
    stamp = handoff.created_at.astimezone(timezone.utc).strftime("%Y%m%d-%H%M")
    filename = f"{base}-handoff-{stamp}.md"
    return Response(
        content=handoff.content_markdown,
        media_type="text/markdown; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Relay-Handoff-Id": handoff.id,
        },
    )


@router.delete("/{handoff_id}", status_code=204)
def delete_handoff(handoff_id: str, db: DbSession = Depends(get_db)) -> Response:
    handoff = db.get(Handoff, handoff_id)
    if not handoff:
        raise not_found("Handoff")
    db.delete(handoff)
    db.commit()
    return Response(status_code=204)


def _slug(value: str) -> str:
    safe = "".join(ch.lower() if ch.isalnum() else "-" for ch in value).strip("-")
    while "--" in safe:
        safe = safe.replace("--", "-")
    return safe or "relay"
