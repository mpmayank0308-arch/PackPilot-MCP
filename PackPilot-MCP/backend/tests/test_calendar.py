import hashlib
import os
import sqlite3
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from google.oauth2.credentials import Credentials

from app.main import app
from app.integrations import google_client
from app.services import auth_service


class CalendarApiTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp_dir.name) / "calendar-test.sqlite3"
        self.environment = patch.dict(
            os.environ,
            {
                "PACKPILOT_AUTH_DB_PATH": str(self.db_path),
                "AUTH_COOKIE_SECURE": "false",
                "GOOGLE_OAUTH_CLIENT_ID": "test-client-id",
                "GOOGLE_OAUTH_CLIENT_SECRET": "test-client-secret",
                "GOOGLE_OAUTH_REDIRECT_URI": "http://localhost:8000/calendar/oauth/callback",
                "GOOGLE_TOKEN_ENCRYPTION_KEY": Fernet.generate_key().decode("ascii"),
                "PACKPILOT_FRONTEND_URL": "http://localhost:3000",
                "CORS_ORIGINS": "http://localhost:3000",
            },
        )
        self.environment.start()
        self.client = TestClient(app)
        self.user_data = {
            "full_name": "Calendar User",
            "email": "calendar@example.com",
            "password": "SecurePassword123",
        }
        self.client.post("/auth/signup", json=self.user_data)
        self.client.post(
            "/auth/login",
            json={
                "email": self.user_data["email"],
                "password": self.user_data["password"],
            },
        )

    def tearDown(self):
        self.client.close()
        self.environment.stop()
        self.temp_dir.cleanup()

    def test_calendar_endpoints_require_a_session(self):
        self.client.cookies.clear()
        self.assertEqual(self.client.get("/calendar/status").status_code, 401)
        self.assertEqual(self.client.get("/calendar/events").status_code, 401)
        self.assertEqual(self.client.post("/calendar/events", json={}).status_code, 401)
        self.assertEqual(self.client.get("/approvals/").status_code, 401)

    def test_oauth_state_is_hashed_one_time_and_bound_to_the_user(self):
        with patch.object(
            google_client,
            "authorization_url",
            side_effect=lambda state: f"https://accounts.google.com/o/oauth2/auth?state={state}",
        ), patch.object(google_client, "exchange_code") as exchange:
            response = self.client.get("/calendar/connect", follow_redirects=False)
            self.assertEqual(response.status_code, 302)
            state = parse_qs(urlparse(response.headers["location"]).query)["state"][0]

            connection = sqlite3.connect(self.db_path)
            stored_hash = connection.execute(
                "SELECT state_hash FROM calendar_oauth_states",
            ).fetchone()[0]
            connection.close()
            self.assertNotEqual(stored_hash, state)
            self.assertEqual(len(stored_hash), 64)

            callback = self.client.get(
                "/calendar/oauth/callback",
                params={"state": state, "code": "authorization-code"},
                follow_redirects=False,
            )
            self.assertEqual(callback.status_code, 303)
            self.assertEqual(
                callback.headers["location"],
                "http://localhost:3000/dashboard/calendar?calendar=connected",
            )
            exchange.assert_called_once()

            replay = self.client.get(
                "/calendar/oauth/callback",
                params={"state": state, "code": "authorization-code"},
                follow_redirects=False,
            )
            self.assertEqual(replay.status_code, 400)

    def test_oauth_state_cannot_be_used_by_another_user(self):
        with patch.object(
            google_client,
            "authorization_url",
            side_effect=lambda state: f"https://accounts.google.com/o/oauth2/auth?state={state}",
        ), patch.object(google_client, "exchange_code") as exchange:
            response = self.client.get("/calendar/connect", follow_redirects=False)
            state = parse_qs(urlparse(response.headers["location"]).query)["state"][0]

            other_client = TestClient(app)
            try:
                other_data = {
                    "full_name": "Other User",
                    "email": "other-calendar@example.com",
                    "password": "AnotherPassword123",
                }
                other_client.post("/auth/signup", json=other_data)
                other_client.post(
                    "/auth/login",
                    json={"email": other_data["email"], "password": other_data["password"]},
                )
                response = other_client.get(
                    "/calendar/oauth/callback",
                    params={"state": state, "code": "authorization-code"},
                    follow_redirects=False,
                )
            finally:
                other_client.close()

            self.assertEqual(response.status_code, 400)
            exchange.assert_not_called()

    def test_expired_oauth_state_is_rejected(self):
        user = auth_service.get_user_for_session(
            self.client.cookies.get(auth_service.SESSION_COOKIE_NAME)
        )
        state = "expired-test-state"
        auth_service.create_calendar_oauth_state(
            user["id"],
            hashlib.sha256(state.encode("utf-8")).hexdigest(),
            "2000-01-01T00:00:00+00:00",
        )
        self.assertFalse(
            auth_service.consume_calendar_oauth_state(
                hashlib.sha256(state.encode("utf-8")).hexdigest(),
                user["id"],
            )
        )

    def test_calendar_events_and_status_use_authenticated_user(self):
        with patch.object(google_client, "is_configured", return_value=True), patch.object(
            google_client, "has_credentials", return_value=True
        ), patch.object(
            google_client,
            "list_events",
            return_value=[{"id": "event-1", "title": "Trip planning"}],
        ) as list_events:
            status = self.client.get("/calendar/status")
            self.assertEqual(status.json()["status"], "connected")
            self.assertEqual(
                status.json()["scopes"],
                ["https://www.googleapis.com/auth/calendar.events.owned"],
            )
            events = self.client.get("/calendar/events")
            self.assertEqual(events.json()["events"][0]["title"], "Trip planning")
            list_events.assert_called_once()

    def test_expired_calendar_authorization_returns_a_reconnectable_error(self):
        with patch.object(google_client, "is_configured", return_value=True), patch.object(
            google_client, "has_credentials", return_value=True
        ), patch.object(
            google_client,
            "list_events",
            side_effect=google_client.GoogleCalendarNotConnectedError(
                "Google Calendar authorization has expired."
            ),
        ):
            response = self.client.get("/calendar/events")
        self.assertEqual(response.status_code, 409)
        self.assertIn("authorization has expired", response.json()["detail"])

    def test_credentials_are_encrypted_before_persistence(self):
        user = auth_service.get_user_for_session(
            self.client.cookies.get(auth_service.SESSION_COOKIE_NAME)
        )
        credentials = Credentials(
            token="raw-access-token",
            refresh_token="raw-refresh-token",
            token_uri="https://oauth2.googleapis.com/token",
            client_id="test-client-id",
            client_secret="test-client-secret",
            scopes=google_client.CALENDAR_SCOPES,
        )
        google_client._save_credentials(user["id"], credentials)

        connection = sqlite3.connect(self.db_path)
        stored = connection.execute(
            "SELECT encrypted_credentials FROM google_calendar_credentials WHERE user_id = ?",
            (user["id"],),
        ).fetchone()[0]
        connection.close()
        self.assertNotIn(b"raw-access-token", stored)
        self.assertNotIn(b"raw-refresh-token", stored)
        restored = google_client._load_credentials_without_refresh(user["id"])
        self.assertEqual(restored.refresh_token, "raw-refresh-token")

    def test_pending_event_requires_owner_approval_and_never_trusts_client_boolean(self):
        start = datetime.now(timezone.utc) + timedelta(days=2)
        body = {
            "title": "Project meeting",
            "description": "Review the release plan",
            "start_time": start.isoformat(),
            "end_time": (start + timedelta(hours=1)).isoformat(),
            "approved": True,
        }
        created = self.client.post("/calendar/events", json=body)
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.json()["status"], "pending_approval")
        approval_id = created.json()["approval_id"]

        listed = self.client.get("/approvals/")
        self.assertEqual([item["id"] for item in listed.json()["approvals"]], [approval_id])

        other_client = TestClient(app)
        try:
            other_data = {
                "full_name": "Second User",
                "email": "second-calendar@example.com",
                "password": "AnotherPassword123",
            }
            other_client.post("/auth/signup", json=other_data)
            other_client.post(
                "/auth/login",
                json={"email": other_data["email"], "password": other_data["password"]},
            )
            self.assertEqual(other_client.get("/approvals/").json()["approvals"], [])
            with patch.object(google_client, "is_configured", return_value=True), patch.object(
                google_client, "has_credentials", return_value=True
            ), patch.object(google_client, "create_event") as create_event:
                forbidden = other_client.post(f"/approvals/{approval_id}/approve", json={})
                self.assertEqual(forbidden.status_code, 404)
                create_event.assert_not_called()
        finally:
            other_client.close()

        with patch.object(google_client, "is_configured", return_value=True), patch.object(
            google_client, "has_credentials", return_value=True
        ), patch.object(google_client, "create_event", return_value={"id": "google-event-id"}) as create_event:
            approved = self.client.post(f"/approvals/{approval_id}/approve", json={})
            self.assertEqual(approved.status_code, 200)
            self.assertEqual(approved.json()["status"], "created")
            self.assertEqual(approved.json()["approval"]["google_event_id"], "google-event-id")
            repeated = self.client.post(f"/approvals/{approval_id}/approve", json={})
            self.assertEqual(repeated.status_code, 200)
            self.assertEqual(create_event.call_count, 1)

        self.assertEqual(self.client.get("/approvals/").json()["approvals"], [])

    def test_event_requires_timezone_and_end_after_start(self):
        response = self.client.post(
            "/calendar/events",
            json={
                "title": "Meeting",
                "start_time": "2030-01-02T10:00:00",
                "end_time": "2030-01-02T11:00:00",
            },
        )
        self.assertEqual(response.status_code, 422)

        start = datetime.now(timezone.utc) + timedelta(days=1)
        response = self.client.post(
            "/calendar/events",
            json={
                "title": "Meeting",
                "start_time": start.isoformat(),
                "end_time": start.isoformat(),
            },
        )
        self.assertEqual(response.status_code, 400)

    def test_calendar_oauth_flow_disables_stateless_pkce_and_paginates_events(self):
        fake_flow = unittest.mock.MagicMock()
        fake_flow.authorization_url.return_value = ("https://accounts.google.com/o/oauth2/auth?state=s", "s")
        fake_flow.credentials = Credentials(
            token="access-123",
            refresh_token="refresh-123",
            token_uri="https://oauth2.googleapis.com/token",
            client_id="test-client-id",
            client_secret="test-client-secret",
            scopes=google_client.CALENDAR_SCOPES,
        )

        with patch("app.integrations.google_client.Flow.from_client_config", return_value=fake_flow) as from_config:
            url = google_client.authorization_url("state-abc")
            self.assertIn("https://accounts.google.com", url)
            self.assertEqual(from_config.call_args.kwargs["autogenerate_code_verifier"], False)
            auth_kwargs = fake_flow.authorization_url.call_args.kwargs
            self.assertNotIn("include_granted_scopes", auth_kwargs)

            google_client.exchange_code(1, "auth-code", "state-abc")
            self.assertEqual(from_config.call_args.kwargs["autogenerate_code_verifier"], False)
            fake_flow.fetch_token.assert_called_once_with(code="auth-code")

        page_one = {
            "items": [
                {
                    "id": "e1",
                    "summary": "Trip Prep",
                    "description": "",
                    "start": {"dateTime": "2026-12-05T10:00:00Z"},
                    "end": {"dateTime": "2026-12-05T11:00:00Z"},
                }
            ],
            "nextPageToken": "page-2",
        }
        page_two = {
            "items": [
                {
                    "id": "e2",
                    "summary": "Flight Day",
                    "description": "Terminal 2",
                    "start": {"date": "2026-12-10"},
                    "end": {"date": "2026-12-11"},
                }
            ],
        }
        fake_api = unittest.mock.MagicMock()
        fake_api.events.return_value.list.return_value.execute.side_effect = [page_one, page_two]
        with patch.object(google_client, "_calendar_api", return_value=fake_api):
            events = google_client.list_events(1)

        self.assertEqual([item["title"] for item in events], ["Trip Prep", "Flight Day"])
        list_calls = fake_api.events.return_value.list.call_args_list
        self.assertEqual(len(list_calls), 2)
        self.assertNotIn("pageToken", list_calls[0].kwargs)
        self.assertEqual(list_calls[1].kwargs["pageToken"], "page-2")


if __name__ == "__main__":
    unittest.main()
