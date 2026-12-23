"""Authentication, role and rate-limit dependencies shared by the routers."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Request

from backend.core.audit import client_ip
from backend.core.exceptions import forbidden, unauthorized
from backend.core.rate_limit import limiter
from backend.core.security import ACCESS_COOKIE, decode_token
from backend.repositories import auth_repo
from backend.schemas.auth import Role

ROLE_RANK: dict[Role, int] = {"VIEWER": 0, "ANALYST": 1, "DATA_SCIENTIST": 2, "ADMIN": 3}


@dataclass(frozen=True)
class CurrentUser:
    id: int
    email: str
    full_name: str
    role: Role
    mfa_enabled: bool

    def at_least(self, role: Role) -> bool:
        return ROLE_RANK[self.role] >= ROLE_RANK[role]


async def get_current_user(request: Request) -> CurrentUser:
    """The signed-in user. Role, status and session are read live, so revocation is immediate."""
    claims = decode_token(request.cookies.get(ACCESS_COOKIE, ""), "access")
    if claims is None or "sid" not in claims:
        raise unauthorized()
    row = await auth_repo.get_session_user(int(claims["sub"]), claims["sid"])
    if row is None:
        raise unauthorized()
    user = CurrentUser(**row)
    request.state.user = user  # picked up by AuditMiddleware
    return user


User = Annotated[CurrentUser, Depends(get_current_user)]


def require_role(role: Role) -> Callable[[CurrentUser], Awaitable[CurrentUser]]:
    async def check(user: User) -> CurrentUser:
        if not user.at_least(role):
            raise forbidden()
        return user

    return check


Analyst = Annotated[CurrentUser, Depends(require_role("ANALYST"))]
DataScientist = Annotated[CurrentUser, Depends(require_role("DATA_SCIENTIST"))]
Admin = Annotated[CurrentUser, Depends(require_role("ADMIN"))]


async def limit_auth(request: Request) -> None:
    limiter.check("auth", client_ip(request), limit=10, window_seconds=60)


async def limit_analytics(user: User) -> None:
    limiter.check("analytics", str(user.id), limit=120, window_seconds=60)


async def limit_export(user: Analyst) -> None:
    limiter.check("export", str(user.id), limit=5, window_seconds=3600)
