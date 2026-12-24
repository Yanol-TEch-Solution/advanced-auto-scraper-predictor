-- The source has only ID numbers for product categories and pharmacological classes, never a name.
-- Products are shown by the names that are recorded: generic name, brand name and dosage form.
DROP MATERIALIZED VIEW IF EXISTS mv_category_hierarchy;
ALTER TABLE normalized_products
    DROP COLUMN IF EXISTS product_category,
    DROP COLUMN IF EXISTS pharmacological_class;

-- One row per permit line with everything the medicine and device pages filter or group by.
-- A key ignores upper case and repeated spaces only; the name is the most used recorded spelling.
-- Keys use the C collation because they are grouped by all the time and never shown in order.
CREATE MATERIALIZED VIEW IF NOT EXISTS mv_product_lines AS
WITH keyed AS (
    SELECT product_id, brand_name, generic_name, dosage_form, dosage_strength_raw, dosage_unit,
           upper(btrim(regexp_replace(generic_name, '\s+', ' ', 'g'))) COLLATE "C" AS name_key,
           upper(btrim(regexp_replace(brand_name, '\s+', ' ', 'g'))) COLLATE "C" AS brand_key
    FROM normalized_products
),
names AS (
    SELECT name_key, mode() WITHIN GROUP (ORDER BY generic_name) AS name
    FROM keyed JOIN normalized_line_items USING (product_id) WHERE name_key IS NOT NULL GROUP BY 1
),
brands AS (
    SELECT brand_key, mode() WITHIN GROUP (ORDER BY brand_name) AS brand
    FROM keyed JOIN normalized_line_items USING (product_id) WHERE brand_key IS NOT NULL GROUP BY 1
)
SELECT
    li.line_item_id, li.permit_id, li.product_id, li.decision_month,
    np.submodule_code, np.submodule_name, np.port_short, np.original_currency,
    k.name_key, n.name, k.brand_key, b.brand,
    k.dosage_form, k.dosage_strength_raw, k.dosage_unit,
    np.canonical_agent_id AS agent_id, np.canonical_supplier_id AS supplier_id,
    li.canonical_manufacturer_id AS manufacturer_id,
    li.manufacturer_country_code, li.manufacturer_country_name,
    li.pack_size, li.pack_unit, li.quantity, li.original_unit_price, li.unit_price_usd, li.line_amount_usd
FROM normalized_line_items li
JOIN normalized_permits np USING (permit_id)
JOIN keyed k USING (product_id)
LEFT JOIN names n USING (name_key)
LEFT JOIN brands b USING (brand_key);

CREATE UNIQUE INDEX IF NOT EXISTS idx_mv_product_lines_id ON mv_product_lines (line_item_id);
CREATE INDEX IF NOT EXISTS idx_mv_product_lines_name ON mv_product_lines (submodule_code, name_key);
CREATE INDEX IF NOT EXISTS idx_mv_product_lines_brand ON mv_product_lines (submodule_code, brand_key);
CREATE INDEX IF NOT EXISTS idx_mv_product_lines_month ON mv_product_lines (submodule_code, decision_month);
