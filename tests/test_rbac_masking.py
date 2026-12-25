from collections.abc import Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient

SignIn = Callable[[str], dict[str, Any]]

VIEWER, ANALYST, SCIENTIST, ADMIN = "VIEWER", "ANALYST", "DATA_SCIENTIST", "ADMIN"
ROLES = (VIEWER, ANALYST, SCIENTIST, ADMIN)

# path -> roles that may read it
READ_ACCESS = {
    "/api/v1/permits": ROLES,
    "/api/v1/permits/overview": ROLES,
    "/api/v1/permits/1": ROLES,
    "/api/v1/analytics/kpis": ROLES,
    "/api/v1/catalog/names?submodule=MD": ROLES,
    "/api/v1/catalog/report?submodule=MDCN": ROLES,
    "/api/v1/permits/export": (ANALYST, SCIENTIST, ADMIN),
    "/api/v1/entities/products/300": (ANALYST, SCIENTIST, ADMIN),
    "/api/v1/admin/users": (SCIENTIST, ADMIN),
    "/api/v1/admin/audit-logs": (SCIENTIST, ADMIN),
    "/api/v1/admin/audit-report": (SCIENTIST, ADMIN),
}


@pytest.mark.parametrize("role", ROLES)
def test_read_access_matrix(client: TestClient, sign_in: SignIn, role: str) -> None:
    sign_in(role)
    statuses = {path: client.get(path).status_code for path in READ_ACCESS}
    assert statuses == {path: 200 if role in allowed else 403 for path, allowed in READ_ACCESS.items()}


@pytest.mark.parametrize("path", [*READ_ACCESS, "/api/v1/auth/me"])
def test_everything_needs_a_session(client: TestClient, path: str) -> None:
    response = client.get(path)
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "UNAUTHORIZED"


def test_only_health_and_auth_routes_are_public(client: TestClient) -> None:
    """Catches a new route that forgets its auth dependency."""
    public = set()
    for path, operations in client.get("/openapi.json").json()["paths"].items():
        for method in operations:
            url = path.replace("{kind}", "agents").replace("{entity_id}", "1")
            url = url.replace("{permit_id}", "1").replace("{user_id}", "1")
            if client.request(method, url).status_code != 401:
                public.add(path)
    assert public == {
        "/api/v1/health",
        "/api/v1/auth/login",
        "/api/v1/auth/mfa-verify",
        "/api/v1/auth/logout",
        "/api/v1/visits",  # counts visits to the sign-in page; returns nothing
    }


@pytest.mark.parametrize("role", [VIEWER, ANALYST, SCIENTIST])
def test_only_admin_changes_users(client: TestClient, sign_in: SignIn, role: str) -> None:
    user = sign_in(role)
    new = {"email": "new@example.com", "fullName": "New", "role": ADMIN, "password": "long enough password"}
    assert client.post("/api/v1/admin/users", json=new).status_code == 403
    assert client.patch(f"/api/v1/admin/users/{user['id']}", json={"role": ADMIN}).status_code == 403
    assert client.post(f"/api/v1/admin/users/{user['id']}/reset-totp").status_code == 403


def test_admin_manages_users(client: TestClient, sign_in: SignIn, make_user: Callable[..., Any], db: Any) -> None:
    admin = sign_in(ADMIN)
    new = {"email": "New.User@Example.com", "fullName": "New", "role": VIEWER, "password": "long enough password"}
    created = client.post("/api/v1/admin/users", json=new)
    assert created.status_code == 201
    setup = created.json()
    assert setup["user"]["email"] == "new.user@example.com" and setup["user"]["mfaEnabled"] is True
    assert setup["secret"] in setup["otpauthUri"] and setup["qrSvgDataUri"].startswith("data:image/svg+xml")
    assert client.post("/api/v1/admin/users", json=new).status_code == 409

    user_id = setup["user"]["id"]
    assert client.patch(f"/api/v1/admin/users/{user_id}", json={"role": ANALYST}).json()["role"] == ANALYST
    assert client.patch(f"/api/v1/admin/users/{user_id}", json={"isActive": False}).json()["isActive"] is False
    assert client.post(f"/api/v1/admin/users/{user_id}/reset-totp").json()["secret"] != setup["secret"]
    assert "secret" not in client.get("/api/v1/admin/users").text
    # An admin cannot lock themselves out.
    assert client.patch(f"/api/v1/admin/users/{admin['id']}", json={"role": VIEWER}).status_code == 409
    db.execute("DELETE FROM users WHERE id = %s", (user_id,))


SECRETS = ("agent@example.et", "+251911000001", "+251911000002", "0002431078", "sales@example.in", "+91000001")


def test_viewer_sees_masked_contact_data(client: TestClient, sign_in: SignIn) -> None:
    sign_in(VIEWER)
    response = client.get("/api/v1/permits/1")
    detail = response.json()["detailRaw"]
    assert [detail["agent"][k] for k in ("email", "phone", "phone2", "tin")] == ["***"] * 4
    assert [detail["supplier"][k] for k in ("email", "phone")] == ["***"] * 2
    assert detail["eswUserInfo"] == "***"
    assert detail["agent"]["name"] == "Micro Pharma Plc"
    assert not [secret for secret in SECRETS if secret in response.text]


@pytest.mark.parametrize("role", [ANALYST, SCIENTIST, ADMIN])
def test_other_roles_see_the_untouched_source_json(client: TestClient, sign_in: SignIn, db: Any, role: str) -> None:
    sign_in(role)
    body = client.get("/api/v1/permits/1").json()
    raw = db.execute("SELECT detail_raw, summary_raw FROM permits WHERE id = 1").fetchone()
    assert (body["detailRaw"], body["summaryRaw"]) == raw


def test_csv_export_is_limited_to_five_an_hour(client: TestClient, sign_in: SignIn) -> None:
    sign_in(ANALYST)
    assert [client.get("/api/v1/permits/export").status_code for _ in range(6)] == [200] * 5 + [429]
