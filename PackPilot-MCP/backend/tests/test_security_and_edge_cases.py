import hashlib
import os
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from google.auth.exceptions import RefreshError

from app.main import app
from app.services import auth_service, refund_service


class SecurityAndEdgeCaseRegressionTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp_dir.name) / "regression-test.sqlite3"
        self.environment = patch.dict(
            os.environ,
            {
                "PACKPILOT_AUTH_DB_PATH": str(self.db_path),
                "AUTH_COOKIE_SECURE": "false",
                "ELEVENLABS_API_KEY": "",
            },
        )
        self.environment.start()
        self.client_a = TestClient(app)
        self.client_b = TestClient(app)
        self._signup_and_login(self.client_a, "alpha@example.com", "User Alpha")
        self._signup_and_login(self.client_b, "beta@example.com", "User Beta")

    def tearDown(self):
        self.client_a.close()
        self.client_b.close()
        self.environment.stop()
        self.temp_dir.cleanup()

    def _signup_and_login(self, client: TestClient, email: str, full_name: str):
        signup = client.post(
            "/auth/signup",
            json={"full_name": full_name, "email": email, "password": "SecurePassword123"},
        )
        self.assertEqual(signup.status_code, 201)
        login = client.post(
            "/auth/login",
            json={"email": email, "password": "SecurePassword123"},
        )
        self.assertEqual(login.status_code, 200)

    def test_protected_routes_require_session(self):
        anon = TestClient(app)
        try:
            self.assertEqual(anon.get("/audits/").status_code, 401)
            self.assertEqual(anon.get("/audits/summary").status_code, 401)
            self.assertEqual(
                anon.post(
                    "/audits/check",
                    json={
                        "flight_arrival": "2026-12-10T10:00:00Z",
                        "event_start": "2026-12-10T12:00:00Z",
                    },
                ).status_code,
                401,
            )
            self.assertEqual(
                anon.post(
                    "/packing/generate",
                    json={"destination": "Goa", "departure_date": "2026-12-10"},
                ).status_code,
                401,
            )
            self.assertEqual(anon.get("/weather/?destination=Goa").status_code, 401)
            self.assertEqual(
                anon.post(
                    "/flights/check",
                    json={
                        "airline": "AI",
                        "flight_number": "101",
                        "departure_time": "2026-12-10T10:00:00Z",
                    },
                ).status_code,
                401,
            )
            self.assertEqual(anon.post("/voice/briefing", json={"destination": "Goa"}).status_code, 401)
            self.assertEqual(anon.get("/admin/stats").status_code, 401)
            self.assertEqual(anon.get("/admin/activity").status_code, 401)
        finally:
            anon.close()

    def test_dashboard_readiness_and_audits_are_isolated_per_user(self):
        pack = self.client_a.post(
            "/packing/generate",
            json={"destination": "Tokyo", "departure_date": "2026-12-10"},
        )
        self.assertEqual(pack.status_code, 200)

        dash_a = self.client_a.get("/dashboard/summary").json()
        dash_b = self.client_b.get("/dashboard/summary").json()
        self.assertTrue(dash_a["checklist"]["packing_list"])
        self.assertFalse(dash_b["checklist"]["packing_list"])
        self.assertEqual(dash_b["readiness_score"], 0)

        audit_a = self.client_a.post(
            "/audits/check",
            json={
                "flight_arrival": "2026-12-10T10:00:00Z",
                "event_start": "2026-12-10T10:30:00Z",
                "event_name": "Board sync",
                "buffer_minutes": 60,
            },
        )
        self.assertEqual(audit_a.status_code, 200)
        self.assertEqual(len(self.client_a.get("/audits/").json()["audits"]), 1)
        self.assertEqual(self.client_b.get("/audits/").json()["audits"], [])
        self.assertEqual(self.client_b.get("/audits/summary").json()["total_checks"], 0)

    def test_gmail_refresh_failure_returns_409_and_status_checks_configuration(self):
        uid = self.client_a.get("/auth/me").json()["user"]["id"]
        auth_service.save_gmail_credentials(uid, b"encrypted-placeholder")

        with patch.dict(os.environ, {"GOOGLE_TOKEN_ENCRYPTION_KEY": ""}):
            status = self.client_a.get("/gmail/status").json()
            self.assertFalse(status["configured"])
            self.assertEqual(status["status"], "not_connected")

        class ExpiredCreds:
            valid = False
            refresh_token = "revoked-rt"

            def refresh(self, _req):
                raise RefreshError("Token has been expired or revoked.")

        with patch("app.integrations.google_client._load_gmail_credentials", return_value=ExpiredCreds()):
            response = self.client_a.get("/gmail/flights")
            self.assertEqual(response.status_code, 409)
            self.assertIn("expired", response.json()["detail"].lower())

    def test_gmail_oauth_callback_preserves_state_when_code_missing(self):
        uid = self.client_a.get("/auth/me").json()["user"]["id"]
        state = "preserve-gmail-state"
        digest = hashlib.sha256(("gmail:" + state).encode()).hexdigest()
        auth_service.create_calendar_oauth_state(
            uid,
            digest,
            (datetime.now(timezone.utc) + timedelta(minutes=10)).isoformat(),
        )
        missing_code = self.client_a.get(f"/gmail/oauth/callback?state={state}")
        self.assertEqual(missing_code.status_code, 400)

        with patch.dict(
            os.environ,
            {
                "PACKPILOT_FRONTEND_URL": "http://localhost:3000",
                "CORS_ORIGINS": "http://localhost:3000",
            },
        ):
            denied = self.client_a.get(
                f"/gmail/oauth/callback?state={state}&error=access_denied",
                follow_redirects=False,
            )
        self.assertEqual(denied.status_code, 303)

    def test_airline_matching_distinguishes_air_india_express_and_ignores_ba_substring(self):
        self.assertEqual(refund_service.match_airline_guide("Air India Express")["id"], "air-india-express")
        self.assertEqual(refund_service.match_airline_guide("Air Baltic")["id"], "generic")
        self.assertEqual(refund_service.match_airline_guide("British Airways")["id"], "british-airways")
        self.assertEqual(refund_service.match_airline_guide("BA")["id"], "british-airways")

    def test_input_validation_profile_update_and_admin_stats(self):
        self.assertEqual(
            self.client_a.post(
                "/trips/",
                json={
                    "trip_name": "   ",
                    "origin": "DEL",
                    "destination": "BOM",
                    "departure_date": "2026-12-20",
                },
            ).status_code,
            422,
        )
        self.assertEqual(
            self.client_a.post(
                "/trips/",
                json={
                    "trip_name": "Valid Trip",
                    "origin": "DEL",
                    "destination": "BOM",
                    "departure_date": "2026-12-20",
                    "trip_status": "invalid_status",
                },
            ).status_code,
            422,
        )
        created_trip = self.client_a.post(
            "/trips/",
            json={
                "trip_name": "Goa Trip",
                "origin": "DEL",
                "destination": "GOI",
                "departure_date": "2026-12-20",
            },
        )
        self.assertEqual(created_trip.status_code, 200)
        self.assertEqual(len(self.client_a.get("/trips/my").json()["trips"]), 1)

        self.assertEqual(
            self.client_a.post(
                "/packing/generate",
                json={"destination": "   ", "departure_date": "2026-12-20"},
            ).status_code,
            422,
        )
        self.assertEqual(
            self.client_a.post(
                "/audits/check",
                json={
                    "flight_arrival": "2026-12-10T10:00:00Z",
                    "event_start": "2026-12-10T12:00:00Z",
                    "event_name": "   ",
                },
            ).status_code,
            422,
        )
        self.assertEqual(
            self.client_a.post(
                "/flights/check",
                json={
                    "airline": "!!!",
                    "flight_number": "???",
                    "departure_time": "2026-12-10T10:00:00Z",
                },
            ).status_code,
            422,
        )
        self.assertEqual(
            self.client_a.post(
                "/voice/briefing",
                json={"destination": "Goa", "reminders": [123]},
            ).status_code,
            422,
        )

        updated = self.client_a.patch("/auth/me", json={"full_name": "  Alpha   Updated  "})
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.json()["user"]["full_name"], "Alpha Updated")

        stats = self.client_a.get("/admin/stats").json()
        self.assertEqual(stats["total_users"], 2)
        self.assertEqual(stats["total_trips"], 1)
        activity = self.client_a.get("/admin/activity").json()["activities"]
        self.assertEqual(len(activity), 1)
        self.assertEqual(activity[0]["type"], "trip")


if __name__ == "__main__":
    unittest.main()
