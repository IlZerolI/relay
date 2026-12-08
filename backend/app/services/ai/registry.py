"""AI provider configuration, context assembly and prompt construction."""

from __future__ import annotations

import os
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from ...models import (
    ActionItem,
    AIProviderConfiguration,
    Blocker,
    Decision,
    Project,
    Session,
    SessionNote,
)
from ..git_service import inspect_repository
from ..secrets import decrypt_secret
from .base import AIProvider, AIProviderError, ProviderConfig
from .ollama import OllamaProvider
from .openai_compat import OpenAICompatibleProvider

SYSTEM_PROMPT = (
    "You are RELAY's development continuity assistant. You help a developer resume work "
    "on a software project. Use ONLY the facts in the supplied context. Never invent "
    "completed work, tests, benchmarks, file contents or repository state. When information "
    "is missing, say it is not recorded. Clearly separate verified Git facts from the "
    "developer's recorded notes. Be concise, technical and specific. Return Markdown only, "
    "with no preamble about being an AI."
)


def get_config(db: DbSession) -> AIProviderConfiguration | None:
    return db.scalar(select(AIProviderConfiguration).limit(1))


def config_public(db: DbSession) -> dict[str, Any]:
    config = get_config(db)
    if not config:
        return {
            "provider": "openai_compatible",
            "base_url": "",
            "model": "",
            "enabled": False,
            "has_api_key": False,
        }
    return {
        "provider": config.provider,
        "base_url": config.base_url,
        "model": config.model,
        "enabled": bool(config.enabled),
        "has_api_key": bool(config.api_key_ciphertext),
        "updated_at": config.updated_at.isoformat() if config.updated_at else None,
    }


def build_provider(db: DbSession) -> tuple[AIProvider, ProviderConfig]:
    config = get_config(db)
    if not config or not config.enabled:
        raise AIProviderError("No AI provider is enabled. RELAY works without one; configure it in Settings.")
    api_key = decrypt_secret(config.api_key_ciphertext) or os.environ.get("RELAY_AI_API_KEY")
    provider_config = ProviderConfig(
        provider=config.provider,
        base_url=config.base_url,
        model=config.model,
        api_key=api_key,
    )
    if not provider_config.model:
        raise AIProviderError("No AI model is configured.")
    if config.provider == "ollama":
        return OllamaProvider(provider_config), provider_config
    return OpenAICompatibleProvider(provider_config), provider_config


def build_context(
    db: DbSession,
    project: Project,
    session: Session | None,
    selection: dict[str, bool],
) -> dict[str, Any]:
    """Assemble only the context the developer explicitly selected.

    Source files are never read; at most file *paths* are included.
    """
    context: dict[str, Any] = {
        "project": {
            "name": project.name,
            "description": project.description,
            "status": project.status,
            "repository_path": project.repo_path,
        }
    }
    if session:
        context["session"] = {
            "title": session.title,
            "status": session.status,
            "started_at": session.started_at.isoformat() if session.started_at else None,
            "ended_at": session.ended_at.isoformat() if session.ended_at else None,
            "summary": session.summary,
            "accomplishments": session.accomplishments or []
            if selection.get("include_accomplishments", True)
            else [],
        }
        if selection.get("include_notes", True):
            notes = db.execute(
                select(SessionNote)
                .where(SessionNote.session_id == session.id)
                .order_by(SessionNote.created_at.asc())
            ).scalars()
            context["session"]["notes"] = [
                {"kind": note.kind, "content": note.content} for note in notes
            ]

    decisions = db.execute(
        select(Decision)
        .where(Decision.project_id == project.id)
        .order_by(Decision.created_at.desc())
        .limit(10)
    ).scalars()
    if selection.get("include_decisions", True):
        context["decisions"] = [
            {
                "title": d.title,
                "status": d.status,
                "problem": d.problem,
                "solution": d.solution,
                "alternatives": d.alternatives,
                "reasoning": d.reasoning,
                "consequences": d.consequences,
                "files": d.files if selection.get("include_file_paths") else [],
            }
            for d in decisions
        ]

    if selection.get("include_blockers", True):
        blockers = db.execute(select(Blocker).where(Blocker.project_id == project.id)).scalars()
        context["blockers"] = [
            {
                "title": b.title,
                "severity": b.severity,
                "status": b.status,
                "description": b.description,
                "resolution_notes": b.resolution_notes,
                "files": b.files if selection.get("include_file_paths") else [],
            }
            for b in blockers
        ]

    if selection.get("include_actions", True):
        actions = db.execute(
            select(ActionItem)
            .where(ActionItem.project_id == project.id)
            .order_by(ActionItem.created_at.desc())
            .limit(40)
        ).scalars()
        context["actions"] = [
            {
                "description": a.description,
                "priority": a.priority,
                "completed": bool(a.completed),
            }
            for a in actions
        ]

    if selection.get("include_git_metadata", True):
        snapshot = inspect_repository(project.repo_path)
        context["git"] = {
            "verified_at_generation": True,
            "is_repo": snapshot.get("is_repo"),
            "branch": snapshot.get("branch"),
            "head": snapshot.get("head"),
            "dirty": snapshot.get("dirty"),
            "counts": snapshot.get("counts"),
            "diffstat": snapshot.get("diffstat"),
            "recent_commits": [
                {"hash": c["short_hash"], "subject": c["subject"], "author": c["author"]}
                for c in snapshot.get("commits", [])[:10]
            ],
            "changed_files": [f["path"] for f in snapshot.get("files", [])[:40]]
            if selection.get("include_file_paths")
            else [],
            "error": snapshot.get("error"),
        }

    context["history"] = {
        "decisions": len(list(decisions)),
    }
    return context


