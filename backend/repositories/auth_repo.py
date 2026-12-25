from datetime import datetime
from typing import Any

from psycopg import AsyncConnection
from psycopg.sql import SQL

from backend.db.pool import Row, fetch_all, fetch_one, pool

Conn = AsyncConnection[Row]

_ADMIN_COLUMNS = SQL("id, email, full_name, role, mfa_enabled, is_active, locked_until, created_at")


async def get_session_user(user_id: int, family_id: str) -> Row | None:
    """The user, only while active and while the sign-in session has not been revoked."""
    return await fetch_one(
        """
        SELECT u.id, u.email, u.full_name, u.role, u.mfa_enabled FROM users u
        WHERE u.id = %s AND u.is_active AND EXISTS (
            SELECT 1 FROM refresh_sessions s
            WHERE s.family_id = %s::uuid AND s.user_id = u.id AND s.revoked_at IS NULL)
        """,
        (user_id, family_id),
    )


async def lock_user_by_email(conn: Conn, email: str) -> Row | None:
    return await (await conn.execute("SELECT * FROM users WHERE email = %s FOR UPDATE", (email,))).fetchone()


async def lock_user(conn: Conn, user_id: int) -> Row | None:
    return await (await conn.execute("SELECT * FROM users WHERE id = %s FOR UPDATE", (user_id,))).fetchone()


async def record_failure(conn: Conn, user_id: int, max_attempts: int, lockout_minutes: int) -> None:
    """Count a bad password or code; the last allowed attempt locks the account and restarts the count."""
    await conn.execute(
        """
        UPDATE users SET
            locked_until = CASE WHEN failed_attempts + 1 >= %(max)s
                                THEN NOW() + make_interval(mins => %(minutes)s) ELSE locked_until END,
            failed_attempts = CASE WHEN failed_attempts + 1 >= %(max)s THEN 0 ELSE failed_attempts + 1 END,
            updated_at = NOW()
        WHERE id = %(id)s
        """,
        {"id": user_id, "max": max_attempts, "minutes": lockout_minutes},
    )


async def clear_failures(conn: Conn, user_id: int) -> None:
    await conn.execute("UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = %s", (user_id,))


async def insert_session(
    conn: Conn,
    *,
    user_id: int,
    family_id: str,
    token_hash: str,
    expires_at: datetime,
    ip_address: str,
    user_agent: str | None,
) -> None:
    await conn.execute(
        """
        INSERT INTO refresh_sessions (user_id, family_id, token_hash, expires_at, ip_address, user_agent)
        VALUES (%s, %s::uuid, %s, %s, %s, %s)
        """,
        (user_id, family_id, token_hash, expires_at, ip_address, user_agent),
    )


async def lock_session(conn: Conn, token_hash: str) -> Row | None:
    cur = await conn.execute(
        """
        SELECT s.id, s.user_id, s.family_id, s.revoked_at, s.expires_at <= NOW() AS expired, u.is_active
        FROM refresh_sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = %s FOR UPDATE OF s
        """,
        (token_hash,),
    )
    return await cur.fetchone()


async def revoke_session(conn: Conn, session_id: Any) -> None:
    await conn.execute("UPDATE refresh_sessions SET revoked_at = NOW() WHERE id = %s", (session_id,))


async def revoke_family(conn: Conn, family_id: Any) -> None:
    await conn.execute(
        "UPDATE refresh_sessions SET revoked_at = NOW() WHERE family_id = %s AND revoked_at IS NULL", (family_id,)
    )


async def _revoke_user_sessions(conn: Conn, user_id: int) -> None:
    await conn.execute(
        "UPDATE refresh_sessions SET revoked_at = NOW() WHERE user_id = %s AND revoked_at IS NULL", (user_id,)
    )


async def list_users() -> list[Row]:
    return await fetch_all(SQL("SELECT {} FROM users ORDER BY id").format(_ADMIN_COLUMNS))


async def insert_user(email: str, full_name: str, role: str, password_hash: str, totp_secret: str) -> Row | None:
    """The new user, or None when the email is taken."""
    async with pool.connection() as conn:
        cur = await conn.execute(
            SQL(
                """
                INSERT INTO users (email, full_name, role, password_hash, totp_secret, mfa_enabled)
                VALUES (%s, %s, %s, %s, %s, TRUE) ON CONFLICT (email) DO NOTHING RETURNING {}
                """
            ).format(_ADMIN_COLUMNS),
            (email, full_name, role, password_hash, totp_secret),
        )
        return await cur.fetchone()


