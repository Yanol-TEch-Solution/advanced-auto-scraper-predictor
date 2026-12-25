CREATE EXTENSION IF NOT EXISTS vector;

-- 1. Line-Item Fair Price & Anomaly Predictions (#17, #18)
CREATE TABLE IF NOT EXISTS ml_line_item_predictions (
    line_item_id            BIGINT PRIMARY KEY REFERENCES normalized_line_items(line_item_id) ON DELETE CASCADE,
    permit_id               BIGINT NOT NULL REFERENCES normalized_permits(permit_id) ON DELETE CASCADE,
    pricing_confidence      TEXT NOT NULL CHECK (pricing_confidence IN ('HIGH', 'MEDIUM', 'LOW')),
    predicted_p10_usd       NUMERIC(24, 10) NOT NULL,
    predicted_p50_usd       NUMERIC(24, 10) NOT NULL,
    predicted_p90_usd       NUMERIC(24, 10) NOT NULL,
    price_deviation_ratio   NUMERIC(20, 4),
    anomaly_score           NUMERIC(5, 2) NOT NULL,
    is_price_anomaly        BOOLEAN NOT NULL DEFAULT FALSE,
    anomaly_reasons         TEXT[] NOT NULL DEFAULT '{}',
    model_version           TEXT NOT NULL,
    scored_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ml_item_anomaly ON ml_line_item_predictions(is_price_anomaly, anomaly_score DESC);
CREATE INDEX IF NOT EXISTS idx_ml_item_permit ON ml_line_item_predictions(permit_id);

-- 2. Permit-Level Anomaly, Split-Order, Freight & Auditor Feedback (#18, #19, #24, #32)
CREATE TABLE IF NOT EXISTS ml_permit_scores (
    permit_id               BIGINT PRIMARY KEY REFERENCES normalized_permits(permit_id) ON DELETE CASCADE,
    expected_freight_pct    NUMERIC(12, 4),
    freight_anomaly_flag    BOOLEAN NOT NULL DEFAULT FALSE,
    split_order_flag        BOOLEAN NOT NULL DEFAULT FALSE,
    max_item_anomaly_score  NUMERIC(5, 2) NOT NULL DEFAULT 0,
    anomaly_drivers         JSONB NOT NULL DEFAULT '[]'::jsonb,
    auditor_feedback        TEXT CHECK (auditor_feedback IN ('CONFIRMED', 'FALSE_POSITIVE')),
    feedback_note           TEXT,
    feedback_by             BIGINT REFERENCES users(id) ON DELETE SET NULL,
    feedback_at             TIMESTAMPTZ,
    model_version           TEXT NOT NULL,
    scored_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ml_permit_watchlist ON ml_permit_scores(max_item_anomaly_score DESC, split_order_flag, freight_anomaly_flag);

-- 3. Demand Forecasts (#22 — uses generic_name / inn_name & submodule_code)
CREATE TABLE IF NOT EXISTS ml_demand_forecasts (
    id                  BIGSERIAL PRIMARY KEY,
    series_type         TEXT NOT NULL CHECK (series_type IN ('INN', 'GENERIC', 'SUBMODULE')),
    series_key          TEXT NOT NULL,
    series_label        TEXT NOT NULL,
    forecast_month      DATE NOT NULL,
    predicted_qty       NUMERIC(18, 2) NOT NULL,
    qty_low             NUMERIC(18, 2) NOT NULL,
    qty_high            NUMERIC(18, 2) NOT NULL,
    predicted_usd       NUMERIC(18, 2) NOT NULL,
    model_version       TEXT NOT NULL,
    generated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (series_type, series_key, forecast_month)
);

-- 4. Importer Reorder Timing Predictions (#23)
CREATE TABLE IF NOT EXISTS ml_reorder_predictions (
    id                          BIGSERIAL PRIMARY KEY,
    canonical_agent_id          BIGINT NOT NULL REFERENCES canonical_entities(id) ON DELETE CASCADE,
    product_id                  BIGINT NOT NULL REFERENCES normalized_products(product_id) ON DELETE CASCADE,
    order_count                 INT NOT NULL,
    last_order_date             DATE NOT NULL,
    median_interval_days        INT NOT NULL,
    predicted_next_order_date   DATE NOT NULL,
    days_overdue                INT NOT NULL,
    confidence                  TEXT NOT NULL CHECK (confidence IN ('HIGH', 'MEDIUM', 'LOW')),
    generated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (canonical_agent_id, product_id)
);
CREATE INDEX IF NOT EXISTS idx_ml_reorder_agent ON ml_reorder_predictions(canonical_agent_id, days_overdue DESC);

-- 5. Predicted HS Code for Products Missing HS Code (#27)
CREATE TABLE IF NOT EXISTS ml_product_classifications (
    product_id              BIGINT PRIMARY KEY REFERENCES normalized_products(product_id) ON DELETE CASCADE,
    predicted_hs_code       TEXT NOT NULL,
    confidence              NUMERIC(5, 4) NOT NULL,
    model_version           TEXT NOT NULL,
    scored_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Alternative Supplier Rankings & SQL Co-Occurrence (#29 — no fake approval_rate)
CREATE TABLE IF NOT EXISTS ml_supplier_recommendations (
    id                      BIGSERIAL PRIMARY KEY,
    product_id              BIGINT NOT NULL REFERENCES normalized_products(product_id) ON DELETE CASCADE,
    pack_size               NUMERIC(18, 4) NOT NULL,
    canonical_supplier_id   BIGINT NOT NULL REFERENCES canonical_entities(id) ON DELETE CASCADE,
    sample_count            INT NOT NULL CHECK (sample_count >= 3),
    median_base_price_usd   NUMERIC(24, 10) NOT NULL,
    avg_freight_pct         NUMERIC(12, 4),
    rank_score              NUMERIC(10, 4) NOT NULL,
    generated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (product_id, pack_size, canonical_supplier_id)
);
CREATE INDEX IF NOT EXISTS idx_ml_sup_rec_prod ON ml_supplier_recommendations(product_id, pack_size, rank_score DESC);

CREATE TABLE IF NOT EXISTS ml_product_cooccurrence (
    product_id          BIGINT NOT NULL REFERENCES normalized_products(product_id) ON DELETE CASCADE,
    related_product_id  BIGINT NOT NULL REFERENCES normalized_products(product_id) ON DELETE CASCADE,
    co_count            INT NOT NULL,
    confidence          NUMERIC(5, 4) NOT NULL,
    PRIMARY KEY (product_id, related_product_id)
);

-- 7. Semantic Search Vector Embeddings (#28 — 384-dim bge-small-en-v1.5)
CREATE TABLE IF NOT EXISTS product_embeddings (
    product_id      BIGINT PRIMARY KEY REFERENCES normalized_products(product_id) ON DELETE CASCADE,
    search_text     TEXT NOT NULL,
    embedding       vector(384) NOT NULL,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_product_embeddings_hnsw
ON product_embeddings USING hnsw (embedding vector_cosine_ops);

-- 8. Cached Executive AI Briefings (#31)
CREATE TABLE IF NOT EXISTS ml_executive_briefings (
    id                  BIGSERIAL PRIMARY KEY,
    period_label        TEXT NOT NULL,
    briefing_markdown   TEXT NOT NULL,
    metrics_snapshot    JSONB NOT NULL,
    model_name          TEXT NOT NULL,
    generated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Model Registry & PSI Drift (#32)
CREATE TABLE IF NOT EXISTS ml_model_registry (
    id              BIGSERIAL PRIMARY KEY,
    model_name      TEXT NOT NULL,
    version         TEXT NOT NULL,
    metrics         JSONB NOT NULL,
    artifact_path   TEXT NOT NULL,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    trained_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (model_name, version)
);

-- 10. Flattened Read-Only AI Views (for qwen3:4b Text-to-SQL)
CREATE OR REPLACE VIEW v_ai_permits AS
SELECT
    p.permit_id,
    p.import_permit_number,
    p.application_id,
    p.performa_invoice_number,
    p.is_esw,
    ag.canonical_name AS agent_name,
    sp.canonical_name AS supplier_name,
    p.supplier_country_name,
    p.submodule_code,
    p.submodule_name,
    p.status_code,
    p.port_short AS port,
    p.shipping_mode,
    p.payment_mode,
    p.original_currency,
    p.amount_usd,
    p.freight_usd,
    p.freight_pct,
    p.line_item_count,
    p.is_broker_intermediated,
    p.requested_at,
    p.decision_at,
    p.decision_month,
    ms.expected_freight_pct,
    ms.freight_anomaly_flag,
    ms.split_order_flag,
    ms.max_item_anomaly_score,
    ms.anomaly_drivers
FROM normalized_permits p
LEFT JOIN canonical_entities ag ON p.canonical_agent_id = ag.id
LEFT JOIN canonical_entities sp ON p.canonical_supplier_id = sp.id
LEFT JOIN ml_permit_scores ms ON p.permit_id = ms.permit_id;

CREATE OR REPLACE VIEW v_ai_line_items AS
SELECT
    li.line_item_id,
    li.permit_id,
    np.import_permit_number,
    np.decision_month,
    np.port_short AS port,
    np.submodule_code,
    ag.canonical_name AS agent_name,
    sp.canonical_name AS supplier_name,
    np.supplier_country_name,
    mf.canonical_name AS manufacturer_name,
    li.manufacturer_country_name,
    pr.product_id,
    pr.brand_name,
    pr.generic_name,
    pr.inn_name,
    pr.hs_code,
    pr.hs_code_id,
    pc.predicted_hs_code,
    pr.dosage_form,
    pr.dosage_strength_raw,
    pr.storage_class,
    li.presentation_id,
    li.is_accessory,
    li.pack_size,
    li.pack_unit,
    li.quantity,
    li.unit_price_usd,
    li.base_unit_price_usd,
    li.line_amount_usd,
    mp.pricing_confidence,
    mp.predicted_p50_usd AS fair_base_price_usd,
    mp.price_deviation_ratio,
    mp.anomaly_score,
    mp.is_price_anomaly
FROM normalized_line_items li
JOIN normalized_permits np ON li.permit_id = np.permit_id
LEFT JOIN normalized_products pr ON li.product_id = pr.product_id
LEFT JOIN ml_product_classifications pc ON pr.product_id = pc.product_id
LEFT JOIN canonical_entities ag ON np.canonical_agent_id = ag.id
LEFT JOIN canonical_entities sp ON np.canonical_supplier_id = sp.id
LEFT JOIN canonical_entities mf ON li.canonical_manufacturer_id = mf.id
LEFT JOIN ml_line_item_predictions mp ON li.line_item_id = mp.line_item_id;

-- 11. Restricted Read-Only Role for AI Chatbot
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'efda_ai_readonly') THEN
        -- No password here: this file is in git. Without one nobody can log in with the role.
        CREATE ROLE efda_ai_readonly WITH LOGIN;
    END IF;
END $$;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM efda_ai_readonly;
GRANT USAGE ON SCHEMA public TO efda_ai_readonly;
GRANT SELECT ON v_ai_permits, v_ai_line_items, ml_demand_forecasts, ml_supplier_recommendations, ml_reorder_predictions, ml_executive_briefings, product_embeddings TO efda_ai_readonly;
