CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS idx_permits_status_code
    ON permits ((summary_raw->>'importPermitStatusCode'));
CREATE INDEX IF NOT EXISTS idx_permits_submodule
    ON permits ((summary_raw->>'submoduleTypeCode'));
CREATE INDEX IF NOT EXISTS idx_permits_port
    ON permits ((summary_raw->>'portOfEntrySH'));
CREATE INDEX IF NOT EXISTS idx_permits_shipping
    ON permits ((summary_raw->>'shippingMethodSH'));
CREATE INDEX IF NOT EXISTS idx_permits_payment
    ON permits ((summary_raw->>'paymentModeSH'));
CREATE INDEX IF NOT EXISTS idx_permits_decision_date
    ON permits ((summary_raw->>'decisionDate') DESC);
CREATE INDEX IF NOT EXISTS idx_permits_requested_date
    ON permits ((summary_raw->>'requestedDate') DESC);
CREATE INDEX IF NOT EXISTS idx_permits_amount
    ON permits (((summary_raw->>'amount')::numeric) DESC);

CREATE INDEX IF NOT EXISTS idx_permits_search_trgm
    ON permits USING GIN (
        (
            COALESCE(import_permit_number, '') || ' ' ||
            COALESCE(application_id, '') || ' ' ||
            COALESCE(summary_raw->>'performaInvoiceNumber', '') || ' ' ||
            COALESCE(summary_raw->>'agentName', '') || ' ' ||
            COALESCE(summary_raw->>'supplierName', '')
        ) gin_trgm_ops
    );
