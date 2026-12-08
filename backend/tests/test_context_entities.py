from __future__ import annotations

from fastapi.testclient import TestClient

from .conftest import create_session


def test_decision_crud(client: TestClient, project: dict) -> None:
    created = client.post(
        "/api/decisions",
        json={
            "project_id": project["id"],
            "title": "Choose SQLite over Postgres",
            "problem": "Need a zero-config local database.",
            "solution": "SQLite with SQLAlchemy.",
            "alternatives": "Postgres in Docker; JSON files.",
            "reasoning": "Local-first, single file, no service to manage.",
            "consequences": "Write concurrency limited; fine for single user.",
            "files": ["backend/app/db.py"],
        },
    )
    assert created.status_code == 201, created.text
    decision = created.json()
    assert decision["status"] == "accepted"

    updated = client.patch(
        f"/api/decisions/{decision['id']}",
        json={"status": "superseded", "consequences": "Revisited after profiling."},
    )
    assert updated.json()["status"] == "superseded"

    listed = client.get(f"/api/decisions?project_id={project['id']}").json()["decisions"]
    assert len(listed) == 1
    assert client.delete(f"/api/decisions/{decision['id']}").status_code == 204
    assert client.get(f"/api/decisions/{decision['id']}").status_code == 404


def test_cross_project_links_rejected(client: TestClient, project: dict, repo) -> None:
    other = client.post(
        "/api/projects",
        json={"name": "Other", "repo_path": str(repo.parent / "second-repo")},
    )
    # Create the second repo properly
    import subprocess

    path = repo.parent / "second-repo"
    path.mkdir(exist_ok=True)
    subprocess.run(["git", "-C", str(path), "init", "-q"], check=True)
    other = client.post("/api/projects", json={"name": "Other", "repo_path": str(path)})
    assert other.status_code == 201, other.text
    session = create_session(client, other.json()["id"])

    response = client.post(
        "/api/decisions",
        json={"project_id": project["id"], "session_id": session["id"], "title": "Bad link"},
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "cross_project_link"

    blocker = client.post(
        "/api/blockers",
        json={"project_id": project["id"], "title": "Blocker"},
    ).json()
    action = client.post(
        "/api/actions",
        json={
            "project_id": project["id"],
            "blocker_id": blocker["id"],
            "description": "Resolve linked blocker",
        },
    )
    assert action.status_code == 201
    assert action.json()["blocker_id"] == blocker["id"]


def test_blocker_lifecycle(client: TestClient, project: dict) -> None:
    blocker = client.post(
        "/api/blockers",
        json={
            "project_id": project["id"],
            "title": "Build fails on Windows",
            "description": "Path separator issue in test fixtures.",
            "severity": "high",
            "files": ["tests/fixtures.py"],
        },
    ).json()
    assert blocker["status"] == "open"

    resolved = client.post(
        f"/api/blockers/{blocker['id']}/resolve",
        json={"resolution_notes": "Used pathlib."},
    )
    assert resolved.status_code == 200
    assert resolved.json()["status"] == "resolved"
    assert resolved.json()["resolution_notes"] == "Used pathlib."
    assert resolved.json()["resolved_at"] is not None

    reopened = client.post(f"/api/blockers/{blocker['id']}/reopen")
    assert reopened.json()["status"] == "open"
    assert reopened.json()["resolved_at"] is None


def test_blocker_severity_validation(client: TestClient, project: dict) -> None:
    response = client.post(
        "/api/blockers",
        json={"project_id": project["id"], "title": "Bad", "severity": "apocalyptic"},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"


def test_action_completion(client: TestClient, project: dict) -> None:
    action = client.post(
        "/api/actions",
        json={"project_id": project["id"], "description": "Write docs", "priority": "high"},
    ).json()
    assert action["completed"] is False

    completed = client.post(f"/api/actions/{action['id']}/complete")
    assert completed.json()["completed"] is True
    assert completed.json()["completed_at"] is not None

    pending = client.get(f"/api/actions?project_id={project['id']}&completed=false").json()["actions"]
    assert pending == []

    reopened = client.post(f"/api/actions/{action['id']}/reopen")
    assert reopened.json()["completed"] is False


def test_action_patch_and_delete(client: TestClient, project: dict) -> None:
    action = client.post(
        "/api/actions", json={"project_id": project["id"], "description": "Draft"}
    ).json()
    updated = client.patch(
        f"/api/actions/{action['id']}",
        json={"description": "Final draft", "priority": "low", "completed": True},
    )
    assert updated.json()["description"] == "Final draft"
    assert updated.json()["priority"] == "low"
    assert updated.json()["completed"] is True
    assert client.delete(f"/api/actions/{action['id']}").status_code == 204
