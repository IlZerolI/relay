"""Consistent serialization helpers shared by routers."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session as DbSession

from ..models import (
    ActionItem,
    Blocker,
    Decision,
    GitSnapshot,
    Handoff,
    Project,
    Session,
    SessionNote,
)
from .paths import path_state

SESSION_ACTIVE_STATUSES = ("active", "paused", "planned")


def iso(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


def note_dict(note: SessionNote) -> dict[str, Any]:
    return {
        "id": note.id,
        "session_id": note.session_id,
        "kind": note.kind,
        "content": note.content,
        "created_at": iso(note.created_at),
        "updated_at": iso(note.updated_at),
    }


def decision_dict(decision: Decision, project_name: str | None = None) -> dict[str, Any]:
    return {
        "id": decision.id,
        "project_id": decision.project_id,
        "project_name": project_name,
        "session_id": decision.session_id,
        "title": decision.title,
        "problem": decision.problem,
        "solution": decision.solution,
        "alternatives": decision.alternatives,
        "reasoning": decision.reasoning,
        "consequences": decision.consequences,
        "status": decision.status,
        "files": decision.files or [],
        "created_at": iso(decision.created_at),
        "updated_at": iso(decision.updated_at),
    }


def blocker_dict(blocker: Blocker, project_name: str | None = None) -> dict[str, Any]:
    return {
        "id": blocker.id,
        "project_id": blocker.project_id,
        "project_name": project_name,
        "session_id": blocker.session_id,
        "title": blocker.title,
        "description": blocker.description,
        "severity": blocker.severity,
        "status": blocker.status,
        "resolution_notes": blocker.resolution_notes,
        "files": blocker.files or [],
        "ticket_url": blocker.ticket_url or "",
        "created_at": iso(blocker.created_at),
        "updated_at": iso(blocker.updated_at),
        "resolved_at": iso(blocker.resolved_at),
    }


def action_dict(action: ActionItem, project_name: str | None = None) -> dict[str, Any]:
    return {
        "id": action.id,
        "project_id": action.project_id,
        "project_name": project_name,
        "session_id": action.session_id,
        "blocker_id": action.blocker_id,
        "description": action.description,
        "ticket_url": action.ticket_url or "",
        "priority": action.priority,
        "completed": bool(action.completed),
        "position": action.position,
        "created_at": iso(action.created_at),
        "updated_at": iso(action.updated_at),
        "completed_at": iso(action.completed_at),
    }


def snapshot_dict(snapshot: GitSnapshot) -> dict[str, Any]:
    return {
        "id": snapshot.id,
        "project_id": snapshot.project_id,
        "session_id": snapshot.session_id,
        "branch": snapshot.branch,
        "commit_hash": snapshot.commit_hash,
        "dirty": bool(snapshot.dirty),
        "payload": snapshot.payload or {},
        "captured_at": iso(snapshot.captured_at),
    }


def handoff_dict(handoff: Handoff, include_content: bool = True) -> dict[str, Any]:
    data: dict[str, Any] = {
        "id": handoff.id,
        "project_id": handoff.project_id,
        "session_id": handoff.session_id,
        "title": handoff.title,
        "generated_by": handoff.generated_by,
        "context": handoff.context or {},
        "edited": bool(handoff.edited),
        "created_at": iso(handoff.created_at),
        "updated_at": iso(handoff.updated_at),
        "character_count": len(handoff.content_markdown or ""),
    }
    if include_content:
        data["content_markdown"] = handoff.content_markdown
    return data


def session_dict(
    session: Session,
    project_name: str | None = None,
    snapshot: GitSnapshot | None = None,
    counts: dict[str, int] | None = None,
) -> dict[str, Any]:
    return {
        "id": session.id,
        "project_id": session.project_id,
        "project_name": project_name,
        "title": session.title,
        "summary": session.summary,
        "accomplishments": session.accomplishments or [],
        "files_involved": session.files_involved or [],
        "status": session.status,
        "started_at": iso(session.started_at),
        "ended_at": iso(session.ended_at),
        "created_at": iso(session.created_at),
        "updated_at": iso(session.updated_at),
        "git_snapshot": snapshot_dict(snapshot) if snapshot else None,
        "counts": counts or {},
    }


def project_counts(db: DbSession, project: Project) -> dict[str, Any]:
    session_count = db.scalar(
        select(func.count()).select_from(Session).where(Session.project_id == project.id)
    )
    decision_count = db.scalar(
        select(func.count()).select_from(Decision).where(Decision.project_id == project.id)
    )
    open_blockers = db.scalar(
        select(func.count())
        .select_from(Blocker)
        .where(Blocker.project_id == project.id, Blocker.status == "open")
    )
    open_actions = db.scalar(
        select(func.count())
        .select_from(ActionItem)
        .where(ActionItem.project_id == project.id, ActionItem.completed.is_(False))
    )
    handoff_count = db.scalar(
        select(func.count()).select_from(Handoff).where(Handoff.project_id == project.id)
    )
    latest_session = db.scalar(
        select(Session)
        .where(Session.project_id == project.id)
        .order_by(Session.created_at.desc())
        .limit(1)
    )
    active_session = db.scalar(
        select(Session)
        .where(Session.project_id == project.id, Session.status.in_(["active", "paused"]))
        .order_by(Session.updated_at.desc())
        .limit(1)
    )
    return {
        "sessions": session_count or 0,
        "decisions": decision_count or 0,
        "open_blockers": open_blockers or 0,
        "open_actions": open_actions or 0,
        "handoffs": handoff_count or 0,
        "latest_session": session_dict(
            latest_session, project_name=project.name
        ) if latest_session else None,
        "active_session": session_dict(
            active_session, project_name=project.name
        ) if active_session else None,
    }


def project_dict(
    db: DbSession,
    project: Project,
    counts: dict[str, Any] | None = None,
) -> dict[str, Any]:
    stats = counts if counts is not None else project_counts(db, project)
    return {
        "id": project.id,
        "name": project.name,
        "description": project.description,
        "repo_path": project.repo_path,
        "status": project.status,
        "repo_state": path_state(project.repo_path),
        "created_at": iso(project.created_at),
        "updated_at": iso(project.updated_at),
        "last_opened_at": iso(project.last_opened_at),
        "counts": stats,
    }


def recent_handoff(db: DbSession, project_id: str, session_id: str | None = None) -> dict | None:
    stmt = select(Handoff).where(Handoff.project_id == project_id)
    if session_id:
        stmt = stmt.where(Handoff.session_id == session_id)
    handoff = db.scalar(stmt.order_by(Handoff.created_at.desc()).limit(1))
    return handoff_dict(handoff) if handoff else None
