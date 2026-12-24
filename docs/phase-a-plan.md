# PHASE A IMPLEMENTATION PLAN (PRE-ML ANALYTICS & SECURE PLATFORM)
## Target Hardware: 16 GB RAM / 50–80 GB Free Disk Laptop

> **STRICT RULES FOR CODING AGENT:**
> 1. **PHASE A ONLY:** Implement ONLY the secure FastAPI backend, PostgreSQL normalized tables, data-cleaning ETL, Next.js Server Actions + Route Groups, and all 16 Pre-ML analytics & 18 chart types. **DO NOT** implement ML training, Ollama, `pgvector`, gRPC, or GraphQL in this phase.
> 2. **ORIGINAL DATA UNTOUCHED:** Never modify, update, or delete rows in `permits`, `permit_documents`, or `scrape_checkpoints`. Read `permits` as strictly READ-ONLY.
> 3. **NEXT.JS ARCHITECTURE:**
>    - **NO direct PostgreSQL access in `web/`:** Remove `pg`, `@types/pg`, `web/src/lib/db.ts`, and `DATABASE_URL` from `web/.env.local`.
>    - **USE MODULAR SERVER ACTIONS (`"use server"`)** in `web/src/actions/*.actions.ts` validated with **Zod** and returning `ActionResult<T>`.
>    - **NO API ROUTE HANDLERS (`src/app/api/**`)** EXCEPT `src/app/api/exports/csv/route.ts` (for browser CSV download streaming).
>    - **USE ROUTE GROUPS:** `(auth)`, `(dashboard)`, `(admin)`.
> 4. **16 GB RAM SAFETY:** All ETL scripts MUST stream in chunks of `500` rows using server-side cursors—never load all 30,654 `detail_raw` JSONs into Python memory at once.

---

## 1. Folder Structure (Additions & Refactors)

