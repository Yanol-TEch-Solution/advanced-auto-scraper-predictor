from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
import psycopg
import pyotp
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from backend.core.config import BackendSettings, settings
from backend.core.exceptions import ApiError
from backend.core.rate_limit import SlidingWindowLimiter
from tests.conftest import PASSWORD

User = dict[str, Any]
MakeUser = Callable[..., User]


def login(client: TestClient, user: User, password: str = PASSWORD) -> Any:
    return client.post("/api/v1/auth/login", json={"email": user["email"], "password": password})


def error_code(response: Any) -> str:
    return response.json()["error"]["code"]


def test_login_sets_httponly_cookies_and_hides_tokens(client: TestClient, make_user: MakeUser) -> None:
    response = login(client, make_user())
    assert response.status_code == 200
    assert "token" not in response.text.lower()
    cookies = {c.split("=", 1)[0]: c.lower() for c in response.headers.get_list("set-cookie")}
    for name in ("access_token", "refresh_token"):
        assert "httponly" in cookies[name] and "samesite=lax" in cookies[name] and "path=/" in cookies[name]
    assert client.get("/api/v1/auth/me").json()["role"] == "VIEWER"


def test_password_is_argon2id_and_refresh_token_is_stored_hashed(
    client: TestClient, make_user: MakeUser, db: psycopg.Connection
) -> None:
    user = make_user()
    login(client, user)
    stored = db.execute("SELECT password_hash FROM users WHERE id = %s", (user["id"],)).fetchone()
    assert stored is not None and stored[0].startswith("$argon2id$")
    session = db.execute("SELECT token_hash FROM refresh_sessions WHERE user_id = %s", (user["id"],)).fetchone()
    assert session is not None and len(session[0]) == 64 and session[0] != client.cookies["refresh_token"]


def test_unknown_email_and_wrong_password_look_the_same(client: TestClient, make_user: MakeUser) -> None:
    wrong = login(client, make_user(), "wrong password")
    unknown = login(client, {"email": "nobody@example.com"})
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()


def test_mfa_is_required_before_a_session_exists(client: TestClient, make_user: MakeUser) -> None:
    user = make_user("ADMIN", mfa=True)
    response = login(client, user)
    assert response.json() == {"mfaRequired": True, "user": None}
    assert "access_token" not in client.cookies
    # The challenge token must not work as an access token.
    client.cookies.set("access_token", client.cookies["mfa_token"])
    assert client.get("/api/v1/auth/me").status_code == 401
    client.cookies.delete("access_token")

    code = pyotp.TOTP(user["secret"]).now()
    assert client.post("/api/v1/auth/mfa-verify", json={"code": code}).status_code == 200
    assert client.get("/api/v1/auth/me").json()["email"] == user["email"]


def test_totp_code_works_only_once(client: TestClient, make_user: MakeUser) -> None:
    user = make_user("ADMIN", mfa=True)
    code = pyotp.TOTP(user["secret"]).now()
    login(client, user)
    assert client.post("/api/v1/auth/mfa-verify", json={"code": code}).status_code == 200
    login(client, user)
    replay = client.post("/api/v1/auth/mfa-verify", json={"code": code})
    assert replay.status_code == 401 and error_code(replay) == "INVALID_MFA_CODE"


def test_fixed_code_works_only_when_configured(
    client: TestClient, make_user: MakeUser, monkeypatch: pytest.MonkeyPatch
) -> None:
    user = make_user("VIEWER", mfa=True)

    def sign_in_with(code: str) -> int:
        login(client, user)
        return client.post("/api/v1/auth/mfa-verify", json={"code": code}).status_code

    assert sign_in_with("123456") == 401
    monkeypatch.setattr(settings, "DEV_MFA_CODE", "123456")
    assert [sign_in_with("123456"), sign_in_with("123456"), sign_in_with("654321")] == [200, 200, 401]


def test_fixed_code_is_refused_on_a_deployed_site() -> None:
    with pytest.raises(ValidationError, match="DEV_MFA_CODE must be empty"):
        BackendSettings(DEV_MFA_CODE="123456", COOKIE_SECURE=True)  # type: ignore[call-arg]


def test_mfa_without_a_challenge_is_rejected(client: TestClient) -> None:
    response = client.post("/api/v1/auth/mfa-verify", json={"code": "123456"})
    assert response.status_code == 401 and error_code(response) == "MFA_CHALLENGE_EXPIRED"


