"""OpenAI-compatible chat completion provider."""

from __future__ import annotations

import httpx

from .base import AIProviderError, ProviderConfig


class OpenAICompatibleProvider:
    name = "openai_compatible"

    def __init__(self, config: ProviderConfig, timeout: float = 60.0) -> None:
        self.config = config
        self.timeout = timeout

    async def complete(self, system_prompt: str, user_prompt: str) -> str:
        base = (self.config.base_url or "").rstrip("/")
        if not base:
            raise AIProviderError("No base URL configured for the OpenAI-compatible provider.")
        url = f"{base}/chat/completions"
        headers = {"Content-Type": "application/json"}
        if self.config.api_key:
            headers["Authorization"] = f"Bearer {self.config.api_key}"
        payload = {
            "model": self.config.model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": 0.2,
            "stream": False,
        }
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                response = await client.post(url, json=payload, headers=headers)
        except httpx.HTTPError as exc:
            raise AIProviderError(f"Could not reach the AI provider: {exc.__class__.__name__}") from exc
        if response.status_code >= 400:
            detail = response.text[:300]
            raise AIProviderError(f"Provider returned HTTP {response.status_code}: {detail}")
        try:
            data = response.json()
            content = data["choices"][0]["message"]["content"]
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise AIProviderError("Provider response did not match the chat completion format.") from exc
        if not isinstance(content, str) or not content.strip():
            raise AIProviderError("Provider returned an empty response.")
        return content.strip()
