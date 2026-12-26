# Phase B plan: machine learning, local AI and automatic updates

Version 2, 26 December 2026. It replaces the plan as first received (`git show b61ea95:docs/phase-b-plan.md`).
Section 11 lists every change and the reason for it.

Marks used in this file:

- ✅ done, or decided by the project owner
- 🟡 proposed, waiting for the owner's OK (all of them are collected in section 10)
- ⬜ still to do

## 1. Goal

Today the website shows what happened. Phase B adds:

1. **What looks wrong:** prices that do not fit the product, split orders, invoices used twice.
2. **What comes next:** demand for the next 3 to 6 months, importers who are due to reorder.
3. **What to do about it:** other suppliers of the same product, products that are bought together.
4. **Just ask:** a chatbot that answers from this database, without internet.

The models only say "this looks unusual". They cannot prove fraud or a typing mistake. A person always decides.

## 2. Rules

1. **One milestone at a time.** After each milestone: stop, report what was done with test evidence, and wait for the
   owner to verify it.
2. **ML first, chatbot last.** The chatbot answers from the results of the models. ✅
3. **The raw data is never changed.** `permits` and `permit_documents` are read-only. The only exception is the
   update job of milestone 12, which adds new permits and never changes existing ones.
4. **No fake scores.** Where the data cannot support a model, there is no model. A model is used only if it beats a
   simple baseline (section 5.4). Otherwise the simple method is used, and the report says so.
5. **Show before saving.** Changes to the database structure are shown as a diff first. Changes to normalized data are
   shown as counts and examples first.
6. **No invented names.** Categories and pharmacological classes exist only as ID numbers. A model may use the ID as
   an input. The website and the chatbot never show it as if it were a name.
7. **Personal data stays out of the models:** no phone numbers, emails, tax numbers, contact persons or free-text
   remarks.
8. **Hardware: 16 GB laptop, no usable graphics card.**
   - LightGBM and scikit-learn on the processor. Python stays below 4 GB of memory.
   - Search model `BAAI/bge-small-en-v1.5` (384 numbers per text) through `fastembed`.
   - Chat model `qwen3:4b` through Ollama. No larger model.
   - Never train, score or embed while Ollama has a model in memory (`ollama ps` must be empty).
9. **Works without internet.** Models are downloaded once with `python -m scripts.download_ai_models`. At run time
   the search model is opened with `local_files_only=True`.
10. **Architecture stays the same.** No gRPC, no GraphQL. The website never talks to PostgreSQL directly. It uses
    Server Actions with Zod. The only new route handler is `web/src/app/api/ai/chat/route.ts`, for streaming.
11. **Permit updates use authorized sources only.** `scripts/run_incremental_sync.py` reads a local folder by default
    (`--mode import-dir`). `--mode authorized-api` is only for officially approved endpoints.
12. **Secrets are never committed:** `.env`, `runtime/`, `data/`, `*.dump`, `ml/models/`, `ml/artifacts/`.

## 3. The data

### 3.1 What there is (measured on 25 December 2026)

| | |
|---|---|
| Permits | 30,654, September 2016 to December 2026 |
| Permit lines | 187,544: 128,492 medical device lines, 59,052 medicine lines |
| Products | 14,375 |
| Lines with a USD price above zero | 178,597 |
| Lines without a recognized pack size | 154,880 (126,246 device lines, 28,634 medicine lines) |

A training row is a **permit line**, not a permit. A raw permit is a tree: permit → lines → product → manufacturer.
The ETL (`etl/normalize_permits.py`) already flattens it into `normalized_permits`, `normalized_line_items`,
`normalized_products` and `canonical_entities`.

### 3.2 What the data cannot support

