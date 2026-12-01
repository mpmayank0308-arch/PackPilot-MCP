
import json
import os
import sqlite3
import threading
from contextlib import contextmanager
from datetime import date, datetime, timezone
from hashlib import sha256
from pathlib import Path
from typing import Iterator, Literal, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.services.email_service import (
    create_reschedule_draft,
    extract_travel_context,
    normalize_destination,
)

router = APIRouter(
    prefix="/email",
    tags=["email"]
)

# Fictional demo emails
DEMO_EMAILS = [
    {
        "id": 1,
        "sender": "SkyWays Airlines",
        "subject": "Flight Booking Confirmed",
        "body": "Your flight to Goa is confirmed. Flight number SW204. Departure date: 2026-12-05.",
        "type": "flight",
        "destination": "Goa",
        "flight_number": "SW204",
        "departure_date": "2026-12-05"
    },
    {
        "id": 2,
        "sender": "Seaside Hotel",
        "subject": "Hotel Reservation Confirmed",
        "body": "Your hotel reservation in Goa is confirmed from 2026-12-05 to 2026-12-08.",
        "type": "hotel",
        "destination": "Goa",
        "hotel_name": "Seaside Hotel",
        "check_in": "2026-12-05",
        "check_out": "2026-12-08"
    }
]

EMAIL_DB_PATH = Path(
    os.environ.get(
        "PACKPILOT_EMAIL_DB_PATH",
        str(Path(__file__).resolve().parents[2] / "email_store.sqlite3"),
    )
)
_INITIALIZED_STORES: set[str] = set()
_INITIALIZATION_LOCK = threading.Lock()


class DemoEmailRequest(BaseModel):
    sender: str = Field(min_length=1, max_length=255)
    recipient: Optional[str] = Field(default=None, max_length=255)
    subject: str = Field(min_length=1, max_length=500)
    body: str = Field(min_length=1, max_length=20000)
    category: Literal["flight", "hotel", "train", "bus", "event", "airport_transfer", "other"]
    idempotency_key: Optional[str] = Field(default=None, max_length=255)
    trip_id: Optional[str] = Field(default=None, max_length=255)


class ReadStatusRequest(BaseModel):
    is_read: bool


class RescheduleDraftRequest(BaseModel):
    recipient: str = Field(min_length=3, max_length=255)
    event_name: str = Field(min_length=1, max_length=255)
    original_start: str = Field(min_length=1, max_length=100)
    original_end: str = Field(min_length=1, max_length=100)
    proposed_start: Optional[str] = Field(default=None, min_length=1, max_length=100)
    proposed_end: Optional[str] = Field(default=None, min_length=1, max_length=100)
    reason: str = Field(min_length=1, max_length=1000)


class DemoSendRequest(BaseModel):
    idempotency_key: str = Field(min_length=1, max_length=255)
    recipient: str = Field(min_length=3, max_length=255)
    subject: str = Field(min_length=1, max_length=500)
    body: str = Field(min_length=1, max_length=20000)
    source_email_id: Optional[int] = None
    trip_id: Optional[str] = Field(default=None, max_length=255)
    conflict_id: Optional[str] = Field(default=None, max_length=255)


def _fingerprint(sender: str, recipient: Optional[str], subject: str, body: str) -> str:
    normalized = "\n".join(
        value.strip().casefold() for value in (sender, recipient or "", subject, body)
    )
    return sha256(normalized.encode("utf-8")).hexdigest()


