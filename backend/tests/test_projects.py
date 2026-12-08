from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient


def test_health_and_diagnostics(client: TestClient) -> None:
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"
    diagnostics = client.get("/api/diagnostics")
    assert "projects" in diagnostics.json()["tables"]


def test_register_project_and_inspect_git(client: TestClient, repo: Path) -> None:
    response = client.post(
        "/api/projects",
        json={"name": "Alpha", "description": "First project", "repo_path": str(repo)},
    )
    assert response.status_code == 201, response.text
    data = response.json()
    assert data["name"] == "Alpha"
    assert data["repo_state"] == "ok"
    git = data["git"]
    assert git["is_repo"] is True
    assert git["branch"] in {"main", "master"}
    assert git["dirty"] is True
    assert {f["path"] for f in git["files"]} >= {"README.md", "scratch.txt"}
    assert git["counts"]["untracked"] == 1
    assert any(c["subject"] == "Initial commit" for c in git["commits"])
    assert git["diffstat"]["files_changed"] >= 1


def test_project_path_validation(client: TestClient, tmp_path: Path) -> None:
    missing = client.post(
        "/api/projects", json={"name": "Missing", "repo_path": str(tmp_path / "nope")}
    )
    assert missing.status_code == 400
    assert missing.json()["error"]["code"] == "path_not_found"

    relative = client.post("/api/projects", json={"name": "Relative", "repo_path": "some/where"})
    assert relative.status_code == 400
    assert relative.json()["error"]["code"] == "path_not_absolute"

    file_path = tmp_path / "file.txt"
    file_path.write_text("x", encoding="utf-8")
    not_dir = client.post("/api/projects", json={"name": "File", "repo_path": str(file_path)})
    assert not_dir.status_code == 400
    assert not_dir.json()["error"]["code"] == "path_not_directory"


def test_non_git_directory_is_accepted_but_reported(client: TestClient, tmp_path: Path) -> None:
    plain = tmp_path / "plain"
    plain.mkdir()
    response = client.post("/api/projects", json={"name": "Plain", "repo_path": str(plain)})
    assert response.status_code == 201
    assert response.json()["git"]["is_repo"] is False
    assert "not a Git repository" in response.json()["git"]["error"]


def test_duplicate_repo_rejected(client: TestClient, project: dict) -> None:
    duplicate = client.post(
        "/api/projects",
        json={"name": "Duplicate", "repo_path": project["repo_path"]},
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "conflict"


def test_update_archive_reopen_and_list(client: TestClient, project: dict) -> None:
    updated = client.patch(
        f"/api/projects/{project['id']}",
        json={"name": "Renamed", "description": "Updated description"},
    )
    assert updated.status_code == 200
    assert updated.json()["name"] == "Renamed"

    archived = client.post(f"/api/projects/{project['id']}/archive")
    assert archived.json()["status"] == "archived"
    assert client.get("/api/projects").json()["total"] == 0
    assert client.get("/api/projects?include_archived=true").json()["total"] == 1

    reopened = client.post(f"/api/projects/{project['id']}/reopen")
    assert reopened.json()["status"] == "active"
    assert client.get("/api/projects").json()["total"] == 1


def test_archive_events_recorded(client: TestClient, project: dict) -> None:
    client.post(f"/api/projects/{project['id']}/archive")
    client.post(f"/api/projects/{project['id']}/reopen")
    events = client.get(f"/api/timeline?project_id={project['id']}&include_git=false").json()["events"]
    types = [e["event_type"] for e in events]
    assert "project_created" in types
    assert "project_archived" in types
    assert "project_reopened" in types


def test_workspace_aggregates_context(client: TestClient, project: dict) -> None:
    client.post(
        "/api/sessions", json={"project_id": project["id"], "title": "First session"}
    )
    client.post(
        "/api/blockers",
        json={"project_id": project["id"], "title": "Flaky test", "severity": "high"},
    )
    workspace = client.get(f"/api/projects/{project['id']}/workspace")
    assert workspace.status_code == 200
    body = workspace.json()
    assert body["project"]["name"] == "Demo Project"
    assert body["git"]["is_repo"] is True
    assert len(body["sessions"]) == 1
    assert body["blockers"][0]["title"] == "Flaky test"
    assert body["latest_session"]["title"] == "First session"


def test_project_export_and_delete(client: TestClient, project: dict) -> None:
    export = client.get(f"/api/projects/{project['id']}/export")
    assert export.status_code == 200
    assert export.headers["content-disposition"].startswith("attachment;")
    payload = export.json()
    assert payload["format"] == "relay-project-export"
    assert payload["project"]["name"] == "Demo Project"

    deleted = client.delete(f"/api/projects/{project['id']}")
    assert deleted.status_code == 204
    assert client.get(f"/api/projects/{project['id']}").status_code == 404


def test_empty_git_repository(client: TestClient, tmp_path: Path) -> None:
    import subprocess

    empty = tmp_path / "empty-repo"
    empty.mkdir()
    subprocess.run(["git", "-C", str(empty), "init", "-q"], check=True)
    response = client.post("/api/projects", json={"name": "Empty", "repo_path": str(empty)})
    assert response.status_code == 201
    git = response.json()["git"]
    assert git["is_repo"] is True
    assert git["commits"] == []
    assert git["empty_repo"] is True or git["head"] is None
