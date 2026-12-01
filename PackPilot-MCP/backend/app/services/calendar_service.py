import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from app.integrations import google_client
from app.services import auth_service

OAUTH_STATE_TTL_SECONDS = 600


class CalendarOAuthStateError(RuntimeError):
    pass


class CalendarNotConnectedError(RuntimeError):
    pass


class CalendarApprovalNotFoundError(RuntimeError):
    pass


class CalendarApprovalUpdateError(RuntimeError):
    pass


def begin_oauth(user_id: int) -> str:
    state = secrets.token_urlsafe(32)
    authorization_url = google_client.authorization_url(state)
    expires_at = (datetime.now(timezone.utc) + timedelta(seconds=OAUTH_STATE_TTL_SECONDS)).isoformat()
    state_hash = hashlib.sha256(state.encode("utf-8")).hexdigest()
    auth_service.create_calendar_oauth_state(user_id, state_hash, expires_at)
    return authorization_url


def consume_oauth_state(user_id: int, state: str) -> None:
    state_hash = hashlib.sha256(state.encode("utf-8")).hexdigest()
    if not auth_service.consume_calendar_oauth_state(state_hash, user_id):
        raise CalendarOAuthStateError("The Calendar authorization state is invalid or expired.")


def complete_oauth(user_id: int, state: str, code: str) -> None:
    consume_oauth_state(user_id, state)
    google_client.exchange_code(user_id, code, state)


def get_status(user_id: int) -> dict:
    configured = google_client.is_configured()
    connected = configured and google_client.has_credentials(user_id)
    return {
        "status": "connected" if connected else "not_connected",
        "configured": configured,
        "scopes": google_client.CALENDAR_SCOPES,
        "message": None if configured else "Google Calendar OAuth settings are not configured.",
    }


def list_events(user_id: int) -> list[dict]:
    status = get_status(user_id)
    if status["status"] != "connected":
        return []
    return google_client.list_events(user_id)


def create_approval(user_id: int, event: dict) -> dict:
    return auth_service.create_calendar_approval(user_id, event)


def list_approvals(user_id: int) -> list[dict]:
    return auth_service.list_calendar_approvals(user_id)


def approve_event(user_id: int, approval_id: str) -> dict:
    if get_status(user_id)["status"] != "connected":
        raise CalendarNotConnectedError("Connect a Google Calendar account before approving events.")

    approval = auth_service.get_calendar_approval(user_id, approval_id)
    if approval is None:
        raise CalendarApprovalNotFoundError("Calendar approval was not found.")
    if approval["status"] == "created":
        return approval

    claimed = auth_service.claim_calendar_approval(user_id, approval_id)
    if claimed is None:
        latest = auth_service.get_calendar_approval(user_id, approval_id)
        if latest and latest["status"] == "created":
            return latest
        raise CalendarApprovalNotFoundError("Calendar approval is no longer pending.")

    try:
        remote_event = google_client.create_event(user_id, claimed)
    except (
        google_client.GoogleCalendarApiError,
        google_client.GoogleCalendarConfigurationError,
        google_client.GoogleCalendarCredentialsError,
        google_client.GoogleCalendarNotConnectedError,
    ):
        auth_service.release_calendar_approval(user_id, approval_id)
        raise

    completed = auth_service.complete_calendar_approval(
        user_id,
        approval_id,
        remote_event["id"],
    )
    if completed is None or completed["status"] != "created":
        raise CalendarApprovalUpdateError(
            "The event was created, but its approval record could not be updated."
        )
    return completed
