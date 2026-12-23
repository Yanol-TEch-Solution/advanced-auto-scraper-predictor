"""Sign-in, MFA, refresh rotation with reuse detection, and user administration."""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import pyotp
import segno

from backend.core.config import settings
from backend.core.exceptions import ApiError, not_found, unauthorized
from backend.core.security import (
    create_token,
    decode_token,
    hash_password,
    hash_refresh_token,
    new_refresh_token,
    totp_uri,
    totp_verifier,
    verify_password,
)
from backend.db.pool import Row, pool
from backend.repositories import auth_repo
from backend.schemas.auth import AdminUserOut, CreateUserRequest, TotpSetup, UpdateUserRequest, UserOut


@dataclass(frozen=True)
class Client:
    ip_address: str
    user_agent: str | None


@dataclass(frozen=True)
class Tokens:
    access: str
    refresh: str


@dataclass(frozen=True)
class SignIn:
    """Either a finished sign-in (tokens) or an MFA challenge."""

    user: UserOut
    tokens: Tokens | None = None
    mfa_token: str | None = None


# The same answer for an unknown email, a wrong password and an inactive account.
_BAD_CREDENTIALS = ApiError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.")
_BAD_CODE = ApiError(401, "INVALID_MFA_CODE", "That code is not valid. Enter your current 6-digit code.")
_LOCKED = ApiError(423, "ACCOUNT_LOCKED", f"Too many failed attempts. Try again in {settings.LOCKOUT_MINUTES} minutes.")


def _is_locked(user: Row) -> bool:
    return user["locked_until"] is not None and user["locked_until"] > datetime.now(UTC)


def _is_valid_code(user: Row, code: str) -> bool:
    if settings.DEV_MFA_CODE and code == settings.DEV_MFA_CODE:
        return True
    return totp_verifier.verify(user["id"], user["totp_secret"], code)


def _user_out(user: Row) -> UserOut:
    return UserOut(**{field: user[field] for field in UserOut.model_fields})


async def _open_session(conn: auth_repo.Conn, user_id: int, family_id: str, client: Client) -> Tokens:
    refresh = new_refresh_token()
    await auth_repo.insert_session(
        conn,
        user_id=user_id,
        family_id=family_id,
        token_hash=hash_refresh_token(refresh),
        expires_at=datetime.now(UTC) + timedelta(days=settings.REFRESH_TOKEN_DAYS),
        ip_address=client.ip_address,
        user_agent=client.user_agent[:400] if client.user_agent else None,
    )
    return Tokens(access=create_token("access", user_id, session_id=family_id), refresh=refresh)


async def _fail(conn: auth_repo.Conn, user_id: int) -> None:
    await auth_repo.record_failure(conn, user_id, settings.MAX_FAILED_ATTEMPTS, settings.LOCKOUT_MINUTES)


async def login(email: str, password: str, client: Client) -> SignIn:
    # Errors are raised after the transaction, so the failure counter is committed.
    async with pool.connection() as conn:
        user = await auth_repo.lock_user_by_email(conn, email)
        password_ok = verify_password(password, user["password_hash"] if user else None)
        if user is not None and _is_locked(user):
            error = _LOCKED
        elif user is None or not user["is_active"]:
            error = _BAD_CREDENTIALS
        elif not password_ok:
            await _fail(conn, user["id"])
            error = _BAD_CREDENTIALS
        else:
            if user["mfa_enabled"]:
                # The counter is cleared only after the second factor, so codes cannot be
                # guessed by signing in again between attempts.
                return SignIn(_user_out(user), mfa_token=create_token("mfa", user["id"]))
            await auth_repo.clear_failures(conn, user["id"])
            return SignIn(_user_out(user), await _open_session(conn, user["id"], str(uuid.uuid4()), client))
    raise error


async def verify_mfa(mfa_token: str, code: str, client: Client) -> SignIn:
    claims = decode_token(mfa_token, "mfa")
    if claims is None:
        raise ApiError(401, "MFA_CHALLENGE_EXPIRED", "This sign-in has expired. Enter your password again.")
    async with pool.connection() as conn:
        user = await auth_repo.lock_user(conn, int(claims["sub"]))
        if user is None or not user["is_active"] or not user["mfa_enabled"]:
            error = _BAD_CREDENTIALS
        elif _is_locked(user):
            error = _LOCKED
        elif not _is_valid_code(user, code):
            await _fail(conn, user["id"])
            error = _BAD_CODE
        else:
            await auth_repo.clear_failures(conn, user["id"])
            return SignIn(_user_out(user), await _open_session(conn, user["id"], str(uuid.uuid4()), client))
    raise error


async def refresh(refresh_token: str, client: Client) -> Tokens:
    """Swap a refresh token for a new pair. Presenting a used token revokes its whole family."""
    async with pool.connection() as conn:
        session = await auth_repo.lock_session(conn, hash_refresh_token(refresh_token))
        if session is not None and session["revoked_at"] is not None:
            await auth_repo.revoke_family(conn, session["family_id"])
        elif session is not None and not session["expired"] and session["is_active"]:
            await auth_repo.revoke_session(conn, session["id"])
            return await _open_session(conn, session["user_id"], str(session["family_id"]), client)
    raise unauthorized("Your session has ended. Sign in again.")


async def logout(refresh_token: str) -> None:
    async with pool.connection() as conn:
        session = await auth_repo.lock_session(conn, hash_refresh_token(refresh_token))
        if session is not None:
            await auth_repo.revoke_family(conn, session["family_id"])


def _totp_setup(user: Row, secret: str) -> TotpSetup:
    uri = totp_uri(secret, user["email"])
    return TotpSetup(
        user=AdminUserOut(**user),
        secret=secret,
        otpauth_uri=uri,
        qr_svg_data_uri=segno.make(uri).svg_data_uri(scale=5, border=2, light="white"),
    )


async def create_user(request: CreateUserRequest) -> TotpSetup:
    secret = pyotp.random_base32()
    user = await auth_repo.insert_user(
        request.email, request.full_name, request.role, hash_password(request.password), secret
    )
    if user is None:
        raise ApiError(409, "EMAIL_TAKEN", "A user with this email already exists.")
    return _totp_setup(user, secret)


async def update_user(actor_id: int, user_id: int, request: UpdateUserRequest) -> AdminUserOut:
    if actor_id == user_id:
        raise ApiError(409, "SELF_CHANGE", "You cannot change your own role or status.")
    user = await auth_repo.update_user(user_id, request.role, request.is_active)
    if user is None:
        raise not_found("User")
    return AdminUserOut(**user)


async def reset_totp(user_id: int) -> TotpSetup:
    secret = pyotp.random_base32()
    user = await auth_repo.replace_totp_secret(user_id, secret)
    if user is None:
        raise not_found("User")
    totp_verifier.forget(user_id)
    return _totp_setup(user, secret)
