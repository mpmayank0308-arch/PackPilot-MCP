import hashlib
import json
import os
import secrets
import sqlite3
import threading
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

from argon2 import PasswordHasher, Type
from argon2.exceptions import VerificationError, VerifyMismatchError


_PASSWORD_HASHER = PasswordHasher(type=Type.ID)
_DUMMY_PASSWORD_HASH = _PASSWORD_HASHER.hash(secrets.token_urlsafe(32))
_INITIALIZATION_LOCK = threading.Lock()
_INITIALIZED_DB_PATHS: set[str] = set()
SESSION_COOKIE_NAME = os.getenv("PACKPILOT_SESSION_COOKIE_NAME", "packpilot_session")
SESSION_TTL_SECONDS = int(os.getenv("PACKPILOT_SESSION_TTL_SECONDS", "604800"))
if not 300 <= SESSION_TTL_SECONDS <= 2_592_000:
    raise ValueError("PACKPILOT_SESSION_TTL_SECONDS must be between 300 and 2592000.")


class DuplicateEmailError(Exception):
    pass


def _database_path() -> Path:
    configured = os.getenv("PACKPILOT_AUTH_DB_PATH")
    return Path(configured) if configured else Path(__file__).resolve().parents[2] / "auth_store.sqlite3"


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _connect() -> sqlite3.Connection:
    path = _database_path()
    path_key = str(path.resolve())
    existed_before = path.exists()
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(str(path), timeout=30)
    try:
        os.chmod(path, 0o600)
    except OSError:
        pass
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    connection.execute("PRAGMA busy_timeout = 30000")
    if not existed_before or path_key not in _INITIALIZED_DB_PATHS:
        with _INITIALIZATION_LOCK:
            if not existed_before or path_key not in _INITIALIZED_DB_PATHS:
                connection.executescript(
                    """
                    CREATE TABLE IF NOT EXISTS users (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        full_name TEXT NOT NULL,
                        email TEXT NOT NULL COLLATE NOCASE UNIQUE,
                        password_hash TEXT NOT NULL,
                        created_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL,
                        is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))
                    );
                    CREATE TABLE IF NOT EXISTS user_sessions (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                        session_id_hash TEXT NOT NULL UNIQUE,
                        created_at TEXT NOT NULL,
                        expires_at TEXT NOT NULL,
                        is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))
                    );
                    CREATE INDEX IF NOT EXISTS user_sessions_user_id_idx
                        ON user_sessions(user_id);
                    CREATE INDEX IF NOT EXISTS user_sessions_expiry_idx
                        ON user_sessions(is_active, expires_at);
                    CREATE TABLE IF NOT EXISTS user_trips (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                        trip_name TEXT NOT NULL,
                        origin TEXT NOT NULL,
                        destination TEXT NOT NULL,
                        departure_date TEXT NOT NULL,
                        return_date TEXT,
                        trip_status TEXT NOT NULL DEFAULT 'planned',
                        purpose TEXT,
                        created_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL
                    );
                    CREATE INDEX IF NOT EXISTS user_trips_user_departure_idx
                        ON user_trips(user_id, departure_date);
                    CREATE TABLE IF NOT EXISTS auth_login_limits (
                        bucket_hash TEXT PRIMARY KEY,
                        attempts INTEGER NOT NULL,
                        window_started_at REAL NOT NULL,
                        blocked_until REAL NOT NULL DEFAULT 0
                    );
                    CREATE TABLE IF NOT EXISTS calendar_oauth_states (
                        state_hash TEXT PRIMARY KEY,
                        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                        created_at TEXT NOT NULL,
                        expires_at TEXT NOT NULL
                    );
                    CREATE INDEX IF NOT EXISTS calendar_oauth_states_expiry_idx
                        ON calendar_oauth_states(expires_at);
                    CREATE TABLE IF NOT EXISTS google_calendar_credentials (
                        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                        encrypted_credentials BLOB NOT NULL,
                        updated_at TEXT NOT NULL
                    );
                    CREATE TABLE IF NOT EXISTS google_gmail_credentials (
                        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                        encrypted_credentials BLOB NOT NULL,
                        updated_at TEXT NOT NULL
                    );
                    CREATE TABLE IF NOT EXISTS calendar_event_approvals (
                        id TEXT PRIMARY KEY,
                        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                        title TEXT NOT NULL,
                        description TEXT NOT NULL DEFAULT '',
                        start_time TEXT NOT NULL,
                        end_time TEXT NOT NULL,
                        status TEXT NOT NULL DEFAULT 'pending',
                        google_event_id TEXT,
                        created_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL
                    );
                    CREATE INDEX IF NOT EXISTS calendar_event_approvals_user_status_idx
                        ON calendar_event_approvals(user_id, status, created_at);
                    CREATE TABLE IF NOT EXISTS refund_claims (
                        id TEXT PRIMARY KEY,
                        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                        airline TEXT NOT NULL,
                        flight_number TEXT NOT NULL,
                        booking_reference TEXT,
                        origin TEXT,
                        destination TEXT,
                        departure_date TEXT,
                        disruption_type TEXT NOT NULL,
                        delay_minutes INTEGER NOT NULL DEFAULT 0,
                        claim_status TEXT NOT NULL DEFAULT 'eligible',
                        notes TEXT NOT NULL DEFAULT '',
                        created_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL
                    );
                    CREATE INDEX IF NOT EXISTS refund_claims_user_idx
                        ON refund_claims(user_id, updated_at);
                    CREATE TABLE IF NOT EXISTS user_readiness_state (
                        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                        packing_list_generated INTEGER NOT NULL DEFAULT 0,
                        weather_checked INTEGER NOT NULL DEFAULT 0,
                        updated_at TEXT NOT NULL
                    );
                    CREATE TABLE IF NOT EXISTS user_audits (
                        id TEXT PRIMARY KEY,
                        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                        event_name TEXT NOT NULL,
                        payload_json TEXT NOT NULL,
                        requires_review INTEGER NOT NULL DEFAULT 0,
                        created_at TEXT NOT NULL
                    );
                    CREATE INDEX IF NOT EXISTS user_audits_user_created_idx
                        ON user_audits(user_id, created_at);
                    """
                )
                _INITIALIZED_DB_PATHS.add(path_key)
    return connection


