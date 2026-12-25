-- Phase A: normalized analytical tables.
-- Populated by `python -m etl.normalize_permits`. The raw tables (permits,
-- permit_documents, scrape_checkpoints) are only ever read.

CREATE TABLE IF NOT EXISTS fx_rates (
    currency_code TEXT NOT NULL,
    rate_month DATE NOT NULL,
    usd_rate NUMERIC(20, 10) NOT NULL CHECK (usd_rate > 0),  -- USD per 1 unit of currency
    PRIMARY KEY (currency_code, rate_month)
);

CREATE TABLE IF NOT EXISTS canonical_entities (
    id BIGSERIAL PRIMARY KEY,
    entity_type TEXT NOT NULL CHECK (entity_type IN ('AGENT', 'SUPPLIER', 'MANUFACTURER')),
    canonical_name TEXT NOT NULL,
    normalized_key TEXT NOT NULL,
    country_code TEXT,
    country_name TEXT,
    source_ids BIGINT[] NOT NULL DEFAULT '{}',
    raw_variants TEXT[] NOT NULL DEFAULT '{}',
    CONSTRAINT uq_canonical_entities_type_key UNIQUE (entity_type, normalized_key)
);

CREATE TABLE IF NOT EXISTS normalized_permits (
    permit_id BIGINT PRIMARY KEY REFERENCES permits(id),
    import_permit_number TEXT,
    application_id TEXT,
    performa_invoice_number TEXT,
    esw_tracker_id TEXT,
    is_esw BOOLEAN NOT NULL DEFAULT FALSE,

    raw_agent_id BIGINT,
    canonical_agent_id BIGINT REFERENCES canonical_entities(id),
    raw_supplier_id BIGINT,
    canonical_supplier_id BIGINT REFERENCES canonical_entities(id),
    supplier_country_code TEXT,
    supplier_country_name TEXT,

    submodule_code TEXT,
    submodule_name TEXT,
    status_code TEXT,
    status_name TEXT,
    port_code TEXT,
    port_name TEXT,
    port_short TEXT,
    shipping_mode TEXT,
    payment_mode TEXT,

    original_currency TEXT,
    fx_rate_to_usd NUMERIC(20, 10),
    original_amount NUMERIC(20, 4),
    amount_usd NUMERIC(20, 4),
    product_subtotal_usd NUMERIC(20, 4),
    freight_usd NUMERIC(20, 4),
    freight_pct NUMERIC(12, 4),
    insurance_usd NUMERIC(20, 4),
    discount_usd NUMERIC(20, 4),
    ancillary_costs_usd NUMERIC(20, 4),
    line_item_count INTEGER NOT NULL DEFAULT 0,
    is_broker_intermediated BOOLEAN NOT NULL DEFAULT FALSE,

    requested_at TIMESTAMPTZ,
    assigned_at TIMESTAMPTZ,
    decision_at TIMESTAMPTZ,
    expiry_at TIMESTAMPTZ,
    clearance_hours NUMERIC(14, 6),
    decision_month DATE
);

CREATE TABLE IF NOT EXISTS normalized_products (
    product_id BIGINT PRIMARY KEY,
    brand_name TEXT,
    generic_name TEXT,
    full_item_name TEXT,
    product_status TEXT,
    inn_id BIGINT,
    inn_name TEXT,
    hs_code_id BIGINT,
    hs_code TEXT,
    product_category TEXT,
    pharmacological_class TEXT,
    atc_codes TEXT[] NOT NULL DEFAULT '{}',
    dosage_form TEXT,
    dosage_strength_raw TEXT,
    dosage_strength_val NUMERIC,
    dosage_unit TEXT,
    admin_route TEXT,
    storage_condition_raw TEXT,
    storage_class TEXT NOT NULL DEFAULT 'UNKNOWN'
        CHECK (storage_class IN ('COLD_CHAIN', 'FROZEN', 'AMBIENT', 'UNKNOWN')),
    shelf_life_str TEXT,
    intended_use TEXT,
    registration_date DATE,
    expiry_date DATE,
    is_expired BOOLEAN
);

CREATE TABLE IF NOT EXISTS normalized_line_items (
    line_item_id BIGINT PRIMARY KEY,
    permit_id BIGINT NOT NULL REFERENCES normalized_permits(permit_id),
    product_id BIGINT NOT NULL REFERENCES normalized_products(product_id),
    raw_manufacturer_id BIGINT,
    canonical_manufacturer_id BIGINT REFERENCES canonical_entities(id),
    manufacturer_country_id BIGINT,
    manufacturer_country_code TEXT,
    manufacturer_country_name TEXT,
    presentation_id BIGINT,
    is_accessory BOOLEAN NOT NULL DEFAULT FALSE,
    pack_size NUMERIC(18, 4) NOT NULL DEFAULT 1 CHECK (pack_size > 0),
    pack_unit TEXT NOT NULL DEFAULT 'UNIT',
    pack_parse_confidence TEXT NOT NULL DEFAULT 'FALLBACK'
        CHECK (pack_parse_confidence IN ('EXACT', 'REGEX', 'FALLBACK')),
    quantity NUMERIC(20, 4),
    original_unit_price NUMERIC(20, 6),
    unit_price_usd NUMERIC(20, 6),
    base_unit_price_usd NUMERIC(24, 10),
    line_amount_usd NUMERIC(20, 4),
    decision_month DATE
);

