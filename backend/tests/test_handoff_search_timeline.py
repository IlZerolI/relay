from __future__ import annotations

from fastapi.testclient import TestClient

from .conftest import create_session


def _seed_context(client: TestClient, project: dict) -> dict:
    session = create_session(client, project["id"], "Wire up SQLite")
    client.patch(
        f"/api/sessions/{session['id']}",
        json={
            "summary": "Introduced the persistence layer.",
            "accomplishments": ["Created ORM models", "Added migration runner"],
            "files_involved": ["backend/app/db.py"],
        },
    )
    client.post(
        "/api/sessions/{}/notes".format(session["id"]),
        json={"content": "SQLite WAL mode enabled for concurrent reads."},
    )
    client.post(
        "/api/decisions",
        json={
            "project_id": project["id"],
            "session_id": session["id"],
            "title": "Use WAL journal mode",
            "problem": "Concurrent readers blocked writers.",
            "solution": "Enable WAL at connection time.",
            "reasoning": "Better read concurrency for a local app.",
            "files": ["backend/app/db.py"],
        },
    )
    client.post(
        "/api/blockers",
        json={
            "project_id": project["id"],
            "session_id": session["id"],
            "title": "Migration runner fails on quoted semicolons",
            "description": "The naive SQL splitter breaks on apostrophes.",
            "severity": "critical",
        },
    )
    client.post(
        "/api/actions",
        json={
            "project_id": project["id"],
            "session_id": session["id"],
            "description": "Add regression test for migration splitting",
            "priority": "high",
        },
    )
    return session


def test_handoff_generation_marks_provenance(client: TestClient, project: dict) -> None:
    session = _seed_context(client, project)
    response = client.post(
        "/api/handoffs",
        json={"project_id": project["id"], "session_id": session["id"]},
    )
    assert response.status_code == 201, response.text
    handoff = response.json()
    content = handoff["content_markdown"]
    for heading in (
        "## 1. Project Overview",
        "## 2. Current Development State `[Git]`",
        "## 3. Last Session Summary",
        "## 4. Completed Work",
        "## 5. Relevant Repository Changes `[Git]`",
        "## 6. Important Technical Decisions",
        "## 7. Unresolved Blockers",
        "## 8. Immediate Next Actions",
        "## 9. Relevant File Paths",
        "## 10. Warnings & Assumptions",
    ):
        assert heading in content, heading
    assert "Created ORM models" in content
    assert "Use WAL journal mode" in content
    assert "Migration runner fails" in content
    assert "Add regression test" in content
    assert "No verification status is implied" in content
    assert "scratch.txt" in content  # verified git fact
    assert handoff["generated_by"] == "template"
    assert handoff["context"]["dirty"] is True


def test_handoff_edit_and_export(client: TestClient, project: dict) -> None:
    session = _seed_context(client, project)
    handoff = client.post(
        "/api/handoffs", json={"project_id": project["id"], "session_id": session["id"]}
    ).json()
    edited = client.patch(
        f"/api/handoffs/{handoff['id']}",
        json={"title": "Custom handoff", "content_markdown": "# Custom\n\nMy edited notes.\n"},
    )
    assert edited.status_code == 200
    assert edited.json()["edited"] is True
    assert edited.json()["title"] == "Custom handoff"

    export = client.get(f"/api/handoffs/{handoff['id']}/export")
    assert export.status_code == 200
    assert export.text == "# Custom\n\nMy edited notes.\n"
    assert export.headers["content-type"].startswith("text/markdown")
    assert "attachment" in export.headers["content-disposition"]


def test_handoff_avoids_inventing_work(client: TestClient, project: dict) -> None:
    handoff = client.post(
        "/api/handoffs", json={"project_id": project["id"], "commit_limit": 0}
    ).json()
    content = handoff["content_markdown"]
    assert "Nothing was recorded as completed" in content
    assert "No development sessions have been recorded" in content
    assert "No open blockers are recorded" in content
    assert "No next actions are recorded" in content
    assert "Recent commits" not in content


def test_handoff_import(client: TestClient, project: dict) -> None:
    response = client.post(
        "/api/handoffs/import",
        json={
            "project_id": project["id"],
            "title": "AI handoff",
            "content_markdown": "# AI generated\n\nContext here.",
        },
    )
    assert response.status_code == 201
    assert response.json()["generated_by"] == "ai"


def test_search_across_entities(client: TestClient, project: dict) -> None:
    _seed_context(client, project)
    client.post("/api/handoffs", json={"project_id": project["id"]})

    results = client.get("/api/search?q=WAL").json()
    types = {item["entity_type"] for item in results["results"]}
    assert "decision" in types
    assert "session" in types or "handoff" in types

    blocker_results = client.get("/api/search?q=migration").json()
    assert any(item["entity_type"] == "blocker" for item in blocker_results["results"])
    assert all(item["project_id"] == project["id"] for item in blocker_results["results"])

    empty = client.get("/api/search?q=zzzz-not-present").json()
    assert empty["total"] == 0


def test_search_project_and_project_scoping(client: TestClient, project: dict) -> None:
    _seed_context(client, project)
    results = client.get(f"/api/search?q=Demo&project_id={project['id']}").json()
    assert any(r["entity_type"] == "project" for r in results["results"])


def test_timeline_includes_events_and_commits(client: TestClient, project: dict) -> None:
    _seed_context(client, project)
    timeline = client.get(f"/api/timeline?project_id={project['id']}").json()["events"]
    types = {event["event_type"] for event in timeline}
    assert {"git_commit", "session_created", "decision_recorded", "blocker_opened"} <= types
    git_events = [e for e in timeline if e["event_type"] == "git_commit"]
    assert git_events and git_events[0]["source"] == "git"

    filtered = client.get(
        f"/api/timeline?project_id={project['id']}&types=decision_recorded"
    ).json()["events"]
    assert filtered and all(e["event_type"] == "decision_recorded" for e in filtered)

    bad = client.get("/api/timeline?types=nonsense")
    assert bad.status_code == 400

    bad_date = client.get("/api/timeline?start=not-a-date")
    assert bad_date.status_code == 400


def test_overview_dashboard(client: TestClient, project: dict) -> None:
    _seed_context(client, project)
    overview = client.get("/api/overview").json()
    assert overview["counts"]["active_projects"] == 1
    assert overview["counts"]["open_blockers"] == 1
    assert overview["counts"]["pending_actions"] == 1
    assert overview["recent_projects"][0]["name"] == "Demo Project"
    assert overview["active_sessions"][0]["title"] == "Wire up SQLite"
    assert overview["pending_actions"][0]["priority"] == "high"
    assert overview["activity"]
