"""Create the initial ADMIN user with TOTP enabled.

    python -m etl.seed_admin --email admin@example.com --name "Site Admin"

The password comes from a prompt, or from ADMIN_PASSWORD, or is generated with --generate-password.
The setup QR code and otpauth URI are shown once. Use --reset to replace the password and TOTP
secret of an existing admin; that also signs out all of their sessions.
"""

import argparse
import getpass
import os
import secrets
import sys

import psycopg
import pyotp
import segno

from backend.core.security import MIN_PASSWORD_LENGTH, hash_password, totp_uri
from backend.schemas.auth import Role
from config.settings import settings


def read_password(generate: bool) -> str:
    if generate:
        return secrets.token_urlsafe(18)
    if from_env := os.environ.get("ADMIN_PASSWORD"):
        return from_env
    password = getpass.getpass("Password: ")
    if password != getpass.getpass("Repeat password: "):
        sys.exit("Passwords do not match.")
    return password


def sign_out_everywhere(conn: psycopg.Connection, email: str) -> None:
    conn.execute(
        """
        UPDATE refresh_sessions SET revoked_at = NOW()
        WHERE revoked_at IS NULL AND user_id = (SELECT id FROM users WHERE email = %s)
        """,
        (email,),
    )


def save_user(conn: psycopg.Connection, email: str, name: str, password_hash: str, role: Role, secret: str) -> None:
    """Create the user with TOTP on, or replace the login details of an existing one and end its sessions."""
    conn.execute(
        """
        INSERT INTO users (email, full_name, password_hash, role, totp_secret, mfa_enabled)
        VALUES (%s, %s, %s, %s, %s, TRUE)
        ON CONFLICT (email) DO UPDATE SET
            password_hash = EXCLUDED.password_hash, role = EXCLUDED.role, totp_secret = EXCLUDED.totp_secret,
            mfa_enabled = TRUE, is_active = TRUE, failed_attempts = 0, locked_until = NULL, updated_at = NOW()
        """,
        (email, name, password_hash, role, secret),
    )
    sign_out_everywhere(conn, email)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--email", default="admin@efda.local")
    parser.add_argument("--name", default="Administrator")
    parser.add_argument("--generate-password", action="store_true")
    parser.add_argument("--reset", action="store_true")
    args = parser.parse_args()

    email = args.email.strip().lower()
    password = read_password(args.generate_password)
    if len(password) < MIN_PASSWORD_LENGTH:
        sys.exit(f"Password must have at least {MIN_PASSWORD_LENGTH} characters.")
    secret = pyotp.random_base32()

    with psycopg.connect(settings.DATABASE_URL) as conn:
        existing = conn.execute("SELECT id FROM users WHERE email = %s", (email,)).fetchone()
        if existing and not args.reset:
            sys.exit(f"{email} already exists. Use --reset to replace the password and TOTP secret.")
        save_user(conn, email, args.name, hash_password(password), "ADMIN", secret)

    uri = totp_uri(secret, email)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    print(f"\nADMIN ready: {email}")
    if args.generate_password:
        print(f"Password (shown once): {password}")
    print(f"TOTP setup URI (shown once): {uri}\nScan with an authenticator app:\n")
    segno.make(uri).terminal(compact=True)


if __name__ == "__main__":
    main()