def _public_user(row: sqlite3.Row) -> dict:
    return {
        "id": row["id"],
        "full_name": row["full_name"],
        "email": row["email"],
        "created_at": row["created_at"],
    }


def hash_password(password: str) -> str:
    return _PASSWORD_HASHER.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return _PASSWORD_HASHER.verify(password_hash, password)
    except (VerifyMismatchError, VerificationError):
        return False


def create_user(full_name: str, email: str, password: str) -> dict:
    now = _now().isoformat()
    password_hash = hash_password(password)
    connection = _connect()
    try:
        connection.execute("BEGIN IMMEDIATE")
        cursor = connection.execute(
            """
            INSERT INTO users(full_name, email, password_hash, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (full_name, email, password_hash, now, now),
        )
        row = connection.execute(
            "SELECT id, full_name, email, created_at FROM users WHERE id = ?",
            (cursor.lastrowid,),
        ).fetchone()
        connection.commit()
        return _public_user(row)
    except sqlite3.IntegrityError as error:
        connection.rollback()
        if "users.email" in str(error).lower() or "unique constraint" in str(error).lower():
            raise DuplicateEmailError from error
        raise
    finally:
        connection.close()


def _login_bucket(email: str, remote_address: str) -> str:
    value = f"{email.casefold()}|{remote_address}".encode("utf-8")
    return hashlib.sha256(value).hexdigest()


def check_login_rate_limit(email: str, remote_address: str) -> bool:
    bucket = _login_bucket(email, remote_address)
    now = _now().timestamp()
    connection = _connect()
    try:
        connection.execute(
            "DELETE FROM auth_login_limits "
            "WHERE blocked_until <= ? AND window_started_at <= ?",
            (now, now - 900),
        )
        connection.execute(
            "UPDATE auth_login_limits SET attempts = 0, window_started_at = ?, blocked_until = 0 "
            "WHERE bucket_hash = ? AND window_started_at <= ?",
            (now, bucket, now - 900),
        )
        connection.commit()
        row = connection.execute(
            "SELECT blocked_until FROM auth_login_limits WHERE bucket_hash = ?",
            (bucket,),
        ).fetchone()
        return row is None or row["blocked_until"] <= now
    finally:
        connection.close()


def record_login_failure(email: str, remote_address: str) -> None:
    bucket = _login_bucket(email, remote_address)
    now = _now().timestamp()
    connection = _connect()
    try:
        connection.execute("BEGIN IMMEDIATE")
        row = connection.execute(
            "SELECT attempts, window_started_at FROM auth_login_limits WHERE bucket_hash = ?",
            (bucket,),
        ).fetchone()
        if row is None or row["window_started_at"] <= now - 900:
            attempts = 1
            window_started_at = now
        else:
            attempts = row["attempts"] + 1
            window_started_at = row["window_started_at"]
        blocked_until = now + 900 if attempts >= 5 else 0
        connection.execute(
            """
            INSERT INTO auth_login_limits(bucket_hash, attempts, window_started_at, blocked_until)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(bucket_hash) DO UPDATE SET
                attempts = excluded.attempts,
                window_started_at = excluded.window_started_at,
                blocked_until = excluded.blocked_until
            """,
            (bucket, attempts, window_started_at, blocked_until),
        )
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def _clear_login_failures(email: str, remote_address: str) -> None:
    connection = _connect()
    try:
        connection.execute(
            "DELETE FROM auth_login_limits WHERE bucket_hash = ?",
            (_login_bucket(email, remote_address),),
        )
        connection.commit()
    finally:
        connection.close()


def authenticate_and_create_session(
    email: str,
    password: str,
    remote_address: str,
) -> Optional[tuple[dict, str]]:
    connection = _connect()
    try:
        connection.execute("BEGIN IMMEDIATE")
        now = _now()
        now_text = now.isoformat()
        connection.execute(
            "UPDATE user_sessions SET is_active = 0 WHERE is_active = 1 AND expires_at <= ?",
            (now_text,),
        )
        connection.commit()
        row = connection.execute(
            "SELECT * FROM users WHERE email = ? COLLATE NOCASE",
            (email,),
        ).fetchone()

        password_hash = row["password_hash"] if row else _DUMMY_PASSWORD_HASH
        password_valid = verify_password(password_hash, password)
        if not row or not password_valid or not row["is_active"]:
            connection.commit()
            record_login_failure(email, remote_address)
            return None

        raw_session_id = secrets.token_urlsafe(32)
        session_hash = hashlib.sha256(raw_session_id.encode("utf-8")).hexdigest()
        expires_at = (now + timedelta(seconds=SESSION_TTL_SECONDS)).isoformat()
        connection.execute(
            """
            INSERT INTO user_sessions(user_id, session_id_hash, created_at, expires_at, is_active)
            VALUES (?, ?, ?, ?, 1)
            """,
            (row["id"], session_hash, now_text, expires_at),
        )
        connection.commit()
        _clear_login_failures(email, remote_address)
        return _public_user(row), raw_session_id
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def get_user_for_session(raw_session_id: Optional[str]) -> Optional[dict]:
    if not raw_session_id:
        return None
    session_hash = hashlib.sha256(raw_session_id.encode("utf-8")).hexdigest()
    now_text = _now().isoformat()
    connection = _connect()
    try:
        connection.execute(
            "UPDATE user_sessions SET is_active = 0 WHERE is_active = 1 AND expires_at <= ?",
            (now_text,),
        )
        connection.commit()
        row = connection.execute(
            """
            SELECT users.id, users.full_name, users.email, users.created_at
            FROM user_sessions
            JOIN users ON users.id = user_sessions.user_id
            WHERE user_sessions.session_id_hash = ?
              AND user_sessions.is_active = 1
              AND user_sessions.expires_at > ?
              AND users.is_active = 1
            """,
            (session_hash, now_text),
        ).fetchone()
        return _public_user(row) if row else None
    finally:
        connection.close()


def invalidate_session(raw_session_id: Optional[str]) -> None:
    if not raw_session_id:
        return
    session_hash = hashlib.sha256(raw_session_id.encode("utf-8")).hexdigest()
    connection = _connect()
    try:
        connection.execute(
            "UPDATE user_sessions SET is_active = 0 WHERE session_id_hash = ?",
            (session_hash,),
        )
        connection.commit()
    finally:
        connection.close()


def sign_out_and_disconnect(raw_session_id: Optional[str]) -> None:
    """End this session and forget its owner's Google connections on explicit logout."""
    if not raw_session_id:
        return
    session_hash = hashlib.sha256(raw_session_id.encode("utf-8")).hexdigest()
    connection = _connect()
    try:
        connection.execute("BEGIN IMMEDIATE")
        row = connection.execute(
            "SELECT user_id FROM user_sessions WHERE session_id_hash = ? AND is_active = 1 AND expires_at > ?",
            (session_hash, _now().isoformat()),
        ).fetchone()
        if row:
            user_id = row["user_id"]
            connection.execute("DELETE FROM google_gmail_credentials WHERE user_id = ?", (user_id,))
            connection.execute("DELETE FROM google_calendar_credentials WHERE user_id = ?", (user_id,))
            connection.execute("UPDATE user_sessions SET is_active = 0 WHERE session_id_hash = ?", (session_hash,))
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def create_trip(user_id: int, trip: dict) -> dict:
    now = _now().isoformat()
    connection = _connect()
    try:
        cursor = connection.execute(
            """
            INSERT INTO user_trips(
                user_id, trip_name, origin, destination, departure_date,
                return_date, trip_status, purpose, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user_id,
                trip["trip_name"],
                trip["origin"],
                trip["destination"],
                trip["departure_date"],
                trip.get("return_date"),
                trip["trip_status"],
                trip.get("purpose"),
                now,
                now,
            ),
        )
        row = connection.execute(
            "SELECT id, trip_name, origin, destination, departure_date, return_date, "
            "trip_status, purpose, created_at, updated_at "
            "FROM user_trips WHERE id = ? AND user_id = ?",
            (cursor.lastrowid, user_id),
        ).fetchone()
        connection.commit()
        return dict(row)
    finally:
        connection.close()


def list_trips(user_id: int) -> list[dict]:
    connection = _connect()
    try:
        rows = connection.execute(
            "SELECT id, trip_name, origin, destination, departure_date, return_date, "
            "trip_status, purpose, created_at, updated_at "
            "FROM user_trips WHERE user_id = ? ORDER BY departure_date, id",
            (user_id,),
        ).fetchall()
        return [dict(row) for row in rows]
    finally:
        connection.close()


def create_calendar_oauth_state(user_id: int, state_hash: str, expires_at: str) -> None:
    connection = _connect()
    try:
        connection.execute("BEGIN IMMEDIATE")
        connection.execute(
            "DELETE FROM calendar_oauth_states WHERE expires_at <= ?",
            (_now().isoformat(),),
        )
        connection.execute(
            "INSERT INTO calendar_oauth_states(state_hash, user_id, created_at, expires_at) "
            "VALUES (?, ?, ?, ?)",
            (state_hash, user_id, _now().isoformat(), expires_at),
        )
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def consume_calendar_oauth_state(state_hash: str, user_id: int) -> bool:
    now = _now().isoformat()
    connection = _connect()
    try:
        connection.execute("BEGIN IMMEDIATE")
        row = connection.execute(
            "SELECT user_id, expires_at FROM calendar_oauth_states WHERE state_hash = ?",
            (state_hash,),
        ).fetchone()
        if row is None:
            connection.commit()
            return False
        connection.execute(
            "DELETE FROM calendar_oauth_states WHERE state_hash = ?",
            (state_hash,),
        )
        connection.commit()
        return row["user_id"] == user_id and row["expires_at"] > now
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def save_calendar_credentials(user_id: int, encrypted_credentials: bytes) -> None:
    connection = _connect()
    try:
        connection.execute(
            """
            INSERT INTO google_calendar_credentials(user_id, encrypted_credentials, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                encrypted_credentials = excluded.encrypted_credentials,
                updated_at = excluded.updated_at
            """,
            (user_id, encrypted_credentials, _now().isoformat()),
        )
        connection.commit()
    finally:
        connection.close()


def load_calendar_credentials(user_id: int) -> Optional[bytes]:
    connection = _connect()
    try:
        row = connection.execute(
            "SELECT encrypted_credentials FROM google_calendar_credentials WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        return bytes(row["encrypted_credentials"]) if row else None
    finally:
        connection.close()


def has_calendar_credentials(user_id: int) -> bool:
    connection = _connect()
    try:
        return connection.execute(
            "SELECT 1 FROM google_calendar_credentials WHERE user_id = ?",
            (user_id,),
        ).fetchone() is not None
    finally:
        connection.close()


def save_gmail_credentials(user_id: int, encrypted_credentials: bytes) -> None:
    connection = _connect()
    try:
        connection.execute(
            """INSERT INTO google_gmail_credentials(user_id, encrypted_credentials, updated_at)
            VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET
            encrypted_credentials=excluded.encrypted_credentials, updated_at=excluded.updated_at""",
            (user_id, encrypted_credentials, _now().isoformat()),
        )
        connection.commit()
    finally:
        connection.close()


def load_gmail_credentials(user_id: int) -> Optional[bytes]:
    connection = _connect()
    try:
        row = connection.execute(
            "SELECT encrypted_credentials FROM google_gmail_credentials WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        return bytes(row["encrypted_credentials"]) if row else None
    finally:
        connection.close()


def has_gmail_credentials(user_id: int) -> bool:
    connection = _connect()
    try:
        return connection.execute(
            "SELECT 1 FROM google_gmail_credentials WHERE user_id = ?", (user_id,)
        ).fetchone() is not None
    finally:
        connection.close()


def create_calendar_approval(user_id: int, event: dict) -> dict:
    now = _now().isoformat()
    approval_id = uuid.uuid4().hex
    connection = _connect()
    try:
        connection.execute(
            """
            INSERT INTO calendar_event_approvals(
                id, user_id, title, description, start_time, end_time,
                status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)
            """,
            (
                approval_id,
                user_id,
                event["title"],
                event.get("description", ""),
                event["start_time"],
                event["end_time"],
                now,
                now,
            ),
        )
        row = connection.execute(
            "SELECT * FROM calendar_event_approvals WHERE id = ? AND user_id = ?",
            (approval_id, user_id),
        ).fetchone()
        connection.commit()
        return dict(row)
    finally:
        connection.close()


def list_calendar_approvals(user_id: int) -> list[dict]:
    connection = _connect()
    try:
        rows = connection.execute(
            """
            SELECT * FROM calendar_event_approvals
            WHERE user_id = ? AND status IN ('pending', 'processing')
            ORDER BY created_at, id
            """,
            (user_id,),
        ).fetchall()
        return [dict(row) for row in rows]
    finally:
        connection.close()


def get_calendar_approval(user_id: int, approval_id: str) -> Optional[dict]:
    connection = _connect()
    try:
        row = connection.execute(
            "SELECT * FROM calendar_event_approvals WHERE id = ? AND user_id = ?",
            (approval_id, user_id),
        ).fetchone()
        return dict(row) if row else None
    finally:
        connection.close()


def claim_calendar_approval(user_id: int, approval_id: str) -> Optional[dict]:
    connection = _connect()
    try:
        connection.execute("BEGIN IMMEDIATE")
        row = connection.execute(
            "SELECT * FROM calendar_event_approvals WHERE id = ? AND user_id = ?",
            (approval_id, user_id),
        ).fetchone()
        if row is None or row["status"] not in {"pending", "processing"}:
            connection.commit()
            return None
        if row["status"] == "pending":
            connection.execute(
                """
                UPDATE calendar_event_approvals
                SET status = 'processing', updated_at = ?
                WHERE id = ? AND user_id = ? AND status = 'pending'
                """,
                (_now().isoformat(), approval_id, user_id),
            )
        claimed = connection.execute(
            "SELECT * FROM calendar_event_approvals WHERE id = ? AND user_id = ?",
            (approval_id, user_id),
        ).fetchone()
        connection.commit()
        return dict(claimed)
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def complete_calendar_approval(user_id: int, approval_id: str, google_event_id: str) -> Optional[dict]:
    connection = _connect()
    try:
        connection.execute(
            """
            UPDATE calendar_event_approvals
            SET status = 'created', google_event_id = ?, updated_at = ?
            WHERE id = ? AND user_id = ? AND status = 'processing'
            """,
            (google_event_id, _now().isoformat(), approval_id, user_id),
        )
        row = connection.execute(
            "SELECT * FROM calendar_event_approvals WHERE id = ? AND user_id = ?",
            (approval_id, user_id),
        ).fetchone()
        connection.commit()
        return dict(row) if row else None
    finally:
        connection.close()


def release_calendar_approval(user_id: int, approval_id: str) -> None:
    connection = _connect()
    try:
        connection.execute(
            """
            UPDATE calendar_event_approvals
            SET status = 'pending', updated_at = ?
            WHERE id = ? AND user_id = ? AND status = 'processing'
            """,
            (_now().isoformat(), approval_id, user_id),
        )
        connection.commit()
    finally:
        connection.close()


def create_refund_claim(user_id: int, claim: dict) -> dict:
    now = _now().isoformat()
    claim_id = uuid.uuid4().hex
    connection = _connect()
    try:
        connection.execute(
            """
            INSERT INTO refund_claims(
                id, user_id, airline, flight_number, booking_reference,
                origin, destination, departure_date, disruption_type,
                delay_minutes, claim_status, notes, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                claim_id,
                user_id,
                claim["airline"],
                claim["flight_number"],
                claim.get("booking_reference"),
                claim.get("origin"),
                claim.get("destination"),
                claim.get("departure_date"),
                claim.get("disruption_type", "delayed"),
                int(claim.get("delay_minutes") or 0),
                claim.get("claim_status", "eligible"),
                claim.get("notes", ""),
                now,
                now,
            ),
        )
        row = connection.execute(
            "SELECT * FROM refund_claims WHERE id = ? AND user_id = ?",
            (claim_id, user_id),
        ).fetchone()
        connection.commit()
        return dict(row)
    finally:
        connection.close()


def list_refund_claims(user_id: int) -> list[dict]:
    connection = _connect()
    try:
        rows = connection.execute(
            """
            SELECT * FROM refund_claims
            WHERE user_id = ?
            ORDER BY updated_at DESC, id DESC
            """,
            (user_id,),
        ).fetchall()
        return [dict(row) for row in rows]
    finally:
        connection.close()


def update_refund_claim(
    user_id: int,
    claim_id: str,
    claim_status: Optional[str] = None,
    notes: Optional[str] = None,
) -> Optional[dict]:
    connection = _connect()
    try:
        existing = connection.execute(
            "SELECT * FROM refund_claims WHERE id = ? AND user_id = ?",
            (claim_id, user_id),
        ).fetchone()
        if existing is None:
            return None
        next_status = claim_status if claim_status is not None else existing["claim_status"]
        next_notes = notes if notes is not None else existing["notes"]
        connection.execute(
            """
            UPDATE refund_claims
            SET claim_status = ?, notes = ?, updated_at = ?
            WHERE id = ? AND user_id = ?
            """,
            (next_status, next_notes, _now().isoformat(), claim_id, user_id),
        )
        updated = connection.execute(
            "SELECT * FROM refund_claims WHERE id = ? AND user_id = ?",
            (claim_id, user_id),
        ).fetchone()
        connection.commit()
        return dict(updated) if updated else None
    finally:
        connection.close()


def update_user_profile(user_id: int, full_name: str) -> Optional[dict]:
    connection = _connect()
    try:
        connection.execute(
            "UPDATE users SET full_name = ?, updated_at = ? WHERE id = ? AND is_active = 1",
            (full_name, _now().isoformat(), user_id),
        )
        row = connection.execute(
            "SELECT id, full_name, email, created_at FROM users WHERE id = ? AND is_active = 1",
            (user_id,),
        ).fetchone()
        connection.commit()
        return _public_user(row) if row else None
    finally:
        connection.close()


def get_user_readiness_state(user_id: int) -> dict:
    connection = _connect()
    try:
        row = connection.execute(
            "SELECT packing_list_generated, weather_checked FROM user_readiness_state WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        if row is None:
            return {"packing_list_generated": False, "weather_checked": False}
        return {
            "packing_list_generated": bool(row["packing_list_generated"]),
            "weather_checked": bool(row["weather_checked"]),
        }
    finally:
        connection.close()


def mark_packing_list_generated(user_id: int) -> None:
    now = _now().isoformat()
    connection = _connect()
    try:
        connection.execute(
            """
            INSERT INTO user_readiness_state(user_id, packing_list_generated, weather_checked, updated_at)
            VALUES (?, 1, 0, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                packing_list_generated = 1,
                updated_at = excluded.updated_at
            """,
            (user_id, now),
        )
        connection.commit()
    finally:
        connection.close()


def mark_weather_checked(user_id: int) -> None:
    now = _now().isoformat()
    connection = _connect()
    try:
        connection.execute(
            """
            INSERT INTO user_readiness_state(user_id, packing_list_generated, weather_checked, updated_at)
            VALUES (?, 0, 1, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                weather_checked = 1,
                updated_at = excluded.updated_at
            """,
            (user_id, now),
        )
        connection.commit()
    finally:
        connection.close()


def create_audit(user_id: int, audit: dict) -> dict:
    connection = _connect()
    try:
        connection.execute(
            """
            INSERT INTO user_audits(id, user_id, event_name, payload_json, requires_review, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                audit["id"],
                user_id,
                audit["event_name"],
                json.dumps(audit),
                1 if audit.get("requires_review") else 0,
                audit["created_at"],
            ),
        )
        connection.commit()
        return audit
    finally:
        connection.close()


def list_audits(user_id: int) -> list[dict]:
    connection = _connect()
    try:
        rows = connection.execute(
            """
            SELECT payload_json FROM user_audits
            WHERE user_id = ?
            ORDER BY created_at DESC, id DESC
            """,
            (user_id,),
        ).fetchall()
        return [json.loads(row["payload_json"]) for row in rows]
    finally:
        connection.close()


def get_audit_summary(user_id: int) -> dict:
    connection = _connect()
    try:
        row = connection.execute(
            """
            SELECT
                COUNT(*) AS total,
                COALESCE(SUM(requires_review), 0) AS collisions
            FROM user_audits
            WHERE user_id = ?
            """,
            (user_id,),
        ).fetchone()
        total = int(row["total"])
        collisions = int(row["collisions"])
        return {
            "total": total,
            "collisions": collisions,
            "clear_checks": total - collisions,
        }
    finally:
        connection.close()


def get_workspace_admin_stats(user_id: int) -> dict:
    connection = _connect()
    try:
        total_users = connection.execute(
            "SELECT COUNT(*) FROM users WHERE is_active = 1"
        ).fetchone()[0]
        total_trips = connection.execute(
            "SELECT COUNT(*) FROM user_trips WHERE user_id = ?",
            (user_id,),
        ).fetchone()[0]
        cal_connected = connection.execute(
            "SELECT COUNT(*) FROM google_calendar_credentials WHERE user_id = ?",
            (user_id,),
        ).fetchone()[0]
        gmail_connected = connection.execute(
            "SELECT COUNT(*) FROM google_gmail_credentials WHERE user_id = ?",
            (user_id,),
        ).fetchone()[0]
        pending_approvals = connection.execute(
            "SELECT COUNT(*) FROM calendar_event_approvals WHERE user_id = ? AND status IN ('pending', 'processing')",
            (user_id,),
        ).fetchone()[0]
        return {
            "total_users": int(total_users),
            "total_trips": int(total_trips),
            "active_automations": int(cal_connected + gmail_connected),
            "pending_approvals": int(pending_approvals),
        }
    finally:
        connection.close()


def list_workspace_activity(user_id: int, limit: int = 25) -> list[dict]:
    connection = _connect()
    try:
        activities: list[dict] = []
        trips = connection.execute(
            "SELECT id, trip_name, origin, destination, departure_date, created_at FROM user_trips WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
            (user_id, limit),
        ).fetchall()
        for row in trips:
            activities.append({
                "type": "trip",
                "id": row["id"],
                "title": row["trip_name"],
                "detail": f"{row['origin']} -> {row['destination']} ({row['departure_date']})",
                "timestamp": row["created_at"],
            })

        approvals = connection.execute(
            "SELECT id, title, status, updated_at FROM calendar_event_approvals WHERE user_id = ? ORDER BY updated_at DESC LIMIT ?",
            (user_id, limit),
        ).fetchall()
        for row in approvals:
            activities.append({
                "type": "calendar_approval",
                "id": row["id"],
                "title": row["title"],
                "detail": f"Status: {row['status']}",
                "timestamp": row["updated_at"],
            })

        audits = connection.execute(
            "SELECT id, event_name, requires_review, created_at FROM user_audits WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
            (user_id, limit),
        ).fetchall()
        for row in audits:
            activities.append({
                "type": "audit",
                "id": row["id"],
                "title": row["event_name"],
                "detail": "Collision detected" if row["requires_review"] else "Buffer clear",
                "timestamp": row["created_at"],
            })

        claims = connection.execute(
            "SELECT id, airline, flight_number, claim_status, updated_at FROM refund_claims WHERE user_id = ? ORDER BY updated_at DESC LIMIT ?",
            (user_id, limit),
        ).fetchall()
        for row in claims:
            activities.append({
                "type": "refund_claim",
                "id": row["id"],
                "title": f"{row['airline']} {row['flight_number']}",
                "detail": f"Claim status: {row['claim_status']}",
                "timestamp": row["updated_at"],
            })

        activities.sort(key=lambda item: item.get("timestamp") or "", reverse=True)
        return activities[:limit]
    finally:
        connection.close()



