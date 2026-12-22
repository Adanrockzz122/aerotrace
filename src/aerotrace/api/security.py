"""Login, roles, rate limits and request checks. All enforced on the server."""

import secrets
import threading
import time
from collections.abc import Callable
from datetime import timedelta
from functools import lru_cache
from typing import Annotated, Any

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import Depends, HTTPException, Request, Response
from pydantic import BaseModel
from sqlalchemy import select

from aerotrace.config import get_settings
from aerotrace.db import User, now, session

COOKIE = "aerotrace_session"
ROLES = ("inspector", "manager", "engineer")
hasher = PasswordHasher()
# Checked when the user name is unknown, so both cases take the same time.
_DUMMY = hasher.hash(secrets.token_hex(16))


class CurrentUser(BaseModel):
    username: str
    role: str


@lru_cache
def _signing_key() -> str:
    configured = get_settings().secret_key.get_secret_value()
    if configured and len(configured) < 32:
        raise RuntimeError("AEROTRACE_SECRET_KEY needs at least 32 characters")
    return configured or secrets.token_urlsafe(48)


def check_password(username: str, password: str) -> CurrentUser | None:
    with session() as db:
        user = db.scalar(select(User).where(User.username == username))
        stored = user.password_hash if user else _DUMMY
        try:
            hasher.verify(stored, password)
        except (VerificationError, InvalidHashError):
            return None
        return CurrentUser(username=user.username, role=user.role) if user else None


def start_session(response: Response, user: CurrentUser) -> None:
    settings = get_settings()
    lifetime = timedelta(hours=settings.session_hours)
    token = jwt.encode(
        {"sub": user.username, "role": user.role, "exp": now() + lifetime},
        _signing_key(),
        algorithm="HS256",
    )
    response.set_cookie(
        COOKIE,
        token,
        max_age=int(lifetime.total_seconds()),
        httponly=True,
        secure=settings.cookie_secure,
        samesite="strict",
    )


def current_user(request: Request) -> CurrentUser:
    token = request.cookies.get(COOKIE)
    if not token:
        raise HTTPException(401, "Sign in to continue.")
    try:
        claims: dict[str, Any] = jwt.decode(
            token, _signing_key(), algorithms=["HS256"], options={"require": ["exp", "sub"]}
        )
    except jwt.InvalidTokenError:
        raise HTTPException(401, "Your session has ended. Sign in again.") from None
    return CurrentUser(username=claims["sub"], role=claims["role"])


AnyUser = Annotated[CurrentUser, Depends(current_user)]


def require(*roles: str) -> Callable[[CurrentUser], CurrentUser]:
    def check(user: AnyUser) -> CurrentUser:
        if user.role not in roles:
            raise HTTPException(403, f"This needs the role {' or '.join(roles)}.")
        return user

    return check


class RateLimiter:
    """Token bucket per key, kept in memory. Enough for one process (see docs/LIMITS.md)."""

    def __init__(self, per_minute: float, burst: int) -> None:
        self.rate, self.burst = per_minute / 60, burst
        self.buckets: dict[str, tuple[float, float]] = {}
        self.lock = threading.Lock()

    def check(self, key: str) -> None:
        moment = time.monotonic()
        with self.lock:
            if len(self.buckets) > 10_000:
                self.buckets.clear()
            tokens, last = self.buckets.get(key, (float(self.burst), moment))
            tokens = min(self.burst, tokens + (moment - last) * self.rate)
            if tokens < 1:
                wait = max(1, round((1 - tokens) / self.rate))
                raise HTTPException(
                    429,
                    "Too many requests. Wait a moment and try again.",
                    {"Retry-After": str(wait)},
                )
            self.buckets[key] = (tokens - 1, moment)


def client_key(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if get_settings().behind_proxy and forwarded:
        # The proxy appends the real address last. Earlier entries can be invented by the visitor.
        return forwarded.split(",")[-1].strip()
    return request.client.host if request.client else "unknown"
