"""Project workspace endpoints."""

from __future__ import annotations

import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy import or_, select
from sqlalchemy.orm import Session as DbSession

from ..db import get_db, utcnow
from ..errors import bad_request, conflict, not_found
from ..models import (
    ActionItem,
    Blocker,
    Decision,
    GitSnapshot,
    Handoff,
    Project,
    Session,
    SessionNote,
    TimelineEvent,
)
from ..schemas import ProjectCreate, ProjectUpdate
from ..services import handoff as handoff_service
from ..services.git_service import inspect_repository
from ..services.paths import validate_directory
from ..services.serialize import (
    action_dict,
    blocker_dict,
    decision_dict,
    handoff_dict,
    iso,
    project_counts,
    project_dict,
    session_dict,
    snapshot_dict,
)
from ..services.timeline import git_commit_events, record_event, stored_events
from .deps import project_or_404

router = APIRouter(prefix="/api/projects", tags=["projects"])


@router.get("")
def list_projects(
    include_archived: bool = Query(default=False),
    q: str | None = Query(default=None, max_length=200),
    db: DbSession = Depends(get_db),
) -> dict:
    stmt = select(Project)
    if not include_archived:
        stmt = stmt.where(Project.status == "active")
    if q:
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(Project.name.ilike(pattern), Project.description.ilike(pattern), Project.repo_path.ilike(pattern))
        )
    projects = db.execute(stmt.order_by(Project.updated_at.desc())).scalars()
    items = [project_dict(db, project) for project in projects]
    return {"projects": items, "total": len(items)}


@router.post("", status_code=201)
def create_project(payload: ProjectCreate, db: DbSession = Depends(get_db)) -> dict:
    resolved = validate_directory(payload.repo_path)
    existing = db.scalar(select(Project).where(Project.repo_path == str(resolved)))
    if existing:
        raise conflict(
            f"This repository is already registered as “{existing.name}”.",
            {"project_id": existing.id},
        )
    project = Project(
        name=payload.name,
        description=payload.description.strip(),
        repo_path=str(resolved),
        status="active",
        last_opened_at=utcnow(),
    )
    db.add(project)
    db.flush()
    record_event(
        db,
        project.id,
        "project_created",
        f"Project registered: {project.name}",
        detail=str(resolved),
        entity_type="project",
        entity_id=project.id,
    )
    db.commit()
    data = project_dict(db, project)
    data["git"] = inspect_repository(project.repo_path)
    return data


@router.get("/{project_id}")
def get_project(project_id: str, db: DbSession = Depends(get_db)) -> dict:
    project = project_or_404(db, project_id)
    project.last_opened_at = utcnow()
    db.commit()
    data = project_dict(db, project)
    data["git"] = inspect_repository(project.repo_path)
    data["sessions"] = [
        session_dict(s, project_name=project.name)
        for s in db.execute(
            select(Session)
            .where(Session.project_id == project.id)
            .order_by(Session.created_at.desc())
            .limit(10)
        ).scalars()
    ]
    data["handoffs"] = [
        handoff_dict(h, include_content=False)
        for h in db.execute(
            select(Handoff)
            .where(Handoff.project_id == project.id)
            .order_by(Handoff.created_at.desc())
            .limit(5)
        ).scalars()
    ]
    return data


@router.patch("/{project_id}")
def update_project(project_id: str, payload: ProjectUpdate, db: DbSession = Depends(get_db)) -> dict:
    project = project_or_404(db, project_id)
    if payload.repo_path is not None:
        resolved = validate_directory(payload.repo_path)
        duplicate = db.scalar(
            select(Project).where(Project.repo_path == str(resolved), Project.id != project.id)
        )
        if duplicate:
            raise conflict(f"Repository already registered as “{duplicate.name}”.")
        project.repo_path = str(resolved)
    if payload.name is not None:
        project.name = payload.name
    if payload.description is not None:
        project.description = payload.description.strip()
    db.commit()
    return project_dict(db, project)


