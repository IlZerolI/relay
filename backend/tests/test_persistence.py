from __future__ import annotations

from fastapi.testclient import TestClient

from app.db import reset_engine

from .conftest import create_session


def test_data_survives_engine_restart(client: TestClient, project: dict) -> None:
    session = create_session(client, project["id"], "Persisted session")
    client.patch(
        f"/api/sessions/{session['id']}",
        json={"summary": "Work that must persist.", "accomplishments": ["Persist everything"]},
    )
    client.post(
        "/api/decisions",
        json={"project_id": project["id"], "title": "Persist across restarts"},
    )
    handoff = client.post("/api/handoffs", json={"project_id": project["id"]}).json()

    reset_engine()

    projects = client.get("/api/projects").json()["projects"]
    assert len(projects) == 1
    assert projects[0]["id"] == project["id"]
    detail = client.get(f"/api/sessions/{session['id']}").json()
    assert detail["summary"] == "Work that must persist."
    assert len(client.get(f"/api/decisions?project_id={project['id']}").json()["decisions"]) == 1
    assert client.get(f"/api/handoffs/{handoff['id']}").status_code == 200
