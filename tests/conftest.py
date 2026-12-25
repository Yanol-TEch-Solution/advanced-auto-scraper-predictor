"""Shared fixtures. Database tests run in a throwaway `<database>_test`, never in the real one."""

import os
import uuid
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import psycopg
import pyotp
import pytest
from fastapi.testclient import TestClient
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict, make_conninfo
from psycopg.types.json import Jsonb

from config.settings import settings as scraper_settings

_REAL = conninfo_to_dict(scraper_settings.DATABASE_URL)
# One database per pytest process, so test files can run side by side.
TEST_DB = f"{_REAL['dbname']}_{os.getpid()}_test"
TEST_URL = make_conninfo(scraper_settings.DATABASE_URL, dbname=TEST_DB)

# Must be set before anything imports backend.core.config.
os.environ["DATABASE_URL"] = TEST_URL
os.environ["JWT_SECRET"] = "test-only-secret-that-is-long-enough-000"
os.environ["COOKIE_SECURE"] = "false"
os.environ["DEV_MFA_CODE"] = ""

MIGRATIONS = sorted((Path(__file__).parent.parent / "migrations").glob("*.sql"))
PASSWORD = "correct horse battery"


def make_permit(permit_id: int, items: list[dict[str, Any]], **overrides: Any) -> tuple[Any, ...]:
    """A raw `permits` row in the shape of the EFDA API."""
    v: dict[str, Any] = {
        "agent": (10, "Micro Pharma Plc"),
        "supplier": (20, "KRUX PHARMA PVT LIMITED", "IN", "India"),
        "currency": "USD",
        "amount": sum(i["amount"] for i in items),
        "freight": 0.0,
        "requested": "2025-03-10T06:00:00Z",
        "decided": "2025-03-10T18:00:00Z",
        "port": ("AAB", "Bole International Airport", "Bole"),
        "submodule": ("MDCN", "Medicines"),
        **overrides,
    }
    agent_id, agent_name = v["agent"]
    supplier_id, supplier_name, country_code, country_name = v["supplier"]
    number = f"{permit_id}/IP/2025"
    detail = {
        "id": permit_id,
        "amount": v["amount"],
        "freightCost": v["freight"],
        "importPermitNumber": number,
        "performaInvoiceNumber": f"PI-{permit_id}",
        "expiryDate": "2026-03-10T00:00:00Z",
        "eswUserInfo": '{"userId":"MICRO","tin":"0002431078"}',
        "agent": {
            "id": agent_id,
            "name": agent_name,
            "email": "agent@example.et",
            "phone": "+251911000001",
            "phone2": "+251911000002",
            "tin": "0002431078",
        },
        "supplier": {
            "id": supplier_id,
            "name": supplier_name,
            "email": "sales@example.in",
            "phone": "+91000001",
            "address": {"country": {"id": 107, "countryCode": country_code, "name": country_name}},
        },
        "currency": {"shortName": v["currency"], "symbol": "$"},
        "submodule": {"name": v["submodule"][1]},
        "portOfEntry": dict(zip(("portCode", "name", "shortName"), v["port"], strict=True)),
        "shippingMethod": {"shortName": "Air"},
        "paymentMode": {"shortName": "LC"},
        "importPermitStatus": {"importPermitStatusCode": "APR", "displayName": "Approved"},
        "importPermitDetails": items,
    }
    summary = {
        "id": permit_id,
        "submoduleTypeCode": v["submodule"][0],
        "requestedDate": v["requested"],
        "assignedDate": v["requested"],
        "decisionDate": v["decided"],
        "agentName": agent_name,
        "supplierName": supplier_name,
        "performaInvoiceNumber": f"PI-{permit_id}",
        "currencySymbol": "$",
        "assignedUser": "Officer",
    }
    return permit_id, number, f"25/{permit_id}", Jsonb(summary), Jsonb(detail)


def make_item(item_id: int, price: float, quantity: float = 100, **overrides: Any) -> dict[str, Any]:
    v: dict[str, Any] = {
        "product_id": 300,
        "brand": "AMOXIL",
        "generic": "AMOXICILLIN",
        "storage": "Store below 30°C",
        "manufacturer": (30, "KRUX PHARMA PRIVATE LIMITED", 107),
        "container": "10x10 blister",
        **overrides,
    }
    manufacturer_id, manufacturer_name, country_id = v["manufacturer"]
    return {
        "id": item_id,
        "quantity": quantity,
        "unitPrice": price,
        "amount": price * quantity,
        "isAccessory": False,
        "mdDevicePresentationID": None,
        "manufacturerAddress": {
            "manufacturer": {"id": manufacturer_id, "name": manufacturer_name, "countryID": country_id}
        },
        "product": {
            "id": v["product_id"],
            "brandName": v["brand"],
            "genericName": v["generic"],
            "fullItemName": f"{v['generic']}-500-mg-CAPSULE",
            "containerType": v["container"],
            "dosageFormStr": "Capsule",
            "dosageStrengthStr": "500",
            "dosageUnitName": "mg",
            "storageCondition": v["storage"],
            "innid": v["product_id"],
            "productCategoryID": 1,
            "productTypeID": 1,
            "pharmacologicalClassificationID": 68,
            "productStatus": "Registered",
        },
    }


