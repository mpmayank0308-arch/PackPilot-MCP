import unittest
from unittest.mock import patch

from app.services import gmail_service
from app.integrations.google_client import _gmail_body, GMAIL_SCOPES


class GmailTests(unittest.TestCase):
    def test_bookings_use_deterministic_parser(self):
        messages = [{"id": "gmail-1", "subject": "Hotel reservation", "body": "Hotel: Sea View\nDestination: Goa, India\nCheck-in: 2026-12-02\nCheck-out: 2026-12-04"}]
        with patch("app.services.gmail_service.google_client.list_gmail_messages", return_value=messages):
            result = gmail_service.extract_bookings(1)
        self.assertEqual(result["flights"], [])
        self.assertEqual(result["hotels"][0]["hotel_name"], "Sea View")
    def test_newly_received_booking_appears_on_next_read(self):
        old = {"id": "old", "subject": "Hotel reservation", "body": "Hotel Name: Sea View"}
        new = {"id": "new", "subject": "Hotel reservation", "body": "Hotel Name: Mountain Inn"}
        with patch("app.services.gmail_service.google_client.list_gmail_messages", side_effect=[[old], [new, old]]):
            first = gmail_service.extract_bookings(1)
            second = gmail_service.extract_bookings(1)
        self.assertEqual(len(first["hotels"]), 1)
        self.assertEqual([hotel["hotel_name"] for hotel in second["hotels"]], ["Mountain Inn", "Sea View"])

    def test_read_only_scope(self):
        self.assertEqual(GMAIL_SCOPES, ["https://www.googleapis.com/auth/gmail.readonly"])

    def test_extracts_exact_flight_shape_and_utc_time(self):
        messages = [{"subject": "Flight confirmation", "body": "Airline: Air India\nFlight Number: AI-504\nDeparture: 2026-12-01T13:09:46.046+05:30\nFlight Status: Scheduled"}]
        with patch("app.services.gmail_service.google_client.list_gmail_messages", return_value=messages):
            flight = gmail_service.extract_flights(1)[0]
        self.assertEqual(flight["airline"], "Air India")
        self.assertEqual(flight["flight_number"], "AI-504")
        self.assertEqual(flight["departure_date"], "2026-12-01")
        self.assertEqual(flight["departure_time"], "2026-12-01T07:39:46.046000Z")
        self.assertEqual(flight["current_status"], "scheduled")

    def test_skips_departure_without_timezone(self):
        messages = [{"subject": "Flight confirmation", "body": "Airline: Air India\nFlight Number: AI-504\nDeparture: 2026-12-01 13:09"}]
        with patch("app.services.gmail_service.google_client.list_gmail_messages", return_value=messages):
            self.assertEqual(gmail_service.extract_flights(1), [])
            bookings = gmail_service.extract_bookings(1)
        self.assertEqual(bookings["flights"][0]["flight_number"], "AI-504")
        self.assertIsNone(bookings["flights"][0]["departure_time"])

    def test_nested_mime_plain_text(self):
        import base64
        encoded = base64.urlsafe_b64encode(b"Flight Number: AI-504").decode()
        self.assertEqual(_gmail_body({"payload": {"parts": [{"mimeType": "multipart/alternative", "parts": [{"mimeType": "text/plain", "body": {"data": encoded}}]}]}}), "Flight Number: AI-504")


if __name__ == "__main__":
    unittest.main()
