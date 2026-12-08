from __future__ import annotations

from fastapi.testclient import TestClient

from app.db import get_session_factory
from app.models import AIProviderConfiguration


def test_ai_settings_never_return_key(client: TestClient) -> None:
    response = client.put(
        "/api/settings/ai",
        json={
            "provider": "openai_compatible",
            "base_url": "https://api.example.test/v1",
            "model": "test-model",
            "api_key": "sk-super-secret-value",
            "enabled": True,
        },
    )
    assert response.status_code == 200, response.text
    body = response.json()["ai"]
    assert body["has_api_key"] is True
    assert "sk-super-secret-value" not in response.text

    session = get_session_factory()()
    try:
        config = session.query(AIProviderConfiguration).first()
        assert config is not None
        assert config.api_key_ciphertext
        assert "sk-super-secret-value" not in config.api_key_ciphertext
    finally:
        session.close()

    fetched = client.get("/api/settings/ai")
    assert "sk-super-secret-value" not in fetched.text

    cleared = client.put(
        "/api/settings/ai",
        json={
            "provider": "openai_compatible",
            "base_url": "https://api.example.test/v1",
            "model": "test-model",
            "clear_api_key": True,
            "enabled": False,
        },
    )
    assert cleared.json()["ai"]["has_api_key"] is False


def test_fallback_without_provider(client: TestClient, project: dict) -> None:
    client.post(
        "/api/actions",
        json={"project_id": project["id"], "description": "Ship the parser", "priority": "high"},
    )
    response = client.post(
        "/api/ai/run",
        json={"capability": "next_actions", "project_id": project["id"]},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["fallback"] is True
    assert body["provider"] == "relay-fallback"
    assert "Ship the parser" in body["content"]
    assert body["context_summary"]["includes_source_contents"] is False


def test_ai_endpoint_requires_valid_project(client: TestClient, project: dict) -> None:
    response = client.post(
        "/api/ai/run",
        json={"capability": "history_summary", "project_id": "doesnotexist"},
    )
    assert response.status_code == 404


def test_provider_test_connection_reports_failure_gracefully(client: TestClient) -> None:
    client.put(
        "/api/settings/ai",
        json={
            "provider": "ollama",
            "base_url": "http://127.0.0.1:9",
            "model": "llama3",
            "enabled": True,
        },
    )
    response = client.post("/api/settings/ai/test")
    assert response.status_code == 200
    assert response.json()["ok"] is False
    assert "Could not reach" in response.json()["error"]


def test_foreign_origin_rejected(client: TestClient) -> None:
    response = client.get("/api/health", headers={"Origin": "https://evil.example.com"})
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "forbidden_origin"


def test_settings_info(client: TestClient) -> None:
    info = client.get("/api/settings").json()
    assert info["app"]["name"] == "RELAY"
    assert info["app"]["bind"].startswith("127.0.0.1")
    assert "data_dir" in info["app"]
    assert "defaults" in info["ai"]
