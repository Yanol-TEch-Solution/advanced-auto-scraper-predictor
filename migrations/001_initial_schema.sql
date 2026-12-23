CREATE TABLE IF NOT EXISTS scrape_checkpoints (
    job_name TEXT PRIMARY KEY,
    last_offset INTEGER NOT NULL DEFAULT 0,
    total_records INTEGER,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS permits (
    id BIGINT PRIMARY KEY,
    row_guid TEXT,
    import_permit_number TEXT,
    application_id TEXT,
    esw_tracker_id TEXT,
    summary_raw JSONB NOT NULL,
    detail_raw JSONB,
    detail_status TEXT NOT NULL DEFAULT 'PENDING',
    detail_attempts INTEGER NOT NULL DEFAULT 0,
    detail_last_error TEXT,
    detail_fetched_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_permits_detail_status ON permits (detail_status);
CREATE INDEX IF NOT EXISTS idx_permits_application_id ON permits (application_id);
CREATE INDEX IF NOT EXISTS idx_permits_import_permit_number ON permits (import_permit_number);

CREATE TABLE IF NOT EXISTS permit_documents (
    id BIGSERIAL PRIMARY KEY,
    permit_id BIGINT NOT NULL REFERENCES permits(id) ON DELETE CASCADE,
    doc_type TEXT NOT NULL DEFAULT 'ESW_PROFORMA',
    source_url TEXT NOT NULL,
    file_path TEXT,
    file_size BIGINT,
    sha256 TEXT,
    status TEXT NOT NULL DEFAULT 'PENDING',
    attempts INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    downloaded_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_permit_documents_permit_type UNIQUE (permit_id, doc_type)
);

CREATE INDEX IF NOT EXISTS idx_permit_documents_status ON permit_documents (status);
