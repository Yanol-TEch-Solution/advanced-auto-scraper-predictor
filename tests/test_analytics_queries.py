"""ETL output and every analytics endpoint, checked against the six raw permits in conftest.py."""

import csv
import io
from collections.abc import Callable
from typing import Any

import psycopg
import pytest
from fastapi.testclient import TestClient

from backend.services.permits_service import _csv_cell
from tests.conftest import TEST_URL

ANALYTICS = "/api/v1/analytics"


@pytest.fixture
def api(client: TestClient, sign_in: Callable[[str], Any]) -> Callable[..., Any]:
    sign_in("ANALYST")

    def get(path: str, **params: Any) -> Any:
        response = client.get(path, params=params)
        assert response.status_code == 200, response.text
        return response.json()

    return get


def one(db: psycopg.Connection, query: str) -> tuple[Any, ...]:
    row = db.execute(query).fetchone()  # type: ignore[arg-type]
    assert row is not None
    return row


# --- ETL -------------------------------------------------------------------------------------


def test_etl_normalizes_amounts_and_packs(db: psycopg.Connection) -> None:
    query = "SELECT amount_usd, original_amount, original_currency, clearance_hours FROM normalized_permits"
    assert one(db, f"{query} WHERE permit_id = 4") == (3000, 3000, "USD", 24)
    # Nothing is converted: a permit in another currency has no USD amount.
    assert one(db, f"{query} WHERE permit_id = 6") == (None, 500, "AED", None)
    assert one(db, "SELECT unit_price_usd, line_amount_usd FROM normalized_line_items WHERE line_item_id = 7") == (
        None,
        None,
    )
    pack, unit, confidence, unit_price, base = one(
        db,
        """SELECT pack_size, pack_unit, pack_parse_confidence, unit_price_usd, base_unit_price_usd
           FROM normalized_line_items WHERE line_item_id = 1""",
    )
    assert (pack, unit, confidence, unit_price) == (100, "UNIT", "EXACT", 10)
    assert float(base) == pytest.approx(0.1)


def test_etl_flags_brokers_and_keeps_unknown_countries_unknown(db: psycopg.Connection) -> None:
    flags = db.execute("SELECT permit_id, is_broker_intermediated FROM normalized_permits ORDER BY 1").fetchall()
    assert flags == [(1, False), (2, False), (3, False), (4, True), (5, False), (6, False)]
    assert one(db, "SELECT manufacturer_country_code FROM normalized_line_items WHERE line_item_id = 7") == (None,)


def test_etl_merges_agent_spellings(db: psycopg.Connection) -> None:
    assert one(db, "SELECT source_ids, raw_variants FROM canonical_entities WHERE normalized_key = 'MICRO PHARMA'") == (
        [10, 12],
        ["MICRO PHARMA P.L.C.", "Micro Pharma Plc"],
    )


def test_etl_rerun_changes_nothing_and_leaves_raw_rows_alone(db: psycopg.Connection) -> None:
    from etl.normalize_permits import run

    tables = ("permits", "normalized_permits", "normalized_products", "normalized_line_items", "canonical_entities")
    checksum = " UNION ALL ".join(
        f"SELECT '{t}', COUNT(*), SUM(hashtextextended(x::text, 0)::numeric) FROM {t} x" for t in tables
    )
    before = db.execute(checksum).fetchall()  # type: ignore[arg-type]
    run(TEST_URL)
    assert db.execute(checksum).fetchall() == before  # type: ignore[arg-type]


def test_etl_source_connection_cannot_write(database: str) -> None:
    with (
        psycopg.connect(database, options="-c default_transaction_read_only=on") as conn,
        pytest.raises(psycopg.errors.ReadOnlySqlTransaction),
    ):
        conn.execute("UPDATE permits SET row_guid = 'x'")


