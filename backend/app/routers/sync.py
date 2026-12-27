"""Portable device sync.

RELAY stays bound to loopback, so sync moves a JSON bundle by file instead of
opening a network port. Import never overwrites an existing project.
"""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Body, Depends
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from ..db import get_db
from ..errors import bad_request
from ..models import (
    ActionItem,
    Blocker,
    Decision,
    Handoff,
    Project,
    Session,
    SessionNote,
    TestRun,
)
from ..services.serialize import iso

router = APIRouter(prefix="/api/sync", tags=["sync"])

FORMAT = "relay-device-sync"
VERSION = 1


@router.get("/export")
def export_bundle(db: DbSession = Depends(get_db)) -> Response:
    projects = list(db.execute(select(Project).order_by(Project.created_at.asc())).scalars())
    sessions = list(db.execute(select(Session)).scalars())
    notes = list(db.execute(select(SessionNote)).scalars())
    decisions = list(db.execute(select(Decision)).scalars())
    blockers = list(db.execute(select(Blocker)).scalars())
    actions = list(db.execute(select(ActionItem)).scalars())
    handoffs = list(db.execute(select(Handoff)).scalars())
    test_runs = list(db.execute(select(TestRun)).scalars())

    def session_ref(session: Session) -> dict:
        return {
            "ref": session.id,
            "title": session.title,
            "summary": session.summary,
            "accomplishments": session.accomplishments or [],
            "files_involved": session.files_involved or [],
            "status": session.status,
            "started_at": iso(session.started_at),
            "ended_at": iso(session.ended_at),
        }

    payload = {
        "format": FORMAT,
        "version": VERSION,
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "projects": [
            {
                "name": project.name,
                "description": project.description,
                "repo_path": project.repo_path,
                "status": project.status,
                "sessions": [
                    session_ref(s) | {"notes": [
                        {"ref": n.id, "kind": n.kind, "content": n.content}
                        for n in notes
                        if n.session_id == s.id
                    ]}
                    for s in sessions
                    if s.project_id == project.id
                ],
                "decisions": [
                    {
                        "ref": d.id,
                        "session_ref": d.session_id,
                        "title": d.title,
                        "problem": d.problem,
                        "solution": d.solution,
                        "alternatives": d.alternatives,
                        "reasoning": d.reasoning,
                        "consequences": d.consequences,
                        "status": d.status,
                        "files": d.files or [],
                    }
                    for d in decisions
                    if d.project_id == project.id
                ],
                "blockers": [
                    {
                        "ref": b.id,
                        "session_ref": b.session_id,
                        "title": b.title,
                        "description": b.description,
                        "severity": b.severity,
                        "status": b.status,
                        "resolution_notes": b.resolution_notes,
                        "files": b.files or [],
                        "ticket_url": b.ticket_url or "",
                    }
                    for b in blockers
                    if b.project_id == project.id
                ],
                "actions": [
                    {
                        "ref": a.id,
                        "session_ref": a.session_id,
                        "description": a.description,
                        "ticket_url": a.ticket_url or "",
                        "priority": a.priority,
                        "completed": bool(a.completed),
                        "position": a.position,
                    }
                    for a in actions
                    if a.project_id == project.id
                ],
                "handoffs": [
                    {
                        "ref": h.id,
                        "session_ref": h.session_id,
                        "title": h.title,
                        "content_markdown": h.content_markdown,
                        "generated_by": h.generated_by,
                    }
                    for h in handoffs
                    if h.project_id == project.id
                ],
                "test_runs": [
                    {
                        "ref": t.id,
                        "session_ref": t.session_id,
                        "command": t.command,
                        "status": t.status,
                        "summary": t.summary,
                        "output_excerpt": t.output_excerpt,
                        "duration_seconds": t.duration_seconds,
                    }
                    for t in test_runs
                    if t.project_id == project.id
                ],
            }
            for project in projects
        ],
    }
    return Response(
        content=__import__("json").dumps(payload, indent=2, ensure_ascii=False),
        media_type="application/json",
        headers={"Content-Disposition": 'attachment; filename="relay-sync.json"'},
    )