def test_five_bad_passwords_lock_the_account(client: TestClient, make_user: MakeUser, db: psycopg.Connection) -> None:
    user = make_user()
    for _ in range(5):
        assert login(client, user, "wrong password").status_code == 401
    locked = login(client, user)
    assert locked.status_code == 423 and error_code(locked) == "ACCOUNT_LOCKED"
    minutes = db.execute(
        "SELECT EXTRACT(EPOCH FROM locked_until - NOW()) / 60 FROM users WHERE id = %s", (user["id"],)
    ).fetchone()
    assert minutes is not None and 14 < minutes[0] <= 15


def test_bad_codes_lock_the_account_even_with_new_logins_in_between(client: TestClient, make_user: MakeUser) -> None:
    from backend.core.rate_limit import limiter

    user = make_user("ADMIN", mfa=True)
    now = datetime.now(UTC)
    valid = {pyotp.TOTP(user["secret"]).at(now + timedelta(seconds=30 * offset)) for offset in range(-2, 8)}
    bad = next(c for c in (f"{n:06d}" for n in range(100)) if c not in valid)
    for _ in range(5):
        limiter.reset()
        assert login(client, user).status_code == 200
        assert client.post("/api/v1/auth/mfa-verify", json={"code": bad}).status_code == 401
    assert login(client, user).status_code == 423


def test_refresh_rotates_and_reuse_revokes_the_family(
    client: TestClient, make_user: MakeUser, db: psycopg.Connection
) -> None:
    user = make_user()
    login(client, user)
    first = client.cookies["refresh_token"]
    assert client.post("/api/v1/auth/refresh").status_code == 204
    second = client.cookies["refresh_token"]
    assert second != first
    assert client.get("/api/v1/auth/me").status_code == 200

    client.cookies.clear()
    stolen = client.post("/api/v1/auth/refresh", headers={"cookie": f"refresh_token={first}"})
    assert stolen.status_code == 401
    # The legitimate token of the same family is dead too.
    assert client.post("/api/v1/auth/refresh", headers={"cookie": f"refresh_token={second}"}).status_code == 401
    active = db.execute(
        "SELECT COUNT(*) FROM refresh_sessions WHERE user_id = %s AND revoked_at IS NULL", (user["id"],)
    ).fetchone()
    assert active == (0,)


def test_logout_ends_the_access_token_immediately(client: TestClient, sign_in: Callable[[str], User]) -> None:
    sign_in("VIEWER")
    access = client.cookies["access_token"]
    assert client.post("/api/v1/auth/logout").status_code == 204
    assert "access_token" not in client.cookies
    assert client.get("/api/v1/auth/me", headers={"cookie": f"access_token={access}"}).status_code == 401


def test_deactivated_user_loses_access(
    client: TestClient, sign_in: Callable[[str], User], db: psycopg.Connection
) -> None:
    user = sign_in("VIEWER")
    db.execute("UPDATE users SET is_active = FALSE WHERE id = %s", (user["id"],))
    assert client.get("/api/v1/auth/me").status_code == 401


@pytest.mark.parametrize("algorithm", ["none", "HS256"])
def test_forged_tokens_are_rejected(client: TestClient, algorithm: str) -> None:
    key = None if algorithm == "none" else "another-secret-that-is-long-enough-000000"
    token = jwt.encode({"sub": "1", "type": "access", "exp": 9999999999, "sid": "x"}, key, algorithm=algorithm)
    assert client.get("/api/v1/auth/me", headers={"cookie": f"access_token={token}"}).status_code == 401


def test_auth_routes_allow_ten_requests_a_minute(client: TestClient) -> None:
    statuses = [client.post("/api/v1/auth/login", json={}).status_code for _ in range(11)]
    assert statuses == [422] * 10 + [429]


def test_limiter_window_slides() -> None:
    now = [0.0]
    limiter = SlidingWindowLimiter(clock=lambda: now[0])
    limiter.check("b", "k", 2, 60)
    now[0] = 30
    limiter.check("b", "k", 2, 60)
    with pytest.raises(ApiError) as blocked:
        limiter.check("b", "k", 2, 60)
    assert blocked.value.headers == {"Retry-After": "30"}
    limiter.check("b", "other", 2, 60)
    now[0] = 60
    limiter.check("b", "k", 2, 60)