@contextmanager
def _connection() -> Iterator[sqlite3.Connection]:
    EMAIL_DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(str(EMAIL_DB_PATH), timeout=30)
    connection.row_factory = sqlite3.Row
    try:
        connection.execute("PRAGMA busy_timeout = 30000")
        database_path = str(EMAIL_DB_PATH.resolve())
        if database_path not in _INITIALIZED_STORES:
            with _INITIALIZATION_LOCK:
                if database_path not in _INITIALIZED_STORES:
                    connection.execute("PRAGMA journal_mode = WAL")
                    connection.executescript(
                        """
                        CREATE TABLE IF NOT EXISTS email_messages (
                            folder TEXT NOT NULL,
                            id INTEGER NOT NULL,
                            payload_json TEXT NOT NULL,
                            fingerprint TEXT,
                            idempotency_key TEXT,
                            extraction_json TEXT,
                            extracted_at TEXT,
                            PRIMARY KEY (folder, id)
                        );
                        CREATE TABLE IF NOT EXISTS email_id_sequences (
                            folder TEXT PRIMARY KEY,
                            next_id INTEGER NOT NULL
                        );
                        CREATE UNIQUE INDEX IF NOT EXISTS email_inbox_fingerprint
                            ON email_messages(fingerprint)
                            WHERE folder = 'inbox' AND fingerprint IS NOT NULL;
                        CREATE UNIQUE INDEX IF NOT EXISTS email_inbox_idempotency
                            ON email_messages(idempotency_key)
                            WHERE folder = 'inbox' AND idempotency_key IS NOT NULL;
                        CREATE UNIQUE INDEX IF NOT EXISTS email_sent_idempotency
                            ON email_messages(idempotency_key)
                            WHERE folder = 'sent' AND idempotency_key IS NOT NULL;
                        """
                    )
                    connection.execute("BEGIN IMMEDIATE")
                    inbox_exists = connection.execute(
                        "SELECT 1 FROM email_messages WHERE folder = 'inbox' LIMIT 1"
                    ).fetchone()
                    if inbox_exists is None:
                        for fixture in DEMO_EMAILS:
                            message = {
                                **fixture,
                                "category": fixture["type"],
                                "recipient": None,
                                "received_at": None,
                                "is_read": False,
                                "extraction_status": "pending",
                                "booking_status": "not_provided",
                                "source": "demo_inbox",
                            }
                            message["fingerprint"] = _fingerprint(
                                message["sender"],
                                message.get("recipient"),
                                message["subject"],
                                message["body"],
                            )
                            _insert_message(connection, "inbox", message)
                    for folder in ("inbox", "sent"):
                        next_id = connection.execute(
                            "SELECT COALESCE(MAX(id), 0) + 1 "
                            "FROM email_messages WHERE folder = ?",
                            (folder,),
                        ).fetchone()[0]
                        connection.execute(
                            """
                            INSERT INTO email_id_sequences(folder, next_id)
                            VALUES(?, ?)
                            ON CONFLICT(folder) DO UPDATE SET
                                next_id = MAX(email_id_sequences.next_id, excluded.next_id)
                            """,
                            (folder, next_id),
                        )
                    connection.commit()
                    _INITIALIZED_STORES.add(database_path)
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def _next_id(connection: sqlite3.Connection, folder: str) -> int:
    row = connection.execute(
        "SELECT next_id FROM email_id_sequences WHERE folder = ?",
        (folder,),
    ).fetchone()
    if row is None:
        next_id = int(connection.execute(
            "SELECT COALESCE(MAX(id), 0) + 1 FROM email_messages WHERE folder = ?",
            (folder,),
        ).fetchone()[0])
        connection.execute(
            "INSERT INTO email_id_sequences(folder, next_id) VALUES(?, ?)",
            (folder, next_id + 1),
        )
    else:
        next_id = int(row["next_id"])
        connection.execute(
            "UPDATE email_id_sequences SET next_id = ? WHERE folder = ?",
            (next_id + 1, folder),
        )
    return next_id


def _insert_message(
    connection: sqlite3.Connection,
    folder: str,
    message: dict,
    extraction_result: Optional[dict] = None,
    extracted_at: Optional[str] = None,
) -> None:
    email_id = _next_id(connection, folder)
    message["id"] = email_id
    connection.execute(
        """
        INSERT INTO email_messages(
            folder, id, payload_json, fingerprint, idempotency_key,
            extraction_json, extracted_at
        ) VALUES(?, ?, ?, ?, ?, ?, ?)
        """,
        (
            folder,
            email_id,
            json.dumps(message),
            message.get("fingerprint"),
            message.get("idempotency_key"),
            json.dumps(extraction_result) if extraction_result is not None else None,
            extracted_at,
        ),
    )


def _message_from_row(row: Optional[sqlite3.Row]) -> Optional[dict]:
    return json.loads(row["payload_json"]) if row else None


def _list_messages(folder: str) -> list[dict]:
    with _connection() as connection:
        rows = connection.execute(
            "SELECT payload_json FROM email_messages WHERE folder = ? ORDER BY id",
            (folder,),
        ).fetchall()
        return [json.loads(row["payload_json"]) for row in rows]


