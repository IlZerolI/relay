"""Technical decision log endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import or_, select
from sqlalchemy.orm import Session as DbSession

from ..db import get_db
from ..errors import not_found
from ..models import Decision, Project
from ..schemas import DecisionCreate, DecisionUpdate
from ..services.serialize import decision_dict
from ..services.timeline import record_event
from .deps import ensure_session_belongs, project_or_404

router = APIRouter(prefix="/api/decisions", tags=["decisions"])


@router.get("")
def list_decisions(
    project_id: str | None = Query(default=None),
    session_id: str | None = Query(default=None),
    q: str | None = Query(default=None, max_length=200),
    limit: int = Query(default=100, ge=1, le=500),
    db: DbSession = Depends(get_db),
) -> dict:
    stmt = select(Decision)
    if project_id:
        project_or_404(db, project_id)
        stmt = stmt.where(Decision.project_id == project_id)
    if session_id:
        stmt = stmt.where(Decision.session_id == session_id)
    if q:
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                Decision.title.ilike(pattern),
                Decision.problem.ilike(pattern),
                Decision.solution.ilike(pattern),
                Decision.reasoning.ilike(pattern),
                Decision.consequences.ilike(pattern),
            )
        )
    decisions = list(db.execute(stmt.order_by(Decision.created_at.desc()).limit(limit)).scalars())
    names = {p.id: p.name for p in db.execute(select(Project)).scalars()}
    return {"decisions": [decision_dict(d, names.get(d.project_id)) for d in decisions]}


@router.post("", status_code=201)
def create_decision(payload: DecisionCreate, db: DbSession = Depends(get_db)) -> dict:
    project = project_or_404(db, payload.project_id)
    ensure_session_belongs(db, project.id, payload.session_id)
    decision = Decision(
        project_id=project.id,
        session_id=payload.session_id,
        title=payload.title.strip(),
        problem=payload.problem.strip(),
        solution=payload.solution.strip(),
        alternatives=payload.alternatives.strip(),
        reasoning=payload.reasoning.strip(),
        consequences=payload.consequences.strip(),
        status=payload.status,
        files=payload.files,
    )
    db.add(decision)
    db.flush()
    record_event(
        db,
        project.id,
        "decision_recorded",
        f"Decision: {decision.title}",
        detail=decision.solution[:500],
        entity_type="decision",
        entity_id=decision.id,
    )
    db.commit()
    return decision_dict(decision, project.name)


@router.get("/{decision_id}")
def get_decision(decision_id: str, db: DbSession = Depends(get_db)) -> dict:
    decision = db.get(Decision, decision_id)
    if not decision:
        raise not_found("Decision")
    project = db.get(Project, decision.project_id)
    return decision_dict(decision, project.name if project else None)


@router.patch("/{decision_id}")
def update_decision(decision_id: str, payload: DecisionUpdate, db: DbSession = Depends(get_db)) -> dict:
    decision = db.get(Decision, decision_id)
    if not decision:
        raise not_found("Decision")
    if payload.session_id is not None:
        ensure_session_belongs(db, decision.project_id, payload.session_id)
        decision.session_id = payload.session_id
    for field in ("title", "problem", "solution", "alternatives", "reasoning", "consequences", "status"):
        value = getattr(payload, field)
        if value is not None:
            setattr(decision, field, value.strip() if isinstance(value, str) else value)
    if payload.files is not None:
        decision.files = payload.files
    db.commit()
    project = db.get(Project, decision.project_id)
    return decision_dict(decision, project.name if project else None)


@router.delete("/{decision_id}", status_code=204)
def delete_decision(decision_id: str, db: DbSession = Depends(get_db)) -> Response:
    decision = db.get(Decision, decision_id)
    if not decision:
        raise not_found("Decision")
    db.delete(decision)
    db.commit()
    return Response(status_code=204)
