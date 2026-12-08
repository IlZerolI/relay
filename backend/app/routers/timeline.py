"""Project timeline endpoints."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from ..db import get_db
from ..errors import bad_request, not_found
from ..models import Project
from ..services.serialize import iso
from ..services.timeline import git_commit_events, stored_events

router = APIRouter(prefix="/api/timeline", tags=["timeline"])

ALLOWED_TYPES = {
    "project_created",
    "project_archived",
    "project_reopened",
    "session_created",
    "session_paused",
    "session_resumed",
    "session_completed",
    "decision_recorded",
    "blocker_opened",
    "blocker_resolved",
    "blocker_reopened",
    "action_created",
    "action_completed",
    "handoff_generated",
    "git_commit",
}


def _parse_dt(value: str | None, label: str) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        raise bad_request(f"Invalid {label} timestamp; expected ISO-8601.", "invalid_date")
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


@router.get("")
def get_timeline(
    project_id: str | None = Query(default=None),
    types: str | None = Query(default=None, description="Comma-separated event types"),
    start: str | None = Query(default=None),
    end: str | None = Query(default=None),
    include_git: bool = Query(default=True),
    limit: int = Query(default=150, ge=1, le=500),
    db: DbSession = Depends(get_db),
) -> dict:
    selected: list[str] | None = None
    if types:
        selected = [t.strip() for t in types.split(",") if t.strip()]
        unknown = [t for t in selected if t not in ALLOWED_TYPES]
        if unknown:
            raise bad_request(f"Unknown event types: {', '.join(unknown)}", "invalid_event_type")
    start_dt = _parse_dt(start, "start")
    end_dt = _parse_dt(end, "end")
    if start_dt and end_dt and start_dt > end_dt:
        raise bad_request("The start date must be before the end date.", "invalid_date_range")

    project: Project | None = None
    if project_id:
        project = db.get(Project, project_id)
        if not project:
            raise not_found("Project")

    stored_types = selected
    include_stored = True
    if selected and "git_commit" in selected:
        stored_types = [t for t in selected if t != "git_commit"] or None
        include_stored = bool(stored_types)

    events: list[dict] = []
    if include_stored:
        stored = stored_events(
            db,
            project_id=project_id,
            types=stored_types,
            start=start_dt,
            end=end_dt,
            limit=limit,
        )
        names = {p.id: p.name for p in db.execute(select(Project)).scalars()}
        events.extend(
            {
                "id": e.id,
                "project_id": e.project_id,
                "project_name": names.get(e.project_id),
                "event_type": e.event_type,
                "title": e.title,
                "detail": e.detail,
                "source": e.source,
                "entity_type": e.entity_type,
                "entity_id": e.entity_id,
                "occurred_at": iso(e.occurred_at),
            }
            for e in stored
        )

    git_selected = include_git and (selected is None or "git_commit" in selected)
    if git_selected:
        projects = [project] if project else list(db.execute(select(Project)).scalars())
        events.extend(git_commit_events(db, [p for p in projects if p], start_dt, end_dt))

    events.sort(key=lambda item: item.get("occurred_at") or "", reverse=True)
    return {"events": events[:limit], "total": len(events)}


@router.get("/types")
def timeline_types() -> dict:
    return {"types": sorted(ALLOWED_TYPES)}