def _list_extractions() -> list[dict]:
    with _connection() as connection:
        rows = connection.execute(
            "SELECT extraction_json FROM email_messages "
            "WHERE folder = 'inbox' AND extraction_json IS NOT NULL "
            "ORDER BY extracted_at, id"
        ).fetchall()
        return [
            result
            for row in rows
            if (result := json.loads(row["extraction_json"])).get("status") == "success"
        ]


def _required_travel_fields(category: str) -> tuple[str, ...]:
    return {
        "flight": ("flight_number", "destination", "departure_date"),
        "hotel": ("hotel_name", "check_in", "check_out"),
        "train": ("operator", "departure_location", "destination", "departure_date"),
        "bus": ("operator", "departure_location", "destination", "departure_date"),
        "event": ("event_name", "event_date"),
        "airport_transfer": ("pickup_location", "destination", "pickup_date"),
    }.get(category, ())


@router.get("/demo")
def get_demo_emails():
    return {
        "status": "success",
        "emails": DEMO_EMAILS
    }


@router.get("/demo/{email_id}")
def get_demo_email(email_id: int):
    for email in DEMO_EMAILS:
        if email["id"] == email_id:
            return {
                "status": "success",
                "email": email
            }

    raise HTTPException(
        status_code=404,
        detail="Demo email not found"
    )


@router.get("/inbox")
def get_inbox(folder: str = "inbox"):
    if folder == "inbox":
        emails = _list_messages("inbox")
        return {
            "status": "success",
            "folder": "inbox",
            "count": len(emails),
            "emails": emails,
        }
    if folder == "sent":
        messages = _list_messages("sent")
        return {
            "status": "success",
            "folder": "sent",
            "count": len(messages),
            "emails": messages,
        }
    raise HTTPException(status_code=400, detail="Folder must be inbox or sent.")


@router.post("/inbox")
def receive_demo_email(data: DemoEmailRequest):
    fingerprint = _fingerprint(data.sender, data.recipient, data.subject, data.body)
    idempotency_key = data.idempotency_key.strip() if data.idempotency_key else None
    email = {
        "sender": data.sender.strip(),
        "recipient": data.recipient.strip() if data.recipient else None,
        "subject": data.subject.strip(),
        "body": data.body.strip(),
        "received_at": datetime.now(timezone.utc).isoformat(),
        "category": data.category,
        "type": data.category,
        "trip_id": data.trip_id,
        "is_read": False,
        "extraction_status": "pending",
        "booking_status": "not_provided",
        "source": "demo_inbox",
        "idempotency_key": idempotency_key,
        "fingerprint": fingerprint,
        "attachments": [],
    }
    with _connection() as connection:
        connection.execute("BEGIN IMMEDIATE")
        duplicate_row = connection.execute(
            """
            SELECT payload_json FROM email_messages
            WHERE folder = 'inbox'
              AND (
                fingerprint = ?
                OR (? IS NOT NULL AND idempotency_key = ?)
              )
            ORDER BY CASE WHEN idempotency_key = ? THEN 0 ELSE 1 END
            LIMIT 1
            """,
            (fingerprint, idempotency_key, idempotency_key, idempotency_key),
        ).fetchone()
        duplicate = _message_from_row(duplicate_row)
        if duplicate:
            return {
                "status": "duplicate",
                "message": "An identical email is already in the Demo Inbox.",
                "email": duplicate,
            }
        _insert_message(connection, "inbox", email)
    return {
        "status": "success",
        "message": "Email received in the Demo Inbox.",
        "email": email,
    }


@router.put("/inbox/{email_id}/read-status")
def update_read_status(email_id: int, data: ReadStatusRequest):
    with _connection() as connection:
        connection.execute("BEGIN IMMEDIATE")
        row = connection.execute(
            "SELECT payload_json FROM email_messages WHERE folder = 'inbox' AND id = ?",
            (email_id,),
        ).fetchone()
        email = _message_from_row(row)
        if not email:
            raise HTTPException(status_code=404, detail="Inbox email not found.")
        email["is_read"] = data.is_read
        connection.execute(
            "UPDATE email_messages SET payload_json = ? "
            "WHERE folder = 'inbox' AND id = ?",
            (json.dumps(email), email_id),
        )
    return {
        "status": "success",
        "message": "Email read status updated.",
        "email": email,
    }


