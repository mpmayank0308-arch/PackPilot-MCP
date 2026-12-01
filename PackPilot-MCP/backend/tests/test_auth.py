import os
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app
from app.services import auth_service


class AuthenticationApiTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp_dir.name) / "auth-test.sqlite3"
        self.environment = patch.dict(
            os.environ,
            {
                "PACKPILOT_AUTH_DB_PATH": str(self.db_path),
                "AUTH_COOKIE_SECURE": "false",
            },
        )
        self.environment.start()
        self.client = TestClient(app)
        self.user_data = {
            "full_name": "Demo User",
            "email": "demo@example.com",
            "password": "SecurePassword123",
        }

    def tearDown(self):
        self.client.close()
        self.environment.stop()
        self.temp_dir.cleanup()

    def signup(self):
        return self.client.post("/auth/signup", json=self.user_data)

    def login(self, password="SecurePassword123"):
        return self.client.post(
            "/auth/login",
            json={"email": self.user_data["email"], "password": password},
        )

    def test_signup_validation_duplicate_and_password_hash(self):
        response = self.signup()
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["user"]["email"], self.user_data["email"])
        self.assertNotIn("password_hash", response.json()["user"])
        self.assertIsNone(response.headers.get("set-cookie"))

        connection = sqlite3.connect(self.db_path)
        password_hash = connection.execute(
            "SELECT password_hash FROM users WHERE email = ?",
            (self.user_data["email"],),
        ).fetchone()[0]
        connection.close()
        self.assertTrue(password_hash.startswith("$argon2id$"))
        self.assertNotEqual(password_hash, self.user_data["password"])

        self.assertEqual(self.signup().status_code, 409)
        self.assertEqual(
            self.client.post("/auth/signup", json={
                **self.user_data,
                "email": "not-an-email",
            }).status_code,
            422,
        )
        weak_password = self.client.post("/auth/signup", json={
            **self.user_data,
            "email": "short@example.com",
            "password": "1234567",
        })
        self.assertEqual(weak_password.status_code, 422)
        self.assertNotIn("1234567", weak_password.text)
        eight_digit_signup = self.client.post("/auth/signup", json={
            "full_name": "Simple User",
            "email": "eightdigit@example.com",
            "password": "12345678",
        })
        self.assertEqual(eight_digit_signup.status_code, 201)
        self.assertEqual(
            self.client.post("/auth/signup", json={
                "full_name": "Demo User",
                "email": "missing-password@example.com",
            }).status_code,
            422,
        )

    def test_login_me_cookie_expiration_and_logout_invalidate_session(self):
        self.signup()
        response = self.login()
        self.assertEqual(response.status_code, 200)
        self.assertNotIn("session", response.json())
        cookie_header = response.headers["set-cookie"].lower()
        self.assertIn("httponly", cookie_header)
        self.assertIn("samesite=lax", cookie_header)
        self.assertIn("max-age=604800", cookie_header)
        self.assertNotIn("secure", cookie_header)

        raw_session_id = self.client.cookies.get(auth_service.SESSION_COOKIE_NAME)
        self.assertIsNotNone(raw_session_id)
        connection = sqlite3.connect(self.db_path)
        stored_hash = connection.execute(
            "SELECT session_id_hash FROM user_sessions",
        ).fetchone()[0]
        self.assertNotEqual(stored_hash, raw_session_id)
        self.assertEqual(len(stored_hash), 64)
        connection.close()

        me = self.client.get("/auth/me")
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.json()["user"]["full_name"], "Demo User")
        self.assertEqual(self.client.get("/dashboard/summary").status_code, 200)
        refreshed_client = TestClient(app)
        try:
            refreshed_client.cookies.set(auth_service.SESSION_COOKIE_NAME, raw_session_id)
            self.assertEqual(refreshed_client.get("/auth/me").status_code, 200)
        finally:
            refreshed_client.close()

        expired = "2000-01-01T00:00:00+00:00"
        connection = sqlite3.connect(self.db_path)
        connection.execute("UPDATE user_sessions SET expires_at = ?", (expired,))
        connection.commit()
        connection.close()
        self.assertEqual(self.client.get("/auth/me").status_code, 401)
        self.assertEqual(self.client.get("/dashboard/summary").status_code, 401)

        self.client.cookies.clear()
        self.login()
        old_session = self.client.cookies.get(auth_service.SESSION_COOKIE_NAME)
        logout = self.client.post("/auth/logout")
        self.assertEqual(logout.status_code, 200)
        self.assertIn("max-age=0", logout.headers["set-cookie"].lower())
        self.assertEqual(self.client.get("/auth/me").status_code, 401)
        self.assertEqual(auth_service.get_user_for_session(old_session), None)
        self.client.cookies.set(auth_service.SESSION_COOKIE_NAME, "not-a-valid-session")
        self.assertEqual(self.client.get("/auth/me").status_code, 401)

    def test_google_connections_persist_until_explicit_logout(self):
        user_id = self.signup().json()["user"]["id"]
        self.login()
        auth_service.save_gmail_credentials(user_id, b"gmail-token")
        auth_service.save_calendar_credentials(user_id, b"calendar-token")
        self.assertTrue(auth_service.has_gmail_credentials(user_id))
        self.assertTrue(auth_service.has_calendar_credentials(user_id))
        self.assertEqual(self.client.post("/auth/logout").status_code, 200)
        self.assertFalse(auth_service.has_gmail_credentials(user_id))
        self.assertFalse(auth_service.has_calendar_credentials(user_id))
        self.login()
        self.assertEqual(self.client.get("/gmail/status").json()["status"], "not_connected")

    def test_wrong_password_unknown_or_inactive_accounts_are_rejected(self):
        self.signup()
        self.assertEqual(self.login("WrongPassword123").status_code, 401)
        self.assertEqual(
            self.client.post("/auth/login", json={
                "email": "unknown@example.com",
                "password": "SecurePassword123",
            }).status_code,
            401,
        )

        connection = sqlite3.connect(self.db_path)
        connection.execute(
            "UPDATE users SET is_active = 0 WHERE email = ?",
            (self.user_data["email"],),
        )
        connection.commit()
        connection.close()
        self.assertEqual(self.login().status_code, 401)

    def test_production_session_cookie_is_secure(self):
        self.signup()
        with patch.dict(os.environ, {"APP_ENV": "production"}):
            response = self.login()
        self.assertEqual(response.status_code, 200)
        self.assertIn("; secure", response.headers["set-cookie"].lower())

    def test_login_rate_limit_and_origin_validation(self):
        self.signup()
        for _ in range(5):
            response = self.client.post(
                "/auth/login",
                json={"email": self.user_data["email"], "password": "wrong"},
            )
            self.assertEqual(response.status_code, 401)
        limited = self.login()
        self.assertEqual(limited.status_code, 429)
        rejected_origin = self.client.post(
            "/auth/logout",
            headers={"Origin": "https://attacker.example"},
        )
        self.assertEqual(rejected_origin.status_code, 403)

    def test_trip_records_require_sessions_and_are_scoped_to_the_owner(self):
        self.signup()
        self.login()
        trip_body = {
            "trip_name": "Work trip",
            "origin": "Seattle",
            "destination": "Goa, India",
            "departure_date": "2027-01-10",
            "return_date": "2027-01-15",
            "purpose": "Work",
        }
        created = self.client.post("/trips/", json=trip_body)
        self.assertEqual(created.status_code, 200)
        self.assertEqual(created.json()["trip"]["destination"], "Goa, India")

        other_client = TestClient(app)
        try:
            other_client.post("/auth/signup", json={
                "full_name": "Other User",
                "email": "other@example.com",
                "password": "AnotherPassword123",
            })
            other_client.post("/auth/login", json={
                "email": "other@example.com",
                "password": "AnotherPassword123",
            })
            self.assertEqual(other_client.post("/trips/my", json={}).json()["trips"], [])
        finally:
            other_client.close()

        self.assertEqual(
            self.client.post("/trips/my", json={}).json()["trips"][0]["trip_name"],
            "Work trip",
        )
        self.client.cookies.clear()
        self.assertEqual(self.client.post("/trips/my", json={}).status_code, 401)


if __name__ == "__main__":
    unittest.main()
