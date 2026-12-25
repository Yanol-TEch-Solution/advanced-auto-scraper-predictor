"""User management and the audit trail. DATA_SCIENTIST may read; only ADMIN may change users."""

import math
from typing import Annotated

from fastapi import APIRouter, Query

from backend.deps import Admin, DataScientist
from backend.repositories import auth_repo
from backend.repositories.permits_repo import like_contains
from backend.schemas.auth import (
    AdminUserOut,
    AuditLogOut,
    AuditLogPage,
    AuditLogQuery,
    AuditPage,
    AuditPerson,
    AuditReport,
    AuditReportQuery,
    CreateUserRequest,
    TotpSetup,
    UpdateUserRequest,
)
from backend.services import auth_service

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])


@router.get("/users")
async def admin_list_users(_: DataScientist) -> list[AdminUserOut]:
    return [AdminUserOut(**row) for row in await auth_repo.list_users()]


@router.post("/users", status_code=201)
async def admin_create_user(_: Admin, body: CreateUserRequest) -> TotpSetup:
    return await auth_service.create_user(body)


@router.patch("/users/{user_id}")
async def admin_update_user(actor: Admin, user_id: int, body: UpdateUserRequest) -> AdminUserOut:
    return await auth_service.update_user(actor.id, user_id, body)


@router.post("/users/{user_id}/reset-totp")
async def admin_reset_totp(_: Admin, user_id: int) -> TotpSetup:
    return await auth_service.reset_totp(user_id)


@router.get("/audit-logs")
async def admin_list_audit_logs(_: DataScientist, query: Annotated[AuditLogQuery, Query()]) -> AuditLogPage:
    pattern = like_contains(query.q.strip()) if query.q.strip() else None
    rows, total = await auth_repo.list_audit_logs(
        pattern, query.outcome, query.kind, query.days, query.page_size, (query.page - 1) * query.page_size
    )
    return AuditLogPage(
        rows=[AuditLogOut(**row) for row in rows], total=total, total_pages=max(1, math.ceil(total / query.page_size))
    )


@router.get("/audit-report")
async def admin_audit_report(_: DataScientist, query: Annotated[AuditReportQuery, Query()]) -> AuditReport:
    totals = await auth_repo.audit_totals(query.days)
    return AuditReport(
        **totals,
        people_rows=[AuditPerson(**row) for row in await auth_repo.audit_people(query.days)],
        page_rows=[AuditPage(**row) for row in await auth_repo.audit_pages(query.days)],
    )
