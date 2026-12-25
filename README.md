# EFDA Import Permits

Collects import permits from the EFDA portal, stores them in PostgreSQL and shows them on a website with analytics.

## Start and stop

The database, Adminer and the API run in one Docker Compose project called `efda-scrapper`.
During development the website runs outside Docker, so changes show at once.

```
docker compose up -d --build     # database, Adminer and API; run it again after a change in the Python code
cd web
npm install                      # the first time only
npm run dev                      # website
```

| | |
|---|---|
| Stop the containers (the data stays) | `docker compose down` |
| Status | `docker compose ps` |
| Logs of the API | `docker compose logs -f backend` |
| Everything in Docker, website included | `docker compose --profile web up -d --build` |

Never use `docker compose down -v`: the `-v` deletes the database.

| Part | What it is | Address |
|---|---|---|
| `web/` or `efda_web` | Website (Next.js) | http://localhost:3000 |
| `efda_backend` | API (FastAPI) | http://localhost:8000/docs |
| `efda_adminer` | Database browser | http://localhost:8080 |
| `efda_postgres` | PostgreSQL 16 | localhost:5433 |

The first time, copy `.env.example` to `.env` and fill in `JWT_SECRET`, and create `web/.env.local` with
`BACKEND_API_URL=http://127.0.0.1:8000`.

With the website in Docker Desktop, the audit log cannot see visitors' real IP addresses: Docker Desktop replaces
them with its own. It works with `npm run dev`, and with Docker on a Linux server.

## Folders

| Folder | Contents |
|---|---|
| `scraper/` | Downloads permits and PDFs from the EFDA portal |
| `scripts/` | Commands that start the scraper |
| `etl/` | Turns the raw permits into the tables behind the website, and checks them |
| `backend/` | The API: `routers` → `services` → `repositories` |
| `web/` | The website |
| `config/` | Settings of the scraper and the ETL, read from `.env` |
| `migrations/` | Database structure, applied in order |
| `tests/` | Python tests |
| `docs/` | Plans |
| `data/`, `runtime/` | Exports, PDFs, backups and logins. Never committed. |

## Jobs

They start only when you run them:

```
docker compose run --rm jobs scripts.run_discovery     # find new permits
docker compose run --rm jobs scripts.run_details       # download their details
docker compose run --rm jobs scripts.run_pdfs          # download the PDFs
docker compose run --rm jobs etl.normalize_permits     # refresh the website's tables
docker compose run --rm jobs etl.verify_data           # compare every figure with the raw permits
```

`scripts.run_auth_interactive` opens a browser window, so it runs outside Docker, after
`pip install -e ".[browser]"` and `playwright install chromium`.

A new file in `migrations/` is applied to an existing database by hand:

```
docker exec -i efda_postgres psql -U postgres -d efda_scraper < migrations/<file>.sql
```

## AI models

They run on this computer and need the internet only once, to download them:

1. Install Ollama from https://ollama.com/download. No account is needed.
2. Set the Windows variable `OLLAMA_KEEP_ALIVE` to `2m`, so it frees its memory two minutes after the last question,
   and restart Ollama.
3. `pip install -e ".[ml]"` and `python -m scripts.download_ai_models`

This gives `qwen3:4b` in Ollama (2.5 GB on disk, 3.2 GB of memory while in use) and the search model in `ml/models/`.

## Checks

`ruff check .`, `mypy backend etl` and `pytest` (needs `pip install -e ".[dev]"` and the running database), and in
`web/`: `npx tsc --noEmit` and `npm run lint`.

## Backup

```
docker exec efda_postgres pg_dump -U postgres -d efda_scraper -Fc > data/backups/<name>.dump
```
