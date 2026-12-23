import pytest

from etl.entity_resolver import RawEntity, normalize_name, resolve_entities


@pytest.mark.parametrize(
    ("name", "key"),
    [
        ("Micro Pharma Plc", "MICRO PHARMA"),
        ("ALAHWAL BROTHERS TRADING P L C", "ALAHWAL BROTHERS TRADING"),
        ("KRUX PHARMA PVT. LTD.", "KRUX PHARMA"),
        ("KRUX PHARMA PRIVATE LIMITED", "KRUX PHARMA"),
        ("Laboratorios Normon, S.L.", "LABORATORIOS NORMON"),
        ("Siemens  Healthcare GmbH", "SIEMENS HEALTHCARE"),
        ("Limited", "LIMITED"),
    ],
)
def test_normalize_name(name: str, key: str) -> None:
    assert normalize_name(name) == key


def names(*entries: RawEntity) -> list[set[int]]:
    return sorted((e.source_ids for e in resolve_entities(entries)), key=min)


def test_exact_keys_and_spelling_variants_merge() -> None:
    entities = resolve_entities(
        [
            RawEntity("MANUFACTURER", 1, "UNIQUE PHARMACEUTICAL LABORATORIES", "IN", "India", 50),
            RawEntity("MANUFACTURER", 2, "Uniqe Pharmaceutical Laboratories Ltd", "IN", "India", 3),
            RawEntity("MANUFACTURER", 3, "UNIQUE PHARMACEUTICAL LABORATORIES LTD.", None, None, 1),
        ]
    )
    assert len(entities) == 1
    assert entities[0].source_ids == {1, 2, 3}
    assert entities[0].canonical_name == "UNIQUE PHARMACEUTICAL LABORATORIES"
    assert entities[0].country == ("IN", "India")


@pytest.mark.parametrize(
    ("first", "second"),
    [
        # All score >= 92 on the whole name because of the shared generic words.
        ("KAL PHARMACEUTICALS", "KARE PHARMACEUTICALS"),
        ("BROMED TRADING", "PROMED TRADING"),
        ("OSPHARMA TRADING", "SUPHARMA TRADING"),
        (
            "BARAKI PHARMACEUTICALS AND MEDICAL SUPPLIES IMPORT AND DISTRIBUTORS",
            "BMMED PHARMACEUTICALS AND MEDICAL SUPPLIES IMPORT AND DISTRIBUTOR",
        ),
        ("AUROBINDO PHARMA LIMITED UNIT VI", "AUROBINDO PHARMA LIMITED UNIT VII"),
        ("CIPLA GOA UNIT 1", "CIPLA GOA UNIT 2"),
    ],
)
def test_different_companies_stay_apart(first: str, second: str) -> None:
    assert names(RawEntity("AGENT", 1, first), RawEntity("AGENT", 2, second)) == [{1}, {2}]


def test_near_duplicates_in_different_known_countries_stay_apart() -> None:
    assert names(
        RawEntity("SUPPLIER", 1, "MEDLEY PHARMACEUTICAL", "IN"),
        RawEntity("SUPPLIER", 2, "MEDLEY PHARMACEUTICALS", "CN"),
    ) == [{1}, {2}]


def test_entity_types_never_mix() -> None:
    assert names(RawEntity("SUPPLIER", 1, "CIPLA LTD"), RawEntity("MANUFACTURER", 2, "CIPLA LTD")) == [{1}, {2}]