| Fact | Effect |
|---|---|
| All 30,654 permits are "Approved" | No rejection risk model (#21). No approval rate in the supplier ranking (#29). ✅ |
| The time from request to decision is typically a few seconds | No clearance time model (#20). ✅ |
| No product has an ATC code | #27 predicts HS codes only. ✅ |
| 12,568 of 14,375 products have the HS code as text; 131 have neither the code nor its internal ID | #27 learns from the text code, not from the internal ID. ✅ |
| Only 1,885 permits have a freight cost, the last one from May 2021 | A freight model (#24) could say nothing about today. Drop it. 🟡 |
| No exchange rates | Prices in other currencies are not used for training and get no price score. ✅ |

### 3.3 Fields the models use

**Already normalized:** product, brand, generic name, dosage form, strength, pack size, quantity, unit price,
importer, supplier, manufacturer, countries, port, shipping, payment mode, medicine or device, dates.

**To add** 🟡, taken from the raw record by the ETL into new columns (`migrations/009_ml_inputs.sql`):

| Raw field | Where | Use |
|---|---|---|
| `indication` | product | text for search and HS codes |
| `productCategoryID`, `pharmacologicalClassificationID`, `useCategoryID`, `ageGroupID`, `productTypeID` | product | ID numbers, as model inputs |
| `manufacturer.isGMPInspected` | line | input for the price model |
| `delivery` | permit | delivery terms, only if they turn out to be consistent |

`shelfLife` and the registration dates are already stored.

## 4. Status and milestones

The numbers with # are the feature numbers of the original plan.

| # | Milestone | Status |
|---|---|---|
| 1 | Safe database upgrade to the pgvector image | ✅ |
| 2 | ML and AI tables, read-only AI login (`migrations/008_ml_and_ai.sql`) | ✅ |
| 3 | Ollama, `qwen3:4b` and the search model, tested without internet | ✅ |
| 4 | Better pack sizes (#26) and the extra fields of section 3.3 | ⬜ next |
| 5 | Remaining duplicate company names (#25) | ⬜ |
| 6 | Fair prices (#17), suspicious prices (#18), split orders and repeated invoices (#19) | ⬜ |
| 7 | Demand forecast (#22) | ⬜ |
| 8 | Reorder timing (#23) | ⬜ |
| 9 | HS codes (#27) | ⬜ |
| 10 | Supplier suggestions and products bought together (#29), smart search (#28) | ⬜ |
| 11 | Score everything, watch the models (#32) | ⬜ |
| 12 | Automatic updates with new permits | ⬜ |
| 13 | API and website pages for the ML results | ⬜ |
| 14 | Chatbot (#30) and briefing (#31) | ⬜ |
| 15 | Final test with the Wi-Fi switched off | ⬜ |

Notes on what is done:

- Milestone 1: `REINDEX DATABASE` ran. `ALTER DATABASE … REFRESH COLLATION VERSION` cannot run, because the old Alpine
  image never recorded a version. It only writes a label; the rebuilt indexes are what protects the data.
- Milestone 2: the password of `efda_ai_readonly` is only in `.env`, never in the migration.

## 5. How every model is made

### 5.1 Clean the data

- Keep lines with a USD price above zero and a decision date.
- Extreme prices stay in the database but must not teach the model. For training, remove lines that are more than
  50 times above or below the median of the same product and pack, when there are at least 5 prices. Count and report
  how many. They are still scored afterwards.
- Remove exact duplicates (same permit, product, quantity and price) from training.

### 5.2 Split by time

A random split would let the model see the future and look better than it is.

| Set | Decision date | Lines with a USD price | Used for |
|---|---|---|---|
| Train | until December 2025 | 139,690 | learning |
| Validation | January to June 2026 | 16,294 | choosing settings |
| Test | July to December 2026 | 22,281 | one final measurement |

Status 🟡. The test set is used once per model. If it is used again after a change, the report says so. 1,395 of the
3,175 products in the test set never appear in training, so results are reported separately for known and new products.

HS codes do not depend on time. They are split 80/20 by generic name, so one name is never in both sets.

After the test, the final model is trained again on all data with the same settings.

### 5.3 No leakage

- Inputs may use only what was known on the day of the permit. "Average so far" never includes the line itself or
  later lines.
- The price model gets **no** input made from prices: no amount, no permit value, no average or median price, no
  deviation. `tests/test_ml_features_no_leakage.py` fails if one appears.

### 5.4 Measure against a simple baseline

| Model | Baseline | Measure |
|---|---|---|
| Fair price | median of the same product and pack before that date; for new products, the median of the same generic name, form and pack | median percentage error; share of real prices inside the low–high range (target about 80%) |
| Suspicious price | "more than 10 times the median" | planted errors found, false alarms (see 6.2) |
| Demand | same month last year | WAPE (total error divided by total demand); share inside the range |
| HS code | the most common code of the same dosage form or product type | accuracy and macro-F1, and accuracy at each confidence level |

### 5.5 Save and document

- **Trained model:** `ml/artifacts/<model>_<version>.joblib`. A `.joblib` file can run code when it is opened, so its
  SHA-256 is stored in the registry and checked before loading.
- **Registry:** a row in `ml_model_registry` with version, date, measures of model and baseline, SHA-256, random seed,
  number of rows and the last permit used.
- **Report:** `docs/models/<model>.md`, one page: purpose, data, inputs, results against the baseline, known limits,
  examples.
- Every script has a fixed random seed. Running it twice gives the same result.
- Every script prints its peak memory.

## 6. The features

### 6.1 Pack sizes (#26) — milestone 4

**Problem:** without the number of pieces in a pack, prices per piece cannot be compared.

- The rules are improved in `etl/pack_parser.py`, not in a separate ML script. The ETL writes `pack_size` on every
  run, so a correction made afterwards would be lost.
- Rules only, no AI. They run on the texts of the 14,375 products and their container texts.
- Most device lines carry no pack text. They stay at 1 piece, marked `FALLBACK`. The realistic target is the 28,634
  medicine lines.
- `pack_parse_confidence` keeps its values `EXACT`, `REGEX` and `FALLBACK`.
- First deliver a report: counts before and after, 50 random changes to judge by eye, and every change of more than
  100 times. Only after approval: run the ETL and refresh the views.
- New rules get tests with real texts in `tests/test_pack_parser.py`.

### 6.2 Fair and suspicious prices (#17, #18) — milestone 6

`ml/train_price_anomaly.py` → `ml_line_item_predictions`

**Fair price:** three LightGBM quantile models (10%, 50%, 90%) for the price of a single piece.

- Target: the **logarithm** of the price per piece. The original `log1p` hides differences between small prices, and
  30.5% of all prices per piece are below $1.
- Inputs: product, generic name, manufacturer, dosage form, strength, pack size and unit, quantity, supplier country,
  manufacturer country, shipping mode, medicine or device, month, and the fields of section 3.3. New products are
  recognized by their other fields.
- The low, middle and high prices must be in order. If they cross, they are sorted.

**Confidence** (`pricing_confidence`), from earlier prices only:

| Level | Condition |
|---|---|
| `HIGH` | pack size read from text (`EXACT` or `REGEX`) or a device presentation, and at least 5 earlier prices of the same product, presentation and pack |
| `MEDIUM` | at least 5 earlier prices of the same product |
| `LOW` | fewer than 5 |

**Suspicious price:** `IsolationForest` on the logarithm of declared price ÷ fair price, the unusualness of the
quantity, and rare importer–supplier pairs. The result is a score from 0 to 100.

- `is_price_anomaly` is never true for `LOW` confidence. ✅
- `anomaly_reasons` holds plain sentences, such as "31 times the usual price of this product".
- Prices of the same product with different real contents, such as reagents under one general name, get a wide range
  instead of an alarm.

**Proof without known mistakes:** put 1,000 planted errors (price × 10, × 100, ÷ 10, ÷ 100, quantity and price
swapped) into a copy of the test set. Report how many are found and how many untouched lines are flagged. Also list
the 50 highest real scores for the owner to judge. Permits 07203/IP/2021, 07204/IP/2021 and 04879/IP/2020 must be
among the flagged ones, or the report explains why not.

### 6.3 Split orders and repeated invoices (#19) — milestone 6

`ml/features.py` → `ml_permit_scores`. Calculated, not trained.

- The original rule (same importer, supplier, port and day, at least 2 permits) flags 5,832 permits, 19%. That is too
  many to be a useful alarm. 🟡 Proposed instead:
  - **Repeated invoice:** the same pro-forma invoice number for the same importer and supplier (428 permits).
  - **Possible split order:** at least 3 permits of the same importer and supplier within 7 days that contain the
    same product.
- Report how many permits each rule flags, with 20 examples, before it is used.
- `split_order_flag` holds both. `anomaly_drivers` says which one and lists the related permit numbers.

### 6.4 Demand forecast (#22) — milestone 7

`ml/train_demand_forecast.py` → `ml_demand_forecasts`

- Monthly quantities per generic name, plus one series for all medicines and one for all devices.
- Only names with at least 12 active months (1,288 names), and of those the 150 with the most value.
- Inputs: quantities 1, 2, 3, 6 and 12 months earlier, rolling averages, month of the year.
- Quantities of different pack sizes are first converted to pieces. Where the unit is unclear, the series forecasts
  permit lines or value instead, and says so.
- The current, unfinished month is never used. Test: forecast the last 6 complete months from the data before them,
  then repeat from 3 earlier starting points.
- Output: 6 months ahead, with a low and a high value.
- Names with too little history show "not enough data". 🟡 They are not combined into a forecast called "OTHER".

### 6.5 Reorder timing (#23) — milestone 8

`ml/train_reorder_timing.py` → `ml_reorder_predictions`. Calculated, not trained.

- Pairs of importer and product with at least 3 orders on different days (10,728 pairs).
- Usual interval = median days between orders. Next order = last order + interval. `days_overdue` counts from today.
- `HIGH` for at least 6 regular orders, `MEDIUM` for 4 to 5, otherwise `LOW`.
- A pair that is late by more than 3 intervals counts as stopped, not as overdue.
- Test: predict the last known order from the earlier ones and report the error in days.

### 6.6 HS codes (#27) — milestone 9

`ml/train_hs_classifier.py` → `ml_product_classifications.predicted_hs_code`

- Learns from the 12,568 products with an HS code. Predicts for the 131 without one.
- 41 of the 67 codes have at least 10 products. The rarer codes (75 products) are not predicted.
- Inputs: numbers from the search model plus word patterns (TF-IDF) of name, form and intended use. Logistic
  regression.
- Also reports existing codes that strongly disagree with the prediction, as a list to check. It never changes them.
- The website always says "suggested", with the confidence.

### 6.7 Company names (#25) — milestone 5

`ml/entity_refiner.py`

- Finds likely duplicates among the 4,670 companies: search model similarity of at least 0.90 **and** spelling
  similarity of at least 85, same type, same country.
- It produces a list to approve. It merges nothing by itself, because a wrong merge mixes two real companies.
- Approved merges are stored in `etl/approved_merges.csv`, which the ETL reads. The ETL rebuilds
  `canonical_entities` on every run, so a direct change in that table would be lost.

### 6.8 Suppliers and products bought together (#29) — milestone 10

`ml/build_recommender.py` → `ml_supplier_recommendations`, `ml_product_cooccurrence`. Calculated in SQL, not trained.

- A product ID belongs to one brand, so almost no product ID has two suppliers with 3 prices. Suppliers are therefore
  compared across products with the **same generic name, dosage form, strength and pack size**. For devices only the
  generic name is available, so the result is marked as less certain.
- At least 3 prices per supplier. Ranked by median price per piece and by how recent the prices are.
  `avg_freight_pct` stays empty.
- Suppliers without a permit in the last 24 months are not suggested.
- The website says "seen at lower prices", not "verified": the data does not show quality.
- Bought together: product pairs in the same permit, at least 5 permits, ranked by how much more often than chance.

### 6.9 Smart search (#28) — milestone 10

`ml/build_embeddings.py` → `product_embeddings`

- Text: brand, generic name, dosage form, strength, intended use and indication.
- Results combine meaning with normal text search, so exact names and codes always come first.
- Test: 30 written questions with known right answers. Report how often the right product is in the first 10.

### 6.10 Scoring and model health (#32) — milestone 11

- `ml/score_all.py` writes all scores. With `--only-new` it scores only new permits, but reads the last 7 days and the
  stored history (`ml/artifacts/historical_stats.parquet`) around them. `tests/test_ml_scoring_context.py` proves that
  this gives the same result as a full run.
- Scoring never overwrites `auditor_feedback`.
- `ml/drift_monitor.py` compares the last 90 days with the training data (PSI). Above 0.2 the model is marked
  "retrain". The original 30 days contain too few lines for some groups.
- People mark an alert `CONFIRMED` or `FALSE_POSITIVE`. After 200 marks, the report shows the real false alarm rate.
- **Dependency check** 🟡: medicines that depend on one supplier or one country for more than 80% of their value.

## 7. Automatic updates — milestone 12

`scripts/run_incremental_sync.py`

`--mode import-dir` (default):

1. Read new `.json`, `.jsonl` or `.csv` files in `data/imports/`.
2. Check every record with `PermitDetailEnvelope` (`scraper/domain/schemas.py`). Bad records go to
   `data/imports/rejected/` with the reason.
3. Insert new permits with `ON CONFLICT (id) DO NOTHING`. Existing permits are never changed.
4. Move the file to `data/imports/processed/`.

`--mode authorized-api`: 1 worker, a random pause of 2.5 to 5 seconds, stops at the first page without new permits.

When there are new permits, in this order:

1. `etl.normalize_permits --permit-ids …`. This option does not exist yet and is built in this milestone. New company
   names must be matched against **all** existing names, not only the new ones.
2. `ml.build_embeddings --only-new`
3. `ml.score_all --only-new`

If a step fails, the permits stay and the next run continues from there.

## 8. API and website

### 8.1 API (milestones 13 and 14)

| Endpoint | Lowest role |
|---|---|
| `GET /api/v1/ml/watchlist?tab=price\|split\|invoice` | ANALYST |
| `POST /api/v1/ml/estimate-price` | ANALYST |
| `POST /api/v1/ml/feedback` | ANALYST |
| `GET /api/v1/ml/forecasts` | VIEWER |
| `GET /api/v1/ml/models` | DATA_SCIENTIST |
| `POST /api/v1/ml/reload` | ADMIN |
| `GET /api/v1/ai/semantic-search` | VIEWER |
| `GET /api/v1/ai/briefing` | VIEWER |
| `POST /api/v1/ai/chat` (stream) | ANALYST |

- Price bands and alerts inside permit details follow the same role rule as the watchlist.
- `backend/services/ml_service.py` loads the active models when first needed. A reload prepares the new models first and
  then swaps them in one step, so no request sees a half-loaded model.
- A second, read-only connection pool (`ai_pool`) uses `efda_ai_readonly`.
- The backend runs in Docker, Ollama on Windows. In the container the address is
  `http://host.docker.internal:11434`, set with `OLLAMA_BASE_URL`. The image must include `ml/` (add it to
  `.dockerignore`'s allow list), and `ml/models` and `ml/artifacts` are mounted.
- Every request appears in the audit log, like all others.

### 8.2 Website (milestones 13 and 14)

| Page | Change |
|---|---|
| `/ml-watchlist` (new) | Tabs: prices, split orders, repeated invoices. Buttons: confirm, false alarm. |
| `/permits/[id]` | Low–normal–high price next to the declared one, reasons, other suppliers |
| `/` | Column with the alert score, switch for smart search |
| `/medicines`, `/medical-devices` | Forecast, other suppliers |
| `/analytics/trends` | Forecast with its range |
| `/analytics/overview` | Briefing |
| `/entities/agents/[id]` | Due and overdue reorders |
| `/entities/products/[id]` | Suggested HS code, other suppliers, bought together |
| `/ai-analyst` (new) | Chat, smart search, briefing |
| `/admin/models` (new) | Results against the baseline, drift, reload button |

Every score shows its confidence and a short explanation in plain words.

## 9. Chatbot (#30) and briefing (#31) — milestone 14

`backend/services/ai_service.py`

### 9.1 Speed

Measured on this laptop: 3 to 4 tokens per second. A realistic first question takes about 70 seconds, the next one
about 18. Therefore:

1. **Common questions without AI:** at least 15 ready-made queries (top suppliers, price alerts, forecasts, overdue
   reorders), recognized by the search model and answered in about a second.
2. **Results first:** the table is shown as soon as the query is done. The explanation follows.
3. **Repeated questions** come from saved results until the data changes.
4. The model stays in memory for 30 minutes during a chat 🟡, instead of 2. It uses 3.2 GB.

### 9.2 Steps for a free question

1. **Find the real names:** look up products and companies from the question in `product_embeddings` and by spelling,
   and give the exact names to the model. The API does this with its own connection, because the AI login cannot read
   `canonical_entities`.
2. **Write the query:** `qwen3:4b` answers in a fixed JSON format (`{"sql": …}`). Without it, the model thinks out loud
   instead of answering. The instructions contain the columns, 8 examples and the rule `NULLS LAST` when sorting.
3. **Check it** (9.3). If PostgreSQL reports an error, the model gets the message and one second try.
4. **Answer from the rows only.** Numbers come from the table, not from the model's memory. The query can be opened
   below the answer.
5. If nothing is found or the question is not about this data, the chatbot says so.

### 9.3 Safety check with `sqlglot`

- Exactly one statement, and it is a `SELECT` or `UNION`.
- No `INSERT`, `UPDATE`, `DELETE`, `DROP`, `ALTER`, `CREATE`, `COMMAND`, `COMMIT`, `SELECT … INTO` or locking.
- Only these tables: `v_ai_permits`, `v_ai_line_items`, `ml_demand_forecasts`, `ml_supplier_recommendations`,
  `ml_reorder_predictions`, `product_embeddings`. Names defined with `WITH` inside the query are allowed.
- No functions starting with `pg_`, `lo_` or `dblink`, and no `set_config`.
- At most 200 rows.
- It runs with the read-only login, in a read-only transaction, for at most 5 seconds.

Words are never searched as text: `ILIKE '%ALTERNATIVE%'` must pass, `DROP TABLE` must not.

Texts from the database can contain instructions. They are given to the model as data, and the check above applies to
every query, whoever caused it.

### 9.4 Memory of the conversation

`qwen3:4b` forgets everything after each answer. 🟡 Proposed: send the last 3 questions and queries of the same chat
along, so "and for 2025?" works. Chats are not saved between visits.

### 9.5 Briefing

`ml/build_executive_briefing.py` → `ml_executive_briefings`. All numbers come from SQL and are placed into the text by
the program. The model only writes the connecting sentences. Created on request or once a week, then shown from
storage.

## 10. Waiting for the owner's OK

| # | Question | Proposal |
|---|---|---|
| 1 | Drop the freight model (#24)? | Yes: no freight data since May 2021 |
| 2 | Add the unused fields of section 3.3? | Yes |
| 3 | Split by time as in section 5.2? | Yes |
| 4 | Replace the split order rule that flags 19% of permits (6.3)? | Yes, with the two rules in 6.3 |
| 5 | Show "not enough data" instead of a forecast called "OTHER" (6.4)? | Yes |
| 6 | Keep the chat model in memory for 30 minutes during a chat (9.1)? | Yes |
| 7 | Remember only the current chat (9.4)? | Yes |
| 8 | Add the dependency check (6.10)? | Yes |

Questions 1 to 3 are needed before milestone 4 to 6, the others only before their own milestone.

## 11. What changed from the first version, and why

**Decided by the owner on 25 December 2026**

- #20 clearance time and #21 rejection risk dropped, with their website parts and the SHAP library.
- #29 without approval rate. #27 without therapeutic class. #26 without AI.
- `pricing_confidence` added to #17 and #18.
- Generic name and medicine/device replace `product_category`, which has no names in the source.
- ML before the chatbot. The chatbot works offline and in three steps.

**Corrected because the project had moved on**

- Migration number 008 instead of 005. `scraper/` instead of `src/`.
- `/analytics` is now separate pages, and `/medicines` and `/medical-devices` exist.
- `predicted_hs_code` is the real code as text.
- `LLM_ASSISTED` removed: the database does not allow that value and no AI is used for packs.
- The backend runs in Docker and reaches Ollama through `host.docker.internal`.

**Corrected because the first version would not have worked**

- Pack sizes and company merges are fixed in the ETL. Otherwise the next ETL run would undo them.
- The logarithm instead of `log1p` for small prices.
- Suppliers are compared across equal products, because a product ID almost never has two suppliers.
- `--permit-ids` does not exist in the ETL yet and is now part of milestone 12.
- Reloading models: the first version said both "ADMIN" and "ADMIN / DATA_SCIENTIST". ADMIN only.

**Added**

- Time split, baselines, planted errors, model reports, SHA-256 check of model files, tests for each milestone.
- Fixed answer format, ready-made questions and extra query checks for the chatbot.

## 12. Files

```text
etl/pack_parser.py                     better pack rules (#26)
etl/approved_merges.csv                approved company merges (#25)
etl/normalize_permits.py               extra fields; --permit-ids
migrations/009_ml_inputs.sql           columns for the extra fields
ml/config.py                           paths, model names, limits                     exists
ml/features.py                         inputs of the models, split orders
ml/train_price_anomaly.py              #17, #18
ml/train_demand_forecast.py            #22
ml/train_reorder_timing.py             #23
ml/train_hs_classifier.py              #27
ml/entity_refiner.py                   #25
ml/build_recommender.py                #29
ml/build_embeddings.py                 #28
ml/score_all.py, ml/drift_monitor.py   #32
ml/build_executive_briefing.py         #31
ml/models/, ml/artifacts/              downloaded and trained models, not in git
docs/models/*.md                       one report per model
scripts/download_ai_models.py          exists
scripts/run_incremental_sync.py        milestone 12
backend/schemas|repositories|services  ml.py, ai.py / ml_repo.py, ai_repo.py / ml_service.py, ai_service.py
backend/routers                        ml_insights.py, ai_analyst.py
web/src/actions, web/src/lib/validators   ml and ai actions with their Zod schemas
web/src/components/ml/                 price band, reasons, forecast, watchlist, chat
web/src/app/api/ai/chat/route.ts       the only new route handler
```

Python packages: `lightgbm`, `scikit-learn`, `polars`, `pyarrow`, `joblib`, `fastembed`, `sqlglot`. The ones the API
needs while running go into the main dependencies, the rest into the extra `ml`.

## 13. How each milestone is verified

Every milestone ends with: all Python tests pass, `ruff` and `mypy` are clean, the raw tables are unchanged, a commit,
and a report to the owner.

| Milestone | Extra checks |
|---|---|
| 4 Pack sizes | Before and after counts, 50 random examples, `etl.verify_data` matches |
| 5 Company names | List of suggestions approved line by line; totals unchanged after merging |
| 6 Prices | `tests/test_ml_features_no_leakage.py`; results against the baseline; planted errors; top 50 list |
| 7 Demand | Results against "same month last year" from 4 starting points |
| 8 Reorders | Error in days on the last known order; 20 examples |
| 9 HS codes | Results per confidence level; the 131 suggestions as a list |
| 10 Suppliers, search | 20 examples; the 30 test questions |
| 11 Scoring | `tests/test_ml_scoring_context.py`; every scored line belongs to a permit; feedback survives a new run |
| 12 Updates | Sample file: new permits arrive, existing ones do not change, a broken file is rejected |
| 13 API, website | `tests/test_ml_rbac_reload.py`; `tsc`, `eslint`, build; pages checked in a browser per role |
| 14 Chatbot | `tests/test_sqlglot_guard.py`, `tests/test_ai_endpoints.py`; 30 real questions with known answers; times measured |
| 15 Offline | Wi-Fi off: search, chat, watchlist and forecasts work |
