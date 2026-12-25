from typing import Annotated

from fastapi import APIRouter, Path

from backend.deps import Analyst
from backend.schemas.entities import EntityKind, EntityProfile
from backend.services import entities_service

router = APIRouter(prefix="/api/v1/entities", tags=["entities"])


@router.get("/{kind}/{entity_id}")
async def entity_profile(
    _: Analyst, kind: EntityKind, entity_id: Annotated[int, Path(ge=1, le=2**62)]
) -> EntityProfile:
    return await entities_service.get_profile(kind, entity_id)
