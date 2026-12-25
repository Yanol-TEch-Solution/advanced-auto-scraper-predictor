# The API, the ETL and the scraper. Build from the project root.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app

# Dependencies first: they change less often than the code, so rebuilding stays fast.
COPY pyproject.toml constraints.txt ./
RUN python -c "import tomllib; print(*tomllib.load(open('pyproject.toml', 'rb'))['project']['dependencies'], sep='\n')" > requirements.txt \
    && pip install --no-cache-dir -r requirements.txt -c constraints.txt \
    && useradd --create-home app

COPY . .
RUN mkdir -p /app/data/pdfs /app/data/exports /app/data/backups /app/runtime \
    && chown -R app:app /app/data /app/runtime
USER app

EXPOSE 8000
CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000"]
