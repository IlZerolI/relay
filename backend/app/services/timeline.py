"""Timeline event recording and retrieval helpers."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Project, TimelineEvent
from .git_service import inspect_repository

EVENT_LABELS = {
    "project_created": "Project registered",
    "project_archived": "Project archived",
    "project_reopened": "Project reopened",
    "session_created": "Session started",
    "session_paused": "Session paused",
    "session_resumed": "Session resumed",
    "session_completed": "Session finished",
    "decision_recorded": "Decision recorded",
    "blocker_opened": "Blocker opened",
    "blocker_resolved": "Blocker resolved",
    "blocker_reopened": "Blocker reopened",
    "action_created": "Next action added",
    "action_completed": "Next action completed",
    "handoff_generated": "Handoff generated",
}


def record_event(
    db: Session,
    project_id: str,
    event_type: str,
    title: str,
    *,
    detail: str = "",
    entity_type: str | None = None,
    entity_id: str | None = None,
    source: str = "relay",
    occurred_at: datetime | None = None,
) -> TimelineEvent:
    event = TimelineEvent(
        project_id=project_id,
        event_type=event_type,
        entity_type=entity_type,
        entity_id=entity_id,
        title=title[:300],
        detail=detail[:4000],
        source=source,
        **({"occurred_at": occurred_at} if occurred_at else {}),
    )
    db.add(event)
    return event


def stored_events(
    db: Session,
    project_id: str | None = None,
    types: list[str] | None = None,
    start: datetime | None = None,
    end: datetime | None = None,
    limit: int = 200,
) -> list[TimelineEvent]:
    stmt = select(TimelineEvent)
    if project_id:
        stmt = stmt.where(TimelineEvent.project_id == project_id)
    if types:
        stmt = stmt.where(TimelineEvent.event_type.in_(types))
    if start:
        stmt = stmt.where(TimelineEvent.occurred_at >= start)
    if end:
        stmt = stmt.where(TimelineEvent.occurred_at <= end)
    stmt = stmt.order_by(TimelineEvent.occurred_at.desc()).limit(limit)
    return list(db.execute(stmt).scalars())


def git_commit_events(
    db: Session,
    projects: list[Project],
    start: datetime | None = None,
    end: datetime | None = None,
    limit_per_project: int = 10,
) -> list[dict[str, Any]]:
    """Live Git commits as timeline entries. These are facts, not stored events."""
    events: list[dict[str, Any]] = []
    for project in projects:
        snapshot = inspect_repository(project.repo_path)
        if not snapshot.get("is_repo"):
            continue
        for commit in snapshot.get("commits", [])[:limit_per_project]:
            try:
                occurred = datetime.fromisoformat(commit["date"])
            except (ValueError, TypeError):
                continue
            if start and occurred < start:
                continue
            if end and occurred > end:
                continue
            events.append(
                {
                    "id": f"git-{project.id}-{commit['hash'][:12]}",
                    "project_id": project.id,
                    "project_name": project.name,
                    "event_type": "git_commit",
                    "title": commit["subject"],
                    "detail": f"{commit['short_hash']} by {commit['author']}",
                    "source": "git",
                    "entity_type": "commit",
                    "entity_id": commit["hash"],
                    "occurred_at": occurred.isoformat(),
                }
            )
    return events
