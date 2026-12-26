# PHASE B IMPLEMENTATION PLAN: INCREMENTAL SYNC, TABULAR ML & LOCAL AI
## File: `phaseb(ml-ai-features).md` | Target Hardware: 16 GB RAM / 50–80 GB Free Storage

> **STRICT DIRECTIVE TO CODING AGENT (ANTIGRAVITY):**
> **THIS IS A TOP-PRIORITY PRODUCTION PROJECT. EXECUTE EVERY STEP EXACTLY AS INSTRUCTED.**
> 1. **PREREQUISITE:** Phase A (`migrations/003_normalized_analytics.sql`, `migrations/004_auth_audit.sql`, `etl/`, `backend/`, and `web/` Server Actions + Route Groups) MUST be complete before executing Phase B.
> 2. **HARDWARE ENVELOPE (16 GB RAM LAPTOP — MANDATORY):**
>    - **DO NOT** use heavy models (`BGE-M3` 2.2 GB, `DeBERTa-large`, or `7B/14B` LLMs).
>    - Use **LightGBM + Scikit-Learn (`IsolationForest`, `LogisticRegression`)** for tabular ML (`< 1.5 GB` peak RAM, CPU training).
>    - Use **`fastembed` (`BAAI/bge-small-en-v1.5`, 384-dim ONNX)** for embeddings (`~130 MB` model, `< 400 MB` RAM).
>    - Use **Ollama `qwen3:4b`** (Apache 2.0 license, `~2.5 GB` RAM) for local AI tasks.
>    - Set `OLLAMA_KEEP_ALIVE=2m`. **NEVER** run `ml/train_*.py`, `ml/score_all.py`, or `ml/build_embeddings.py` while Ollama has a model actively loaded in RAM.
> 3. **ORIGINAL DATA UNTOUCHED:** `permits` remains append-only/read-only for analytics and ML. All predictions and vectors live exclusively in `ml_*` and `product_embeddings`.
> 4. **ARCHITECTURE CONTINUITY (NO gRPC, NO GraphQL):**
>    - FastAPI (`backend/`) loads `.joblib` artifacts directly in memory and talks to Ollama over `http://127.0.0.1:11434`.
>    - Next.js (`web/`) uses **Modular Server Actions (`"use server"`) + Zod + Route Groups** for all ML/AI UI features.
>    - **ONLY ONE** new Next.js Route Handler is permitted: `src/app/api/ai/chat/route.ts` (strictly to proxy FastAPI's `text/event-stream` SSE response to the browser chat UI).
>    - **NO** direct PostgreSQL access from `web/`.
> 5. **COMPLIANCE RULE:** `scripts/run_incremental_sync.py` MUST default to `--mode import-dir` (watching an authorized local drop folder of exported JSON/JSONL/CSV files). `--mode authorized-api` is ONLY for officially authorized/whitelisted endpoints.

---

## 1. Exact Repository Changes & New Files (Phase B)

```text
efda-scrapper/
├── docker-compose.yml                    # UPGRADE image: postgres:16-alpine -> pgvector/pgvector:pg16
├── pyproject.toml                        # ADD [ml] deps: lightgbm, scikit-learn, polars, pyarrow, shap, joblib, fastembed, sqlglot, httpx
├── migrations/
│   └── 005_ml_and_ai.sql                 # ALL 10 ml_*/vector tables, 2 flattened v_ai_* views, efda_ai_readonly role
│
├── scripts/
│   └── run_incremental_sync.py           # Incremental delta ingestion (--mode import-dir | --mode authorized-api)
│
├── ml/                                   # Training, Scoring, Refining & Embedding Jobs
│   ├── __init__.py
│   ├── config.py                         # Paths, model version tags, thresholds, Ollama URL
│   ├── features.py                       # Context-aware feature engineering from normalized_* tables
│   ├── train_price_anomaly.py            # Features #17 & #18 (Quantile LightGBM + IsolationForest, zero circularity)
│   ├── train_risk_delay.py               # Features #20, #21 & #24 (Clearance, Rejection, Freight + Chunked TreeSHAP)
│   ├── train_demand_forecast.py          # Feature #22 (LightGBM 3–6 mo forecast; INNs/cats >= 12 active months)
│   ├── train_reorder_timing.py           # Feature #23 (Inter-order interval + expiry_at survival heuristic)
│   ├── train_hs_classifier.py            # Feature #27 (TF-IDF + bge-small embeddings -> HS Code / ATC class)
│   ├── entity_refiner.py                 # Feature #25 (bge-small cosine + rapidfuzz refinement on canonical_entities)
│   ├── fallback_pack_extractor.py        # Feature #26 (Enhanced regex + qwen3:4b JSON pass ONLY on FALLBACK rows)
│   ├── build_recommender.py              # Feature #29 (In-SQL co-occurrence + Bayesian supplier rank min N>=3)
│   ├── build_embeddings.py               # Feature #28 (fastembed bge-small-en-v1.5 -> product_embeddings)
│   ├── build_executive_briefing.py       # Feature #31 (Generates cached weekly/on-demand summary via qwen3:4b)
│   ├── drift_monitor.py                  # Feature #32 (Computes PSI feature drift & updates ml_model_registry)
│   ├── score_all.py                      # Batch scoring (--only-new uses 7-day + historical stats context window)
│   └── artifacts/                        # Saved .joblib models + historical_stats.parquet (< 100 MB total)
│
├── backend/
│   ├── core/config.py                    # ADD ML_ARTIFACTS_DIR, OLLAMA_BASE_URL, OLLAMA_MODEL=qwen3:4b, AI_READONLY_DATABASE_URL
│   ├── db/pool.py                        # ADD separate read-only ai_pool using efda_ai_readonly credentials
│   ├── schemas/
│   │   ├── ml.py                         # Pydantic DTOs for watchlist, estimate-price, forecasts, recommendations, feedback, models
│   │   └── ai.py                         # Pydantic DTOs for semantic search, chat request, executive briefing
│   ├── repositories/
│   │   ├── ml_repo.py                    # Parameterized SQL queries for ml_* tables & feedback updates
│   │   └── ai_repo.py                    # pgvector cosine search + read-only SQL execution via ai_pool
│   ├── services/
│   │   ├── ml_service.py                 # Lazy thread-safe .joblib loader + live estimate_price() + reload_models()
│   │   └── ai_service.py                 # sqlglot AST validator + v_ai_* few-shot prompt + Ollama SSE streaming
│   └── routers/
│       ├── ml_insights.py                # /api/v1/ml/*
│       └── ai_analyst.py                 # /api/v1/ai/*
│
├── web/src/
│   ├── lib/validators/
│   │   ├── ml.schema.ts                  # Zod schemas for ML Server Actions
│   │   └── ai.schema.ts                  # Zod schemas for AI Server Actions
│   ├── actions/
│   │   ├── ml.actions.ts                 # Watchlist, Price Estimator, Risk/SHAP, Forecasts, Recommendations, Feedback, Reload
│   │   └── ai.actions.ts                 # Semantic Search, Executive Briefing
│   ├── app/
│   │   ├── (dashboard)/
│   │   │   ├── page.tsx                  # UPDATE: Add Semantic AI Search toggle + Anomaly & Risk columns
│   │   │   ├── permits/[id]/page.tsx     # UPDATE: Add Fair-Price Band, SHAP Risk Drivers, Freight Flag, Supplier Alternatives
│   │   │   ├── analytics/page.tsx        # UPDATE: Overlay 6-Mo Demand Forecast bands + Executive Briefing Card
│   │   │   ├── entities/agents/[id]/page.tsx   # UPDATE: Add Reorder Timing Predictions card
│   │   │   ├── entities/products/[id]/page.tsx # UPDATE: Add Missing HS/ATC badge + Alternative Suppliers & Accessories
│   │   │   ├── ml-watchlist/page.tsx     # NEW: Over/Under-Invoicing, Split-Order & Freight Audit Queue + Feedback buttons
│   │   │   └── ai-analyst/page.tsx       # NEW: Semantic Search + Streaming "Ask EFDA AI" Chat + Executive Briefing
│   │   ├── (admin)/admin/models/page.tsx # NEW: Model Health, PSI Drift, Metrics & "Reload Models" Button
│   │   └── api/ai/chat/route.ts          # ONLY NEW Route Handler: Proxies FastAPI SSE stream w/ HttpOnly auth cookie
│   └── components/ml/                    # FairPriceBandBadge, ShapDriversCard, ForecastChartOverlay, WatchlistTable, AiChatDrawer
│
└── tests/
    ├── test_ml_features_no_leakage.py    # Asserts zero price-target circularity in price quantile features
    ├── test_ml_scoring_context.py        # Proves score_all --only-new computes split_order_flag & deviation accurately
    ├── test_sqlglot_guard.py             # Proves DROP/UPDATE/multi-stmt blocked while ILIKE '%ALTERNATIVE%' allowed
    ├── test_ml_rbac_reload.py            # Verifies RBAC on feedback/reload + hot-swap + efda_ai_readonly isolation
    └── test_ai_endpoints.py              # Mocks Ollama HTTP + pgvector query
2. Step-by-Step Database Upgrade & Schema (migrations/005_ml_and_ai.sql)
Step 2.1 Safe PostgreSQL Image Upgrade (Alpine musl → Debian glibc)
Execute these exact steps before applying 005_ml_and_ai.sql:
Take a safety backup:
Powershell
docker exec efda_postgres pg_dump -U postgres -d efda_scraper -F c -Z 9 -f /tmp/pre_phaseb.dump
docker cp efda_postgres:/tmp/pre_phaseb.dump .\efda_pre_phaseb.dump
docker exec efda_postgres rm /tmp/pre_phaseb.dump
Update docker-compose.yml image from postgres:16-alpine to pgvector/pgvector:pg16 (keeping the exact pgdata volume and 5433:5432 port).
Restart container (docker compose up -d) and immediately fix OS C-library collation differences before enabling vector:
SQL
Step 2.2 Complete DDL (migrations/005_ml_and_ai.sql)
Create all 10 tables, 2 flattened views, and the read-only AI database role:
SQL
3. Incremental Sync Specification (scripts/run_incremental_sync.py)
Supports --mode import-dir (default, safe for production) and --mode authorized-api (only when configured with an authorized/whitelisted endpoint).
import-dir workflow:
Scans data/imports/ for new .json, .jsonl, or .csv permit export batches.
Validates each record with PermitDetailEnvelope (src/domain/schemas.py).
Inserts new permits into permits (ON CONFLICT (id) DO NOTHING), tracking newly inserted permit_ids.
Moves processed import files to data/imports/processed/.
authorized-api workflow:
Fetches existing_ids from permits.
Requests POST /api/ImportPermit/List (start=0, length=100), stops as soon as all IDs on a page already exist in Postgres, fetches GET /api/ImportPermit/{id} with 1 worker and 2.5–5.0s random delay for new IDs only.
Automatic Downstream Refresh: Whenever len(new_ids) > 0, automatically triggers in order:
etl.normalize_permits --permit-ids <new_ids> (normalizes new rows & refreshes mv_* views)
ml.build_embeddings --only-new
ml.score_all --only-new
4. Complete 16-Feature ML & Local AI Matrix (Features #17–#32)
#	Feature	Exact Script & Algorithm (16 GB RAM Safe)	DB Output	FastAPI Endpoint & RBAC	Next.js Server Action & UI Surface
17	Pack-Normalized Fair Unit-Price Estimator	ml/train_price_anomaly.py: LightGBMRegressor (quantile α=0.10, 0.50, 0.90) predicting log1p(base_unit_price_usd) from (product_id, pack_size, dosage_strength_val, quantity, supplier_country, mfg_country, shipping_mode, decision_month). Zero price-derived inputs.	ml_line_item_predictions	POST /api/v1/ml/estimate-price (ANALYST+) + embedded in permit detail	estimatePriceAction + FairPriceBandBadge on /permits/[id] line items + What-If calculator modal
18	Over/Under-Invoicing Radar	ml/train_price_anomaly.py: Compute price_deviation_ratio = declared / P50 after #17, feed (log_deviation, freight_pct, qty_zscore, rare_pair_flag) into IsolationForest → 0–100 anomaly_score.	ml_line_item_predictions + ml_permit_scores	GET /api/v1/ml/watchlist (ANALYST+)	getWatchlistAction → /ml-watchlist Audit Queue + Anomaly pill in PermitsDataTable
19	Split-Order & Duplicate Invoice Detector	ml/features.py + score_all.py: Window SQL over 7-day context (COUNT(*) OVER (PARTITION BY canonical_agent_id, canonical_supplier_id, port_short, DATE(decision_at)) >= 2 OR duplicate performa_invoice_number) + IsolationForest.	ml_permit_scores.split_order_flag	GET /api/v1/ml/watchlist?tab=split (ANALYST+)	getWatchlistAction → /ml-watchlist Split-Order tab + badge on /permits/[id]
20	Clearance Lead-Time Predictor	ml/train_risk_delay.py: LightGBMRegressor predicting clearance_hours from (port, submodule, is_esw, line_item_count, amount_usd, agent_prior_avg_hours, month).	ml_permit_scores.predicted_clearance_hours	Embedded in GET /api/v1/permits/{id} (VIEWER+)	Predicted Clearance ETA badge on /permits/[id]
21	Rejection Risk + Chunked TreeSHAP	ml/train_risk_delay.py: LightGBMClassifier (status_code != 'APR') + shap.TreeExplainer computed in 1,000-row chunks (only for permits with rejection_risk_prob >= 0.25 to protect 16 GB RAM).	ml_permit_scores.rejection_risk_prob, top_risk_drivers	Embedded in GET /api/v1/permits/{id} + /ml/watchlist	ShapDriversCard (top 3 human-readable risk factors) on /permits/[id]
22	National Demand Forecaster (3–6 Mo)	ml/train_demand_forecast.py: LightGBM lag (1,2,3,6,12), rolling mean & month-of-year features. Filter strictly to top 150 INNs & product_category groups with >= 12 active months; group long tail into "OTHER".	ml_demand_forecasts	GET /api/v1/ml/forecasts?series_type=... (VIEWER+)	getForecastsAction → dashed forecast + P10–P90 band overlaid on /analytics Line Chart
23	Importer Reorder Timing Predictor	ml/train_reorder_timing.py: Computes per-(canonical_agent_id, product_id) order intervals (where order_count >= 3), median cycle, expiry_at survival adjustment, and days_overdue.	ml_reorder_predictions	GET /api/v1/entities/agents/{id} (ANALYST+)	"Upcoming / Overdue Reorders" table on /entities/agents/[id]
24	Freight & Landed-Cost Estimator	ml/train_risk_delay.py: LightGBMRegressor predicting expected freight_pct from (supplier_country, port, shipping_mode, submodule, product_subtotal_usd). Flags freight_anomaly_flag when actual > 2.5x expected (and freight_usd > 500).	ml_permit_scores.expected_freight_pct, freight_anomaly_flag	Embedded in /permits/{id} & /ml/watchlist	Logistics Anomaly badge on /permits/[id] & /ml-watchlist
25	AI-Enhanced Entity Deduplication	ml/entity_refiner.py: Embeds canonical_entities.canonical_name with bge-small (384-dim) + rapidfuzz ratio (>= 0.90 cosine + >= 85 fuzzy within same entity_type & country) to suggest/merge residual variants.	Updates canonical_entities	Runs in ml/ batch pipeline	Reflected cleanly across all Entity 360° profiles & charts
26	Fallback Pack/Dosage Auto-Extractor	ml/fallback_pack_extractor.py: Runs enhanced regex + optional qwen3:4b structured JSON extraction strictly on rows where pack_parse_confidence = 'FALLBACK' (capped batch, OLLAMA_KEEP_ALIVE=2m).	Updates normalized_line_items (pack_size, pack_unit, pack_parse_confidence='LLM_ASSISTED')	Runs in ml/ batch pipeline	Improved packaging accuracy across /analytics & /permits/[id]
27	Missing HS Code & ATC Auto-Classifier	ml/train_hs_classifier.py: Trains LogisticRegression / LightGBM over concatenated bge-small 384-dim embeddings + TF-IDF on labeled products (hs_code_id IS NOT NULL), predicts missing hs_code_id & pharmacological_class.	ml_product_classifications	GET /api/v1/entities/products/{id} (ANALYST+)	"Suggested HS / Therapeutic Class (AI)" badge w/ confidence on /entities/products/[id]
28	Semantic Search (pgvector)	ml/build_embeddings.py: Embeds brand_name + generic_name + inn_name + intended_use + dosage_form + product_category via fastembed (BAAI/bge-small-en-v1.5, 384-dim).	product_embeddings (HNSW index)	GET /api/v1/ai/semantic-search?q=... (VIEWER+)	semanticSearchAction → "Semantic AI Search" toggle in PermitsDataTable & /ai-analyst
29	Alternative Supplier & Accessory Recommender	ml/build_recommender.py: Computes ml_product_cooccurrence purely in PostgreSQL SQL (JOIN + GROUP BY). Ranks alternative suppliers per (product_id, pack_size) requiring sample_count >= 3 and Bayesian-smoothed approval rate: (approvals + 5*global_mean)/(total + 5).	ml_supplier_recommendations + ml_product_cooccurrence	Embedded in GET /api/v1/entities/products/{id} & /permits/{id}	getProductRecommendationsAction → "Verified Lower-Cost Suppliers & Compatible Accessories" cards
30	"Ask EFDA AI" Streaming Analyst	backend/services/ai_service.py: Ollama qwen3:4b + v_ai_permits & v_ai_line_items flattened views + 8 few-shot examples + sqlglot AST validator + pgvector semantic fallback, streamed over SSE.	Queries efda_ai_readonly	POST /api/v1/ai/chat (SSE, ANALYST+)	/api/ai/chat/route.ts SSE proxy → /ai-analyst streaming chat + SQL citation collapsible
31	Automated Executive AI Briefing	ml/build_executive_briefing.py: Queries top SQL KPIs, top 5 anomaly alerts, price spikes, and port bottlenecks → formats prompt to qwen3:4b → caches Markdown in ml_executive_briefings.	ml_executive_briefings	GET /api/v1/ai/briefing (VIEWER+)	getExecutiveBriefingAction → Briefing card on /analytics & /ai-analyst
32	Model Health, Drift & Auditor Feedback Workbench	ml/drift_monitor.py: Computes Population Stability Index (PSI) between training baseline and recent 30 days; stores metrics in ml_model_registry. Human auditors mark permits CONFIRMED / FALSE_POSITIVE. Hot-reload via POST /api/v1/ml/reload.	ml_model_registry + ml_permit_scores.auditor_feedback	GET /api/v1/ml/models (DATA_SCIENTIST+), POST /api/v1/ml/feedback (ANALYST+), POST /api/v1/ml/reload (ADMIN)	(admin)/admin/models/page.tsx + Feedback buttons on /ml-watchlist
5. Mandatory Implementation Safeguards (ml/ & backend/)
5.1 Context-Aware Scoring (ml/score_all.py --only-new)
When --only-new is passed:
Do NOT evaluate split_order_flag or agent_prior_avg_hours on isolated new rows alone.
Always query a context window (all normalized_permits from the last 7 days + pre-computed ml/artifacts/historical_stats.parquet containing per-product median prices, per-agent approval history, and per-manufacturer rejection rates).
Compute features across the context window, then execute INSERT ... ON CONFLICT DO UPDATE strictly for the target new_permit_ids and their line_item_ids.
5.2 Thread-Safe Model Hot-Reload (backend/services/ml_service.py)
MlService holds _models: dict[str, Any] protected by threading.RLock() (and asyncio.Lock around reload).
POST /api/v1/ml/reload (restricted strictly to ADMIN / DATA_SCIENTIST) reads the latest is_active = TRUE rows from ml_model_registry, loads the new .joblib artifacts into a temporary dictionary, and swaps the reference atomically so live requests never see half-loaded models or require a FastAPI restart.
5.3 Safe Text-to-SQL Guard (backend/services/ai_service.py)
Implement exact AST validation with sqlglot (never naive substring checks):
Strip markdown fences (```sql ... ```) from qwen3:4b output.
Parse via trees = sqlglot.parse(sql_text, read="postgres").
Reject (400) if len(trees) != 1 or not isinstance(trees[0], (sqlglot.exp.Select, sqlglot.exp.Union)).
Walk every AST node (for node in trees[0].walk():):
Reject if any node is Insert, Update, Delete, Drop, Alter, Create, Command, or Commit.
Reject if any Table node references a table outside the explicit allowlist: {"v_ai_permits", "v_ai_line_items", "ml_demand_forecasts", "ml_supplier_recommendations", "ml_reorder_predictions", "product_embeddings"}.
Enforce LIMIT 200 on the root AST node (trees[0] = trees[0].limit(200) if no smaller limit is set).
Execute via ai_pool (efda_ai_readonly credentials) inside a read-only transaction with SET LOCAL statement_timeout = '5000'; and stream the explanation via SSE.
6. Next.js Integration Rules (web/)
Server Actions (src/actions/ml.actions.ts, src/actions/ai.actions.ts):
Validate all arguments with Zod (ml.schema.ts, ai.schema.ts), forward HttpOnly auth cookies via backendFetch, and return ActionResult<T>.
Single Streaming Proxy (src/app/api/ai/chat/route.ts):
Reads access_token cookie via await cookies(), forwards POST body to FastAPI POST /api/v1/ai/chat, and returns a ReadableStream with Content-Type: text/event-stream.
UI Components (src/components/ml/):
PermitsDataTable.tsx: Add "Semantic Search" toggle (calls semanticSearchAction to get matching permit_ids and filter cleanly) + Anomaly Score & Risk columns.
/permits/[id]/page.tsx: Render FairPriceBandBadge (P10 | P50 | P90 vs declared), ShapDriversCard, FreightAnomalyBadge, PredictedEtaBadge, and AlternativeSuppliersCard.
/ml-watchlist/page.tsx: Filterable tabs (Price Outliers, Split Orders, Freight Anomalies, High Rejection Risk) + Auditor Feedback buttons (Confirm Anomaly / Mark False Positive).
/ai-analyst/page.tsx: Executive Briefing card at top + Semantic Search panel + Streaming "Ask EFDA AI" chat showing both natural-language answer, rendered data table, and collapsible verified SQL query.
(admin)/admin/models/page.tsx: Protected by (admin) layout + role check (ADMIN / DATA_SCIENTIST), displaying ml_model_registry accuracy metrics, PSI drift alerts, and "Hot-Reload Models" action button.
7. Mandatory Execution & Verification Gates
Gate	Exact Commands & Checks	Pass Criteria
Gate 1: Safe DB Upgrade	Safety pg_dump → switch to pgvector/pgvector:pg16 → REINDEX DATABASE efda_scraper; → ALTER DATABASE efda_scraper REFRESH COLLATION VERSION; → apply 005_ml_and_ai.sql	permits count unchanged (30,654+); vector extension active; efda_ai_readonly fails if querying users or permits.
Gate 2: Incremental Sync	python -m scripts.run_incremental_sync --mode import-dir (test with sample batch)	New permits flow automatically through etl.normalize_permits → build_embeddings --only-new → score_all --only-new.
Gate 3: Offline ML & Embeddings	Stop/unload Ollama (OLLAMA_KEEP_ALIVE=2m), then run train_price_anomaly, train_risk_delay, train_demand_forecast, train_reorder_timing, train_hs_classifier, entity_refiner, build_recommender, build_embeddings, score_all, drift_monitor	Peak RAM stays well below system limit (< 4 GB Python peak); all models registered in ml_model_registry; all product_embeddings populated; ml_product_cooccurrence populated via SQL.
Gate 4: Backend Tests	pytest tests/test_ml_features_no_leakage.py tests/test_ml_scoring_context.py tests/test_sqlglot_guard.py tests/test_ml_rbac_reload.py tests/test_ai_endpoints.py	100% pass: zero target leakage, context-aware --only-new, sqlglot allows 'ALTERNATIVE' & blocks 'DROP', POST /api/v1/ml/reload hot-swaps models, RBAC enforced.
Gate 5: Full UI & End-to-End	cd web && npx tsc --noEmit && npm run build; start Ollama qwen3:4b; test live in Chrome	Semantic search, /ml-watchlist + feedback, /permits/[id] ML badges & alternatives, /analytics forecast overlay, /ai-analyst SSE chat, and /admin/models reload all work cleanly with zero errors.