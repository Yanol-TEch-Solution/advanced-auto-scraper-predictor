from datetime import datetime
from typing import Annotated, Literal

from pydantic import Field, StringConstraints, field_validator

from backend.core.security import MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH
from backend.schemas.base import Dto, InputDto

Role = Literal["VIEWER", "ANALYST", "DATA_SCIENTIST", "ADMIN"]
# How far back the activity report goes. 0 means everything.
AuditDays = Annotated[int, Field(ge=0, le=3650)]

Email = Annotated[
    str,
    StringConstraints(strip_whitespace=True, to_lower=True, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$"),
]
NewPassword = Annotated[str, StringConstraints(min_length=MIN_PASSWORD_LENGTH, max_length=MAX_PASSWORD_LENGTH)]
FullName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


class LoginRequest(InputDto):
    email: Email
    password: str = Field(min_length=1, max_length=MAX_PASSWORD_LENGTH)


class MfaVerifyRequest(InputDto):
    code: str = Field(pattern=r"^[0-9]{6}$")


class UserOut(Dto):
    id: int
    email: str
    full_name: str
    role: Role
    mfa_enabled: bool


class LoginResult(Dto):
    mfa_required: bool
    user: UserOut | None = None


class AdminUserOut(UserOut):
    is_active: bool
    locked_until: datetime | None
    created_at: datetime


class CreateUserRequest(InputDto):
    email: Email
    full_name: FullName
    role: Role
    password: NewPassword


class UpdateUserRequest(InputDto):
    role: Role | None = None
    is_active: bool | None = None


class TotpSetup(Dto):
    """Shown once, right after the secret is created."""

    user: AdminUserOut
    secret: str
    otpauth_uri: str
    qr_svg_data_uri: str


class AuditLogOut(Dto):
    id: int
    user_email: str | None
    user_role: str | None
    ip_address: str | None
    method: str
    path: str
    action_name: str
    query_summary: dict[str, object]
    status_code: int
    latency_ms: int
    user_agent: str | None
    created_at: datetime


class AuditLogPage(Dto):
    rows: list[AuditLogOut]
    total: int
    total_pages: int


class AuditLogQuery(InputDto):
    page: int = Field(default=1, ge=1, le=100_000)
    page_size: int = Field(default=50, ge=10, le=100)
    q: str = Field(default="", max_length=200)
    outcome: Literal["", "success", "failure"] = ""
    kind: Literal["", "visits", "requests"] = ""
    days: AuditDays = 0


class AuditReportQuery(InputDto):
    days: AuditDays = 0


class AuditPerson(Dto):
    """Everything one account did. `email` is None for visitors who were not signed in."""

    email: str | None
    full_name: str | None
    role: Role | None
    visits: int
    requests: int
    failures: int
    top_page: str | None
    ip_addresses: list[str]
    first_seen: datetime
    last_seen: datetime


class AuditPage(Dto):
    path: str
    visits: int
    people: int
    last_visit: datetime


class AuditReport(Dto):
    visits: int
    people: int
    addresses: int
    people_rows: list[AuditPerson]
    page_rows: list[AuditPage]


class VisitRequest(InputDto):
    path: str = Field(max_length=300, pattern=r"^/")
    query: dict[str, str] = Field(default_factory=dict, max_length=30)

    @field_validator("query")
    @classmethod
    def _shorten(cls, query: dict[str, str]) -> dict[str, str]:
        return {key[:64]: value[:200] for key, value in query.items() if value}
