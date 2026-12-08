"""Global project-context search."""

from __future__ import annotations

import re

from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_, select
from sqlalchemy.orm import Session as DbSession

from ..db import get_db
from ..models import ActionItem, Blocker, Decision, Handoff, Project, Session
from ..services.serialize import iso

router = APIRouter(prefix="/api/search", tags=["search"])

SNIPPET_RADIUS = 90


def _snippet(text: str | None, query: str, limit: int = 220) -> str:
    value = re.sub(r"\s+", " ", (text or "")).strip()
    if not value:
        return ""
    lowered = value.lower()
    index = lowered.find(query.lower())
    if index < 0:
        return value[:limit] + ("…" if len(value) > limit else "")
    start = max(0, index - SNIPPET_RADIUS)
    end = min(len(value), index + len(query) + SNIPPET_RADIUS)
    prefix = "…" if start > 0 else ""
    suffix = "…" if end < len(value) else ""
    return f"{prefix}{value[start:end]}{suffix}"


def _score(title: str, query: str, body: str = "") -> int:
    lowered = query.lower()
    score = 0
    if lowered in (title or "").lower():
        score += 6
    if lowered in (body or "").lower():
        score += 2
    return score


@router.get("")
def search(
    q: str = Query(min_length=1, max_length=200),
    project_id: str | None = Query(default=None),
    limit: int = Query(default=60, ge=1, le=200),
    db: DbSession = Depends(get_db),
) -> dict:
    query = q.strip()
    if len(query) < 1:
        return {"query": q, "results": [], "groups": {}, "total": 0}
    pattern = f"%{query}%"
    projects = {p.id: p for p in db.execute(select(Project)).scalars()}
    results: list[dict] = []

    def add(
        entity_type: str,
        entity_id: str,
        project: Project | None,
        title: str,
        subtitle: str,
        snippet: str,
        occurred_at: str | None,
        score: int,
        navigable: str,
    ) -> None:
        results.append(
            {
                "entity_type": entity_type,
                "entity_id": entity_id,
                "project_id": project.id if project else None,
                "project_name": project.name if project else None,
                "title": title,
                "subtitle": subtitle,
                "snippet": snippet,
                "occurred_at": occurred_at,
                "score": score,
                "navigate": navigable,
            }
        )

    project_stmt = select(Project).where(
        or_(Project.name.ilike(pattern), Project.description.ilike(pattern), Project.repo_path.ilike(pattern))
    )
    if project_id:
        project_stmt = project_stmt.where(Project.id == project_id)
    for project in db.execute(project_stmt.limit(limit)).scalars():
        add(
            "project",
            project.id,
            project,
            project.name,
            "Project",
            _snippet(project.description or project.repo_path, query),
            iso(project.updated_at),
            _score(project.name, query, project.description) + 2,
            f"/projects/{project.id}",
        )

    session_stmt = select(Session).where(
        or_(Session.title.ilike(pattern), Session.summary.ilike(pattern))
    )
    if project_id:
        session_stmt = session_stmt.where(Session.project_id == project_id)
    for session in db.execute(session_stmt.limit(limit)).scalars():
        project = projects.get(session.project_id)
        add(
            "session",
            session.id,
            project,
            session.title,
            f"Session · {session.status}",
            _snippet(session.summary, query),
            iso(session.created_at),
            _score(session.title, query, session.summary),
            f"/sessions/{session.id}",
        )

    decision_stmt = select(Decision).where(
        or_(
            Decision.title.ilike(pattern),
            Decision.problem.ilike(pattern),
            Decision.solution.ilike(pattern),
            Decision.alternatives.ilike(pattern),
            Decision.reasoning.ilike(pattern),
            Decision.consequences.ilike(pattern),
        )
    )
    if project_id:
        decision_stmt = decision_stmt.where(Decision.project_id == project_id)
    for decision in db.execute(decision_stmt.limit(limit)).scalars():
        project = projects.get(decision.project_id)
        body = " ".join(
            [decision.problem, decision.solution, decision.reasoning, decision.consequences]
        )
        add(
            "decision",
            decision.id,
            project,
            decision.title,
            "Decision",
            _snippet(decision.problem or decision.solution or decision.reasoning, query),
            iso(decision.created_at),
            _score(decision.title, query, body),
            f"/projects/{decision.project_id}?tab=decisions",
        )

    blocker_stmt = select(Blocker).where(
        or_(Blocker.title.ilike(pattern), Blocker.description.ilike(pattern), Blocker.resolution_notes.ilike(pattern))
    )
    if project_id:
        blocker_stmt = blocker_stmt.where(Blocker.project_id == project_id)
    for blocker in db.execute(blocker_stmt.limit(limit)).scalars():
        project = projects.get(blocker.project_id)
        add(
            "blocker",
            blocker.id,
            project,
            blocker.title,
            f"Blocker · {blocker.severity} · {blocker.status}",
            _snippet(blocker.description or blocker.resolution_notes, query),
            iso(blocker.created_at),
            _score(blocker.title, query, blocker.description) + (1 if blocker.status == "open" else 0),
            f"/blockers?project={blocker.project_id}",
        )

    action_stmt = select(ActionItem).where(ActionItem.description.ilike(pattern))
    if project_id:
        action_stmt = action_stmt.where(ActionItem.project_id == project_id)
    for action in db.execute(action_stmt.limit(limit)).scalars():
        project = projects.get(action.project_id)
        add(
            "action",
            action.id,
            project,
            action.description,
            f"Next action · {action.priority} · {'done' if action.completed else 'pending'}",
            _snippet(action.description, query),
            iso(action.created_at),
            _score(action.description, query),
            f"/projects/{action.project_id}?tab=actions",
        )

    handoff_stmt = select(Handoff).where(
        or_(Handoff.title.ilike(pattern), Handoff.content_markdown.ilike(pattern))
    )
    if project_id:
        handoff_stmt = handoff_stmt.where(Handoff.project_id == project_id)
    for handoff in db.execute(handoff_stmt.limit(limit)).scalars():
        project = projects.get(handoff.project_id)
        add(
            "handoff",
            handoff.id,
            project,
            handoff.title,
            "Handoff",
            _snippet(handoff.content_markdown, query),
            iso(handoff.created_at),
            _score(handoff.title, query, handoff.content_markdown),
            f"/handoffs/{handoff.id}",
        )

    results.sort(key=lambda item: (item["score"], item["occurred_at"] or ""), reverse=True)
    results = results[:limit]
    groups: dict[str, int] = {}
    for item in results:
        groups[item["entity_type"]] = groups.get(item["entity_type"], 0) + 1
    return {"query": query, "results": results, "groups": groups, "total": len(results)}
