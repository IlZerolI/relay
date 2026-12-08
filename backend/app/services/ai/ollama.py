"""Local Ollama provider."""

from __future__ import annotations

import httpx

from .base import AIProviderError, ProviderConfig


class OllamaProvider:
    name = "ollama"

    def __init__(self, config: ProviderConfig, timeout: float = 120.0) -> None:
        self.config = config
        self.timeout = timeout

    async def complete(self, system_prompt: str, user_prompt: str) -> str:
        base = (self.config.base_url or "").rstrip("/")
        if not base:
            raise AIProviderError("No base URL configured for Ollama.")
        payload = {
            "model": self.config.model,
            "stream": False,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "options": {"temperature": 0.2},
        }
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                response = await client.post(f"{base}/api/chat", json=payload)
        except httpx.HTTPError as exc:
            raise AIProviderError(f"Could not reach Ollama: {exc.__class__.__name__}") from exc
        if response.status_code >= 400:
            raise AIProviderError(f"Ollama returned HTTP {response.status_code}: {response.text[:300]}")
        try:
            content = response.json()["message"]["content"]
        except (ValueError, KeyError, TypeError) as exc:
            raise AIProviderError("Ollama response did not include a message.") from exc
        if not isinstance(content, str) or not content.strip():
            raise AIProviderError("Ollama returned an empty response.")
        return content.strip()