async def update_user(user_id: int, role: str | None, is_active: bool | None) -> Row | None:
    async with pool.connection() as conn:
        cur = await conn.execute(
            SQL(
                """
                UPDATE users SET role = COALESCE(%s, role), is_active = COALESCE(%s, is_active), updated_at = NOW()
                WHERE id = %s RETURNING {}
                """
            ).format(_ADMIN_COLUMNS),
            (role, is_active, user_id),
        )
        row = await cur.fetchone()
        if row is not None and is_active is False:
            await _revoke_user_sessions(conn, user_id)
        return row


async def replace_totp_secret(user_id: int, secret: str) -> Row | None:
    async with pool.connection() as conn:
        cur = await conn.execute(
            SQL(
                """
                UPDATE users SET totp_secret = %s, mfa_enabled = TRUE, updated_at = NOW()
                WHERE id = %s RETURNING {}
                """
            ).format(_ADMIN_COLUMNS),
            (secret, user_id),
        )
        row = await cur.fetchone()
        if row is not None:
            await _revoke_user_sessions(conn, user_id)
        return row


_RECENT = SQL("(%(days)s = 0 OR a.created_at >= NOW() - make_interval(days => %(days)s))")


async def list_audit_logs(
    pattern: str | None, outcome: str, kind: str, days: int, limit: int, offset: int
) -> tuple[list[Row], int]:
    params = {"pattern": pattern, "outcome": outcome, "kind": kind, "days": days, "limit": limit, "offset": offset}
    where = SQL(
        """
        WHERE (%(pattern)s::text IS NULL
               OR concat_ws(' ', user_email, action_name, path, ip_address) ILIKE %(pattern)s)
          AND (%(outcome)s = '' OR (status_code < 400) = (%(outcome)s = 'success'))
          AND (%(kind)s = '' OR (action_name = 'page_visit') = (%(kind)s = 'visits'))
          AND {}
        """
    ).format(_RECENT)
    total = await fetch_one(SQL("SELECT COUNT(*) AS total FROM audit_logs a ") + where, params)
    rows = await fetch_all(
        SQL(
            """
            SELECT id, user_email, user_role, ip_address, method, path, action_name, query_summary, status_code,
                   latency_ms, user_agent, created_at FROM audit_logs a
            """
        )
        + where
        + SQL(" ORDER BY created_at DESC, id DESC LIMIT %(limit)s OFFSET %(offset)s"),
        params,
    )
    assert total is not None
    return rows, total["total"]


async def audit_totals(days: int) -> Row:
    row = await fetch_one(
        SQL(
            """
            SELECT COUNT(*) FILTER (WHERE action_name = 'page_visit') AS visits,
                   COUNT(DISTINCT user_id) AS people, COUNT(DISTINCT ip_address) AS addresses
            FROM audit_logs a WHERE {}
            """
        ).format(_RECENT),
        {"days": days},
    )
    assert row is not None
    return row


async def audit_people(days: int) -> list[Row]:
    return await fetch_all(
        SQL(
            """
            SELECT a.user_email AS email, u.full_name, u.role,
                   COUNT(*) FILTER (WHERE a.action_name = 'page_visit') AS visits,
                   COUNT(*) FILTER (WHERE a.action_name <> 'page_visit') AS requests,
                   COUNT(*) FILTER (WHERE a.status_code >= 400) AS failures,
                   mode() WITHIN GROUP (ORDER BY a.path) FILTER (WHERE a.action_name = 'page_visit') AS top_page,
                   COALESCE(array_agg(DISTINCT a.ip_address) FILTER (WHERE a.ip_address IS NOT NULL), '{{}}')
                       AS ip_addresses,
                   MIN(a.created_at) AS first_seen, MAX(a.created_at) AS last_seen
            FROM audit_logs a LEFT JOIN users u ON u.email = a.user_email
            WHERE {}
            GROUP BY a.user_email, u.full_name, u.role ORDER BY last_seen DESC LIMIT 200
            """
        ).format(_RECENT),
        {"days": days},
    )


async def audit_pages(days: int) -> list[Row]:
    return await fetch_all(
        SQL(
            """
            SELECT path, COUNT(*) AS visits, COUNT(DISTINCT user_email) AS people, MAX(created_at) AS last_visit
            FROM audit_logs a WHERE action_name = 'page_visit' AND {}
            GROUP BY path ORDER BY visits DESC, path LIMIT 50
            """
        ).format(_RECENT),
        {"days": days},
    )
