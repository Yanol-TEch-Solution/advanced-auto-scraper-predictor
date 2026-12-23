"""Seed monthly USD exchange rates and look them up during normalization.

`fx_rates.csv` holds monthly averages (USD per 1 unit of currency):
ECB reference rates for EUR/GBP/CNY/INR/CHF/JPY/CAD/AUD/ZAR, official pegs for AED (USD) and
XAF (EUR), and World Bank annual averages for ETB (last published year carried forward).
"""

import csv
from datetime import date
from decimal import Decimal
from pathlib import Path

import psycopg

RATES_CSV = Path(__file__).with_name("fx_rates.csv")

# The source API uses display names for some currencies.
_ISO_CODES = {"EURO": "EUR", "POUND": "GBP", "BIRR": "ETB"}


def iso_currency(short_name: str | None) -> str | None:
    if not short_name or not short_name.strip():
        return None
    code = short_name.strip().upper()
    return _ISO_CODES.get(code, code)


def read_rates() -> dict[tuple[str, date], Decimal]:
    with RATES_CSV.open(encoding="utf-8", newline="") as fh:
        return {
            (row["currency_code"], date.fromisoformat(row["rate_month"])): Decimal(row["usd_rate"])
            for row in csv.DictReader(fh)
        }


class FxTable:
    def __init__(self, rates: dict[tuple[str, date], Decimal]) -> None:
        self._rates = rates
        self._months: dict[str, list[date]] = {}
        for currency, month in sorted(rates):
            self._months.setdefault(currency, []).append(month)

    def usd_rate(self, currency: str | None, month: date | None) -> Decimal | None:
        """Rate for the month, else the nearest known month. None for an unknown currency."""
        if currency is None or currency not in self._months:
            return None
        if currency == "USD":
            return Decimal(1)
        if month is None:
            return None
        nearest = min(self._months[currency], key=lambda m: abs((m - month).days))
        return self._rates[(currency, nearest)]


def seed_fx_rates(conn: psycopg.Connection) -> FxTable:
    rates = read_rates()
    with conn.transaction(), conn.cursor() as cur:
        cur.executemany(
            """
            INSERT INTO fx_rates (currency_code, rate_month, usd_rate) VALUES (%s, %s, %s)
            ON CONFLICT (currency_code, rate_month) DO UPDATE SET usd_rate = EXCLUDED.usd_rate
            """,
            [(currency, month, rate) for (currency, month), rate in rates.items()],
        )
    return FxTable(rates)


def main() -> None:
    from config.settings import settings

    with psycopg.connect(settings.DATABASE_URL, autocommit=True) as conn:
        seed_fx_rates(conn)
    print(f"Seeded {len(read_rates())} monthly FX rates.")


if __name__ == "__main__":
    main()
