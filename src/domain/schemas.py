from typing import Any

from pydantic import BaseModel, Field


class PermitSummaryItem(BaseModel):
    id: int
    rowGuid: str | None = None
    importPermitNumber: str | None = None
    applicationId: str | None = None


class PermitListResponse(BaseModel):
    recordsTotal: int = Field(ge=0)
    recordsFiltered: int = Field(ge=0)
    draw: int = 0
    error: str | None = None
    data: list[dict[str, Any]]


class PermitDetailEnvelope(BaseModel):
    id: int
    applicationId: str | None = None
    eswTrackerId: str | None = None
    importPermitDetails: list[dict[str, Any]] | None = None
