-- Every figure must come from the permits themselves. The source has no exchange rates, so
-- amount_usd is filled only for permits priced in USD and nothing is converted.
DROP TABLE IF EXISTS fx_rates;
ALTER TABLE normalized_permits DROP COLUMN IF EXISTS fx_rate_to_usd;
