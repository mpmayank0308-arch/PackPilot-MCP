import hashlib
import re
import secrets
from datetime import datetime, timedelta, timezone

from app.integrations import google_client
from app.services import auth_service
from app.services.email_service import extract_travel_context


class GmailOAuthStateError(RuntimeError):
    pass


def begin_oauth(user_id: int) -> str:
    state = secrets.token_urlsafe(32)
    url = google_client.gmail_authorization_url(state)
    digest = hashlib.sha256(("gmail:" + state).encode()).hexdigest()
    expiry = (datetime.now(timezone.utc) + timedelta(minutes=10)).isoformat()
    auth_service.create_calendar_oauth_state(user_id, digest, expiry)
    return url


def complete_oauth(user_id: int, state: str, code: str | None) -> None:
    digest = hashlib.sha256(("gmail:" + state).encode()).hexdigest()
    if not auth_service.consume_calendar_oauth_state(digest, user_id):
        raise GmailOAuthStateError("Gmail authorization state is invalid or expired.")
    if code:
        google_client.exchange_gmail_code(user_id, code, state)


def extract_flights(user_id: int) -> list[dict]:
    return _extract_flights(google_client.list_gmail_messages(user_id))


def _extract_flights(messages: list[dict], include_partial: bool = False) -> list[dict]:
    flights = []
    for message in messages:
        details = extract_travel_context(message)
        airline = details.get("airline")
        number = details.get("flight_number")
        if not all((airline, number)):
            continue
        source = f'{message.get("subject", "")}\n{message.get("body", "")}'
        match = re.search(r"(?i)(?:departure|departing|departs|flight time)[^\n]{0,70}?\b(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:?\d{2}))", source)
        if not match and not include_partial:
            continue
        departure = None
        if match:
            try:
                departure = datetime.fromisoformat(match.group(1).replace(" ", "T").replace("Z", "+00:00"))
            except ValueError:
                pass
        # A local time without a stated offset cannot be converted accurately to UTC.
        if (departure is None or departure.tzinfo is None) and not include_partial:
            continue
        raw_status = str(details.get("flight_status") or "").strip().lower()
        status = next((word for word in ("cancelled", "canceled", "delayed", "boarding", "departed", "arrived", "scheduled") if re.search(rf"\b{word}\b", raw_status)), None)
        delay_minutes = details.get("delay_minutes")
        if status is None:
            if re.search(r"\b(?:cancelled|canceled)\b", source, re.IGNORECASE):
                status = "cancelled"
            elif delay_minutes or re.search(r"\bdelayed\b", source, re.IGNORECASE):
                status = "delayed"
        flights.append({
            "airline": airline,
            "flight_number": number,
            "departure_date": match.group(1)[:10] if match else details.get("departure_date"),
            "departure_time": departure.astimezone(timezone.utc).isoformat().replace("+00:00", "Z") if departure and departure.tzinfo else None,
            "local_departure_time": details.get("departure_time"),
            "current_status": status,
            "delay_minutes": delay_minutes,
            "origin": details.get("origin"),
            "destination": details.get("destination"),
            "arrival_date": details.get("arrival_date"),
            "arrival_time": details.get("arrival_time"),
            "booking_reference": details.get("booking_reference"),
            "source_email_id": message.get("id"),
        })
    return flights


def extract_bookings(user_id: int) -> dict:
    messages = google_client.list_gmail_messages(user_id)
    hotels = []
    for message in messages:
        details = extract_travel_context(message)
        if details.get("type") != "hotel" or not details.get("hotel_name"):
            continue
        hotels.append({
            "source_email_id": message["id"],
            "type": "hotel",
            "booking_status": details.get("booking_status") or details.get("reservation_status"),
            "destination": details.get("destination") or details.get("hotel_location"),
            "hotel_name": details["hotel_name"],
            "check_in": details.get("check_in"),
            "check_out": details.get("check_out"),
            "booking_reference": details.get("booking_reference"),
        })
    return {"flights": _extract_flights(messages, include_partial=True), "hotels": hotels}
