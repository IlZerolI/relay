"""Overview dashboard aggregation and application settings."""

from __future__ import annotations

import os
from pathlib import Path

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session as DbSession

from ..config import get_settings
from ..db import get_db
from ..models import ActionItem, Blocker, Decision, Handoff, Project, Session
from ..services.ai.base import PROVIDER_DEFAULTS
from ..services.ai.registry import config_public
from ..services.git_service import git_available
from ..services.serialize import (
    action_dict,
    blocker_dict,
    iso,
    project_dict,
    session_dict,
)
from ..services.timeline import git_commit_events, stored_events

router = APIRouter(prefix="/api", tags=["overview"])

PRIORITY_ORDER = {"high": 0, "medium": 1, "low": 2}
SEVERITY_ORDER = {"critical": 0, "high": 1, "medium": 2, "low": 3}


@router.get("/overview")
def overview(db: DbSession = Depends(get_db)) -> dict:
    active_projects = list(
        db.execute(
            select(Project).where(Project.status == "active").order_by(Project.updated_at.desc())
        ).scalars()
    )
    project_names = {p.id: p.name for p in db.execute(select(Project)).scalars()}

    active_sessions = list(
        db.execute(
            select(Session)
            .where(Session.status.in_(["active", "paused"]))
            .order_by(Session.updated_at.desc())
            .limit(8)
        ).scalars()
    )
    open_blockers = list(
        db.execute(select(Blocker).where(Blocker.status == "open")).scalars()
    )
    open_blockers.sort(key=lambda b: (SEVERITY_ORDER.get(b.severity, 9), b.created_at), reverse=False)
    pending_actions = list(
        db.execute(select(ActionItem).where(ActionItem.completed.is_(False))).scalars()
    )
    pending_actions.sort(key=lambda a: (PRIORITY_ORDER.get(a.priority, 9), a.created_at))

    events = stored_events(db, limit=30)
    activity = [
        {
            "id": e.id,
            "project_id": e.project_id,
            "project_name": project_names.get(e.project_id),
            "event_type": e.event_type,
            "title": e.title,
            "detail": e.detail,
            "source": e.source,
            "entity_type": e.entity_type,
            "entity_id": e.entity_id,
            "occurred_at": iso(e.occurred_at),
        }
        for e in events
    ]
    activity.extend(git_commit_events(db, active_projects[:6], limit_per_project=3))
    activity.sort(key=lambda item: item["occurred_at"] or "", reverse=True)

    counts = {
        "active_projects": len(active_projects),
        "archived_projects": db.scalar(
            select(func.count()).select_from(Project).where(Project.status == "archived")
        )
        or 0,
        "active_sessions": len(active_sessions),
        "open_blockers": len(open_blockers),
        "critical_blockers": sum(1 for b in open_blockers if b.severity in {"high", "critical"}),
        "pending_actions": len(pending_actions),
        "decisions": db.scalar(select(func.count()).select_from(Decision)) or 0,
        "handoffs": db.scalar(select(func.count()).select_from(Handoff)) or 0,
        "sessions": db.scalar(select(func.count()).select_from(Session)) or 0,
    }

    return {
        "counts": counts,
        "recent_projects": [project_dict(db, p) for p in active_projects[:5]],
        "active_sessions": [
            session_dict(s, project_names.get(s.project_id)) for s in active_sessions
        ],
        "open_blockers": [blocker_dict(b, project_names.get(b.project_id)) for b in open_blockers[:6]],
        "pending_actions": [
            action_dict(a, project_names.get(a.project_id)) for a in pending_actions[:8]
        ],
        "activity": activity[:12],
        "repo_warnings": [
            {"project_id": p.id, "project_name": p.name, "repo_path": p.repo_path}
            for p in active_projects
            if not Path(p.repo_path).is_dir()
        ],
        "ai": {
            "configured": bool(config_public(db).get("enabled")),
        },
    }


@router.get("/settings")
def settings_info(db: DbSession = Depends(get_db)) -> dict:
    settings = get_settings()
    db_path = settings.database_path
    size = db_path.stat().st_size if db_path.exists() else 0
    return {
        "app": {
            "name": settings.app_name,
            "version": settings.version,
            "data_dir": str(settings.data_dir),
            "database_path": str(db_path),
            "database_size_bytes": size,
            "git_available": git_available(),
            "bind": f"{settings.host}:{settings.port}",
            "secret_storage": "encrypted at rest (Fernet, local key file)",
            "environment": os.name,
        },
        "ai": {**config_public(db), "defaults": PROVIDER_DEFAULTS},
        "counts": {
            "projects": db.scalar(select(func.count()).select_from(Project)) or 0,
            "sessions": db.scalar(select(func.count()).select_from(Session)) or 0,
            "decisions": db.scalar(select(func.count()).select_from(Decision)) or 0,
            "blockers": db.scalar(select(func.count()).select_from(Blocker)) or 0,
            "actions": db.scalar(select(func.count()).select_from(ActionItem)) or 0,
            "handoffs": db.scalar(select(func.count()).select_from(Handoff)) or 0,
        },
    }
