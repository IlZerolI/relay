"""Optional AI provider endpoints."""

from __future__ import annotations

from datetime import datetime, timezone

import httpx
from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from ..db import get_db
from ..errors import AppError, not_found
from ..models import AIProviderConfiguration, Project
from ..schemas import AIProviderUpdate, AIRunRequest, ModelPullRequest
from ..services.ai.base import AIProviderError, PROVIDER_DEFAULTS, ProviderConfig
from ..services.ai.ollama import OllamaProvider
from ..services.ai.openai_compat import OpenAICompatibleProvider
from ..services.ai.registry import (
    SYSTEM_PROMPT,
    build_context,
    build_provider,
    compose_prompt,
    config_public,
    fallback_output,
    get_config,
)
from ..services.secrets import decrypt_secret, encrypt_secret

router = APIRouter(prefix="/api", tags=["ai"])


@router.get("/settings/ai")
def get_ai_settings(db: DbSession = Depends(get_db)) -> dict:
    return {"ai": {**config_public(db), "defaults": PROVIDER_DEFAULTS}}


@router.put("/settings/ai")
def update_ai_settings(payload: AIProviderUpdate, db: DbSession = Depends(get_db)) -> dict:
    config = get_config(db)
    if not config:
        config = AIProviderConfiguration()
        db.add(config)
    config.provider = payload.provider
    config.base_url = payload.base_url
    config.model = payload.model.strip()
    config.enabled = payload.enabled
    if payload.clear_api_key:
        config.api_key_ciphertext = None
    elif payload.api_key:
        config.api_key_ciphertext = encrypt_secret(payload.api_key.strip())
    db.commit()
    return {"ai": {**config_public(db), "defaults": PROVIDER_DEFAULTS}}


@router.post("/settings/ai/test")
async def test_ai_connection(db: DbSession = Depends(get_db)) -> dict:
    config = get_config(db)
    if not config or not config.model:
        raise AppError(400, "ai_not_configured", "Save an AI provider and model before testing.")
    api_key = decrypt_secret(config.api_key_ciphertext)
    provider_config = ProviderConfig(
        provider=config.provider, base_url=config.base_url, model=config.model, api_key=api_key
    )
    provider = (
        OllamaProvider(provider_config, timeout=20)
        if config.provider == "ollama"
        else OpenAICompatibleProvider(provider_config, timeout=20)
    )
    try:
        text = await provider.complete(
            "You are a connectivity check. Reply with the single word OK.", "Reply with OK."
        )
    except AIProviderError as exc:
        return {"ok": False, "error": str(exc), "provider": config.provider, "model": config.model}
    return {
        "ok": True,
        "provider": config.provider,
        "model": config.model,
        "preview": text[:120],
    }


@router.get("/ai/models")
async def list_local_models(db: DbSession = Depends(get_db)) -> dict:
    """List models installed in a local Ollama runtime. Never downloads anything."""
    config = get_config(db)
    base_url = (
        config.base_url if config and config.provider == "ollama" and config.base_url
        else "http://127.0.0.1:11434"
    ).rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=8) as client:
            response = await client.get(f"{base_url}/api/tags")
            response.raise_for_status()
            data = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        return {"base_url": base_url, "models": [], "available": False, "error": str(exc)}
    models = []
    for item in data.get("models", []):
        if not isinstance(item, dict) or not item.get("name"):
            continue
        models.append(
            {
                "name": item["name"],
                "size": item.get("size"),
                "modified_at": item.get("modified_at"),
                "family": (item.get("details") or {}).get("family"),
            }
        )
    return {"base_url": base_url, "models": models, "available": True, "error": None}


@router.post("/ai/models/pull")
async def pull_local_model(payload: ModelPullRequest, db: DbSession = Depends(get_db)) -> dict:
    """Ask a local Ollama runtime to pull one model. Nothing is sent to a hosted API."""
    config = get_config(db)
    base_url = (
        config.base_url if config and config.provider == "ollama" and config.base_url
        else "http://127.0.0.1:11434"
    ).rstrip("/")
    model = payload.model.strip()
    try:
        async with httpx.AsyncClient(timeout=300) as client:
            response = await client.post(
                f"{base_url}/api/pull", json={"model": model, "stream": False}
            )
            response.raise_for_status()
    except (httpx.HTTPError, ValueError) as exc:
        raise AppError(502, "model_pull_failed", f"Could not pull {model}: {exc}")
    return {"ok": True, "model": model, "message": f"Model {model} is ready."}


@router.post("/ai/preview")
def preview_ai_context(payload: AIRunRequest, db: DbSession = Depends(get_db)) -> dict:
    project = db.get(Project, payload.project_id)
    if not project:
        raise not_found("Project")
    from ..models import Session

    session = None
    if payload.session_id:
        session = db.get(Session, payload.session_id)
        if not session or session.project_id != project.id:
            raise AppError(400, "invalid_session", "Session does not belong to this project.")
    selection = payload.context.model_dump()
    context = build_context(db, project, session, selection)
    return {
        "context": context,
        "context_summary": _context_summary(selection, context),
        "prompt_characters": len(compose_prompt(payload.capability, context, payload.instruction)),
    }


@router.post("/ai/run")
async def run_ai(payload: AIRunRequest, db: DbSession = Depends(get_db)) -> dict:
    project = db.get(Project, payload.project_id)
    if not project:
        raise not_found("Project")
    from ..models import Session

    session = None
    if payload.session_id:
        session = db.get(Session, payload.session_id)
        if not session or session.project_id != project.id:
            raise AppError(400, "invalid_session", "Session does not belong to this project.")
    elif payload.capability in {"session_summary", "blocker_summary"}:
        session = db.scalar(
            select(Session)
            .where(Session.project_id == project.id)
            .order_by(Session.created_at.desc())
            .limit(1)
        )

    selection = payload.context.model_dump()
    context = build_context(db, project, session, selection)
    generated_at = datetime.now(timezone.utc).isoformat()

    config = get_config(db)
    if not config or not config.enabled:
        return {
            "content": fallback_output(payload.capability, context),
            "provider": "relay-fallback",
            "model": None,
            "fallback": True,
            "notice": "No AI provider is enabled. This is RELAY's deterministic fallback output.",
            "context_summary": _context_summary(selection, context),
            "generated_at": generated_at,
        }

    provider, provider_config = build_provider(db)
    prompt = compose_prompt(payload.capability, context, payload.instruction)
    try:
        content = await provider.complete(SYSTEM_PROMPT, prompt)
    except AIProviderError as exc:
        raise AppError(502, "ai_provider_error", str(exc))
    return {
        "content": content,
        "provider": provider_config.label,
        "model": provider_config.model,
        "fallback": False,
        "notice": (
            "AI-generated interpretation. It is based only on the context you selected. "
            "Verify statements against the repository before acting."
        ),
        "context_summary": _context_summary(selection, context),
        "generated_at": generated_at,
    }


def _context_summary(selection: dict, context: dict) -> dict:
    return {
        "includes_notes": selection.get("include_notes", False),
        "includes_git_metadata": selection.get("include_git_metadata", False),
        "includes_file_paths": selection.get("include_file_paths", False),
        "includes_source_contents": False,
        "decisions": len(context.get("decisions", [])),
        "blockers": len(context.get("blockers", [])),
        "actions": len(context.get("actions", [])),
        "commits": len((context.get("git") or {}).get("recent_commits", [])),
    }
