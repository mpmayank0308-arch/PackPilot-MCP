import hashlib
import json
import os
import base64
from datetime import datetime, timedelta, timezone
from typing import Optional

import httplib2
from cryptography.fernet import Fernet, InvalidToken
from google.auth.exceptions import GoogleAuthError
from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import Flow
from googleapiclient.discovery import build
from googleapiclient.errors import HttpError
from oauthlib.oauth2.rfc6749.errors import OAuth2Error
from requests.exceptions import RequestException

from app.services import auth_service

CALENDAR_SCOPES = ["https://www.googleapis.com/auth/calendar.events.owned"]
GMAIL_SCOPES = ["https://www.googleapis.com/auth/gmail.readonly"]
DEFAULT_REDIRECT_URI = "http://localhost:8000/calendar/oauth/callback"


class GoogleCalendarConfigurationError(RuntimeError):
    pass


class GoogleCalendarNotConnectedError(RuntimeError):
    pass


class GoogleCalendarCredentialsError(RuntimeError):
    pass


class GoogleCalendarOAuthError(RuntimeError):
    pass


class GoogleCalendarApiError(RuntimeError):
    pass

class GoogleGmailNotConnectedError(RuntimeError): pass
class GoogleGmailApiError(RuntimeError): pass


def _client_config() -> tuple[dict, str]:
    client_id = (os.getenv("GOOGLE_OAUTH_CLIENT_ID") or os.getenv("GOOGLE_CLIENT_ID") or "").strip()
    client_secret = (os.getenv("GOOGLE_OAUTH_CLIENT_SECRET") or os.getenv("GOOGLE_CLIENT_SECRET") or "").strip()
    redirect_uri = os.getenv("GOOGLE_OAUTH_REDIRECT_URI", DEFAULT_REDIRECT_URI).strip()
    if not client_id or not client_secret or not redirect_uri:
        raise GoogleCalendarConfigurationError(
            "Google OAuth client ID and secret are not configured."
        )
    return (
        {
            "web": {
                "client_id": client_id,
                "client_secret": client_secret,
                "auth_uri": "https://accounts.google.com/o/oauth2/auth",
                "token_uri": "https://oauth2.googleapis.com/token",
                "redirect_uris": [redirect_uri],
            }
        },
        redirect_uri,
    )


def _cipher() -> Fernet:
    key = os.getenv("GOOGLE_TOKEN_ENCRYPTION_KEY", "").strip()
    if not key:
        raise GoogleCalendarConfigurationError(
            "Google Calendar token encryption is not configured."
        )
    try:
        return Fernet(key.encode("ascii"))
    except (ValueError, UnicodeEncodeError) as error:
        raise GoogleCalendarConfigurationError(
            "GOOGLE_TOKEN_ENCRYPTION_KEY must be a valid Fernet key."
        ) from error


def is_configured() -> bool:
    try:
        _client_config()
        _cipher()
        return True
    except GoogleCalendarConfigurationError:
        return False


def _calendar_redirect_uri() -> str:
    return _client_config()[1]


def _gmail_redirect_uri() -> str:
    return os.getenv(
        "GOOGLE_GMAIL_REDIRECT_URI",
        "http://localhost:8000/gmail/oauth/callback",
    ).strip()


def _oauth_flow(scopes: list[str], state: str, redirect_uri: str) -> Flow:
    """Build a stateless Google OAuth Flow without ephemeral PKCE state."""
    client_config, _ = _client_config()
    flow = Flow.from_client_config(
        client_config,
        scopes=scopes,
        state=state,
        autogenerate_code_verifier=False,
    )
    flow.redirect_uri = redirect_uri
    return flow


def authorization_url(state: str) -> str:
    _cipher()
    flow = _oauth_flow(CALENDAR_SCOPES, state, _calendar_redirect_uri())
    url, _ = flow.authorization_url(
        access_type="offline",
        prompt="consent",
    )
    return url


def _load_credentials_without_refresh(user_id: int) -> Optional[Credentials]:
    encrypted = auth_service.load_calendar_credentials(user_id)
    if encrypted is None:
        return None
    try:
        payload = _cipher().decrypt(encrypted)
        info = json.loads(payload.decode("utf-8"))
        return Credentials.from_authorized_user_info(info, CALENDAR_SCOPES)
    except (InvalidToken, UnicodeDecodeError, json.JSONDecodeError, ValueError, TypeError) as error:
        raise GoogleCalendarCredentialsError(
            "Stored Google Calendar credentials are unreadable; reconnect the calendar."
        ) from error


