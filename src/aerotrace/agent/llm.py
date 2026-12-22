"""Talk to the language model. Three clients share one small interface.

OllamaClient calls the local server. RecordingClient also saves every reply. ReplayClient returns
saved replies and fails if the request changed, so a prompt edit cannot reuse stale answers.
"""

import hashlib
import json
import time
from typing import Any, Protocol

import httpx
from pydantic import BaseModel

Messages = list[dict[str, str]]


class LlmReply(BaseModel):
    text: str
    tokens_in: int
    tokens_out: int
    ms: float


class LlmUnavailable(Exception):
    """The model server is down, too slow, or has no usable answer."""


class LlmClient(Protocol):
    model: str

    def complete(
        self, messages: Messages, schema: dict[str, Any], timeout: float, seed: int = 0
    ) -> LlmReply: ...


def request_key(model: str, messages: Messages, schema: dict[str, Any], seed: int) -> str:
    content = json.dumps([model, messages, schema, seed], sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(content.encode()).hexdigest()[:24]


class OllamaClient:
    def __init__(
        self,
        url: str,
        model: str,
        temperature: float = 0.2,
        context: int = 8192,
        max_tokens: int = 900,
    ) -> None:
        self.model = model
        self.options = {"temperature": temperature, "num_ctx": context, "num_predict": max_tokens}
        self.http = httpx.Client(base_url=url)

    def complete(
        self, messages: Messages, schema: dict[str, Any], timeout: float, seed: int = 0
    ) -> LlmReply:
        started = time.perf_counter()
        try:
            response = self.http.post(
                "/api/chat",
                json={
                    "model": self.model,
                    "messages": messages,
                    "format": schema,
                    "stream": False,
                    "think": False,
                    "keep_alive": "10m",
                    "options": {**self.options, "seed": seed},
                },
                timeout=httpx.Timeout(max(timeout, 1.0), connect=3.0),
            )
            response.raise_for_status()
            body = response.json()
        except (httpx.HTTPError, ValueError) as error:
            raise LlmUnavailable(f"{type(error).__name__}: {error}") from error
        return LlmReply(
            text=body["message"]["content"],
            tokens_in=body.get("prompt_eval_count", 0),
            tokens_out=body.get("eval_count", 0),
            ms=round((time.perf_counter() - started) * 1000, 1),
        )


class RecordingClient:
    """Saves every reply. A request that was already answered is not sent again."""

    def __init__(self, inner: LlmClient, replies: dict[str, dict[str, Any]] | None = None) -> None:
        self.inner = inner
        self.model = inner.model
        self.replies = replies if replies is not None else {}
        self.waited_ms = 0.0  # time spent on requests that were really sent

    def complete(
        self, messages: Messages, schema: dict[str, Any], timeout: float, seed: int = 0
    ) -> LlmReply:
        key = request_key(self.model, messages, schema, seed)
        if key not in self.replies:
            reply = self.inner.complete(messages, schema, timeout, seed)
            self.replies[key] = reply.model_dump()
            self.waited_ms += reply.ms
        return LlmReply(**self.replies[key])


class RecordingMissing(Exception):
    """Not an outage: the request differs from every recorded one, so scores would be invalid."""


class ReplayClient:
    def __init__(self, model: str, replies: dict[str, dict[str, Any]]) -> None:
        self.model = model
        self.replies = replies

    def complete(
        self, messages: Messages, schema: dict[str, Any], timeout: float, seed: int = 0
    ) -> LlmReply:
        key = request_key(self.model, messages, schema, seed)
        if key not in self.replies:
            raise RecordingMissing(
                "No recorded reply for this request. A prompt, tool result or schema changed: "
                "run the live evaluation again and record new replies."
            )
        return LlmReply(**self.replies[key])
