from fastapi import APIRouter

from backend.db.pool import fetch_one

router = APIRouter(tags=["health"])


@router.get("/api/v1/health")
async def health() -> dict[str, str]:
    await fetch_one("SELECT 1 AS ok")
    return {"status": "ok"}
