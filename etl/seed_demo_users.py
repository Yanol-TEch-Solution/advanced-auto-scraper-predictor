"""Create one demo user per role, for trying the app on a development machine.

    python -m etl.seed_demo_users            create the users, or give them new passwords
    python -m etl.seed_demo_users --codes    print the current authenticator codes (when DEV_MFA_CODE is off)
    python -m etl.seed_demo_users --remove   deactivate the users and sign them out

Passwords are random and are written to runtime/demo-credentials.txt, which git ignores.
"""

import argparse
import re
import secrets
import sys
import time
from pathlib import Path

import psycopg
import pyotp

from backend.core.config import settings as backend_settings
from backend.core.security import hash_password, totp_uri
from backend.schemas.auth import Role
from config.settings import settings
from etl.seed_admin import save_user, sign_out_everywhere

RUNTIME_DIR = Path("runtime")
CREDENTIALS_PATH = RUNTIME_DIR / "demo-credentials.txt"

DEMO_USERS: list[tuple[Role, str, str]] = [
    ("VIEWER", "viewer@efda.local", "Demo Viewer"),
    ("ANALYST", "analyst@efda.local", "Demo Analyst"),
    ("DATA_SCIENTIST", "scientist@efda.local", "Demo Data Scientist"),
    ("ADMIN", "demo-admin@efda.local", "Demo Admin"),
]


def seed() -> None:
    code = backend_settings.DEV_MFA_CODE or "run python -m etl.seed_demo_users --codes"
    lines = ["Demo logins for development only.", ""]
    with psycopg.connect(settings.DATABASE_URL) as conn:
        for role, email, name in DEMO_USERS:
            password = secrets.token_urlsafe(12)
            secret = pyotp.random_base32()
            save_user(conn, email, name, hash_password(password), role, secret)
            lines += [
                f"{role}",
                f"  Email:    {email}",
                f"  Password: {password}",
                f"  Two-factor code: {code}",
                f"  Authenticator key (not needed while DEV_MFA_CODE is set): {secret}",
                f"  {totp_uri(secret, email)}",
                "",
            ]
        RUNTIME_DIR.mkdir(exist_ok=True)
        CREDENTIALS_PATH.write_text("\n".join(lines), encoding="utf-8")
    print(f"{len(DEMO_USERS)} demo users ready. Passwords are in {CREDENTIALS_PATH}")


def print_codes() -> None:
    if not CREDENTIALS_PATH.exists():
        sys.exit("No demo users yet. Run: python -m etl.seed_demo_users")
    text = CREDENTIALS_PATH.read_text(encoding="utf-8")
    for email, secret in re.findall(r"Email: +(\S+).*?Authenticator key[^:]*: +(\S+)", text, flags=re.DOTALL):
        print(f"{email:<24} {pyotp.TOTP(secret).now()}")
    print(f"Valid for {30 - int(time.time()) % 30} more seconds. Each code works once.")


def remove() -> None:
    with psycopg.connect(settings.DATABASE_URL) as conn:
        for _, email, _ in DEMO_USERS:
            conn.execute("UPDATE users SET is_active = FALSE, updated_at = NOW() WHERE email = %s", (email,))
            sign_out_everywhere(conn, email)
    CREDENTIALS_PATH.unlink(missing_ok=True)
    print("Demo users deactivated.")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    action = parser.add_mutually_exclusive_group()
    action.add_argument("--codes", action="store_true")
    action.add_argument("--remove", action="store_true")
    args = parser.parse_args()
    if args.codes:
        print_codes()
    elif args.remove:
        remove()
    else:
        seed()


if __name__ == "__main__":
    main()