CREATE INDEX IF NOT EXISTS idx_np_decision_month ON normalized_permits (decision_month);
CREATE INDEX IF NOT EXISTS idx_np_decision_at ON normalized_permits (decision_at DESC);
CREATE INDEX IF NOT EXISTS idx_np_agent ON normalized_permits (canonical_agent_id);
CREATE INDEX IF NOT EXISTS idx_np_supplier ON normalized_permits (canonical_supplier_id);
CREATE INDEX IF NOT EXISTS idx_np_status ON normalized_permits (status_code);
CREATE INDEX IF NOT EXISTS idx_np_submodule ON normalized_permits (submodule_code);
CREATE INDEX IF NOT EXISTS idx_np_port ON normalized_permits (port_short);
CREATE INDEX IF NOT EXISTS idx_np_amount_usd ON normalized_permits (amount_usd DESC);

CREATE INDEX IF NOT EXISTS idx_nprod_storage ON normalized_products (storage_class);
CREATE INDEX IF NOT EXISTS idx_nprod_dosage_form ON normalized_products (dosage_form);
CREATE INDEX IF NOT EXISTS idx_nprod_inn ON normalized_products (inn_name);

CREATE INDEX IF NOT EXISTS idx_nli_permit ON normalized_line_items (permit_id);
CREATE INDEX IF NOT EXISTS idx_nli_decision_month ON normalized_line_items (decision_month);
CREATE INDEX IF NOT EXISTS idx_nli_manufacturer ON normalized_line_items (canonical_manufacturer_id);
CREATE INDEX IF NOT EXISTS idx_nli_product ON normalized_line_items (product_id);
CREATE INDEX IF NOT EXISTS idx_nli_product_pack ON normalized_line_items (product_id, presentation_id, pack_size);

-- ---------------------------------------------------------------------------
-- Dashboard summary views, refreshed at the end of etl.normalize_permits.
-- decision_month stays in every view so date-range filters never need the base tables.
-- ---------------------------------------------------------------------------

CREATE MATERIALIZED VIEW IF NOT EXISTS mv_monthly_trends AS
SELECT
    decision_month,
    submodule_code,
    submodule_name,
    port_short,
    payment_mode,
    original_currency,
    COUNT(*)::bigint AS permit_count,
    SUM(line_item_count)::bigint AS line_item_count,
    COALESCE(SUM(amount_usd), 0) AS amount_usd,
    COALESCE(SUM(original_amount), 0) AS original_amount,
    COALESCE(SUM(freight_usd), 0) AS freight_usd
FROM normalized_permits
GROUP BY 1, 2, 3, 4, 5, 6;

CREATE INDEX IF NOT EXISTS idx_mv_monthly_trends_month ON mv_monthly_trends (decision_month);

CREATE MATERIALIZED VIEW IF NOT EXISTS mv_geo_flows AS
SELECT
    li.decision_month,
    np.submodule_code,
    li.manufacturer_country_code,
    li.manufacturer_country_name,
    COUNT(*)::bigint AS line_item_count,
    COUNT(DISTINCT li.permit_id)::bigint AS permit_count,
    COALESCE(SUM(li.line_amount_usd), 0) AS amount_usd,
    COALESCE(SUM(li.line_amount_usd) FILTER (
        WHERE li.manufacturer_country_code <> np.supplier_country_code), 0) AS broker_amount_usd
FROM normalized_line_items li
JOIN normalized_permits np USING (permit_id)
GROUP BY 1, 2, 3, 4;

CREATE INDEX IF NOT EXISTS idx_mv_geo_flows_month ON mv_geo_flows (decision_month);

CREATE MATERIALIZED VIEW IF NOT EXISTS mv_sankey_flows AS
SELECT
    li.decision_month,
    np.submodule_code,
    np.submodule_name,
    li.manufacturer_country_code,
    li.manufacturer_country_name,
    np.supplier_country_code,
    np.supplier_country_name,
    np.port_short,
    COUNT(*)::bigint AS line_item_count,
    COALESCE(SUM(li.line_amount_usd), 0) AS amount_usd
FROM normalized_line_items li
JOIN normalized_permits np USING (permit_id)
GROUP BY 1, 2, 3, 4, 5, 6, 7, 8;

CREATE INDEX IF NOT EXISTS idx_mv_sankey_flows_month ON mv_sankey_flows (decision_month);

CREATE MATERIALIZED VIEW IF NOT EXISTS mv_category_hierarchy AS
SELECT
    li.decision_month,
    np.submodule_code,
    np.submodule_name,
    p.product_category,
    p.pharmacological_class,
    p.inn_name,
    li.manufacturer_country_code,
    COUNT(*)::bigint AS line_item_count,
    COALESCE(SUM(li.line_amount_usd), 0) AS amount_usd
FROM normalized_line_items li
JOIN normalized_permits np USING (permit_id)
JOIN normalized_products p USING (product_id)
GROUP BY 1, 2, 3, 4, 5, 6, 7;

CREATE INDEX IF NOT EXISTS idx_mv_category_hierarchy_month ON mv_category_hierarchy (decision_month);
