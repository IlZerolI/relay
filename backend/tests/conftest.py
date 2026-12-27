"""Shared pytest fixtures for RELAY's backend tests."""

from __future__ import annotations

import os
import subprocess
import tempfile
from pathlib import Path

import pytest

# Must be set before app.config is imported so the isolated data dir applies.
_TEST_DATA_DIR = tempfile.mkdtemp(prefix="relay-tests-")
os.environ["RELAY_DATA_DIR"] = _TEST_DATA_DIR

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app.db import get_engine, get_session_factory  # noqa: E402
from app.main import app  # noqa: E402

TABLES_IN_DELETE_ORDER = [
    "test_runs",
    "session_notes",
    "git_snapshots",
    "timeline_events",
    "handoffs",
    "actions",
    "blockers",
    "decisions",
    "sessions",
    "projects",
    "ai_provider_configs",
]


@pytest.fixture(scope="session")
def client() -> TestClient:
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(autouse=True)
def clean_database():
    yield
    session = get_session_factory()()
    try:
        for table in TABLES_IN_DELETE_ORDER:
            session.execute(text(f"DELETE FROM {table}"))
        session.commit()
    finally:
        session.close()


def git(path: Path, *args: str) -> subprocess.CompletedProcess:
    return subprocess.run(
        ["git", "-C", str(path), *args],
        capture_output=True,
        text=True,
        check=True,
        encoding="utf-8",
        errors="replace",
    )


def make_repo(path: Path, commits: int = 2, dirty: bool = True) -> Path:
    path.mkdir(parents=True, exist_ok=True)
    git(path, "init", "-q", "-b", "main")
    git(path, "config", "user.email", "relay-test@example.com")
    git(path, "config", "user.name", "Relay Test")
    (path / "README.md").write_text("# Test project\n", encoding="utf-8")
    git(path, "add", "README.md")
    git(path, "commit", "-q", "-m", "Initial commit")
    for index in range(1, commits):
        (path / f"module_{index}.py").write_text(f"# module {index}\n", encoding="utf-8")
        git(path, "add", ".")
        git(path, "commit", "-q", "-m", f"Add module {index}")
    if dirty:
        (path / "README.md").write_text("# Test project\n\nuncommitted work\n", encoding="utf-8")
        (path / "scratch.txt").write_text("new file\n", encoding="utf-8")
    return path


@pytest.fixture
def repo(tmp_path: Path) -> Path:
    return make_repo(tmp_path / "demo-repo")


@pytest.fixture
def project(client: TestClient, repo: Path) -> dict:
    response = client.post(
        "/api/projects",
        json={
            "name": "Demo Project",
            "description": "A project used by RELAY tests.",
            "repo_path": str(repo),
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def create_session(client: TestClient, project_id: str, title: str = "Work session", **extra) -> dict:
    response = client.post(
        "/api/sessions",
        json={"project_id": project_id, "title": title, **extra},
    )
    assert response.status_code == 201, response.text
    return response.json()
