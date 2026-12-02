import base64
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

from app.main import app


class VoiceElevenLabsTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp_dir.name) / "voice-test.sqlite3"
        self.environment = patch.dict(
            os.environ,
            {
                "PACKPILOT_AUTH_DB_PATH": str(self.db_path),
                "AUTH_COOKIE_SECURE": "false",
                "ELEVENLABS_API_KEY": "",
            },
        )
        self.environment.start()
        self.client = TestClient(app)

    def tearDown(self):
        self.client.close()
        self.environment.stop()
        self.temp_dir.cleanup()

    def _signup_and_login(self):
        self.client.post(
            "/auth/signup",
            json={"full_name": "Voice User", "email": "voice@example.com", "password": "password123"},
        )
        self.client.post(
            "/auth/login",
            json={"email": "voice@example.com", "password": "password123"},
        )

    def test_overview_and_refund_summary_fallback_without_api_key(self):
        self.assertEqual(self.client.post("/voice/overview", json={}).status_code, 401)
        self._signup_and_login()

        overview = self.client.post(
            "/voice/overview",
            json={
                "flights": [
                    {
                        "airline": "Akasa",
                        "flight_number": "JK-6420",
                        "origin": "Delhi",
                        "destination": "Singapore",
                        "departure_date": "2026-12-02",
                        "current_status": "delayed",
                        "delay_minutes": 180,
                    }
                ],
                "events": [{"title": "Team Sync"}],
                "conflicts": [{"title": "Team Sync conflicts with Akasa JK-6420", "reason": "Overlap with airport buffer."}],
            },
        )
        self.assertEqual(overview.status_code, 200)
        body = overview.json()
        self.assertEqual(body["provider"], "browser_fallback")
        self.assertIn("JK-6420", body["script"])
        self.assertIn("Team Sync", body["script"])
        self.assertIn("1 schedule collision detected", body["script"])

        refund = self.client.post(
            "/voice/refund-summary",
            json={
                "airline": "Akasa Air",
                "flight_number": "JK-6420",
                "booking_reference": "ALPHA83",
                "origin": "Delhi",
                "destination": "Singapore",
                "status": "cancelled",
                "eligible": True,
                "headline": "Full refund eligible",
                "frameworks": ["India DGCA CAR"],
                "process_steps": ["Visit Akasa Manage Booking."],
                "tracked_claims_count": 1,
            },
        )
        self.assertEqual(refund.status_code, 200)
        r_body = refund.json()
        self.assertIn("Akasa Air", r_body["script"])
        self.assertIn("India DGCA CAR", r_body["script"])
        self.assertIn("Applicable rights and clauses:", r_body["script"])
        self.assertIn("Rights violated if denied:", r_body["script"])
        self.assertIn("Section 3, Series M, Part IV", r_body["script"])
        self.assertIn("1 tracked refund claim", r_body["script"])

        minor_delay = self.client.post(
            "/voice/refund-summary",
            json={
                "airline": "Air France",
                "flight_number": "JK-6420",
                "booking_reference": "ALPHA83",
                "origin": "Bengaluru",
                "destination": "Palau Ubin , Singapore",
                "departure_date": "2026-12-03",
                "status": "delayed",
                "delay_minutes": 120,
                "eligible": False,
                "headline": "Minor delay (120m) — monitor before cancelling",
                "frameworks": ["India DGCA CAR", "EU261 / UK261"],
                "process_steps": [
                    "Open Air France My Bookings to request an involuntary refund for cancelled/delayed segments."
                ],
                "tracked_claims_count": 0,
            },
        )
        self.assertEqual(minor_delay.status_code, 200)
        m_script = minor_delay.json()["script"]
        self.assertIn("Applicable rights and clauses:", m_script)
        self.assertIn("Rights violated if denied:", m_script)
        self.assertIn("Paras 3.4 & 3.8", m_script)
        self.assertIn("Articles 6, 7, 8, 9, 14 & 15", m_script)
        self.assertIn("Art. 15 non-waiver clause", m_script)

    def test_elevenlabs_synthesis_returns_base64_audio_when_configured(self):
        self._signup_and_login()
        mock_response = MagicMock()
        mock_response.status_code = 200
        mock_response.content = b"FAKE_MP3_BYTES"

        with (
            patch.dict(os.environ, {"ELEVENLABS_API_KEY": "test-el-key"}),
            patch("app.integrations.elevenlabs_client.requests.post", return_value=mock_response) as mock_post,
        ):
            res = self.client.post(
                "/voice/overview",
                json={"flights": [], "events": [], "conflicts": []},
            )
            self.assertEqual(res.status_code, 200)
            payload = res.json()
            self.assertEqual(payload["provider"], "elevenlabs")
            self.assertEqual(payload["content_type"], "audio/mpeg")
            self.assertEqual(
                payload["audio_base64"],
                base64.b64encode(b"FAKE_MP3_BYTES").decode("ascii"),
            )
            mock_post.assert_called_once()


if __name__ == "__main__":
    unittest.main()
