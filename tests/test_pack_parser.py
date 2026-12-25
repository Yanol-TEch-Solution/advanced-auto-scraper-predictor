from decimal import Decimal

import pytest

from etl.pack_parser import FALLBACK_PACK, classify_storage, parse_dosage, parse_pack


@pytest.mark.parametrize(
    ("text", "size", "unit", "confidence"),
    [
        ("10x10", 100, "UNIT", "EXACT"),
        ("BLISTER PACK OF 10 X 10 TABLETS", 100, "UNIT", "EXACT"),
        ("10x10's Alu-PVC Blister", 100, "UNIT", "EXACT"),
        ("50 x l0 capsules are packed in a carton", 500, "UNIT", "EXACT"),
        ("2X5X2ml ampoules in Blister Pack", 20, "ML", "EXACT"),
        ("500 tests/kit", 500, "TESTS", "EXACT"),
        ("RA LATEX KIT 50 TEST", 50, "TESTS", "EXACT"),
        ("100 ml", 100, "ML", "EXACT"),
        ("BOTTLE OF 100ML", 100, "ML", "REGEX"),
        ("1 L plastic bag", 1000, "ML", "REGEX"),
        ("BLISTER PACK OF 30 TABLETS", 30, "UNIT", "REGEX"),
        ("BOX OF 1 VIAL OF 500MG", 1, "UNIT", "REGEX"),
    ],
)
def test_pack_patterns(text: str, size: int, unit: str, confidence: str) -> None:
    assert parse_pack(text, None, None) == (Decimal(size), unit, confidence)


@pytest.mark.parametrize(
    "text",
    [
        "Gauze swab 10x10 cm",
        "Cover glass 22 x 22 mm",
        "Mesh 19X15 MESH",
        "Amoxicillin Oral Suspension BP 250mg/5ml",
        "each 25 mg per 5 ml",
        "HIV 1/2 Test Device",
        "Forceps",
        "0 x 10",
        "",
    ],
)
def test_text_without_a_pack_falls_back(text: str) -> None:
    assert parse_pack(text, None, None) == FALLBACK_PACK


def test_explicit_pattern_wins_over_a_loose_one_in_an_earlier_field() -> None:
    assert parse_pack("blister of 10 tablets", None, "carton of 3x10 tablets").size == 30


def test_missing_fields_fall_back_to_one_unit() -> None:
    assert parse_pack(None, None, None) == (Decimal(1), "UNIT", "FALLBACK")


@pytest.mark.parametrize(
    ("strength", "unit", "name", "expected"),
    [
        ("500 mg", None, None, (Decimal("500"), "MG")),
        ("500.0", "mg", None, (Decimal("500.0"), "MG")),
        ("250 mg/5ml", "mg/5ml", None, (Decimal("250"), "MG/5ML")),
        ("500 mg /5ml Levetiracetam", "100 mg/ml", None, (Decimal("500"), "MG/5ML")),
        ("1000+50", "mg", None, (None, "MG")),
        ("50 mg + 12.5 mg", "mg", None, (None, "MG")),
        (None, None, "PARACETAMOL 500 mg TABLET", (Decimal("500"), "MG")),
        (None, None, "Forceps", (None, None)),
    ],
)
def test_dosage(strength: str | None, unit: str | None, name: str | None, expected: tuple[Decimal, str]) -> None:
    assert parse_dosage(strength, unit, name) == expected


@pytest.mark.parametrize(
    ("condition", "expected"),
    [
        ("Store in a refrigerator (2°C-8°C). Do not freeze.", "COLD_CHAIN"),
        ("2-8 degree", "COLD_CHAIN"),
        ("Store between 2°C and 8°C", "COLD_CHAIN"),
        ("Store at -20°C", "FROZEN"),
        ("Keep frozen", "FROZEN"),
        ("Store below 30°C", "AMBIENT"),
        ("Store below 30 C. Do not allow to freeze.", "AMBIENT"),
        ("Store below 25oC. Do not refrigerate or freeze.", "AMBIENT"),
        ("store below 30°C. donot refrigerate or freeze.", "AMBIENT"),
        ("Do not store above 300C", "AMBIENT"),
        ("Store at 15-20°C", "UNKNOWN"),
        ("Protect from light", "UNKNOWN"),
        ("-", "UNKNOWN"),
        (None, "UNKNOWN"),
    ],
)
def test_storage_class(condition: str | None, expected: str) -> None:
    assert classify_storage(condition) == expected
