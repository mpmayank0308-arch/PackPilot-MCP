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
    flights = []
    for message in google_client.list_gmail_messages(user_id):
        details = extract_travel_context(message)
        airline = details.get("airline")
        number = details.get("flight_number")
        if not all((airline, number)):
            continue
        source = f'{message.get("subject", "")}\n{message.get("body", "")}'
        match = re.search(r"(?i)(?:departure|departing|departs|flight time)[^\n]{0,70}?\b(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:?\d{2}))", source)
        if not match:
            continue
        try:
            departure = datetime.fromisoformat(match.group(1).replace(" ", "T").replace("Z", "+00:00"))
        except ValueError:
            continue
        # A local time without a stated offset cannot be converted accurately to UTC.
        if departure.tzinfo is None:
            continue
        status = str(details.get("flight_status") or "scheduled").strip().lower()
        flights.append({
            "airline": airline,
            "flight_number": number,
            "departure_time": departure.astimezone(timezone.utc).isoformat().replace("+00:00", "Z"),
            "current_status": status,
        })
    return flights