@router.post("/extract/{email_id}")
def extract_email_details(email_id: int):
    with _connection() as connection:
        connection.execute("BEGIN IMMEDIATE")
        row = connection.execute(
            "SELECT payload_json, extraction_json FROM email_messages "
            "WHERE folder = 'inbox' AND id = ?",
            (email_id,),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Inbox email not found.")
        existing = json.loads(row["extraction_json"]) if row["extraction_json"] else None
        existing_details = existing.get("extracted_details") if existing else None
        if existing and (
            existing_details is None
            or existing_details.get("extraction_version") == 2
        ):
            return {
                **existing,
                "message": "This email was already processed; existing extraction returned.",
                "duplicate": True,
            }

        selected_email = json.loads(row["payload_json"])
        details = extract_travel_context(selected_email)
        category = details.get("type") or selected_email.get("category", "other")
        required = _required_travel_fields(category)
        missing = [field for field in required if not details.get(field)]
        meaningful_fields = set(details) - {
            "email_id", "subject", "sender", "recipient", "received_at",
            "source_email_id", "trip_id", "booking_reference", "source", "type", "booking_status",
            "extraction_method", "uncertain_fields",
        }
        uncertain_travel_fields = set(details.get("uncertain_fields", {})) - {"type"}
        if not meaningful_fields and not uncertain_travel_fields:
            selected_email["extraction_status"] = "failed"
            result = {
                "status": "failed",
                "message": "No travel details could be identified in this email.",
                "extraction_status": "failed",
                "extracted_details": {},
            }
            selected_email["extraction_error"] = result["message"]
            connection.execute(
                "UPDATE email_messages SET payload_json = ?, extraction_json = ?, extracted_at = ? "
                "WHERE folder = 'inbox' AND id = ?",
                (
                    json.dumps(selected_email),
                    json.dumps(result),
                    datetime.now(timezone.utc).isoformat(),
                    email_id,
                ),
            )
            return result

        extraction_status = "partial" if missing else "success"
        result = {
            "status": "success",
            "message": (
                "Travel details extracted; some expected fields are missing."
                if missing
                else "Travel details extracted successfully."
            ),
            "extraction_status": extraction_status,
            "missing_fields": missing,
            "extracted_details": details,
        }
        selected_email["extraction_status"] = extraction_status
        selected_email["extracted_details"] = details
        selected_email["extraction_error"] = None
        connection.execute(
            """
            UPDATE email_messages
            SET payload_json = ?, extraction_json = ?, extracted_at = ?
            WHERE folder = 'inbox' AND id = ?
            """,
            (
                json.dumps(selected_email),
                json.dumps(result),
                datetime.now(timezone.utc).isoformat(),
                email_id,
            ),
        )
        return result


@router.get("/extracted")
def get_extracted_emails():
    extractions = _list_extractions()
    return {
        "status": "success",
        "count": len(extractions),
        "extracted_emails": extractions
    }

@router.get("/trip-summary")
def get_trip_summary():
    flight = None
    hotel = None
    extractions = _list_extractions()

    flights = [
        item.get("extracted_details", {})
        for item in extractions
        if item.get("extracted_details", {}).get("type") == "flight"
    ]
    hotels = [
        item.get("extracted_details", {})
        for item in extractions
        if item.get("extracted_details", {}).get("type") == "hotel"
    ]
    if flights:
        latest_flight = flights[-1]
        flight_number = latest_flight.get("flight_number")
        related_flights = [
            item for item in flights
            if not flight_number or item.get("flight_number") == flight_number
        ]
        flight = {}
        for item in related_flights:
            flight.update(item)
    if hotels:
        hotel = hotels[-1]

    if flight and flight.get("destination"):
        flight["destination"] = normalize_destination(flight["destination"])
    if hotel and hotel.get("destination"):
        hotel["destination"] = normalize_destination(hotel["destination"])

    if not flight and not hotel:
        return {
            "status": "pending",
            "message": "Extract flight or hotel emails first."
        }

    return {
        "status": "success",
        "trip_summary": {
            "destination": (
                flight.get("destination") if flight
                else hotel.get("destination")
            ),
            "trip_name": flight.get("trip_name") if flight else hotel.get("trip_name") if hotel else None,
            "origin": flight.get("origin") if flight else None,
            "return_date": hotel.get("check_out") if hotel else None,
            "trip_status": flight.get("trip_status") if flight else hotel.get("reservation_status") if hotel else None,
            "purpose": flight.get("purpose") if flight else hotel.get("purpose") if hotel else None,
            "flight": flight,
            "hotel": hotel,
            "departure_date": (
                flight.get("departure_date") if flight else None
            ),
            "check_in": (
                hotel.get("check_in") if hotel else None
            ),
            "check_out": (
                hotel.get("check_out") if hotel else None
            )
        }
    }


@router.post("/reschedule-draft")
def create_reschedule_message(data: RescheduleDraftRequest):
    recipient = data.recipient.strip()
    if "@" not in recipient or " " in recipient:
        raise HTTPException(status_code=422, detail="A valid recipient email address is required.")
    draft = create_reschedule_draft(
        recipient=recipient,
        event_name=data.event_name.strip(),
        original_start=data.original_start.strip(),
        original_end=data.original_end.strip(),
        proposed_start=data.proposed_start.strip() if data.proposed_start else None,
        proposed_end=data.proposed_end.strip() if data.proposed_end else None,
        reason=data.reason.strip(),
    )
    return {
        "status": "draft",
        "message": "Editable rescheduling draft generated; nothing has been sent.",
        "draft": draft,
    }


@router.post("/send")
def store_demo_sent_message(data: DemoSendRequest):
    recipient = data.recipient.strip()
    if "@" not in recipient or " " in recipient:
        raise HTTPException(status_code=422, detail="A valid recipient email address is required.")
    with _connection() as connection:
        connection.execute("BEGIN IMMEDIATE")
        duplicate_row = connection.execute(
            "SELECT payload_json FROM email_messages "
            "WHERE folder = 'sent' AND idempotency_key = ?",
            (data.idempotency_key,),
        ).fetchone()
        duplicate = _message_from_row(duplicate_row)
        if duplicate:
            return {
                "status": "success",
                "message": "This request was already stored in Demo Sent.",
                "duplicate": True,
                "email": duplicate,
            }
        if data.source_email_id is not None:
            source_email = connection.execute(
                "SELECT 1 FROM email_messages WHERE folder = 'inbox' AND id = ?",
                (data.source_email_id,),
            ).fetchone()
            if source_email is None:
                raise HTTPException(status_code=404, detail="Source inbox email not found.")
        sent_message = {
            "folder": "sent",
            "sender": "PackPilot Demo Inbox",
            "recipient": recipient,
            "subject": data.subject.strip(),
            "body": data.body.strip(),
            "sent_at": datetime.now(timezone.utc).isoformat(),
            "status": "stored_in_demo_sent",
            "source_email_id": data.source_email_id,
            "trip_id": data.trip_id,
            "conflict_id": data.conflict_id,
            "idempotency_key": data.idempotency_key,
        }
        _insert_message(connection, "sent", sent_message)
    return {
        "status": "success",
        "message": "Message stored in the Demo Inbox Sent folder; no external email was sent.",
        "email": sent_message,
    }


@router.post("/generate-packing-list")
def generate_packing_list_from_email():
    from app.services.packing_service import generate_packing_list

    flight = None
    hotel = None

    for item in _list_extractions():
        details = item.get("extracted_details", {})

        if details.get("type") == "flight":
            flight = details
        elif details.get("type") == "hotel":
            hotel = details

    if not flight or not hotel:
        raise HTTPException(
            status_code=400,
            detail="Extract both flight and hotel emails first."
        )

    try:
        result = generate_packing_list(
            destination=flight["destination"],
            departure_date=date.fromisoformat(
                flight["departure_date"]
            ),
            return_date=date.fromisoformat(
                hotel["check_out"]
            ),
            purpose="leisure",
            weather="clear and sunny"
        )

        return {
            "status": "success",
            "trip": {
                "destination": flight["destination"],
                "flight_number": flight["flight_number"]
            },
            "packing_list": result
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
