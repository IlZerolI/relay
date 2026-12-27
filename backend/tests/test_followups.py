"""Tests for test results, plugin manifests, device sync and decision prompts."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from .conftest import create_session, git


def test_test_runs_are_recorded_and_listed(client: TestClient, project: dict) -> None:
    session = create_session(client, project["id"], "Run the suite")
    response = client.post(
        "/api/test-runs",
        json={
            "project_id": project["id"],
            "session_id": session["id"],
            "command": "pytest -q",
            "status": "failed",
            "summary": "2 failed, 10 passed",
            "output_excerpt": "FAILED test_example.py::test_x",
            "duration_seconds": 12.5,
        },
    )
    assert response.status_code == 201, response.text
    run = response.json()
    assert run["status"] == "failed"
    assert run["command"] == "pytest -q"

    listed = client.get("/api/test-runs", params={"session_id": session["id"]})
    assert listed.status_code == 200
    assert [item["id"] for item in listed.json()["test_runs"]] == [run["id"]]

    assert client.delete(f"/api/test-runs/{run['id']}").status_code == 204


def test_test_run_rejects_blank_command(client: TestClient, project: dict) -> None:
    response = client.post(
        "/api/test-runs",
        json={"project_id": project["id"], "command": "  "},
    )
    assert response.status_code == 422


def test_plugin_manifest_discovery(client: TestClient, tmp_path: Path) -> None:
    from app.config import get_settings

    directory = get_settings().data_dir / "plugins"
    directory.mkdir(parents=True, exist_ok=True)
    (directory / "jira.json").write_text(
        '{"name": "jira", "version": "1.0.0", "description": "Ticket links", "commands": ["open"]}',
        encoding="utf-8",
    )
    (directory / "broken.json").write_text("{not json", encoding="utf-8")

    response = client.get("/api/plugins")
    assert response.status_code == 200
    payload = response.json()
    assert [plugin["name"] for plugin in payload["plugins"]] == ["jira"]
    assert payload["plugins"][0]["commands"] == ["open"]
    assert payload["errors"]


def test_device_sync_export_and_import(client: TestClient, project: dict) -> None:
    create_session(client, project["id"], "Exported session")
    export = client.get("/api/sync/export")
    assert export.status_code == 200
    bundle = export.json()
    assert bundle["format"] == "relay-device-sync"
    assert bundle["projects"][0]["name"] == "Demo Project"
    assert bundle["projects"][0]["sessions"][0]["title"] == "Exported session"

    bundle["projects"][0]["repo_path"] = str(Path(bundle["projects"][0]["repo_path"]).parent / "other-repo")
    imported = client.post("/api/sync/import", json=bundle)
    assert imported.status_code == 200, imported.text
    assert imported.json()["imported"]["projects"] == 1
    assert imported.json()["imported"]["sessions"] == 1


def test_decision_prompts_from_commits(client: TestClient, repo: Path) -> None:
    git(repo, "add", ".")
    git(repo, "commit", "-q", "-m", "Decided to migrate storage to SQLite")
    response = client.post(
        "/api/projects",
        json={"name": "Prompt Project", "description": "", "repo_path": str(repo)},
    )
    assert response.status_code == 201, response.text
    workspace = client.get(f"/api/projects/{response.json()['id']}/workspace")
    assert workspace.status_code == 200
    prompts = workspace.json()["decision_prompts"]
    assert prompts
    assert "SQLite" in prompts[0]["subject"]
