-- Page visits are kept in audit_logs next to the API requests, with the browser that made them.
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS user_agent TEXT;
