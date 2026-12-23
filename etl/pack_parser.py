"""Pure text parsers for pack size, dosage strength and storage class.

No I/O here: every function maps text to a value, so the rules stay unit-testable.
"""

import re
from decimal import Decimal, InvalidOperation
from functools import lru_cache
from typing import Literal, NamedTuple

PackConfidence = Literal["EXACT", "REGEX", "FALLBACK"]
StorageClass = Literal["COLD_CHAIN", "FROZEN", "AMBIENT", "UNKNOWN"]


class Pack(NamedTuple):
    size: Decimal
    unit: str
    confidence: PackConfidence


class Dosage(NamedTuple):
    value: Decimal | None
    unit: str | None


FALLBACK_PACK = Pack(Decimal(1), "UNIT", "FALLBACK")
MAX_PACK_SIZE = Decimal(1_000_000)

_DIMENSION = r"(?:MM|CM|INCH|INCHES|IN|M|FR|FT|MESH|PLY|MP|MA|KV|HZ|\"|°)"
_VOLUME = r"(?:ML|LITERS?|LITRES?|LTR|L)"

# "10x10", "10 x 10 x 5", "10 X 1 ML". Dimensions such as "10x10 cm" are rejected.
_MULTIPLIED = re.compile(
    rf"(?<![\d.])(\d{{1,4}})\s*X\s*(\d{{1,4}})(?:\s*X\s*(\d{{1,4}}))?"
    rf"(?![\d.])(?!\s*X\s*\d)(?!\s*{_DIMENSION}(?![A-Z]))"
    rf"(?:\s*({_VOLUME})(?![A-Z]))?"
)
_TESTS = re.compile(r"(?<![\d./\-])(\d{1,5})\s*TESTS?(?![A-Z])")
_CONTAINER_OF = re.compile(
    r"\b(?:BOX|PACK|PACKET|CARTON|KIT|BOTTLE|CASE|BAG|BLISTERS?|STRIPS?)\s+OF\s+(\d{1,5})"
    r"(?![\d.])(?!\s*(?:ML|MG|MCG|G|L|X)\b)"
)
_COUNTED = re.compile(
    r"(?<![\d./\-])(\d{1,5})\s*"
    r"(?:TABLETS?|TABS?|CAPSULES?|CAPS?|CAPLETS?|VIALS?|AMPOULES?|AMPS?|SACHETS?|SUPPOSITORIES|PCS|PIECES|UNITS|DOSES)\b"
)
_VOLUME_ONLY = re.compile(rf"(?<![\d./])(?<!\d-)(\d{{1,5}}(?:\.\d+)?)\s*({_VOLUME})(?![A-Z])(?!\s*/)")
_CONCENTRATION_BEFORE = re.compile(r"(?:\bPER|\bIN|\bEACH|/)\s*$")


def _clean(text: str) -> str:
    text = text.upper().replace("×", "X").replace("*", "X")
    text = re.sub(r"\bL0\b", "10", text)  # source typo: letter L for digit 1 ("l0 x l0")
    text = re.sub(r"(?<=\d)\s*['’`]?S\b", "", text)  # "10's x 10" -> "10 x 10"
    return re.sub(r"\s+", " ", text).strip()


def _to_ml(size: Decimal, unit: str) -> Decimal:
    return size if unit == "ML" else size * 1000


def _bounded(size: Decimal, unit: str, confidence: PackConfidence) -> Pack | None:
    return Pack(size, unit, confidence) if 0 < size <= MAX_PACK_SIZE else None


def _exact(text: str) -> Pack | None:
    for multiplied in _MULTIPLIED.finditer(text):
        first, second, third, volume = multiplied.groups()
        size = Decimal(first) * Decimal(second) * Decimal(third or 1)
        pack = _bounded(_to_ml(size, volume), "ML", "EXACT") if volume else _bounded(size, "UNIT", "EXACT")
        if pack:
            return pack
    if match := _TESTS.search(text):
        return _bounded(Decimal(match[1]), "TESTS", "EXACT")
    if match := _VOLUME_ONLY.fullmatch(text):
        return _bounded(_to_ml(Decimal(match[1]), match[2]), "ML", "EXACT")
    return None


