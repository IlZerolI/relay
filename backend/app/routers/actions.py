"""Next action endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from ..db import get_db, utcnow
from ..errors import not_found
from ..models import ActionItem, Project
from ..schemas import ActionCreate, ActionUpdate
from ..services.serialize import action_dict
from ..services.timeline import record_event
from .deps import (
    ensure_blocker_belongs,
    ensure_session_belongs,
    next_action_position,
    project_or_404,
)

router = APIRouter(prefix="/api/actions", tags=["actions"])


@router.get("")
def list_actions(
    project_id: str | None = Query(default=None),
    session_id: str | None = Query(default=None),
    blocker_id: str | None = Query(default=None),
    completed: bool | None = Query(default=None),
    limit: int = Query(default=200, ge=1, le=500),
    db: DbSession = Depends(get_db),
) -> dict:
    stmt = select(ActionItem)
    if project_id:
        project_or_404(db, project_id)
        stmt = stmt.where(ActionItem.project_id == project_id)
    if session_id:
        stmt = stmt.where(ActionItem.session_id == session_id)
    if blocker_id:
        stmt = stmt.where(ActionItem.blocker_id == blocker_id)
    if completed is not None:
        stmt = stmt.where(ActionItem.completed.is_(completed))
    actions = list(
        db.execute(stmt.order_by(ActionItem.completed.asc(), ActionItem.position.asc()).limit(limit)).scalars()
    )
    names = {p.id: p.name for p in db.execute(select(Project)).scalars()}
    return {"actions": [action_dict(a, names.get(a.project_id)) for a in actions]}


@router.post("", status_code=201)
def create_action(payload: ActionCreate, db: DbSession = Depends(get_db)) -> dict:
    project = project_or_404(db, payload.project_id)
    ensure_session_belongs(db, project.id, payload.session_id)
    ensure_blocker_belongs(db, project.id, payload.blocker_id)
    action = ActionItem(
        project_id=project.id,
        session_id=payload.session_id,
        blocker_id=payload.blocker_id,
        description=payload.description.strip(),
        ticket_url=payload.ticket_url.strip(),
        priority=payload.priority,
        position=next_action_position(db, project.id),
    )
    db.add(action)
    db.flush()
    record_event(
        db,
        project.id,
        "action_created",
        f"Next action: {action.description[:160]}",
        detail=f"Priority: {action.priority}",
        entity_type="action",
        entity_id=action.id,
    )
    db.commit()
    return action_dict(action, project.name)


@router.patch("/{action_id}")
def update_action(action_id: str, payload: ActionUpdate, db: DbSession = Depends(get_db)) -> dict:
    action = db.get(ActionItem, action_id)
    if not action:
        raise not_found("Action")
    if payload.session_id is not None:
        ensure_session_belongs(db, action.project_id, payload.session_id)
        action.session_id = payload.session_id
    if payload.blocker_id is not None:
        ensure_blocker_belongs(db, action.project_id, payload.blocker_id)
        action.blocker_id = payload.blocker_id
    if payload.description is not None:
        action.description = payload.description.strip()
    if payload.ticket_url is not None:
        action.ticket_url = payload.ticket_url.strip()
    if payload.priority is not None:
        action.priority = payload.priority
    if payload.completed is not None and payload.completed != bool(action.completed):
        action.completed = payload.completed
        action.completed_at = utcnow() if payload.completed else None
        if payload.completed:
            record_event(
                db,
                action.project_id,
                "action_completed",
                f"Action completed: {action.description[:160]}",
                entity_type="action",
                entity_id=action.id,
            )
    db.commit()
    project = db.get(Project, action.project_id)
    return action_dict(action, project.name if project else None)


@router.post("/{action_id}/complete")
def complete_action(action_id: str, db: DbSession = Depends(get_db)) -> dict:
    action = db.get(ActionItem, action_id)
    if not action:
        raise not_found("Action")
    if not action.completed:
        action.completed = True
        action.completed_at = utcnow()
        record_event(
            db,
            action.project_id,
            "action_completed",
            f"Action completed: {action.description[:160]}",
            entity_type="action",
            entity_id=action.id,
        )
        db.commit()
    project = db.get(Project, action.project_id)
    return action_dict(action, project.name if project else None)


@router.post("/{action_id}/reopen")
def reopen_action(action_id: str, db: DbSession = Depends(get_db)) -> dict:
    action = db.get(ActionItem, action_id)
    if not action:
        raise not_found("Action")
    action.completed = False
    action.completed_at = None
    db.commit()
    project = db.get(Project, action.project_id)
    return action_dict(action, project.name if project else None)


@router.delete("/{action_id}", status_code=204)
def delete_action(action_id: str, db: DbSession = Depends(get_db)) -> Response:
    action = db.get(ActionItem, action_id)
    if not action:
        raise not_found("Action")
    db.delete(action)
    db.commit()
    return Response(status_code=204)
