"""Input validation schemas for all RELAY workflows."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

Severity = Literal["low", "medium", "high", "critical"]
BlockerStatus = Literal["open", "resolved"]
Priority = Literal["low", "medium", "high"]
DecisionStatus = Literal["proposed", "accepted", "superseded"]
SessionStatus = Literal["planned", "active", "paused", "completed"]


def _clean_list(values: list[str], limit: int = 500) -> list[str]:
    cleaned: list[str] = []
    for value in values:
        item = str(value).strip()
        if item and item not in cleaned:
            cleaned.append(item[:1024])
        if len(cleaned) >= limit:
            break
    return cleaned


class ProjectCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    description: str = Field(default="", max_length=5000)
    repo_path: str = Field(min_length=1, max_length=1024)

    @field_validator("name", "repo_path")
    @classmethod
    def strip_required(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("must not be blank")
        return value


class ProjectUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    description: str | None = Field(default=None, max_length=5000)
    repo_path: str | None = Field(default=None, min_length=1, max_length=1024)

    @field_validator("name", "repo_path")
    @classmethod
    def strip_optional(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not value:
            raise ValueError("must not be blank")
        return value


class SessionCreate(BaseModel):
    project_id: str = Field(min_length=1, max_length=32)
    title: str = Field(min_length=1, max_length=200)
    summary: str = Field(default="", max_length=20000)
    accomplishments: list[str] = Field(default_factory=list, max_length=100)
    files_involved: list[str] = Field(default_factory=list, max_length=200)
    status: SessionStatus = "active"

    @field_validator("accomplishments", "files_involved")
    @classmethod
    def clean_lists(cls, value: list[str]) -> list[str]:
        return _clean_list(value)


class SessionUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    summary: str | None = Field(default=None, max_length=20000)
    accomplishments: list[str] | None = Field(default=None, max_length=100)
    files_involved: list[str] | None = Field(default=None, max_length=200)

    @field_validator("accomplishments", "files_involved")
    @classmethod
    def clean_lists(cls, value: list[str] | None) -> list[str] | None:
        return None if value is None else _clean_list(value)


class NoteCreate(BaseModel):
    content: str = Field(min_length=1, max_length=10000)
    kind: Literal["note", "finding", "warning"] = "note"


class NoteUpdate(BaseModel):
    content: str = Field(min_length=1, max_length=10000)


class DecisionCreate(BaseModel):
    project_id: str = Field(min_length=1, max_length=32)
    session_id: str | None = Field(default=None, max_length=32)
    title: str = Field(min_length=1, max_length=240)
    problem: str = Field(default="", max_length=20000)
    solution: str = Field(default="", max_length=20000)
    alternatives: str = Field(default="", max_length=20000)
    reasoning: str = Field(default="", max_length=20000)
    consequences: str = Field(default="", max_length=20000)
    status: DecisionStatus = "accepted"
    files: list[str] = Field(default_factory=list, max_length=200)

    @field_validator("files")
    @classmethod
    def clean_files(cls, value: list[str]) -> list[str]:
        return _clean_list(value)


class DecisionUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=240)
    problem: str | None = Field(default=None, max_length=20000)
    solution: str | None = Field(default=None, max_length=20000)
    alternatives: str | None = Field(default=None, max_length=20000)
    reasoning: str | None = Field(default=None, max_length=20000)
    consequences: str | None = Field(default=None, max_length=20000)
    status: DecisionStatus | None = None
    files: list[str] | None = Field(default=None, max_length=200)
    session_id: str | None = Field(default=None, max_length=32)

    @field_validator("files")
    @classmethod
    def clean_files(cls, value: list[str] | None) -> list[str] | None:
        return None if value is None else _clean_list(value)


class BlockerCreate(BaseModel):
    project_id: str = Field(min_length=1, max_length=32)
    session_id: str | None = Field(default=None, max_length=32)
    title: str = Field(min_length=1, max_length=240)
    description: str = Field(default="", max_length=20000)
    severity: Severity = "medium"
    status: BlockerStatus = "open"
    files: list[str] = Field(default_factory=list, max_length=200)
    resolution_notes: str = Field(default="", max_length=20000)
    ticket_url: str = Field(default="", max_length=1024)

    @field_validator("files")
    @classmethod
    def clean_files(cls, value: list[str]) -> list[str]:
        return _clean_list(value)


class BlockerUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=240)
    description: str | None = Field(default=None, max_length=20000)
    severity: Severity | None = None
    status: BlockerStatus | None = None
    files: list[str] | None = Field(default=None, max_length=200)
    resolution_notes: str | None = Field(default=None, max_length=20000)
    ticket_url: str | None = Field(default=None, max_length=1024)
    session_id: str | None = Field(default=None, max_length=32)

    @field_validator("files")
    @classmethod
    def clean_files(cls, value: list[str] | None) -> list[str] | None:
        return None if value is None else _clean_list(value)


class ResolveBlocker(BaseModel):
    resolution_notes: str = Field(default="", max_length=20000)


class ActionCreate(BaseModel):
    project_id: str = Field(min_length=1, max_length=32)
    session_id: str | None = Field(default=None, max_length=32)
    blocker_id: str | None = Field(default=None, max_length=32)
    description: str = Field(min_length=1, max_length=2000)
    priority: Priority = "medium"
    ticket_url: str = Field(default="", max_length=1024)


class ActionUpdate(BaseModel):
    description: str | None = Field(default=None, min_length=1, max_length=2000)
    priority: Priority | None = None
    completed: bool | None = None
    blocker_id: str | None = Field(default=None, max_length=32)
    session_id: str | None = Field(default=None, max_length=32)
    ticket_url: str | None = Field(default=None, max_length=1024)


class HandoffCreate(BaseModel):
    project_id: str = Field(min_length=1, max_length=32)
    session_id: str | None = Field(default=None, max_length=32)
    title: str | None = Field(default=None, max_length=240)
    include_commits: bool = True
    commit_limit: int = Field(default=8, ge=0, le=50)
    include_git_status: bool = True
    include_decisions: bool = True
    include_blockers: bool = True
    include_actions: bool = True
    include_handoffs_history: bool = False


class HandoffImport(BaseModel):
    project_id: str = Field(min_length=1, max_length=32)
    session_id: str | None = Field(default=None, max_length=32)
    title: str = Field(min_length=1, max_length=240)
    content_markdown: str = Field(min_length=1, max_length=200000)
    generated_by: Literal["ai", "external", "template"] = "ai"


class HandoffUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=240)
    content_markdown: str | None = Field(default=None, min_length=1, max_length=200000)


class AIProviderUpdate(BaseModel):
    provider: Literal["openai_compatible", "ollama"] = "openai_compatible"
    base_url: str = Field(default="", max_length=512)
    model: str = Field(default="", max_length=160)
    api_key: str | None = Field(default=None, max_length=512)
    clear_api_key: bool = False
    enabled: bool = False

    @field_validator("base_url")
    @classmethod
    def valid_base_url(cls, value: str) -> str:
        value = value.strip()
        if value and not value.startswith(("http://", "https://")):
            raise ValueError("base_url must start with http:// or https://")
        return value.rstrip("/")


class AIContextSelection(BaseModel):
    include_notes: bool = True
    include_accomplishments: bool = True
    include_decisions: bool = True
    include_blockers: bool = True
    include_actions: bool = True
    include_git_metadata: bool = True
    include_file_paths: bool = False


class AIRunRequest(BaseModel):
    capability: Literal[
        "session_summary",
        "handoff",
        "decision_extraction",
        "next_actions",
        "blocker_summary",
        "history_summary",
    ]
    project_id: str = Field(min_length=1, max_length=32)
    session_id: str | None = Field(default=None, max_length=32)
    context: AIContextSelection = Field(default_factory=AIContextSelection)
    instruction: str = Field(default="", max_length=2000)


class TestRunCreate(BaseModel):
    project_id: str = Field(min_length=1, max_length=32)
    session_id: str | None = Field(default=None, max_length=32)
    command: str = Field(min_length=1, max_length=500)
    status: Literal["passed", "failed", "skipped"] = "passed"
    summary: str = Field(default="", max_length=2000)
    output_excerpt: str = Field(default="", max_length=10000)
    duration_seconds: float | None = Field(default=None, ge=0, le=86400)

    @field_validator("command")
    @classmethod
    def strip_command(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("must not be blank")
        return value


class ModelPullRequest(BaseModel):
    model: str = Field(min_length=1, max_length=160)


class SearchParams(BaseModel):
    q: str = Field(min_length=1, max_length=200)
    limit: int = Field(default=40, ge=1, le=200)


class ExportPayload(BaseModel):
    """Marker schema documenting the handoff export contract."""

    content: str
    filename: str
    generated_at: datetime
