"""End-to-end workflow coverage for RELAY."""

from __future__ import annotations

import json

from fastapi.testclient import TestClient


def test_full_developer_workflow(client: TestClient, project: dict) -> None:
    project_id = project["id"]

    session_response = client.post(
        "/api/sessions",
        json={"project_id": project_id, "title": "Implement feature", "summary": "Working on feature X"},
    )
    assert session_response.status_code == 201
    session = session_response.json()

    note_response = client.post(
        f"/api/sessions/{session['id']}/notes",
        json={"content": "Found an edge case in parsing.", "kind": "finding"},
    )
    assert note_response.status_code == 201

    decision_response = client.post(
        "/api/decisions",
        json={
            "project_id": project_id,
            "session_id": session["id"],
            "title": "Use parser v2",
            "problem": "Parser v1 is slow.",
            "solution": "Switch to parser v2.",
            "reasoning": "Benchmarks show 2x speed.",
        },
    )
    assert decision_response.status_code == 201

    blocker_response = client.post(
        "/api/blockers",
        json={
            "project_id": project_id,
            "session_id": session["id"],
            "title": "Flaky test in CI",
            "description": "Test fails on Windows.",
            "severity": "high",
        },
    )
    assert blocker_response.status_code == 201
    blocker = blocker_response.json()

    action_response = client.post(
        "/api/actions",
        json={
            "project_id": project_id,
            "session_id": session["id"],
            "description": "Stabilize CI test",
            "priority": "high",
        },
    )
    assert action_response.status_code == 201

    finish_response = client.post(f"/api/sessions/{session['id']}/finish")
    assert finish_response.status_code == 200

    handoff_response = client.post(
        "/api/handoffs",
        json={"project_id": project_id, "session_id": session["id"]},
    )
    assert handoff_response.status_code == 201
    handoff = handoff_response.json()
    assert "parser v2" in handoff["content_markdown"].lower() or "not recorded" in handoff["content_markdown"].lower()

    export_response = client.get(f"/api/handoffs/{handoff['id']}/export")
    assert export_response.status_code == 200
    assert export_response.text.strip()

    project_export = client.get(f"/api/projects/{project_id}/export")
    assert project_export.status_code == 200
    payload = json.loads(project_export.text)
    assert payload["format"] == "relay-project-export"
    assert len(payload["decisions"]) == 1

    resolve_response = client.post(
        f"/api/blockers/{blocker['id']}/resolve",
        json={"resolution_notes": "Pinned the dependency."},
    )
    assert resolve_response.status_code == 200
    assert resolve_response.json()["status"] == "resolved"
