from __future__ import annotations

from fastapi.testclient import TestClient

from .conftest import create_session


def test_session_lifecycle(client: TestClient, project: dict) -> None:
    session = create_session(client, project["id"], "Implement parser")
    assert session["status"] == "active"
    assert session["started_at"] is not None
    session_id = session["id"]

    paused = client.post(f"/api/sessions/{session_id}/pause")
    assert paused.status_code == 200
    assert paused.json()["status"] == "paused"

    resumed = client.post(f"/api/sessions/{session_id}/resume")
    assert resumed.json()["status"] == "active"

    client.patch(
        f"/api/sessions/{session_id}",
        json={
            "summary": "Built the parser skeleton.",
            "accomplishments": ["Tokenized input", "Added parser tests"],
            "files_involved": ["src/parser.py", "tests/test_parser.py"],
        },
    )
    finished = client.post(f"/api/sessions/{session_id}/finish")
    assert finished.status_code == 200
    body = finished.json()
    assert body["status"] == "completed"
    assert body["ended_at"] is not None
    assert body["git_snapshot"] is not None
    assert body["git_snapshot"]["payload"]["is_repo"] is True
    assert body["git_snapshot"]["dirty"] is True

    again = client.post(f"/api/sessions/{session_id}/finish")
    assert again.status_code == 409
    assert again.json()["error"]["code"] == "session_completed"


def test_invalid_transitions(client: TestClient, project: dict) -> None:
    session = create_session(client, project["id"], "Planned work", status="planned")
    assert session["started_at"] is None
    paused = client.post(f"/api/sessions/{session['id']}/pause")
    assert paused.status_code == 409

    started = client.post(f"/api/sessions/{session['id']}/start")
    assert started.json()["status"] == "active"
    assert started.json()["started_at"] is not None


def test_session_detail_contains_relations(client: TestClient, project: dict) -> None:
    session = create_session(client, project["id"], "Combined work")
    for payload in (
        {"title": "Use SQLite", "solution": "SQLite via SQLAlchemy"},
        {"title": "Add index", "solution": "Add composite index"},
    ):
        client.post(
            "/api/decisions",
            json={"project_id": project["id"], "session_id": session["id"], **payload},
        )
    client.post(
        "/api/blockers",
        json={"project_id": project["id"], "session_id": session["id"], "title": "Slow query"},
    )
    client.post(
        "/api/actions",
        json={"project_id": project["id"], "session_id": session["id"], "description": "Profile query"},
    )
    client.post(f"/api/sessions/{session['id']}/notes", json={"content": "Found a hot loop."})

    detail = client.get(f"/api/sessions/{session['id']}").json()
    assert len(detail["decisions"]) == 2
    assert len(detail["blockers"]) == 1
    assert len(detail["actions"]) == 1
    assert len(detail["notes"]) == 1
    assert detail["project"]["name"] == "Demo Project"
    assert detail["counts"]["decisions"] == 2


def test_notes_crud(client: TestClient, project: dict) -> None:
    session = create_session(client, project["id"])
    created = client.post(
        f"/api/sessions/{session['id']}/notes",
        json={"content": "Initial note", "kind": "finding"},
    )
    assert created.status_code == 201
    note = created.json()
    assert note["kind"] == "finding"

    updated = client.patch(f"/api/notes/{note['id']}", json={"content": "Corrected note"})
    assert updated.json()["content"] == "Corrected note"

    assert client.delete(f"/api/notes/{note['id']}").status_code == 204
    detail = client.get(f"/api/sessions/{session['id']}").json()
    assert detail["notes"] == []


def test_session_list_filters(client: TestClient, project: dict) -> None:
    create_session(client, project["id"], "One")
    second = create_session(client, project["id"], "Two")
    client.post(f"/api/sessions/{second['id']}/finish")

    all_sessions = client.get(f"/api/sessions?project_id={project['id']}").json()["sessions"]
    assert len(all_sessions) == 2
    completed = client.get(f"/api/sessions?project_id={project['id']}&status=completed").json()["sessions"]
    assert [s["title"] for s in completed] == ["Two"]


def test_session_delete_detaches_context(client: TestClient, project: dict) -> None:
    session = create_session(client, project["id"])
    decision = client.post(
        "/api/decisions",
        json={"project_id": project["id"], "session_id": session["id"], "title": "D1"},
    ).json()
    assert client.delete(f"/api/sessions/{session['id']}").status_code == 204
    detail = client.get(f"/api/decisions/{decision['id']}").json()
    assert detail["session_id"] is None