# --- Permits explorer ------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("params", "ids"),
    [
        ({}, [6, 5, 4, 3, 2, 1]),
        ({"q": "gulf"}, [4]),
        ({"q": "100%"}, []),
        ({"port": "Mojo"}, [4]),
        ({"submodule": "MD"}, [6]),
        ({"storage": "COLD_CHAIN"}, [5]),
        ({"inn": "insul"}, [5]),
        ({"dosageForm": "CAPSULE", "accessory": "true"}, []),
        ({"from": "2025-04-01", "to": "2025-04-01"}, [3]),
        ({"minAmount": 2000}, [5, 4]),
        ({"maxAmount": 600, "currency": "ORIGINAL"}, [6]),
        ({"maxAmount": 600, "currency": "USD"}, []),
        ({"sortBy": "amount", "sortDir": "asc"}, [3, 1, 2, 4, 5, 6]),
        ({"sortBy": "decisionDate", "sortDir": "desc"}, [4, 3, 2, 5, 1, 6]),
        ({"pageSize": 10, "page": 2}, []),
    ],
)
def test_permit_filters_and_sorting(api: Callable[..., Any], params: dict[str, Any], ids: list[int]) -> None:
    assert [row["id"] for row in api("/api/v1/permits", **params)["rows"]] == ids


@pytest.mark.parametrize("params", [{"sortBy": "id; DROP TABLE users"}, {"pageSize": 5000}, {"unknown": "1"}])
def test_bad_list_parameters_are_rejected(
    client: TestClient, sign_in: Callable[[str], Any], params: dict[str, Any]
) -> None:
    sign_in("ANALYST")
    assert client.get("/api/v1/permits", params=params).status_code == 422


def test_permit_detail_has_normalized_items(api: Callable[..., Any]) -> None:
    body = api("/api/v1/permits/5")
    assert [(i["brandName"], i["packSize"], i["storageClass"]) for i in body["items"]] == [
        ("INSUGEN", 1, "COLD_CHAIN"),
        ("AMOXIL", 100, "AMBIENT"),
    ]
    assert body["freightPct"] == pytest.approx(9.901, abs=1e-3)  # 505 on a 5,100 subtotal


def test_csv_export_streams_filtered_rows(client: TestClient, sign_in: Callable[[str], Any]) -> None:
    sign_in("ANALYST")
    response = client.get("/api/v1/permits/export", params={"port": "Bole"})
    assert response.headers["content-disposition"].startswith("attachment")
    rows = list(csv.DictReader(io.StringIO(response.text.lstrip("\ufeff"))))
    assert [row["ID"] for row in rows] == ["6", "5", "3", "2", "1"]
    assert rows[-1]["Agent"] in ("Micro Pharma Plc", "MICRO PHARMA P.L.C.") and rows[-1]["Amount USD"] == "1000.0000"


def test_csv_cells_cannot_start_a_formula() -> None:
    assert [_csv_cell(v) for v in ("=1+1", "@SUM(A1)", "+251", "plain", None)] == [
        "'=1+1", "'@SUM(A1)", "'+251", "plain", "",
    ]  # fmt: skip


# --- Analytics -------------------------------------------------------------------------------

# USD by permit: 1,000 / 1,200 / 800 / 3,000 / 5,100. The sixth is in AED.
TOTAL = 11_100


@pytest.mark.parametrize(
    ("params", "permits", "usd"),
    [
        ({}, 6, TOTAL),
        ({"from": "2025-04-01"}, 2, 3_800),
        ({"to": "2025-03-31"}, 3, 7_300),
        ({"submodule": "MD"}, 1, 0),
        ({"country": "IN"}, 5, 11_100),
        ({"country": "CN"}, 0, 0),
    ],
)
def test_kpis_follow_the_filters(api: Callable[..., Any], params: dict[str, Any], permits: int, usd: float) -> None:
    kpis = api(f"{ANALYTICS}/kpis", **params)
    assert (kpis["permits"], kpis["amountUsd"]) == (permits, pytest.approx(usd, abs=0.01))
    # The view and the base table must agree whichever one answers.
    trend = api(f"{ANALYTICS}/trends", **params)
    assert sum(p["amountUsd"] for p in trend) == pytest.approx(usd, abs=0.01)


def test_coverage_lists_every_permit_in_its_own_currency(api: Callable[..., Any]) -> None:
    currencies = [
        {"currency": "USD", "permits": 5, "amount": TOTAL},
        {"currency": "AED", "permits": 1, "amount": 500},
    ]
    assert api(f"{ANALYTICS}/kpis")["originalTotals"] == currencies
    assert api(f"{ANALYTICS}/coverage") == {"allPermits": 6, "currencies": currencies}
    assert api(f"{ANALYTICS}/coverage", submodule="MD") == {"allPermits": 6, "currencies": currencies[1:]}


