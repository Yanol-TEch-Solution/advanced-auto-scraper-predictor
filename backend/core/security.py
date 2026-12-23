"""Password hashing, JWTs, refresh tokens and TOTP. No database access here."""

import hashlib
import secrets
import time
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

import jwt
import pyotp
from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher

from backend.core.config import settings

MIN_PASSWORD_LENGTH = 12
MAX_PASSWORD_LENGTH = 128

ACCESS_COOKIE = "access_token"
REFRESH_COOKIE = "refresh_token"
MFA_COOKIE = "mfa_token"

TokenType = Literal["access", "mfa"]

_hasher = PasswordHash((Argon2Hasher(),))  # Argon2id
# Verified when the email is unknown, so response time does not reveal which emails exist.
_DUMMY_HASH = _hasher.hash(secrets.token_urlsafe(16))


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str | None) -> bool:
    matches = _hasher.verify(password, password_hash or _DUMMY_HASH)
    return matches and password_hash is not None


def create_token(token_type: TokenType, user_id: int, session_id: str | None = None) -> str:
    minutes = settings.ACCESS_TOKEN_MINUTES if token_type == "access" else settings.MFA_CHALLENGE_MINUTES
    now = datetime.now(UTC)
    claims: dict[str, Any] = {
        "sub": str(user_id),
        "type": token_type,
        "iat": now,
        "exp": now + timedelta(minutes=minutes),
        "jti": secrets.token_hex(8),
    }
    if session_id is not None:
        claims["sid"] = session_id
    return jwt.encode(claims, settings.JWT_SECRET.get_secret_value(), algorithm=settings.JWT_ALGORITHM)


def decode_token(token: str, expected_type: TokenType) -> dict[str, Any] | None:
    """Claims of a valid token of the expected type, else None."""
    try:
        claims: dict[str, Any] = jwt.decode(
            token,
            settings.JWT_SECRET.get_secret_value(),
            algorithms=[settings.JWT_ALGORITHM],
            options={"require": ["exp", "sub", "type"]},
        )
    except jwt.InvalidTokenError:
        return None
    return claims if claims["type"] == expected_type else None


def new_refresh_token() -> str:
    return secrets.token_urlsafe(32)


def hash_refresh_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def totp_uri(secret: str, email: str) -> str:
    return pyotp.TOTP(secret).provisioning_uri(name=email, issuer_name=settings.TOTP_ISSUER)


class TotpVerifier:
    """Checks a code with one step of clock drift and accepts each code only once."""

    STEP = 30

    def __init__(self) -> None:
        self._last_step: dict[int, int] = {}

    def verify(self, user_id: int, secret: str, code: str) -> bool:
        totp = pyotp.TOTP(secret, interval=self.STEP)
        current = int(time.time()) // self.STEP
        for step in (current - 1, current, current + 1):
            if secrets.compare_digest(totp.at(step * self.STEP), code):
                if step <= self._last_step.get(user_id, -1):
                    return False
                self._last_step[user_id] = step
                return True
        return False

    def forget(self, user_id: int) -> None:
        self._last_step.pop(user_id, None)


totp_verifier = TotpVerifier()