@router.post("/{project_id}/archive")
def archive_project(project_id: str, db: DbSession = Depends(get_db)) -> dict:
    project = project_or_404(db, project_id)
    if project.status != "archived":
        project.status = "archived"
        record_event(
            db, project.id, "project_archived", f"Project archived: {project.name}", entity_type="project", entity_id=project.id
        )
        db.commit()
    return project_dict(db, project)


@router.post("/{project_id}/reopen")
def reopen_project(project_id: str, db: DbSession = Depends(get_db)) -> dict:
    project = project_or_404(db, project_id)
    if project.status != "active":
        project.status = "active"
        project.last_opened_at = utcnow()
        record_event(
            db, project.id, "project_reopened", f"Project reopened: {project.name}", entity_type="project", entity_id=project.id
        )
        db.commit()
    return project_dict(db, project)


@router.delete("/{project_id}", status_code=204)
def delete_project(project_id: str, db: DbSession = Depends(get_db)) -> Response:
    project = project_or_404(db, project_id)
    db.delete(project)
    db.commit()
    return Response(status_code=204)


@router.get("/{project_id}/git")
def project_git(project_id: str, db: DbSession = Depends(get_db)) -> dict:
    project = project_or_404(db, project_id)
    return inspect_repository(project.repo_path)


@router.get("/{project_id}/workspace")
def project_workspace(project_id: str, db: DbSession = Depends(get_db)) -> dict:
    project = project_or_404(db, project_id)
    project.last_opened_at = utcnow()
    db.commit()

    sessions = list(
        db.execute(
            select(Session)
            .where(Session.project_id == project.id)
            .order_by(Session.created_at.desc())
            .limit(20)
        ).scalars()
    )
    latest = sessions[0] if sessions else None
    snapshot = None
    if latest:
        snapshot = db.scalar(
            select(GitSnapshot)
            .where(GitSnapshot.session_id == latest.id)
            .order_by(GitSnapshot.captured_at.desc())
            .limit(1)
        )
    git = inspect_repository(project.repo_path)
    repository_changed = False
    if snapshot is not None:
        current_head = (git.get("head") or {}).get("full") or git.get("head")
        if snapshot.commit_hash and current_head and snapshot.commit_hash != current_head:
            repository_changed = True
        if git.get("dirty"):
            repository_changed = True

    decisions = list(
        db.execute(
            select(Decision)
            .where(Decision.project_id == project.id)
            .order_by(Decision.created_at.desc())
            .limit(20)
        ).scalars()
    )
    blockers = list(
        db.execute(
            select(Blocker)
            .where(Blocker.project_id == project.id)
            .order_by(Blocker.status.asc(), Blocker.created_at.desc())
            .limit(50)
        ).scalars()
    )
    actions = list(
        db.execute(
            select(ActionItem)
            .where(ActionItem.project_id == project.id)
            .order_by(ActionItem.completed.asc(), ActionItem.position.asc())
            .limit(80)
        ).scalars()
    )
    handoffs = list(
        db.execute(
            select(Handoff)
            .where(Handoff.project_id == project.id)
            .order_by(Handoff.created_at.desc())
            .limit(5)
        ).scalars()
    )
    events = stored_events(db, project_id=project.id, limit=25)

    return {
        "project": project_dict(db, project),
        "git": git,
        "repository_changed_since_last_session": repository_changed,
        "decision_prompts": decision_prompts(git),
        "sessions": [session_dict(s, project_name=project.name) for s in sessions],
        "latest_session": session_dict(latest, project_name=project.name, snapshot=snapshot) if latest else None,
        "decisions": [decision_dict(d, project.name) for d in decisions],
        "blockers": [blocker_dict(b, project.name) for b in blockers],
        "actions": [action_dict(a, project.name) for a in actions],
        "handoffs": [handoff_dict(h, include_content=False) for h in handoffs],
        "activity": [
            {
                "id": e.id,
                "project_id": e.project_id,
                "project_name": project.name,
                "event_type": e.event_type,
                "title": e.title,
                "detail": e.detail,
                "source": e.source,
                "entity_type": e.entity_type,
                "entity_id": e.entity_id,
                "occurred_at": iso(e.occurred_at),
            }
            for e in events
        ],
    }


