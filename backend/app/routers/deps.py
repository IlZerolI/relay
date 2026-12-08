"""Shared lookup and validation helpers for routers."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from ..errors import bad_request, not_found
from ..models import ActionItem, Blocker, Project, Session


def project_or_404(db: DbSession, project_id: str) -> Project:
    project = db.get(Project, project_id)
    if not project:
        raise not_found("Project")
    return project


def session_or_404(db: DbSession, session_id: str) -> Session:
    session = db.get(Session, session_id)
    if not session:
        raise not_found("Session")
    return session


def ensure_session_belongs(db: DbSession, project_id: str, session_id: str | None) -> Session | None:
    if not session_id:
        return None
    session = db.get(Session, session_id)
    if not session:
        raise bad_request("Related session does not exist.", "invalid_session")
    if session.project_id != project_id:
        raise bad_request("Related session belongs to a different project.", "cross_project_link")
    return session


def ensure_blocker_belongs(db: DbSession, project_id: str, blocker_id: str | None) -> Blocker | None:
    if not blocker_id:
        return None
    blocker = db.get(Blocker, blocker_id)
    if not blocker:
        raise bad_request("Related blocker does not exist.", "invalid_blocker")
    if blocker.project_id != project_id:
        raise bad_request("Related blocker belongs to a different project.", "cross_project_link")
    return blocker


def optional_project_filter(db: DbSession, project_id: str | None) -> Project | None:
    if not project_id:
        return None
    return project_or_404(db, project_id)


def next_action_position(db: DbSession, project_id: str) -> int:
    from sqlalchemy import func

    current = db.scalar(
        select(func.max(ActionItem.position)).where(ActionItem.project_id == project_id)
    )
    return (current or 0) + 1
