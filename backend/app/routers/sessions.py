"""Development session lifecycle endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session as DbSession

from ..db import get_db, utcnow
from ..errors import AppError, not_found
from ..models import ActionItem, Blocker, Decision, GitSnapshot, Handoff, Project, Session, SessionNote
from ..schemas import NoteCreate, NoteUpdate, SessionCreate, SessionUpdate
from ..services.git_service import inspect_repository
from ..services.serialize import (
    action_dict,
    blocker_dict,
    decision_dict,
    handoff_dict,
    note_dict,
    session_dict,
    snapshot_dict,
)
from ..services.timeline import record_event
from .deps import project_or_404, session_or_404

router = APIRouter(prefix="/api", tags=["sessions"])


def _latest_snapshot(db: DbSession, session_id: str) -> GitSnapshot | None:
    return db.scalar(
        select(GitSnapshot)
        .where(GitSnapshot.session_id == session_id)
        .order_by(GitSnapshot.captured_at.desc())
        .limit(1)
    )


def _session_counts(db: DbSession, session_id: str) -> dict[str, int]:
    return {
        "notes": db.scalar(
            select(func.count()).select_from(SessionNote).where(SessionNote.session_id == session_id)
        )
        or 0,
        "decisions": db.scalar(
            select(func.count()).select_from(Decision).where(Decision.session_id == session_id)
        )
        or 0,
        "blockers": db.scalar(
            select(func.count()).select_from(Blocker).where(Blocker.session_id == session_id)
        )
        or 0,
        "actions": db.scalar(
            select(func.count()).select_from(ActionItem).where(ActionItem.session_id == session_id)
        )
        or 0,
        "handoffs": db.scalar(
            select(func.count()).select_from(Handoff).where(Handoff.session_id == session_id)
        )
        or 0,
    }


@router.get("/sessions")
def list_sessions(
    project_id: str | None = Query(default=None),
    status: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=300),
    db: DbSession = Depends(get_db),
) -> dict:
    stmt = select(Session)
    if project_id:
        project_or_404(db, project_id)
        stmt = stmt.where(Session.project_id == project_id)
    if status:
        stmt = stmt.where(Session.status == status)
    sessions = list(
        db.execute(stmt.order_by(Session.created_at.desc()).limit(limit)).scalars()
    )
    project_names = {
        p.id: p.name for p in db.execute(select(Project)).scalars()
    }
    return {
        "sessions": [
            session_dict(s, project_name=project_names.get(s.project_id)) for s in sessions
        ]
    }


@router.post("/sessions", status_code=201)
def create_session(payload: SessionCreate, db: DbSession = Depends(get_db)) -> dict:
    project = project_or_404(db, payload.project_id)
    now = utcnow()
    session = Session(
        project_id=project.id,
        title=payload.title.strip(),
        summary=payload.summary.strip(),
        accomplishments=payload.accomplishments,
        files_involved=payload.files_involved,
        status=payload.status,
        started_at=now if payload.status == "active" else None,
    )
    db.add(session)
    db.flush()
    record_event(
        db,
        project.id,
        "session_created",
        f"Session created: {session.title}",
        detail=f"Status: {session.status}",
        entity_type="session",
        entity_id=session.id,
    )
    project.updated_at = now
    db.commit()
    return session_dict(session, project_name=project.name)


@router.get("/sessions/{session_id}")
def get_session(session_id: str, db: DbSession = Depends(get_db)) -> dict:
    session = session_or_404(db, session_id)
    project = db.get(Project, session.project_id)
    notes = list(
        db.execute(
            select(SessionNote)
            .where(SessionNote.session_id == session.id)
            .order_by(SessionNote.created_at.asc())
        ).scalars()
    )
    decisions = list(
        db.execute(
            select(Decision)
            .where(Decision.session_id == session.id)
            .order_by(Decision.created_at.desc())
        ).scalars()
    )
    blockers = list(
        db.execute(
            select(Blocker)
            .where(Blocker.session_id == session.id)
            .order_by(Blocker.created_at.desc())
        ).scalars()
    )
    actions = list(
        db.execute(
            select(ActionItem)
            .where(ActionItem.session_id == session.id)
            .order_by(ActionItem.completed.asc(), ActionItem.position.asc())
        ).scalars()
    )
    handoffs = list(
        db.execute(
            select(Handoff)
            .where(Handoff.session_id == session.id)
            .order_by(Handoff.created_at.desc())
        ).scalars()
    )
    snapshot = _latest_snapshot(db, session.id)
    data = session_dict(
        session,
        project_name=project.name if project else None,
        snapshot=snapshot,
        counts=_session_counts(db, session.id),
    )
    data["project"] = (
        {
            "id": project.id,
            "name": project.name,
            "repo_path": project.repo_path,
            "status": project.status,
            "description": project.description,
        }
        if project
        else None
    )
    data["notes"] = [note_dict(n) for n in notes]
    data["decisions"] = [decision_dict(d, project.name if project else None) for d in decisions]
    data["blockers"] = [blocker_dict(b, project.name if project else None) for b in blockers]
    data["actions"] = [action_dict(a, project.name if project else None) for a in actions]
    data["handoffs"] = [handoff_dict(h, include_content=False) for h in handoffs]
    return data


@router.patch("/sessions/{session_id}")
def update_session(session_id: str, payload: SessionUpdate, db: DbSession = Depends(get_db)) -> dict:
    session = session_or_404(db, session_id)
    if payload.title is not None:
        session.title = payload.title.strip()
    if payload.summary is not None:
        session.summary = payload.summary.strip()
    if payload.accomplishments is not None:
        session.accomplishments = payload.accomplishments
    if payload.files_involved is not None:
        session.files_involved = payload.files_involved
    db.commit()
    project = db.get(Project, session.project_id)
    return session_dict(session, project_name=project.name if project else None)


@router.post("/sessions/{session_id}/start")
def start_session(session_id: str, db: DbSession = Depends(get_db)) -> dict:
    session = session_or_404(db, session_id)
    if session.status == "completed":
        raise AppError(409, "session_completed", "Completed sessions cannot be restarted. Create a new session.")
    if session.status != "active":
        session.status = "active"
        session.started_at = session.started_at or utcnow()
        record_event(
            db, session.project_id, "session_resumed", f"Session resumed: {session.title}", entity_type="session", entity_id=session.id
        )
        db.commit()
    project = db.get(Project, session.project_id)
    return session_dict(session, project_name=project.name if project else None)


@router.post("/sessions/{session_id}/pause")
def pause_session(session_id: str, db: DbSession = Depends(get_db)) -> dict:
    session = session_or_404(db, session_id)
    if session.status != "active":
        raise AppError(409, "invalid_transition", "Only an active session can be paused.")
    session.status = "paused"
    record_event(
        db, session.project_id, "session_paused", f"Session paused: {session.title}", entity_type="session", entity_id=session.id
    )
    db.commit()
    project = db.get(Project, session.project_id)
    return session_dict(session, project_name=project.name if project else None)


@router.post("/sessions/{session_id}/resume")
def resume_session(session_id: str, db: DbSession = Depends(get_db)) -> dict:
    session = session_or_404(db, session_id)
    if session.status == "completed":
        raise AppError(409, "session_completed", "Completed sessions cannot be resumed. Create a new session.")
    if session.status == "active":
        project = db.get(Project, session.project_id)
        return session_dict(session, project_name=project.name if project else None)
    session.status = "active"
    session.started_at = session.started_at or utcnow()
    record_event(
        db, session.project_id, "session_resumed", f"Session resumed: {session.title}", entity_type="session", entity_id=session.id
    )
    db.commit()
    project = db.get(Project, session.project_id)
    return session_dict(session, project_name=project.name if project else None)


@router.post("/sessions/{session_id}/finish")
def finish_session(session_id: str, db: DbSession = Depends(get_db)) -> dict:
    session = session_or_404(db, session_id)
    if session.status == "completed":
        raise AppError(409, "session_completed", "This session is already completed.")
    project = db.get(Project, session.project_id)
    if not project:
        raise not_found("Project")
    now = utcnow()
    snapshot_payload = inspect_repository(project.repo_path)
    snapshot = GitSnapshot(
        project_id=project.id,
        session_id=session.id,
        branch=snapshot_payload.get("branch"),
        commit_hash=snapshot_payload.get("head"),
        dirty=bool(snapshot_payload.get("dirty")),
        payload=snapshot_payload,
        captured_at=now,
    )
    db.add(snapshot)
    session.status = "completed"
    session.ended_at = now
    record_event(
        db,
        project.id,
        "session_completed",
        f"Session finished: {session.title}",
        detail=f"Branch {snapshot_payload.get('branch') or 'unknown'}",
        entity_type="session",
        entity_id=session.id,
    )
    db.commit()
    return session_dict(session, project_name=project.name, snapshot=snapshot, counts=_session_counts(db, session.id))


@router.delete("/sessions/{session_id}", status_code=204)
def delete_session(session_id: str, db: DbSession = Depends(get_db)) -> Response:
    session = session_or_404(db, session_id)
    db.delete(session)
    db.commit()
    return Response(status_code=204)


@router.post("/sessions/{session_id}/notes", status_code=201)
def add_note(session_id: str, payload: NoteCreate, db: DbSession = Depends(get_db)) -> dict:
    session = session_or_404(db, session_id)
    note = SessionNote(session_id=session.id, kind=payload.kind, content=payload.content.strip())
    db.add(note)
    db.commit()
    return note_dict(note)


@router.patch("/notes/{note_id}")
def update_note(note_id: str, payload: NoteUpdate, db: DbSession = Depends(get_db)) -> dict:
    note = db.get(SessionNote, note_id)
    if not note:
        raise not_found("Note")
    note.content = payload.content.strip()
    db.commit()
    return note_dict(note)


@router.delete("/notes/{note_id}", status_code=204)
def delete_note(note_id: str, db: DbSession = Depends(get_db)) -> Response:
    note = db.get(SessionNote, note_id)
    if not note:
        raise not_found("Note")
    db.delete(note)
    db.commit()
    return Response(status_code=204)


@router.get("/sessions/{session_id}/snapshot")
def session_snapshot(session_id: str, db: DbSession = Depends(get_db)) -> dict:
    session = session_or_404(db, session_id)
    snapshot = _latest_snapshot(db, session.id)
    if not snapshot:
        return {"snapshot": None, "live": inspect_repository(_project_path(db, session))}
    return {"snapshot": snapshot_dict(snapshot), "live": None}


def _project_path(db: DbSession, session: Session) -> str:
    project = db.get(Project, session.project_id)
    return project.repo_path if project else ""
