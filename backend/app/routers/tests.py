"""Recorded test and build results.

RELAY never runs commands on its own. A developer records what they observed so
the next session knows which checks passed and which failed.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from ..db import get_db
from ..errors import not_found
from ..models import Project, TestRun
from ..schemas import TestRunCreate
from ..services.timeline import record_event
from .deps import ensure_session_belongs, project_or_404

router = APIRouter(prefix="/api/test-runs", tags=["test-runs"])


def test_run_dict(run: TestRun, project_name: str | None = None) -> dict:
    return {
        "id": run.id,
        "project_id": run.project_id,
        "project_name": project_name,
        "session_id": run.session_id,
        "command": run.command,
        "status": run.status,
        "summary": run.summary,
        "output_excerpt": run.output_excerpt,
        "duration_seconds": run.duration_seconds,
        "created_at": run.created_at.isoformat() if run.created_at else None,
    }


@router.get("")
def list_test_runs(
    project_id: str | None = Query(default=None),
    session_id: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    db: DbSession = Depends(get_db),
) -> dict:
    stmt = select(TestRun)
    if project_id:
        project_or_404(db, project_id)
        stmt = stmt.where(TestRun.project_id == project_id)
    if session_id:
        stmt = stmt.where(TestRun.session_id == session_id)
    runs = list(
        db.execute(stmt.order_by(TestRun.created_at.desc()).limit(limit)).scalars()
    )
    names = {p.id: p.name for p in db.execute(select(Project)).scalars()}
    return {"test_runs": [test_run_dict(r, names.get(r.project_id)) for r in runs]}


@router.post("", status_code=201)
def create_test_run(payload: TestRunCreate, db: DbSession = Depends(get_db)) -> dict:
    project = project_or_404(db, payload.project_id)
    ensure_session_belongs(db, project.id, payload.session_id)
    run = TestRun(
        project_id=project.id,
        session_id=payload.session_id,
        command=payload.command.strip(),
        status=payload.status,
        summary=payload.summary.strip(),
        output_excerpt=payload.output_excerpt.strip(),
        duration_seconds=payload.duration_seconds,
    )
    db.add(run)
    db.flush()
    record_event(
        db,
        project.id,
        "test_recorded",
        f"Test {run.status}: {run.command[:160]}",
        detail=run.summary[:500],
        entity_type="test_run",
        entity_id=run.id,
    )
    db.commit()
    return test_run_dict(run, project.name)


@router.delete("/{run_id}", status_code=204)
def delete_test_run(run_id: str, db: DbSession = Depends(get_db)) -> Response:
    run = db.get(TestRun, run_id)
    if not run:
        raise not_found("Test run")
    db.delete(run)
    db.commit()
    return Response(status_code=204)