@router.post("/import")
def import_bundle(payload: dict = Body(...), db: DbSession = Depends(get_db)) -> dict:
    if payload.get("format") != FORMAT or not isinstance(payload.get("projects"), list):
        raise bad_request("This file is not a RELAY sync bundle.")
    imported = {"projects": 0, "sessions": 0, "records": 0, "skipped": 0}
    for item in payload["projects"]:
        if not isinstance(item, dict):
            imported["skipped"] += 1
            continue
        repo_path = str(item.get("repo_path", "")).strip()
        if not repo_path:
            imported["skipped"] += 1
            continue
        existing = db.scalar(select(Project).where(Project.repo_path == repo_path))
        if existing:
            imported["skipped"] += 1
            continue
        project = Project(
            name=str(item.get("name") or "Imported project")[:160],
            description=str(item.get("description", ""))[:5000],
            repo_path=repo_path[:1024],
            status="active",
        )
        db.add(project)
        db.flush()
        imported["projects"] += 1
        session_map: dict[str, str] = {}
        for session_item in item.get("sessions", []):
            session = Session(
                project_id=project.id,
                title=str(session_item.get("title") or "Imported session")[:200],
                summary=str(session_item.get("summary", ""))[:20000],
                accomplishments=session_item.get("accomplishments") or [],
                files_involved=session_item.get("files_involved") or [],
                status=str(session_item.get("status") or "completed"),
            )
            db.add(session)
            db.flush()
            session_map[str(session_item.get("ref"))] = session.id
            imported["sessions"] += 1
            for note_item in session_item.get("notes", []):
                db.add(
                    SessionNote(
                        session_id=session.id,
                        kind=str(note_item.get("kind") or "note"),
                        content=str(note_item.get("content", ""))[:10000],
                    )
                )
                imported["records"] += 1
        for decision_item in item.get("decisions", []):
            db.add(
                Decision(
                    project_id=project.id,
                    session_id=session_map.get(str(decision_item.get("session_ref"))),
                    title=str(decision_item.get("title") or "Imported decision")[:240],
                    problem=str(decision_item.get("problem", ""))[:20000],
                    solution=str(decision_item.get("solution", ""))[:20000],
                    alternatives=str(decision_item.get("alternatives", ""))[:20000],
                    reasoning=str(decision_item.get("reasoning", ""))[:20000],
                    consequences=str(decision_item.get("consequences", ""))[:20000],
                    status="accepted",
                    files=decision_item.get("files") or [],
                )
            )
            imported["records"] += 1
        for blocker_item in item.get("blockers", []):
            db.add(
                Blocker(
                    project_id=project.id,
                    session_id=session_map.get(str(blocker_item.get("session_ref"))),
                    title=str(blocker_item.get("title") or "Imported blocker")[:240],
                    description=str(blocker_item.get("description", ""))[:20000],
                    severity=str(blocker_item.get("severity") or "medium"),
                    status=str(blocker_item.get("status") or "open"),
                    resolution_notes=str(blocker_item.get("resolution_notes", ""))[:20000],
                    files=blocker_item.get("files") or [],
                    ticket_url=str(blocker_item.get("ticket_url", ""))[:1024],
                )
            )
            imported["records"] += 1
        for action_item in item.get("actions", []):
            db.add(
                ActionItem(
                    project_id=project.id,
                    session_id=session_map.get(str(action_item.get("session_ref"))),
                    description=str(action_item.get("description") or "Imported action")[:2000],
                    ticket_url=str(action_item.get("ticket_url", ""))[:1024],
                    priority=str(action_item.get("priority") or "medium"),
                    completed=bool(action_item.get("completed")),
                    position=int(action_item.get("position") or 0),
                )
            )
            imported["records"] += 1
        for handoff_item in item.get("handoffs", []):
            db.add(
                Handoff(
                    project_id=project.id,
                    session_id=session_map.get(str(handoff_item.get("session_ref"))),
                    title=str(handoff_item.get("title") or "Imported handoff")[:240],
                    content_markdown=str(handoff_item.get("content_markdown", ""))[:200000],
                    generated_by="external",
                )
            )
            imported["records"] += 1
        for run_item in item.get("test_runs", []):
            db.add(
                TestRun(
                    project_id=project.id,
                    session_id=session_map.get(str(run_item.get("session_ref"))),
                    command=str(run_item.get("command") or "unknown")[:500],
                    status=str(run_item.get("status") or "passed"),
                    summary=str(run_item.get("summary", ""))[:2000],
                    output_excerpt=str(run_item.get("output_excerpt", ""))[:10000],
                    duration_seconds=run_item.get("duration_seconds"),
                )
            )
            imported["records"] += 1
    db.commit()
    return {"ok": True, "imported": imported}