CAPABILITY_INSTRUCTIONS = {
    "session_summary": (
        "Write a concise session summary for the developer: 2-4 sentences describing what was "
        "worked on, followed by 3-6 bullets of concrete progress. Only use recorded facts."
    ),
    "handoff": (
        "Produce a portable Markdown handoff for a coding agent resuming this project. Include: "
        "project overview, current development state, last session, recorded completed work, "
        "repository changes (verified Git facts), technical decisions, unresolved blockers, "
        "immediate next actions, relevant file paths, and warnings/assumptions. Label Git facts "
        "and developer-recorded facts. If something is absent, say 'not recorded'."
    ),
    "decision_extraction": (
        "Identify candidate technical decisions from the supplied context. For each, output a "
        "Markdown section with Title, Problem, Chosen solution, Alternatives, Reasoning and "
        "Consequences. Mark inferred points as 'Needs confirmation'. Do not fabricate rationale."
    ),
    "next_actions": (
        "Propose 3-6 concrete next actions for resuming this project, ordered by priority. Format "
        "as a Markdown checklist with 'high', 'medium' or 'low' in bold before each item. Base "
        "them only on recorded blockers, open actions and repository state."
    ),
    "blocker_summary": (
        "Summarize the unresolved blockers and their relationships to current work in under 200 "
        "words. For each blocker, suggest one concrete diagnostic step. Mark suggestions clearly."
    ),
    "history_summary": (
        "Summarize the project's development history from the supplied context: what the project "
        "does, major decisions, recurring problems, and where work currently stands. Use only "
        "recorded information."
    ),
}


def compose_prompt(
    capability: str,
    context: dict[str, Any],
    instruction: str = "",
) -> str:
    import json

    sections = [f"## Task\n{CAPABILITY_INSTRUCTIONS[capability]}"]
    if instruction.strip():
        sections.append(f"## Additional developer instruction\n{instruction.strip()}")
    sections.append(
        "## Context (only these facts are available)\n```json\n"
        + json.dumps(context, indent=2, ensure_ascii=False)
        + "\n```"
    )
    sections.append(
        "## Rules\n- Never claim tests, builds or benchmarks were run.\n"
        "- Do not invent file contents; you only have metadata.\n"
        "- Keep the output directly usable; no meta commentary."
    )
    return "\n\n".join(sections)


def fallback_output(capability: str, context: dict[str, Any]) -> str:
    """Deterministic output used when no AI provider is configured."""
    project = context.get("project", {})
    session = context.get("session") or {}
    accomplishments = [a for a in session.get("accomplishments", []) if a]
    blockers = [b for b in context.get("blockers", []) if b.get("status") == "open"]
    actions = [a for a in context.get("actions", []) if not a.get("completed")]
    git = context.get("git") or {}

    if capability == "session_summary":
        lines = [f"**{session.get('title', 'Session')}** — {project.get('name', 'Project')}"]
        if session.get("summary"):
            lines.append(session["summary"])
        if accomplishments:
            lines.extend(f"- {item}" for item in accomplishments)
        else:
            lines.append("- No accomplishments recorded.")
        return "\n".join(lines)

    if capability == "next_actions":
        if not actions:
            return "No next actions are recorded. Define the next step manually."
        return "\n".join(
            f"- [ ] **{a['priority']}** — {a['description']}" for a in actions[:6]
        )

    if capability == "blocker_summary":
        if not blockers:
            return "No open blockers are recorded."
        return "\n".join(f"- **{b['severity']}** — {b['title']}" for b in blockers)

    if capability == "decision_extraction":
        return (
            "No AI provider is configured, so RELAY will not infer decisions. "
            "Record decisions manually to preserve the reasoning."
        )

    if capability == "history_summary":
        lines = [f"Project **{project.get('name', '')}** — {project.get('description') or 'no description'}"]
        if git.get("is_repo"):
            lines.append(f"Branch `{git.get('branch')}`, dirty: {git.get('dirty')}.")
        lines.append(f"Open blockers: {len(blockers)}. Pending actions: {len(actions)}.")
        return "\n".join(lines)

    return (
        "No AI provider is configured. RELAY's template handoff generator produces the complete "
        "handoff without AI — use 'Generate handoff' instead."
    )
