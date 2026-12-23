"""Labels for source IDs that the API returns without a name.

The permits payload carries only `manufacturer.countryID` and `product.productCategoryID`.
"""

# countryID -> (ISO 3166-1 alpha-2, name). Taken from the supplier addresses in the same
# payloads, which do carry both the ID and the country object.
COUNTRIES: dict[int, tuple[str, str]] = {
    11: ("AR", "Argentina"),
    15: ("AU", "Australia"),
    17: ("AT", "Austria"),
    21: ("BD", "Bangladesh"),
    25: ("BE", "Belgium"),
    33: ("BR", "Brazil"),
    36: ("BG", "Bulgaria"),
    41: ("CA", "Canada"),
    48: ("CN", "China"),
    56: ("CR", "Costa Rica"),
    63: ("CY", "Cyprus"),
    65: ("DK", "Denmark"),
    69: ("DO", "Dominican Republic"),
    73: ("EG", "Egypt"),
    81: ("FI", "Finland"),
    82: ("FR", "France"),
    89: ("DE", "Germany"),
    92: ("GR", "Greece"),
    104: ("HK", "Hong Kong"),
    105: ("HU", "Hungary"),
    107: ("IN", "India"),
    108: ("ID", "Indonesia"),
    111: ("IE", "Ireland"),
    112: ("IL", "Israel"),
    113: ("IT", "Italy"),
    115: ("JP", "Japan"),
    116: ("JO", "Jordan"),
    118: ("KE", "Kenya"),
    121: ("KR", "South Korea"),
    122: ("KW", "Kuwait"),
    130: ("LI", "Liechtenstein"),
    131: ("LT", "Lithuania"),
    132: ("LU", "Luxembourg"),
    137: ("MY", "Malaysia"),
    146: ("MX", "Mexico"),
    159: ("NL", "Netherlands"),
    170: ("NO", "Norway"),
    172: ("PK", "Pakistan"),
    174: ("PS", "Palestine"),
    179: ("PH", "Philippines"),
    180: ("PL", "Poland"),
    181: ("PT", "Portugal"),
    185: ("RO", "Romania"),
    186: ("RU", "Russia"),
    190: ("SA", "Saudi Arabia"),
    195: ("SG", "Singapore"),
    197: ("SI", "Slovenia"),
    200: ("ZA", "South Africa"),
    201: ("ES", "Spain"),
    211: ("SE", "Sweden"),
    212: ("CH", "Switzerland"),
    214: ("TW", "Taiwan"),
    216: ("TZ", "Tanzania"),
    217: ("TH", "Thailand"),
    224: ("TR", "Turkey"),
    230: ("AE", "United Arab Emirates"),
    231: ("GB", "United Kingdom"),
    232: ("US", "United States"),
    239: ("VN", "Vietnam"),
    247: ("TW", "Taiwan"),
    248: ("US", "United States"),
    249: ("AE", "United Arab Emirates"),
    250: ("GB", "United Kingdom"),
    251: ("KR", "South Korea"),
    252: ("NL", "Netherlands"),
    254: ("CZ", "Czechia"),
    258: ("KP", "North Korea"),
    259: ("SK", "Slovakia"),
}

_NAME_BY_CODE = {code: name for code, name in COUNTRIES.values()} | {"ET": "Ethiopia"}


def supplier_country(code: str | None, name: str | None) -> tuple[str | None, str | None]:
    """One name per country: the source has both "Taiwan" and "Taiwan (Province of China)"."""
    if not code or not code.strip():
        return None, None
    code = code.strip().upper()
    return code, _NAME_BY_CODE.get(code, (name or code).strip())


def manufacturer_country(country_id: int | None) -> tuple[str | None, str | None]:
    """Country of a manufacturer, or (None, None) when the source does not really say.

    ID 1 (Ethiopia) is the source's unset default: every manufacturer that carries it is a
    foreign company (Shanghai General, CSPC, MSD, ...), so it is treated as unknown.
    """
    return COUNTRIES.get(country_id or 0, (None, None))


# productCategoryID -> label. The IDs follow the GMDN device categories shifted by one
# (ID 2 = GMDN 01), which matches the products filed under each of them.
PRODUCT_CATEGORIES: dict[int, str] = {
    1: "Medicines",
    2: "Active Implantable Devices",
    3: "Anaesthetic & Respiratory Devices",
    4: "Dental Devices",
    5: "Electromechanical Medical Devices",
    6: "Hospital Hardware",
    7: "In Vitro Diagnostics",
    8: "Non-active Implantable Devices",
    9: "Ophthalmic & Optical Devices",
    10: "Reusable Devices",
    11: "Single-use Devices",
    12: "Assistive Products",
    13: "Diagnostic & Therapeutic Radiation Devices",
    14: "Complementary Therapy Devices",
    15: "Biologically Derived Devices",
    16: "Healthcare Facility Products",
    17: "Laboratory Equipment",
    18: "Other Devices",
}
_MEDICAL_DEVICE_TYPE = 5


def product_category(category_id: int | None, product_type_id: int | None) -> str:
    if category_id in PRODUCT_CATEGORIES:
        return PRODUCT_CATEGORIES[category_id]
    return "Uncategorized Devices" if product_type_id == _MEDICAL_DEVICE_TYPE else "Medicines"


# adminRouteID is also unnamed in the payload; only IDs whose products leave no doubt are labelled.
ADMIN_ROUTES: dict[int, str] = {91: "Oral"}


def admin_route(route_id: int | None) -> str | None:
    return None if route_id is None else ADMIN_ROUTES.get(route_id, f"Route {route_id}")