def _loose(text: str) -> Pack | None:
    for pattern in (_CONTAINER_OF, _COUNTED):
        if match := pattern.search(text):
            return _bounded(Decimal(match[1]), "UNIT", "REGEX")
    for match in _VOLUME_ONLY.finditer(text):
        # "25 mg per 5 ml" is a concentration, not a pack volume.
        if not _CONCENTRATION_BEFORE.search(text[: match.start()]):
            return _bounded(_to_ml(Decimal(match[1]), match[2]), "ML", "REGEX")
    return None


@lru_cache(maxsize=50_000)
def parse_pack(presentation: str | None, full_item_name: str | None, description: str | None) -> Pack:
    """Best pack size across the fields, preferring explicit patterns over loose ones."""
    texts = [_clean(t) for t in (presentation, full_item_name, description) if t and t.strip()]
    for parser in (_exact, _loose):
        for text in texts:
            if pack := parser(text):
                return pack
    return FALLBACK_PACK


_STRENGTH = re.compile(
    r"(?<![\d.])(\d[\d,]*(?:\.\d+)?)\s*"
    r"((?:MG|MCG|UG|µG|G|KG|IU|MIU|U|ML|L|MMOL|MEQ|%)"
    r"(?:\s*/\s*\d*\.?\d*\s*(?:ML|L|MG|G|DOSE|TABLET|VIAL|ACTUATION))?)(?![A-Z])"
)
_PLAIN_NUMBER = re.compile(r"\d[\d,]*(?:\.\d+)?")


def _number(text: str) -> Decimal | None:
    try:
        return Decimal(text.replace(",", ""))
    except InvalidOperation:
        return None


def parse_dosage(strength: str | None, unit: str | None, full_item_name: str | None = None) -> Dosage:
    """Numeric strength and unit. Combination products ("1000+50") have no single value."""
    raw = re.sub(r"\s+", " ", (strength or "").upper()).strip()
    clean_unit = re.sub(r"\s+", "", (unit or "").upper()) or None

    if raw:
        if match := _STRENGTH.match(raw):
            rest = raw[match.end() :]
            if not re.match(r"\s*[+/&]\s*\d", rest):
                return Dosage(_number(match[1]), re.sub(r"\s+", "", match[2]))
        if _PLAIN_NUMBER.fullmatch(raw):
            return Dosage(_number(raw), clean_unit)
        return Dosage(None, clean_unit)

    if match := _STRENGTH.search((full_item_name or "").upper()):
        return Dosage(_number(match[1]), re.sub(r"\s+", "", match[2]))
    return Dosage(None, clean_unit)


# "Do not refrigerate or freeze", "do not allow to freeze" must not count as cold storage.
_NEGATED = re.compile(
    r"(?:\b(?:DO)?NOT|DON['’]?T|\bNEVER|\bAVOID|\bPREVENT\w*|\bWITHOUT|PROTECT\w*\s+FROM)\b[^.;,\d]{0,30}?"
    r"(?:REFRIGERAT\w*|FREEZ\w*|FROZEN|COLD)(?:\s*(?:OR|/|,|AND)\s*(?:REFRIGERAT\w*|FREEZ\w*))?"
)
_MINUS_20 = re.compile(r"(?<!\d)(?<!\d )(?:-|−|–|MINUS)\s*20(?!\d)")
_COLD = re.compile(r"(?<![\d.])2\D{0,14}?(?:-|–|‒|−|~|\bTO\b|\bAND\b)\D{0,8}8(?!\d)|REFRIGERAT|\bCOLD\b")
_FROZEN = re.compile(r"FREEZ|FROZEN")
# The source often writes the degree sign as a zero: "300C" means 30 °C.
_AMBIENT = re.compile(r"(?<!\d)(?:25|30)(?:0\s*C\b|(?!\d))|\bROOM\b|AMBIENT")


def classify_storage(condition: str | None) -> StorageClass:
    text = _NEGATED.sub(" ", re.sub(r"\s+", " ", (condition or "").upper()))
    if _MINUS_20.search(text):
        return "FROZEN"
    if _COLD.search(text):
        return "COLD_CHAIN"
    if _FROZEN.search(text):
        return "FROZEN"
    if _AMBIENT.search(text):
        return "AMBIENT"
    return "UNKNOWN"