def _save_credentials(user_id: int, credentials: Credentials) -> None:
    encrypted = _cipher().encrypt(credentials.to_json().encode("utf-8"))
    auth_service.save_calendar_credentials(user_id, encrypted)


def exchange_code(user_id: int, code: str, state: str) -> None:
    _cipher()
    flow = _oauth_flow(CALENDAR_SCOPES, state, _calendar_redirect_uri())
    try:
        flow.fetch_token(code=code)
    except (GoogleAuthError, OAuth2Error, RequestException, httplib2.HttpLib2Error, Warning) as error:
        raise GoogleCalendarOAuthError(
            "Google did not complete the Calendar authorization."
        ) from error

    credentials = flow.credentials
    if not credentials.refresh_token:
        previous = _load_credentials_without_refresh(user_id)
        if previous is None or not previous.refresh_token:
            raise GoogleCalendarOAuthError(
                "Google did not return offline access. Reconnect and approve the requested access."
            )
        credentials.refresh_token = previous.refresh_token
    _save_credentials(user_id, credentials)


def has_credentials(user_id: int) -> bool:
    return auth_service.has_calendar_credentials(user_id)


def _credentials(user_id: int) -> Credentials:
    credentials = _load_credentials_without_refresh(user_id)
    if credentials is None:
        raise GoogleCalendarNotConnectedError("Connect a Google Calendar account first.")
    if not credentials.valid:
        if not credentials.refresh_token:
            raise GoogleCalendarNotConnectedError(
                "Google Calendar authorization has expired; reconnect the calendar."
            )
        try:
            credentials.refresh(Request())
        except (GoogleAuthError, RequestException, httplib2.HttpLib2Error) as error:
            raise GoogleCalendarNotConnectedError(
                "Google Calendar authorization has expired; reconnect the calendar."
            ) from error
        _save_credentials(user_id, credentials)
    return credentials


def _calendar_api(user_id: int):
    try:
        return build("calendar", "v3", credentials=_credentials(user_id), cache_discovery=False)
    except (GoogleAuthError, GoogleCalendarCredentialsError, HttpError) as error:
        raise GoogleCalendarApiError("Could not initialize the Google Calendar API.") from error


def list_events(user_id: int) -> list[dict]:
    api = _calendar_api(user_id)
    now = datetime.now(timezone.utc)
    time_min = now.isoformat()
    time_max = (now + timedelta(days=90)).isoformat()
    events = []
    page_token: Optional[str] = None
    try:
        while True:
            params = {
                "calendarId": "primary",
                "timeMin": time_min,
                "timeMax": time_max,
                "maxResults": 250,
                "singleEvents": True,
                "orderBy": "startTime",
            }
            if page_token:
                params["pageToken"] = page_token
            response = api.events().list(**params).execute()
            for event in response.get("items", []):
                start = event.get("start", {})
                end = event.get("end", {})
                events.append(
                    {
                        "id": event.get("id"),
                        "title": event.get("summary", ""),
                        "description": event.get("description", ""),
                        "location": event.get("location"),
                        "start_time": start.get("dateTime") or start.get("date"),
                        "end_time": end.get("dateTime") or end.get("date"),
                    }
                )
            page_token = response.get("nextPageToken")
            if not page_token:
                break
    except (GoogleAuthError, HttpError, RequestException, httplib2.HttpLib2Error) as error:
        raise GoogleCalendarApiError("Could not retrieve Google Calendar events.") from error
    return events


def create_event(user_id: int, approval: dict) -> dict:
    api = _calendar_api(user_id)
    event_id = hashlib.sha256(
        f"packpilot-calendar-approval:{approval['id']}".encode("utf-8")
    ).hexdigest()[:32]
    body = {
        "id": event_id,
        "summary": approval["title"],
        "description": approval["description"],
        "start": {"dateTime": approval["start_time"]},
        "end": {"dateTime": approval["end_time"]},
    }
    try:
        return api.events().insert(calendarId="primary", body=body).execute()
    except HttpError as error:
        if getattr(error.resp, "status", None) == 409:
            try:
                return api.events().get(
                    calendarId="primary",
                    eventId=event_id,
                ).execute()
            except HttpError as lookup_error:
                raise GoogleCalendarApiError(
                    "Could not verify the previously submitted Google Calendar event."
                ) from lookup_error
        raise GoogleCalendarApiError("Could not create the Google Calendar event.") from error


def gmail_authorization_url(state: str) -> str:
    _cipher()
    flow = _oauth_flow(GMAIL_SCOPES, state, _gmail_redirect_uri())
    url, _ = flow.authorization_url(access_type="offline", prompt="consent")
    return url