CATALOG = "/api/v1/catalog"


def test_names_are_listed_as_recorded(api: Callable[..., Any]) -> None:
    names = api(f"{CATALOG}/names", submodule="MDCN")
    assert [(n["name"], n["amountUsd"], n["permits"], n["related"]) for n in names["rows"]] == [
        ("AMOXICILLIN", 6100, 5, 1),
        ("INSULIN", 5000, 1, 1),
    ]
    found = api(f"{CATALOG}/names", submodule="MDCN", kind="brand", q="insul")
    assert [n["name"] for n in found["rows"]] == ["INSUGEN"]  # a brand is found by its generic name
    assert api(f"{CATALOG}/names", submodule="MDCN", q="nothing like it")["total"] == 0


def test_report_covers_only_the_selected_names(api: Callable[..., Any]) -> None:
    everything = api(f"{CATALOG}/report", submodule="MDCN")
    assert everything["totals"]["amountUsd"] == TOTAL and everything["selected"] == []
    insulin = api(f"{CATALOG}/report", submodule="MDCN", generic="INSULIN")
    assert (insulin["totals"]["amountUsd"], insulin["totals"]["permits"], insulin["totals"]["agents"]) == (5000, 1, 1)
    assert [b["name"] for b in insulin["brands"]] == ["INSUGEN"]
    assert [p["permitId"] for p in insulin["permits"]] == [5]
    both = api(f"{CATALOG}/report", submodule="MDCN", generic=["INSULIN"], brand=["AMOXIL"])
    assert {t["series"] for t in both["trend"]} == {"INSULIN", "AMOXIL"}
    assert both["totals"]["amountUsd"] == TOTAL
    # The device permit is priced in dirhams: it counts, but adds nothing to the USD value.
    device = api(f"{CATALOG}/report", submodule="MD")["totals"]
    assert (device["amountUsd"], device["permits"], device["otherCurrencyLines"]) == (0, 1, 1)


def test_rankings(api: Callable[..., Any]) -> None:
    agents = api(f"{ANALYTICS}/rankings", entity="agents")
    assert [(a["amountUsd"], a["permits"]) for a in agents] == [(6000, 5), (5100, 1)]
    makers = api(f"{ANALYTICS}/rankings", entity="manufacturers")
    assert makers[0]["name"] == "KRUX PHARMA PRIVATE LIMITED" and makers[0]["country"] == "India"


def test_breakdowns_and_funnel(api: Callable[..., Any]) -> None:
    cells = api(f"{ANALYTICS}/port-breakdown", by="currency")
    assert {(c["category"], c["series"]) for c in cells} == {("Bole", "USD"), ("Mojo", "USD"), ("Bole", "AED")}
    slices = {s["label"]: s["permits"] for s in api(f"{ANALYTICS}/composition", by="submodule")}
    assert slices == {"Medicines": 5, "Medical Devices": 1}
    assert api(f"{ANALYTICS}/funnel") == {"requested": 6, "assigned": 6, "approved": 6, "rejected": 0}


def test_bullet_compares_with_the_previous_months(api: Callable[..., Any]) -> None:
    months = api(f"{ANALYTICS}/bullet")
    assert [(m["month"], m["benchmarkUsd"]) for m in months] == [("2025-03-01", None), ("2025-04-01", 7300)]


def test_geography(api: Callable[..., Any]) -> None:
    [india] = api(f"{ANALYTICS}/geo-flows")
    assert (india["countryCode"], india["brokerAmountUsd"]) == ("IN", pytest.approx(3000, abs=0.01))
    matrix = api(f"{ANALYTICS}/broker-matrix")
    assert [round(matrix[k]) for k in ("directUsd", "brokerUsd", "unknownUsd")] == [8100, 3000, 0]
    sankey = api(f"{ANALYTICS}/sankey")
    ids = {n["id"] for n in sankey["nodes"]}
    assert "0:India" in ids and "1:India" in ids  # one country, two layers: the graph stays acyclic
    assert all(link["source"] in ids and link["target"] in ids for link in sankey["links"])


