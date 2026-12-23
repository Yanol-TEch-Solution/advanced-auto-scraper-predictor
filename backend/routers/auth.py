from fastapi import APIRouter, Depends, Request, Response

from backend.core.audit import client_ip
from backend.core.config import settings
from backend.core.exceptions import unauthorized
from backend.core.security import ACCESS_COOKIE, MFA_COOKIE, REFRESH_COOKIE
from backend.deps import User, limit_auth
from backend.schemas.auth import LoginRequest, LoginResult, MfaVerifyRequest, UserOut
from backend.services import auth_service
from backend.services.auth_service import Client, SignIn, Tokens

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


def _client(request: Request) -> Client:
    return Client(client_ip(request), request.headers.get("user-agent"))


def _set_cookie(response: Response, name: str, value: str, max_age: int) -> None:
    response.set_cookie(
        name, value, max_age=max_age, path="/", httponly=True, samesite="lax", secure=settings.COOKIE_SECURE
    )


def _clear_cookies(response: Response, *names: str) -> None:
    for name in names:
        response.delete_cookie(name, path="/", httponly=True, samesite="lax", secure=settings.COOKIE_SECURE)


def _set_tokens(response: Response, tokens: Tokens) -> None:
    _set_cookie(response, ACCESS_COOKIE, tokens.access, settings.ACCESS_TOKEN_MINUTES * 60)
    _set_cookie(response, REFRESH_COOKIE, tokens.refresh, settings.REFRESH_TOKEN_DAYS * 86400)


def _finish(response: Response, result: SignIn) -> LoginResult:
    if result.tokens is None:
        assert result.mfa_token is not None
        _set_cookie(response, MFA_COOKIE, result.mfa_token, settings.MFA_CHALLENGE_MINUTES * 60)
        return LoginResult(mfa_required=True)
    _set_tokens(response, result.tokens)
    _clear_cookies(response, MFA_COOKIE)
    return LoginResult(mfa_required=False, user=result.user)


@router.post("/login", dependencies=[Depends(limit_auth)])
async def login(body: LoginRequest, request: Request, response: Response) -> LoginResult:
    request.state.audit = {"email": body.email}
    return _finish(response, await auth_service.login(body.email, body.password, _client(request)))


@router.post("/mfa-verify", dependencies=[Depends(limit_auth)])
async def mfa_verify(body: MfaVerifyRequest, request: Request, response: Response) -> LoginResult:
    result = await auth_service.verify_mfa(request.cookies.get(MFA_COOKIE, ""), body.code, _client(request))
    request.state.audit = {"email": result.user.email}
    return _finish(response, result)


@router.post("/refresh", dependencies=[Depends(limit_auth)], status_code=204)
async def refresh(request: Request, response: Response) -> None:
    token = request.cookies.get(REFRESH_COOKIE)
    if not token:
        raise unauthorized()
    _set_tokens(response, await auth_service.refresh(token, _client(request)))


@router.post("/logout", status_code=204)
async def logout(request: Request, response: Response) -> None:
    if token := request.cookies.get(REFRESH_COOKIE):
        await auth_service.logout(token)
    _clear_cookies(response, ACCESS_COOKIE, REFRESH_COOKIE, MFA_COOKIE)


@router.get("/me")
async def me(user: User) -> UserOut:
    """Not rate limited like the other auth routes: every page load reads it."""
    return UserOut(id=user.id, email=user.email, full_name=user.full_name, role=user.role, mfa_enabled=user.mfa_enabled)