def exchange_gmail_code(user_id: int, code: str, state: str) -> None:
    _cipher()
    flow = _oauth_flow(GMAIL_SCOPES, state, _gmail_redirect_uri())
    try:
        flow.fetch_token(code=code)
    except (GoogleAuthError, OAuth2Error, RequestException, httplib2.HttpLib2Error, Warning) as error:
        raise GoogleCalendarOAuthError("Google did not complete Gmail authorization.") from error
    credentials = flow.credentials
    if not credentials.refresh_token:
        previous = _load_gmail_credentials(user_id)
        if previous is None or not previous.refresh_token:
            raise GoogleCalendarOAuthError("Google did not return offline Gmail access.")
        credentials.refresh_token = previous.refresh_token
    auth_service.save_gmail_credentials(user_id, _cipher().encrypt(credentials.to_json().encode()))


def _load_gmail_credentials(user_id: int) -> Optional[Credentials]:
    encrypted = auth_service.load_gmail_credentials(user_id)
    if not encrypted: return None
    try:
        credentials = Credentials.from_authorized_user_info(json.loads(_cipher().decrypt(encrypted)))
        if not set(GMAIL_SCOPES).issubset(credentials.scopes or []):
            raise GoogleCalendarCredentialsError("Gmail requires read-only authorization; reconnect Gmail.")
        return credentials
    except (InvalidToken, ValueError, TypeError, json.JSONDecodeError) as error:
        raise GoogleCalendarCredentialsError("Stored Gmail credentials are unreadable; reconnect Gmail.") from error


def _gmail_api(user_id: int):
    credentials = _load_gmail_credentials(user_id)
    if credentials is None:
        raise GoogleGmailNotConnectedError("Connect a Gmail account first.")
    if not credentials.valid:
        if not credentials.refresh_token:
            raise GoogleGmailNotConnectedError("Gmail authorization has expired; reconnect Gmail.")
        try:
            credentials.refresh(Request())
        except (GoogleAuthError, RequestException, httplib2.HttpLib2Error) as error:
            raise GoogleGmailNotConnectedError("Gmail authorization has expired; reconnect Gmail.") from error
        auth_service.save_gmail_credentials(user_id, _cipher().encrypt(credentials.to_json().encode()))
    try:
        return build("gmail", "v1", credentials=credentials, cache_discovery=False)
    except (GoogleAuthError, GoogleCalendarCredentialsError, HttpError) as error:
        raise GoogleGmailApiError("Could not initialize the Gmail API.") from error


def gmail_status(user_id: int) -> dict:
    configured = is_configured()
    connected = configured and auth_service.has_gmail_credentials(user_id)
    return {
        "status": "connected" if connected else "not_connected",
        "configured": configured,
        "scopes": GMAIL_SCOPES,
    }


def list_gmail_messages(user_id: int) -> list[dict]:
    api = _gmail_api(user_id)
    try:
        listed = api.users().messages().list(
            userId="me",
            q='flight OR itinerary OR e-ticket OR booking OR hotel OR reservation OR delay OR delayed OR cancelled OR canceled OR refund OR "schedule change"',
            maxResults=100,
        ).execute()
        result = []
        for item in listed.get("messages", []):
            message = api.users().messages().get(userId="me", id=item["id"], format="full").execute()
            headers = {h["name"].lower(): h["value"] for h in message.get("payload", {}).get("headers", [])}
            result.append({"id": item["id"], "sender": headers.get("from", ""), "recipient": headers.get("to"), "subject": headers.get("subject", ""), "body": _gmail_body(message), "received_at": headers.get("date"), "is_read": "UNREAD" not in message.get("labelIds", []), "source": "gmail"})
        return result
    except (HttpError, GoogleAuthError, RequestException, httplib2.HttpLib2Error) as error:
        raise GoogleGmailApiError("Could not retrieve Gmail messages.") from error


def _gmail_body(message: dict) -> str:
    def walk(part):
        if part.get("mimeType") == "text/plain" and part.get("body", {}).get("data"):
            return base64.urlsafe_b64decode(part["body"]["data"] + "===").decode("utf-8", "replace")
        for child in part.get("parts", []):
            found = walk(child)
            if found:
                return found
        if part.get("mimeType") == "text/html" and part.get("body", {}).get("data"):
            from html import unescape
            import re
            html = base64.urlsafe_b64decode(part["body"]["data"] + "===").decode("utf-8", "replace")
            return unescape(re.sub(r"<[^>]+>", " ", html))
        return ""
    return walk(message.get("payload", {}))