COLD = {"product_id": 301, "brand": "INSUGEN", "generic": "INSULIN", "storage": "Store at 2-8°C", "container": "VIAL"}
RAW_PERMITS = [
    make_permit(1, [make_item(1, 10.0)]),
    make_permit(2, [make_item(2, 12.0)], requested="2025-03-20T06:00:00Z", decided="2025-03-21T06:00:00Z"),
    make_permit(3, [make_item(3, 8.0)], requested="2025-04-01T06:00:00Z", decided="2025-04-01T07:00:00Z"),
    # A Dubai broker selling the same Indian product at three times the price.
    make_permit(
        4,
        [make_item(4, 30.0)],
        supplier=(21, "GULF TRADERS", "AE", "United Arab Emirates"),
        decided="2025-04-02T06:00:00Z",
        requested="2025-04-01T06:00:00Z",
        port=("MJO", "Modjo Entry and Exit port", "Mojo"),
    ),
    make_permit(5, [make_item(5, 50.0, **COLD), make_item(6, 1.0)], agent=(11, "ZAF Pharmaceuticals"), freight=505.0),
    # Unknown manufacturer country, near-duplicate agent name, no decision date, priced in dirhams.
    make_permit(
        6,
        [make_item(7, 5.0, manufacturer=(31, "SHANGHAI GENERAL", 1))],
        agent=(12, "MICRO PHARMA P.L.C."),
        decided=None,
        currency="AED",
        submodule=("MD", "Medical Devices"),
    ),
]


@pytest.fixture(scope="session")
def database() -> Iterator[str]:
    """Test database with all migrations and the raw permits above, normalized by the real ETL."""
    from etl.normalize_permits import run

    name = sql.Identifier(TEST_DB)
    with psycopg.connect(make_conninfo(scraper_settings.DATABASE_URL, dbname="postgres"), autocommit=True) as admin:
        admin.execute(sql.SQL("DROP DATABASE IF EXISTS {} WITH (FORCE)").format(name))
        admin.execute(sql.SQL("CREATE DATABASE {}").format(name))
        try:
            with psycopg.connect(TEST_URL) as conn:
                for migration in MIGRATIONS:
                    conn.execute(migration.read_bytes())
                conn.cursor().executemany(
                    """INSERT INTO permits (id, import_permit_number, application_id, summary_raw, detail_raw,
                                            detail_status) VALUES (%s, %s, %s, %s, %s, 'COMPLETED')""",
                    RAW_PERMITS,
                )
            run(TEST_URL)
            yield TEST_URL
        finally:
            admin.execute(sql.SQL("DROP DATABASE IF EXISTS {} WITH (FORCE)").format(name))


@pytest.fixture(scope="session")
def _app_client(database: str) -> Iterator[TestClient]:
    from backend.core.loop import selector_loop
    from backend.main import app

    with TestClient(app, backend_options={"loop_factory": selector_loop}) as client:
        yield client


@pytest.fixture
def client(_app_client: TestClient) -> Iterator[TestClient]:
    from backend.core.cache import forget_all
    from backend.core.rate_limit import limiter

    limiter.reset()
    forget_all()
    _app_client.cookies.clear()
    yield _app_client


@pytest.fixture
def db(database: str) -> Iterator[psycopg.Connection]:
    with psycopg.connect(database, autocommit=True) as conn:
        yield conn


@pytest.fixture
def make_user(db: psycopg.Connection) -> Iterator[Callable[..., dict[str, Any]]]:
    from backend.core.security import hash_password

    created: list[int] = []

    def create(role: str = "VIEWER", mfa: bool = False) -> dict[str, Any]:
        secret = pyotp.random_base32() if mfa else None
        email = f"{role.lower()}-{uuid.uuid4().hex[:8]}@example.com"
        row = db.execute(
            """INSERT INTO users (email, full_name, password_hash, role, totp_secret, mfa_enabled)
               VALUES (%s, %s, %s, %s, %s, %s) RETURNING id""",
            (email, role.title(), hash_password(PASSWORD), role, secret, mfa),
        ).fetchone()
        assert row is not None
        created.append(row[0])
        return {"id": row[0], "email": email, "secret": secret}

    yield create
    db.execute("DELETE FROM users WHERE id = ANY(%s)", (created,))


@pytest.fixture
def sign_in(client: TestClient, make_user: Callable[..., dict[str, Any]]) -> Callable[[str], dict[str, Any]]:
    """Create a user with the role and leave its session cookies on the client."""

    def _sign_in(role: str) -> dict[str, Any]:
        user = make_user(role)
        response = client.post("/api/v1/auth/login", json={"email": user["email"], "password": PASSWORD})
        assert response.status_code == 200, response.text
        return user

    return _sign_in
