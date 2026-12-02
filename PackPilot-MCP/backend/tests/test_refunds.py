import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app
from app.services import refund_service


class RefundServiceAndApiTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp_dir.name) / "refund-test.sqlite3"
        self.environment = patch.dict(
            os.environ,
            {
                "PACKPILOT_AUTH_DB_PATH": str(self.db_path),
                "AUTH_COOKIE_SECURE": "false",
            },
        )
        self.environment.start()
        self.client = TestClient(app)

    def tearDown(self):
        self.client.close()
        self.environment.stop()
        self.temp_dir.cleanup()

    def _signup_and_login(self, email: str, full_name: str = "Traveler One"):
        signup = self.client.post(
            "/auth/signup",
            json={"full_name": full_name, "email": email, "password": "password123"},
        )
        self.assertEqual(signup.status_code, 201)
        login = self.client.post(
            "/auth/login",
            json={"email": email, "password": "password123"},
        )
        self.assertEqual(login.status_code, 200)

    def test_airline_matching_and_generic_fallback(self):
        ai = refund_service.match_airline_guide("Air India", "AI-504")
        self.assertEqual(ai["id"], "air-india")
        self.assertTrue(ai["supports_email_claim"])

        indigo = refund_service.match_airline_guide("", "6E2134")
        self.assertEqual(indigo["id"], "indigo")

        fallback = refund_service.match_airline_guide("Unknown Skies", "XX900")
        self.assertEqual(fallback["id"], "generic")
        self.assertIn("Unknown Skies", fallback["airline_name"])

    def test_eligibility_frameworks_and_claim_kit(self):
        result = refund_service.assess_flight_refund(
            user={"id": 1, "full_name": "Asha Rao", "email": "asha@example.com"},
            airline="Lufthansa",
            flight_number="LH-761",
            departure_date="2026-12-10",
            origin="DEL",
            destination="FRA",
            booking_reference="XYZ789",
            current_status="delayed",
            delay_minutes=210,
            include_gmail_matches=False,
        )
        self.assertTrue(result["eligibility"]["eligible"])
        self.assertIn("EU261 / UK261", result["eligibility"]["frameworks"])
        self.assertIn("India DGCA CAR", result["eligibility"]["frameworks"])
        self.assertIn("XYZ789", result["claim_kit"]["subject"])
        self.assertIn("Asha Rao", result["claim_kit"]["body"])
        self.assertIn("Applicable Rights & Clauses:", result["claim_kit"]["body"])
        self.assertIn("Passenger Rights Violated if Necessary Compensation / Refund / Care Is Denied:", result["claim_kit"]["body"])
        self.assertIn("Section 3, Series M, Part IV", result["claim_kit"]["body"])
        self.assertIn("Regulation (EC) No 261/2004", result["claim_kit"]["body"])

    def test_minor_delay_claim_kit_includes_rights_clauses_and_violations(self):
        result = refund_service.assess_flight_refund(
            user={"id": 1, "full_name": "Virat Kohli", "email": "virat@gmail.com"},
            airline="Air France",
            flight_number="JK-6420",
            departure_date="2026-12-03",
            origin="Bengaluru",
            destination="Palau Ubin , Singapore",
            booking_reference="ALPHA83",
            current_status="delayed",
            delay_minutes=120,
            include_gmail_matches=False,
        )
        body = result["claim_kit"]["body"]
        self.assertIn("India DGCA CAR, EU261 / UK261", body)
        self.assertIn("Applicable Rights & Clauses:", body)
        self.assertIn("Paras 3.4 & 3.8", body)
        self.assertIn("Articles 6, 7, 8, 9, 14 & 15", body)
        self.assertIn("Passenger Rights Violated if Necessary Compensation / Refund / Care Is Denied:", body)
        self.assertIn("Art. 15 non-waiver clause", body)

    def test_gmail_refund_confirmation_scanner(self):
        mock_messages = [
            {
                "id": "m-1",
                "subject": "Your Air India refund processed for AI-504",
                "body": "PNR ABC123 full refund of INR 8500 has been initiated to your card.",
            },
            {
                "id": "m-2",
                "subject": "Hotel invoice",
                "body": "Thank you for staying with us.",
            },
        ]
        with (
            patch("app.services.refund_service.google_client.is_configured", return_value=True),
            patch("app.services.refund_service.auth_service.has_gmail_credentials", return_value=True),
            patch("app.services.refund_service.google_client.list_gmail_messages", return_value=mock_messages),
        ):
            updates = refund_service.find_gmail_refund_updates(1, "AI-504", "ABC123")
        self.assertEqual(len(updates), 1)
        self.assertEqual(updates[0]["email_id"], "m-1")

    def test_refund_endpoints_require_session_and_isolate_claims(self):
        self.assertEqual(self.client.get("/refunds/directory").status_code, 401)
        self.assertEqual(self.client.get("/refunds/claims").status_code, 401)

        self._signup_and_login("owner@example.com", "Owner User")
        directory = self.client.get("/refunds/directory")
        self.assertEqual(directory.status_code, 200)
        self.assertGreaterEqual(len(directory.json()["airlines"]), 10)

        assess = self.client.post(
            "/refunds/assess",
            json={
                "airline": "Air India",
                "flight_number": "AI-504",
                "booking_reference": "PNR999",
                "origin": "DEL",
                "destination": "SIN",
                "departure_date": "2026-12-05",
                "current_status": "cancelled",
                "delay_minutes": 0,
            },
        )
        self.assertEqual(assess.status_code, 200)
        body = assess.json()
        self.assertTrue(body["eligibility"]["eligible"])
        self.assertTrue(body["claim_kit"]["mailto_url"].startswith("mailto:contactus@airindia.com"))

        created = self.client.post(
            "/refunds/claims",
            json={
                "airline": "Air India",
                "flight_number": "AI-504",
                "booking_reference": "PNR999",
                "origin": "DEL",
                "destination": "SIN",
                "departure_date": "2026-12-05",
                "disruption_type": "cancelled",
                "delay_minutes": 0,
                "claim_status": "eligible",
            },
        )
        self.assertEqual(created.status_code, 201)
        claim_id = created.json()["claim"]["id"]

        patched = self.client.patch(
            f"/refunds/claims/{claim_id}",
            json={"claim_status": "submitted", "notes": "Submitted via Air India portal"},
        )
        self.assertEqual(patched.status_code, 200)
        self.assertEqual(patched.json()["claim"]["claim_status"], "submitted")

        # Another user cannot see or update Owner User's claim.
        self.client.post("/auth/logout")
        self._signup_and_login("other@example.com", "Other User")
        self.assertEqual(self.client.get("/refunds/claims").json()["claims"], [])
        cross_patch = self.client.patch(
            f"/refunds/claims/{claim_id}",
            json={"claim_status": "refunded"},
        )
        self.assertEqual(cross_patch.status_code, 404)


if __name__ == "__main__":
    unittest.main()