def test_hierarchy_totals_add_up(api: Callable[..., Any]) -> None:
    body = api(f"{ANALYTICS}/hierarchy")
    tree = body["tree"]
    assert sum(node["value"] for node in tree) == pytest.approx(TOTAL, abs=0.01)
    assert [(c["submodule"], c["names"], c["namesShown"]) for c in body["coverage"]] == [
        ("Medical Devices", 1, 0),
        ("Medicines", 2, 2),
    ]
    medicines = next(node for node in tree if node["name"] == "Medicines")
    assert sum(c["value"] for c in medicines["children"]) == pytest.approx(medicines["value"])


def test_heatmaps_and_timeline(api: Callable[..., Any]) -> None:
    cells = api(f"{ANALYTICS}/month-names")
    assert {c["month"] for c in cells} == {"2025-03-01", "2025-04-01"}
    assert {c["name"] for c in cells} == {"AMOXICILLIN", "INSULIN"}
    hours = api(f"{ANALYTICS}/day-hour")
    assert {c["hour"] for c in hours} == {9}  # 06:00 UTC is 09:00 in Addis Ababa
    assert sum(c["permits"] for c in hours) == 6
    assert len(api(f"{ANALYTICS}/timeline")["permits"]) == 5


def test_prices_are_compared_within_one_pack(api: Callable[..., Any]) -> None:
    groups = api(f"{ANALYTICS}/price-groups", q="amox")
    assert [(g["productId"], g["packSize"], g["months"]) for g in groups] == [(300, 100, 2)]
    prices = api(f"{ANALYTICS}/prices", productId=300, packSize=100)
    march, april = prices["candles"]
    assert [march[k] for k in ("open", "high", "low", "close")] == [10, 12, 1, 12]
    assert (april["open"], april["close"]) == (8, pytest.approx(30))
    assert [b["lineItems"] for b in prices["boxes"]] == [4, 1]
    assert len(prices["points"]) == 5
    assert api(f"{ANALYTICS}/prices", productId=300, packSize=10)["candles"] == []


def test_distributions(api: Callable[..., Any]) -> None:
    body = api(f"{ANALYTICS}/distributions")
    assert {d["port"]: d["permits"] for d in body["clearance"]} == {"Bole": 4, "Mojo": 1}
    assert max(p["density"] for p in body["clearance"][0]["points"]) == 1
    assert body["freightPct"]["excluded"] == 5
    assert [b["low"] for b in body["freightPct"]["bins"] if b["permits"]] == [8]
    assert sum(b["permits"] for b in body["orderSizeUsd"]["bins"]) == 5
    assert body["orderSizeUsd"]["excluded"] == 1


# --- Entity profiles -------------------------------------------------------------------------


def test_broker_profile_shows_outlier_and_markup(api: Callable[..., Any], db: psycopg.Connection) -> None:
    [broker_id] = one(db, "SELECT id FROM canonical_entities WHERE canonical_name = 'GULF TRADERS'")
    profile = api(f"/api/v1/entities/suppliers/{broker_id}")
    [price] = profile["prices"]
    assert price["medianPriceUsd"] == pytest.approx(30) and price["marketMedianUsd"] == 10
    assert (price["isPriceOutlier"], price["outlierLines"], price["isBroker"]) == (True, 1, True)
    assert price["brokerMarkupPct"] == pytest.approx((30 / 9 - 1) * 100)  # direct lines: 10, 12, 8, 1
    assert len(profile["scorecard"]) == 5
    assert all(0 <= axis["score"] <= 100 for axis in profile["scorecard"])


@pytest.mark.parametrize("kind", ["agents", "suppliers", "manufacturers", "products"])
def test_every_profile_kind_loads(api: Callable[..., Any], db: psycopg.Connection, kind: str) -> None:
    query = (
        "SELECT 300"
        if kind == "products"
        else (f"SELECT id FROM canonical_entities WHERE entity_type = '{kind[:-1].upper()}' ORDER BY id LIMIT 1")
    )
    profile = api(f"/api/v1/entities/{kind}/{one(db, query)[0]}")
    assert profile["totals"]["permits"] > 0
    assert [table["kind"] for table in profile["partners"]].count(kind) == 0


def test_an_id_of_another_kind_is_not_found(
    client: TestClient, sign_in: Callable[[str], Any], db: psycopg.Connection
) -> None:
    sign_in("ANALYST")
    [agent_id] = one(db, "SELECT id FROM canonical_entities WHERE entity_type = 'AGENT' LIMIT 1")
    assert client.get(f"/api/v1/entities/suppliers/{agent_id}").status_code == 404