```text
efda-scrapper/
├── migrations/
│   ├── 001_initial_schema.sql            # (Existing raw scraped tables — READ-ONLY)
│   ├── 002_web_indexes.sql               # (Existing raw indexes)
│   ├── 003_normalized_analytics.sql      # NEW: fx_rates, canonical_entities, normalized_permits, normalized_products, normalized_line_items, summary views
│   └── 004_auth_audit.sql                # NEW: users, refresh_sessions, audit_logs
│
├── etl/                                  # NEW: Safe, chunked Read-Only Raw -> Normalized ETL
│   ├── __init__.py
│   ├── fx_loader.py                      # Seeds historical USD/EUR/GBP/CNY/INR/ETB/CHF/AED rates
│   ├── pack_parser.py                    # Parses pack_size, pack_unit, dosage_strength, storage_class
│   ├── entity_resolver.py                # Deduplicates company names via rapidfuzz into canonical_entities
│   ├── normalize_permits.py              # Streams 500 rows/batch from `permits` -> normalized_* tables
│   └── seed_admin.py                     # CLI to create initial ADMIN user + TOTP QR setup URI
│
├── backend/                              # NEW: Single FastAPI Service (REST JSON ONLY)
│   ├── __init__.py
│   ├── main.py                           # App lifespan, CORS, rate-limit & audit middleware
│   ├── core/
│   │   ├── config.py                     # Env settings (DATABASE_URL, JWT keys, cookie flags)
│   │   ├── security.py                   # Argon2id hashing, RS256/HS256 JWT (10m), TOTP MFA (pyotp)
│   │   ├── rate_limit.py                 # In-memory sliding window rate limiter (zero extra RAM/Redis needed)
│   │   ├── audit.py                      # Writes immutable audit_logs
│   │   └── exceptions.py                 # Unified JSON error envelope
│   ├── db/
│   │   └── pool.py                       # psycopg3 AsyncConnectionPool (min=2, max=8 for 16GB laptop)
│   ├── schemas/                          # Strict Pydantic v2 DTOs + PII masking
│   ├── repositories/                     # Strictly parameterized SQL queries + ORDER BY allowlists
│   ├── services/                         # RBAC checks, PII redaction for VIEWER, CSV streaming
│   └── routers/
│       ├── health.py
│       ├── auth.py                       # /api/v1/auth/{login,mfa-verify,refresh,logout,me}
│       ├── permits.py                    # /api/v1/permits/*
│       ├── analytics.py                  # /api/v1/analytics/* (all Pre-ML chart endpoints)
│       ├── entities.py                   # /api/v1/entities/* (360° Agent/Supplier/Mfg/Product profiles)
│       └── admin.py                      # /api/v1/admin/* (Users, Roles, Audit Logs)
│
├── tests/
│   ├── test_pack_parser.py
│   ├── test_entity_resolver.py
│   ├── test_auth_security.py
│   ├── test_rbac_masking.py
│   └── test_analytics_queries.py
│
└── web/                                  # REFACTORED: Next.js 16 (Server Actions + Route Groups)
    ├── .env.local                        # BACKEND_API_URL=http://127.0.0.1:8000
    └── src/
        ├── middleware.ts                 # Redirects unauthenticated users -> /login
        ├── lib/
        │   ├── backend-fetch.ts          # Server-only fetch forwarding HttpOnly cookies
        │   ├── action-result.ts          # ActionResult<T> discriminated union
        │   ├── types.ts
        │   └── validators/               # Zod schemas for every Server Action
        ├── actions/
        │   ├── auth.actions.ts
        │   ├── permits.actions.ts
        │   ├── analytics.actions.ts
        │   ├── entities.actions.ts
        │   └── admin.actions.ts
        ├── app/
        │   ├── (auth)/login/page.tsx
        │   ├── (dashboard)/
        │   │   ├── layout.tsx
        │   │   ├── page.tsx              # Permits Explorer (TanStack Table + Server Actions)
        │   │   ├── permits/[id]/page.tsx # Full Permit Detail + Pack-Normalized Items + CompleteJsonExplorer
        │   │   ├── analytics/page.tsx    # 16 Pre-ML Features & 18 Chart Types Dashboard
        │   │   └── entities/{agents,suppliers,manufacturers,products}/[id]/page.tsx
        │   ├── (admin)/
        │   │   ├── layout.tsx
        │   │   └── admin/{users,audit}/page.tsx
        │   └── api/exports/csv/route.ts  # ONLY Route Handler (streams CSV from FastAPI)
        └── components/charts/            # Custom ECharts (useRef+ResizeObserver) + dynamic react-globe.gl
2. Database Migrations
2.1 migrations/004_auth_audit.sql
users: id, email (UNIQUE), full_name, password_hash (Argon2id), role (VIEWER | ANALYST | DATA_SCIENTIST | ADMIN), totp_secret, mfa_enabled, is_active, failed_attempts, locked_until, created_at, updated_at.
refresh_sessions: id (UUID), user_id, family_id (UUID), token_hash (SHA-256 UNIQUE), expires_at, revoked_at, ip_address, user_agent, created_at.
audit_logs: id, user_id, user_email, user_role, ip_address, method, path, action_name, query_summary (JSONB), status_code, latency_ms, created_at.
2.2 migrations/003_normalized_analytics.sql
Create clean normalized analytical tables populated by etl/normalize_permits.py (never altering permits):
fx_rates(currency_code, rate_month, usd_rate) — PK (currency_code, rate_month).
canonical_entities(id, entity_type, canonical_name, normalized_key, country_code, country_name, source_ids BIGINT[], raw_variants TEXT[]) — entity_type in ('AGENT','SUPPLIER','MANUFACTURER'), UNIQUE (entity_type, normalized_key).
normalized_permits:
permit_id (BIGINT PRIMARY KEY REFERENCES permits(id)), import_permit_number, application_id, performa_invoice_number, esw_tracker_id, is_esw
raw_agent_id, canonical_agent_id, raw_supplier_id, canonical_supplier_id, supplier_country_code, supplier_country_name
submodule_code, submodule_name, status_code, status_name, port_code, port_name, port_short, shipping_mode, payment_mode
original_currency, fx_rate_to_usd, original_amount, amount_usd, product_subtotal_usd, freight_usd, freight_pct, insurance_usd, discount_usd, ancillary_costs_usd, line_item_count, is_broker_intermediated (BOOLEAN: true if any item's manufacturer_country_code != supplier_country_code)
requested_at, assigned_at, decision_at, expiry_at, clearance_hours, decision_month (DATE)
normalized_products:
product_id (BIGINT PRIMARY KEY), brand_name, generic_name, full_item_name, product_status, inn_id, inn_name, hs_code_id, hs_code, product_category, pharmacological_class, atc_codes TEXT[], dosage_form, dosage_strength_raw, dosage_strength_val NUMERIC, dosage_unit, admin_route, storage_condition_raw, storage_class (COLD_CHAIN | FROZEN | AMBIENT | UNKNOWN), shelf_life_str, intended_use, registration_date, expiry_date, is_expired
normalized_line_items:
line_item_id (BIGINT PRIMARY KEY), permit_id, product_id, raw_manufacturer_id, canonical_manufacturer_id, manufacturer_country_id, manufacturer_country_code, manufacturer_country_name, presentation_id, is_accessory
pack_size NUMERIC(18,4) DEFAULT 1, pack_unit TEXT DEFAULT 'UNIT', pack_parse_confidence (EXACT | REGEX | FALLBACK)
quantity, original_unit_price, unit_price_usd, base_unit_price_usd (unit_price_usd / pack_size), line_amount_usd, decision_month
Create B-tree indexes on decision_month, canonical_agent_id, canonical_supplier_id, canonical_manufacturer_id, product_id, (product_id, presentation_id, pack_size), status_code, submodule_code, port_short, storage_class.
Create PostgreSQL Materialized Views (mv_monthly_trends, mv_geo_flows, mv_sankey_flows, mv_category_hierarchy) refreshed at the end of normalize_permits.py so dashboard charts load in < 10 ms without heavy runtime GROUP BYs.
3. ETL Pipeline Rules (etl/)
etl/pack_parser.py (Pure Functions + Unit Tested):
Extract pack_size and pack_unit from presentation, fullItemName, description (e.g., "10x10" → 100, "500 tests/kit" → 500 TESTS, "100 ml" → 100 ML, fallback 1 UNIT).
Extract dosage_strength_val & dosage_unit (e.g., "500 mg" → 500.0, "MG").
Classify storage_class: match 2-8, refrigerat, cold → COLD_CHAIN; -20, freez → FROZEN; 25, 30, room, ambient → AMBIENT; else UNKNOWN.
etl/entity_resolver.py:
Normalize strings: uppercase, strip punctuation, remove trailing legal suffixes (PLC, PVT, LTD, INC, CORP, CO, GMBH, S.L, LIMITED, PRIVATE).
Group exact normalized keys, then merge variants ≥ 92% rapidfuzz.fuzz.token_sort_ratio (within same entity_type and country when known) into canonical_entities.
etl/normalize_permits.py:
Uses psycopg server-side named cursor (itersize=500) reading permits (WHERE detail_status = 'COMPLETED').
Idempotent (ON CONFLICT ... DO UPDATE) inside per-batch transactions.
Refreshes mv_* materialized views at completion.
4. Backend Security & API Rules (backend/)
Auth & Session Hardening:
Password hash: pwdlib[argon2].
JWT: PyJWT (HS256 or RS256, 10-min TTL) in HttpOnly, SameSite=Lax, Path=/ cookie.
Refresh token: 32-byte secrets.token_urlsafe, SHA-256 stored in refresh_sessions with family_id. Reuse of a revoked token revokes the entire family_id.
TOTP 2FA: pyotp with 5-minute MFA challenge token between /login and /mfa-verify.
Lockout: 5 bad login/MFA attempts → 15-min lockout (locked_until).
Rate limiter: lightweight in-memory sliding window (10 req/min on /auth/*, 120 req/min on /analytics/*, 5 req/hr on CSV export)—no Redis needed.
RBAC + Field-Level PII Redaction (backend/deps.py):
VIEWER: Aggregated analytics + masked permit detail (agent.email, agent.phone, agent.tin, supplier.email, supplier.phone, eswUserInfo masked as "***"). Blocked (403) from CSV export & /admin/*.
ANALYST: Full permit explorer, entity profiles, CSV export. Blocked from /admin/*.
DATA_SCIENTIST & ADMIN: Full read + audit/user management (ADMIN only for user mutations).
Audit Middleware: Every authenticated request & auth event logs to audit_logs asynchronously.
5. Next.js Server Actions, Route Groups & 16 Pre-ML Features (web/)
5.1 Server Actions & Route Groups Rules
web/src/lib/backend-fetch.ts: Server-only fetch reading await cookies(), forwarding access_token / refresh_token to FastAPI (http://127.0.0.1:8000). Handles Next.js 16 async cookies(), params, and searchParams.
Every file in web/src/actions/*.actions.ts starts with "use server";, validates args with Zod, and returns ActionResult<T>.
Route Groups:
(auth)/login/page.tsx — Login + TOTP MFA form calling loginAction / verifyMfaAction.
(dashboard)/ — Protected layout verifying session via getMeAction(), containing:
page.tsx: Enhanced TanStack Table (existing filters + new Dosage Form, INN, Cold-Chain, Accessory, Currency Toggle (USD vs Original), & Normalized Amount filters; clickable Agent/Supplier names; Action button → /permits/[id]).
permits/[id]/page.tsx: Full permit details + pack-normalized Products sub-table + clickable Entity links + CompleteJsonExplorer (100% raw JSON untouched).
analytics/page.tsx: All 16 Pre-ML features & all 18 visualization types organized in clean interactive tabs:
Overview & Rankings: KPI Cards (USD / Original toggle), Horizontal Bar (Top 20 Agents/Manufacturers), Grouped/Stacked Bar (Port × Currency/Payment), Donut (Submodule/Port), Bullet (Monthly USD vs benchmark), Funnel (Requested → Assigned → Approved/Rejected).
Global Geography & Flows: Interactive 3D Rotating Earth Globe (react-globe.gl, ssr: false dynamic import) with animated supply arcs → Ethiopia, Choropleth World Map (click country to cross-filter), Sankey Diagram (Manufacturer Country → Supplier Country → Port → Submodule), Broker vs Direct-Manufacturer matrix.
Hierarchy & Trends: Treemap & Sunburst (Submodule → Category → Pharma Class → Top INNs), Line & Stacked Area (2021–2026 monthly trends), Heatmap (Month × Category & Day × Hour), Gantt (Permit lifecycle & registration expiry timeline).
Pack-Aware Pricing & Distributions: Filter by (product_id, presentation_id, pack_size) → Candlestick / OHLC (Monthly unit price Open/High/Low/Close), Box Plot (Price spread & outliers across suppliers), Violin / Density (Clearance hours Bole vs Modjo), Scatter / Bubble (quantity vs base_unit_price_usd), Histogram (freight_pct & order sizes).
entities/{agents,suppliers,manufacturers,products}/[id]/page.tsx: 360° Entity Profiles with 5-Axis Radar/Spider Scorecard, historical partner tables, pack-aware price comparator, and rule-based Price Outlier (>2x median) & Broker Markup badges.
(admin)/admin/{users,audit}/page.tsx: User provisioning, role assignment, TOTP reset, and searchable audit_logs table.
src/app/api/exports/csv/route.ts: ONLY Route Handler—streams CSV response from FastAPI /api/v1/permits/export with Content-Disposition: attachment.
6. Build Order & Verification Gates
Gate 1 (Migrations + ETL): Apply 004_auth_audit.sql & 003_normalized_analytics.sql. Run python -m etl.normalize_permits and python -m etl.seed_admin. Verify pytest tests/test_pack_parser.py tests/test_entity_resolver.py passes, normalized_permits == 30654, and permits is 100% untouched.
Gate 2 (FastAPI Security & Analytics): Run uvicorn backend.main:app and pytest tests/test_auth_security.py tests/test_rbac_masking.py tests/test_analytics_queries.py. Verify MFA, token rotation reuse revocation, RBAC 403, PII masking for VIEWER, and audit logging.
Gate 3 (Next.js Refactor + Pre-ML UI): Confirm zero pg imports and only /api/exports/csv/route.ts exists in web/src/app/api/. Run npx tsc --noEmit && npm run build. Test login, MFA, TanStack Table filters, all 18 chart types, 3D Globe, Entity 360° pages, and CSV download in Chrome.