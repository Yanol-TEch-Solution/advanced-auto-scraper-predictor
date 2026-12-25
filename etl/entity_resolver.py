"""Deduplicate agent, supplier and manufacturer names into canonical entities."""

import re
from collections import Counter, defaultdict
from collections.abc import Iterable
from dataclasses import dataclass, field
from typing import Literal

from rapidfuzz import fuzz, process

EntityType = Literal["AGENT", "SUPPLIER", "MANUFACTURER"]

SIMILARITY_THRESHOLD = 92.0

_LEGAL_SUFFIXES = {"PLC", "PVT", "LTD", "INC", "CORP", "CO", "GMBH", "SL", "LIMITED", "PRIVATE"}
# Dotted suffixes ("P.L.C", "S.L") become single letters once punctuation is removed.
_SPLIT_SUFFIXES = (("P", "L", "C"), ("S", "L"))


def normalize_name(name: str) -> str:
    """Uppercase, drop punctuation, strip trailing legal suffixes."""
    tokens = re.sub(r"[\W_]+", " ", name.upper()).split()
    stripped = True
    while stripped and len(tokens) > 1:
        stripped = False
        if tokens[-1] in _LEGAL_SUFFIXES:
            tokens.pop()
            stripped = True
            continue
        for suffix in _SPLIT_SUFFIXES:
            if len(tokens) > len(suffix) and tuple(tokens[-len(suffix) :]) == suffix:
                del tokens[-len(suffix) :]
                stripped = True
                break
    return " ".join(tokens)


@dataclass(frozen=True)
class RawEntity:
    entity_type: EntityType
    source_id: int
    name: str
    country_code: str | None = None
    country_name: str | None = None
    occurrences: int = 1


@dataclass
class CanonicalEntity:
    entity_type: EntityType
    normalized_key: str
    names: Counter[str] = field(default_factory=Counter)
    countries: Counter[tuple[str, str | None]] = field(default_factory=Counter)
    source_ids: set[int] = field(default_factory=set)

    @property
    def weight(self) -> int:
        return self.names.total()

    @property
    def canonical_name(self) -> str:
        return min(self.names, key=lambda n: (-self.names[n], n))

    @property
    def country(self) -> tuple[str | None, str | None]:
        if not self.countries:
            return None, None
        return min(self.countries, key=lambda c: (-self.countries[c], c[0]))

    def absorb(self, other: "CanonicalEntity") -> None:
        self.names.update(other.names)
        self.countries.update(other.countries)
        self.source_ids |= other.source_ids


_ROMAN = re.compile(r"[IVX]+")
_SITE_WORDS = {"UNIT", "PLANT", "FACTORY", "SITE", "BLOCK"}
_FILLER = {"AND", "THE", "OF", "FOR"}


def _site_markers(key: str) -> list[str]:
    """Numbers and unit designators: "UNIT VI" and "UNIT VII" are different sites."""
    tokens = key.split()
    markers = re.findall(r"\d+", key)
    markers += [t for prev, t in zip(tokens, tokens[1:], strict=False) if prev in _SITE_WORDS and _ROMAN.fullmatch(t)]
    return sorted(markers)


def _is_spelling_variant(a: str, b: str) -> bool:
    """True when the names differ only by typos, plurals or filler words.

    A whole-name score is dominated by generic words ("KAL PHARMACEUTICALS" vs
    "KARE PHARMACEUTICALS" scores 92+), so the words that differ are compared directly.
    """
    if a.replace(" ", "") == b.replace(" ", ""):
        return True
    count_a, count_b = Counter(a.split()), Counter(b.split())
    shorter, longer = sorted((list((count_a - count_b).elements()), list((count_b - count_a).elements())), key=len)
    for token in shorter:
        match = max(longer, key=lambda other: fuzz.ratio(token, other))
        if token[0] != match[0] or min(len(token), len(match)) < 4 or fuzz.ratio(token, match) < 85:
            return False
        longer.remove(match)
    return all(len(token) == 1 or token in _FILLER for token in longer)


def _compatible(a: CanonicalEntity, b: CanonicalEntity) -> bool:
    country_a, country_b = a.country[0], b.country[0]
    if country_a and country_b and country_a != country_b:
        return False
    if _site_markers(a.normalized_key) != _site_markers(b.normalized_key):
        return False
    return _is_spelling_variant(a.normalized_key, b.normalized_key)


def resolve_entities(raw: Iterable[RawEntity]) -> list[CanonicalEntity]:
    """Group exact normalized keys, then fold near-duplicates into the most used spelling.

    Variants are compared with the group's representative only, never with each other,
    so a chain of small differences cannot join unrelated companies.
    """
    exact: dict[tuple[EntityType, str], CanonicalEntity] = {}
    for item in raw:
        name = " ".join(item.name.split())
        key = normalize_name(name) or name.upper()
        entity = exact.setdefault((item.entity_type, key), CanonicalEntity(item.entity_type, key))
        entity.names[name] += item.occurrences
        entity.source_ids.add(item.source_id)
        if item.country_code:
            entity.countries[(item.country_code, item.country_name)] += item.occurrences

    by_type: dict[EntityType, list[CanonicalEntity]] = defaultdict(list)
    for entity in exact.values():
        by_type[entity.entity_type].append(entity)

    resolved: list[CanonicalEntity] = []
    for entities in by_type.values():
        entities.sort(key=lambda e: (-e.weight, e.normalized_key))
        kept: list[CanonicalEntity] = []
        kept_keys: list[str] = []
        for entity in entities:
            candidates = process.extract(
                entity.normalized_key,
                kept_keys,
                scorer=fuzz.token_sort_ratio,
                score_cutoff=SIMILARITY_THRESHOLD,
                limit=None,
            )
            target = next((kept[i] for _, _, i in candidates if _compatible(kept[i], entity)), None)
            if target is None:
                kept.append(entity)
                kept_keys.append(entity.normalized_key)
            else:
                target.absorb(entity)
        resolved.extend(kept)
    return resolved