@router.get("/{project_id}/export")
def export_project(project_id: str, db: DbSession = Depends(get_db)) -> Response:
    """Portable JSON export of a project's recorded context."""
    project = project_or_404(db, project_id)
    sessions = list(
        db.execute(
            select(Session).where(Session.project_id == project.id).order_by(Session.created_at.asc())
        ).scalars()
    )
    notes = list(
        db.execute(
            select(SessionNote).where(
                SessionNote.session_id.in_([s.id for s in sessions] or [""])
            )
        ).scalars()
    )
    decisions = list(
        db.execute(select(Decision).where(Decision.project_id == project.id)).scalars()
    )
    blockers = list(
        db.execute(select(Blocker).where(Blocker.project_id == project.id)).scalars()
    )
    actions = list(
        db.execute(select(ActionItem).where(ActionItem.project_id == project.id)).scalars()
    )
    handoffs = list(
        db.execute(select(Handoff).where(Handoff.project_id == project.id)).scalars()
    )
    events = list(
        db.execute(
            select(TimelineEvent)
            .where(TimelineEvent.project_id == project.id)
            .order_by(TimelineEvent.occurred_at.asc())
        ).scalars()
    )
    payload = {
        "format": "relay-project-export",
        "version": 1,
        "exported_at": iso(datetime.now(timezone.utc)),
        "project": {
            "name": project.name,
            "description": project.description,
            "repo_path": project.repo_path,
            "status": project.status,
            "created_at": iso(project.created_at),
        },
        "current_git": inspect_repository(project.repo_path),
        "sessions": [
            session_dict(s, project.name)
            | {"notes": [note_dict(n) for n in notes if n.session_id == s.id]}
            for s in sessions
        ],
        "decisions": [decision_dict(d, project.name) for d in decisions],
        "blockers": [blocker_dict(b, project.name) for b in blockers],
        "actions": [action_dict(a, project.name) for a in actions],
        "handoffs": [handoff_dict(h) for h in handoffs],
        "timeline": [
            {
                "event_type": e.event_type,
                "title": e.title,
                "detail": e.detail,
                "source": e.source,
                "occurred_at": iso(e.occurred_at),
            }
            for e in events
        ],
    }
    filename = f"{_slug(project.name)}-relay-export.json"
    return Response(
        content=json.dumps(payload, indent=2, ensure_ascii=False),
        media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/{project_id}/activity")
def project_activity(
    project_id: str,
    limit: int = Query(default=50, ge=1, le=300),
    db: DbSession = Depends(get_db),
) -> dict:
    project = project_or_404(db, project_id)
    events = stored_events(db, project_id=project.id, limit=limit)
    items = [
        {
            "id": e.id,
            "project_id": e.project_id,
            "project_name": project.name,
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
    items.extend(git_commit_events(db, [project], limit_per_project=10))
    items.sort(key=lambda item: item["occurred_at"] or "", reverse=True)
    return {"events": items[:limit]}


DECISION_KEYWORDS = (
    "decide",
    "decided",
    "decision",
    "choose",
    "chose",
    "adopt",
    "migrate",
    "switch to",
    "replace",
    "refactor",
)


def decision_prompts(git: dict) -> list[dict]:
    """Suggest recording a decision for commits that imply a choice."""
    prompts: list[dict] = []
    for commit in git.get("commits", [])[:15]:
        subject = str(commit.get("subject", ""))
        if not subject or not any(word in subject.lower() for word in DECISION_KEYWORDS):
            continue
        prompts.append(
            {
                "commit_hash": commit.get("short_hash") or commit.get("hash"),
                "subject": subject,
                "suggested_title": subject[:240],
                "question": "What problem did this change solve, and what did you reject?",
            }
        )
    return prompts[:5]


def _slug(value: str) -> str:
    safe = "".join(ch.lower() if ch.isalnum() else "-" for ch in value).strip("-")
    while "--" in safe:
        safe = safe.replace("--", "-")
    return safe or "project"


def note_dict(note: SessionNote) -> dict:
    return {
        "id": note.id,
        "content": note.content,
        "kind": note.kind,
        "created_at": iso(note.created_at),
        "updated_at": iso(note.updated_at),
    }
