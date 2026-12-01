import unittest
from unittest.mock import patch

from app.services import gmail_service
from app.integrations.google_client import _gmail_body, GMAIL_SCOPES


class GmailTests(unittest.TestCase):
    def test_read_only_scope(self):
        self.assertEqual(GMAIL_SCOPES, ["https://www.googleapis.com/auth/gmail.readonly"])

    def test_extracts_exact_flight_shape_and_utc_time(self):
        messages = [{"subject": "Flight confirmation", "body": "Airline: Air India\nFlight Number: AI-504\nDeparture: 2026-12-01T13:09:46.046+05:30\nFlight Status: Scheduled"}]
        with patch("app.services.gmail_service.google_client.list_gmail_messages", return_value=messages):
            self.assertEqual(gmail_service.extract_flights(1), [{
                "airline": "Air India", "flight_number": "AI-504",
                "departure_time": "2026-12-01T07:39:46.046000Z",
                "current_status": "scheduled",
            }])

    def test_skips_departure_without_timezone(self):
        messages = [{"subject": "Flight confirmation", "body": "Airline: Air India\nFlight Number: AI-504\nDeparture: 2026-12-01 13:09"}]
        with patch("app.services.gmail_service.google_client.list_gmail_messages", return_value=messages):
            self.assertEqual(gmail_service.extract_flights(1), [])

    def test_nested_mime_plain_text(self):
        import base64
        encoded = base64.urlsafe_b64encode(b"Flight Number: AI-504").decode()
        self.assertEqual(_gmail_body({"payload": {"parts": [{"mimeType": "multipart/alternative", "parts": [{"mimeType": "text/plain", "body": {"data": encoded}}]}]}}), "Flight Number: AI-504")


if __name__ == "__main__":
    unittest.main()
