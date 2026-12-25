from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query
from fastapi.responses import StreamingResponse

from backend.deps import User, limit_export
from backend.schemas.permits import PermitDetail, PermitFilters, PermitListQuery, PermitOverview, PermitPage
from backend.services import permits_service

router = APIRouter(prefix="/api/v1/permits", tags=["permits"])


@router.get("")
async def list_permits(_: User, query: Annotated[PermitListQuery, Query()]) -> PermitPage:
    return await permits_service.list_permits(query)


@router.get("/overview")
async def permits_overview(_: User) -> PermitOverview:
    return await permits_service.get_overview()


@router.get("/export", dependencies=[Depends(limit_export)])
async def export_permits(filters: Annotated[PermitFilters, Query()]) -> StreamingResponse:
    return StreamingResponse(
        permits_service.export_csv(filters),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="efda_permits_filtered.csv"'},
    )


@router.get("/{permit_id}")
async def get_permit(user: User, permit_id: Annotated[int, Path(ge=1, le=2**62)]) -> PermitDetail:
    return await permits_service.get_permit(permit_id, user)