def test_validation_errors_never_echo_the_password(client: TestClient) -> None:
    response = client.post("/api/v1/auth/login", json={"email": "not-an-email", "password": "hunter2-secret"})
    assert response.status_code == 422 and "hunter2" not in response.text


def test_auth_and_data_requests_are_audited(client: TestClient, make_user: MakeUser, db: psycopg.Connection) -> None:
    from backend.core.audit import flush_audit

    user = make_user("ANALYST")
    login(client, user, "wrong password")
    login(client, user)
    client.get("/api/v1/permits", params={"q": "micro"})
    client.get("/api/v1/admin/users")
    assert client.portal is not None
    client.portal.call(flush_audit)
    rows = db.execute(
        """SELECT action_name, status_code, user_role, query_summary FROM audit_logs
           WHERE user_email = %s ORDER BY id""",
        (user["email"],),
    ).fetchall()
    assert sorted(rows, key=str) == sorted(
        [
            ("login", 401, None, {}),
            ("login", 200, None, {}),
            ("list_permits", 200, "ANALYST", {"q": "micro"}),
            ("admin_list_users", 403, "ANALYST", {}),
        ],
        key=str,
    )


def test_page_visits_are_reported_with_the_real_address(
    client: TestClient, make_user: MakeUser, monkeypatch: pytest.MonkeyPatch
) -> None:
    from backend.core.audit import flush_audit

    monkeypatch.setattr(settings, "TRUSTED_PROXIES", ["testclient"])
    user = make_user("ADMIN")
    headers = {"user-agent": "Test Browser", "x-forwarded-for": "1.2.3.4, ::ffff:10.0.0.7"}
    assert client.post("/api/v1/visits", json={"path": "/login"}, headers=headers).status_code == 204
    login(client, user)
    visit = {"path": "/globe", "query": {"country": "IN", "to": ""}}
    for _ in range(2):
        client.post("/api/v1/visits", json=visit, headers=headers)
    assert client.post("/api/v1/visits", json={"path": "https://elsewhere.example"}).status_code == 422
    assert client.portal is not None
    client.portal.call(flush_audit)

    rows = client.get("/api/v1/admin/audit-logs", params={"kind": "visits", "q": "/globe", "days": 1}).json()["rows"]
    assert len(rows) == 2
    row = rows[0]
    assert (row["userEmail"], row["userRole"], row["userAgent"]) == (user["email"], "ADMIN", "Test Browser")
    assert (row["method"], row["path"], row["querySummary"]) == ("VISIT", "/globe", {"country": "IN"})
    assert row["ipAddress"] == "10.0.0.7"  # the first address is only what the visitor claimed

    report = client.get("/api/v1/admin/audit-report", params={"days": 1}).json()
    person = next(p for p in report["peopleRows"] if p["email"] == user["email"])
    assert (person["visits"], person["topPage"]) == (2, "/globe") and "10.0.0.7" in person["ipAddresses"]
    assert next(p for p in report["peopleRows"] if p["email"] is None)["visits"] >= 1
    assert next(p for p in report["pageRows"] if p["path"] == "/globe")["visits"] == 2


def test_a_forged_address_is_not_recorded(monkeypatch: pytest.MonkeyPatch) -> None:
    from starlette.requests import Request

    from backend.core.audit import client_ip

    def seen(peer: str, forwarded: str) -> str:
        scope = {"type": "http", "client": (peer, 1), "headers": [(b"x-forwarded-for", forwarded.encode())]}
        return client_ip(Request(scope))

    monkeypatch.setattr(settings, "TRUSTED_PROXIES", ["127.0.0.1"])
    assert seen("203.0.113.9", "1.2.3.4") == "203.0.113.9"
    assert seen("127.0.0.1", "not an address") == "127.0.0.1"
    assert seen("127.0.0.1", "192.168.1.5") == "192.168.1.5"


def test_audit_log_is_append_only(client: TestClient, db: psycopg.Connection) -> None:
    db.execute(
        "INSERT INTO audit_logs (method, path, action_name, status_code, latency_ms) VALUES ('GET', '/', 'x', 200, 1)"
    )
    for statement in ("UPDATE audit_logs SET path = 'y'", "DELETE FROM audit_logs"):
        with pytest.raises(psycopg.errors.RaiseException):
            db.execute(statement)  # type: ignore[arg-type]
