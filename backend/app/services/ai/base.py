"""Provider-agnostic AI interface definitions."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol


class AIProviderError(RuntimeError):
    """Raised when a provider is unreachable or returns an unusable response."""


@dataclass
class ProviderConfig:
    provider: str
    base_url: str
    model: str
    api_key: str | None = None

    @property
    def label(self) -> str:
        return "Ollama" if self.provider == "ollama" else "OpenAI-compatible"


class AIProvider(Protocol):
    name: str

    async def complete(self, system_prompt: str, user_prompt: str) -> str:
        """Return the model's text response."""
        ...


PROVIDER_DEFAULTS = {
    "openai_compatible": {
        "base_url": "https://api.openai.com/v1",
        "model": "gpt-4o-mini",
        "key_required": True,
        "hint": "Any OpenAI-compatible endpoint (OpenAI, OpenRouter, LM Studio, vLLM, llama.cpp server).",
    },
    "ollama": {
        "base_url": "http://127.0.0.1:11434",
        "model": "llama3.1",
        "key_required": False,
        "hint": "Local Ollama server. No API key is required.",
    },
}
