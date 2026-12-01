import importlib
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException
from pydantic import ValidationError

from app.routes import email as email_routes
from app.services.email_service import create_reschedule_draft, extract_travel_context


class EmailServiceTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp_dir.name) / "email-test.sqlite3"
        self.env_patch = patch.dict(
            os.environ,
            {"PACKPILOT_EMAIL_DB_PATH": str(self.db_path)},
        )
        self.env_patch.start()
        importlib.reload(email_routes)

    def tearDown(self):
        self.env_patch.stop()
        self.temp_dir.cleanup()

    def test_goa_and_genoa_are_distinguished_by_context(self):
        goa = extract_travel_context({
            "id": 40,
            "category": "flight",
            "body": (
                "Flight number: 6E-203\n"
                "From: Mumbai (BOM)\n"
                "To: Goa, India (GOI)\n"
                "Departure date: 2027-01-10"
            ),
        })
        genoa = extract_travel_context({
            "id": 41,
            "category": "flight",
            "body": (
                "Flight number: AZ-713\n"
                "From: Rome (FCO)\n"
                "To: Genoa, Italy (GOA)\n"
                "Departure date: 2027-01-11"
            ),
        })

        self.assertEqual(goa["destination"], "Goa, India")
        self.assertEqual(goa["destination_airport"], "GOI")
        self.assertEqual(genoa["destination"], "Genoa, Italy")

    def test_extracts_flight_schedule_and_delay_from_email_text(self):
        details = extract_travel_context({
            "id": 8,
            "sender": "Air India",
            "subject": "Flight delay",
            "category": "flight",
            "body": (
                "Flight number: AI-504\n"
                "From: Mumbai to Bengaluru\n"
                "Departure date: 2026-12-05\n"
                "Original departure: 4:00 PM\n"
                "Original arrival: 6:00 PM\n"
                "Delay: 2 hours\n"
                "Updated departure: 6:00 PM\n"
                "Updated arrival: 8:00 PM"
            ),
        })
        self.assertEqual(details["flight_number"], "AI-504")
        self.assertEqual(details["origin"], "Mumbai")
        self.assertEqual(details["destination"], "Bengaluru")
        self.assertEqual(details["departure_time"], "4:00 PM")
        self.assertEqual(details["arrival_time"], "6:00 PM")
        self.assertEqual(details["delay_minutes"], 120)
        self.assertEqual(details["updated_departure_time"], "6:00 PM")
        self.assertEqual(details["updated_arrival_time"], "8:00 PM")

    def test_extracts_hotel_fields_without_inventing_missing_values(self):
        details = extract_travel_context({
            "id": 9,
            "sender": "Hotel",
            "subject": "Reservation",
            "category": "hotel",
            "body": "Hotel name: Sea View\nCheck-in: 2026-12-05\nCheck-out: 2026-12-08",
        })
        self.assertEqual(details["hotel_name"], "Sea View")
        self.assertEqual(details["check_in"], "2026-12-05")
        self.assertEqual(details["check_out"], "2026-12-08")
        self.assertNotIn("hotel_location", details)

    def test_extracts_custom_flight_ticket_fields_and_associates_source_email(self):
        details = extract_travel_context({
            "id": 32,
            "sender": "Qantas",
            "subject": "Electronic ticket",
            "category": "flight",
            "body": (
                "Airline: Qantas Airways\n"
                "Flight No.: QF 12\n"
                "Booking reference: ZX81QK\n"
                "Origin City: Sydney\n"
                "Departure Airport: SYD\n"
                "Destination City: Melbourne\n"
                "Arrival Airport: MEL\n"
                "Departure: Saturday, 8 May 2027 at 21:15\n"
                "Arrival: Sunday, 9 May 2027 at 15:40"
            ),
        })

        self.assertEqual(details["email_id"], 32)
        self.assertEqual(details["source_email_id"], 32)
        self.assertEqual(details["airline"], "Qantas Airways")
        self.assertEqual(details["flight_number"], "QF12")
        self.assertEqual(details["booking_reference"], "ZX81QK")
        self.assertEqual(details["origin"], "Sydney")
        self.assertEqual(details["origin_airport"], "SYD")
        self.assertEqual(details["destination"], "Melbourne")
        self.assertEqual(details["destination_airport"], "MEL")
        self.assertEqual(details["departure_date"], "2027-05-08")
        self.assertEqual(details["departure_time"], "21:15")
        self.assertEqual(details["arrival_date"], "2027-05-09")
        self.assertEqual(details["arrival_time"], "15:40")

    def test_extracts_dot_separated_date_and_time_formats(self):
        details = extract_travel_context({
            "id": 39,
            "category": "flight",
            "body": "Departure date: 2027.08.15\nDeparture time: 18.30",
        })

        self.assertEqual(details["departure_date"], "2027-08-15")
        self.assertEqual(details["departure_time"], "18:30")

    def test_extracts_ordinary_flight_delay_notice_and_updated_schedule(self):
        details = extract_travel_context({
            "id": 33,
            "sender": "SkyJet",
            "subject": "An update to your flight",
            "category": "other",
            "body": (
                "Hi Sam, your SkyJet flight SJ 402 from San Francisco (SFO) "
                "to Honolulu (HNL) is scheduled for July 4, 2027 at 8:20 PM. "
                "The airline notified us it is delayed by 75 minutes. "
                "New departure: July 4, 2027 at 9:35 PM; "
                "new arrival: July 5, 2027 at 12:10 AM."
            ),
        })

        self.assertEqual(details["type"], "flight")
        self.assertEqual(details["airline"], "SkyJet")
        self.assertEqual(details["flight_number"], "SJ402")
        self.assertEqual(details["origin"], "San Francisco")
        self.assertEqual(details["origin_airport"], "SFO")
        self.assertEqual(details["destination"], "Honolulu")
        self.assertEqual(details["destination_airport"], "HNL")
        self.assertEqual(details["departure_date"], "2027-07-04")
        self.assertEqual(details["departure_time"], "8:20 PM")
        self.assertEqual(details["delay_minutes"], 75)
        self.assertEqual(details["updated_departure_date"], "2027-07-04")
        self.assertEqual(details["updated_departure_time"], "9:35 PM")
        self.assertEqual(details["updated_arrival_date"], "2027-07-05")
        self.assertEqual(details["updated_arrival_time"], "12:10 AM")
        self.assertEqual(details["extraction_method"], "deterministic")

    def test_extracts_hotel_transport_and_event_details(self):
        hotel = extract_travel_context({
            "id": 34,
            "category": "hotel",
            "body": (
                "Property: Alpine Lodge\n"
                "Hotel location: Zermatt, Switzerland\n"
                "Confirmation code: H7K9\n"
                "Check-in: 14/06/2027 15:00\n"
                "Check-out: 17/06/2027 13:30"
            ),
        })
        train = extract_travel_context({
            "id": 35,
            "category": "train",
            "body": (
                "Rail operator: EuroRail\n"
                "Train No: ICE 721\n"
                "Ticket number: TKT-8811\n"
                "From: Berlin to Munich\n"
                "Travel date: 2027-07-12\n"
                "Departure time: 18:15\n"
                "Arrival time: 13:30"
            ),
        })
        bus = extract_travel_context({
            "id": 36,
            "category": "bus",
            "body": (
                "Bus company: CityLink\n"
                "Bus number: B33\n"
                "From: Bristol to London\n"
                "Travel date: 7/20/2027"
            ),
        })
        event = extract_travel_context({
            "id": 37,
            "category": "event",
            "body": (
                "Event: Jazz in the Park\n"
                "Venue: Central Gardens\n"
                "Ticket number: EVT-7788\n"
                "Event date: August 3, 2027\n"
                "Starts at: 6:45 PM\n"
                "Ends at: 9:00 PM"
            ),
        })

        self.assertEqual(hotel["hotel_name"], "Alpine Lodge")
        self.assertEqual(hotel["hotel_location"], "Zermatt, Switzerland")
        self.assertEqual(hotel["booking_reference"], "H7K9")
        self.assertEqual(hotel["check_in"], "2027-06-14")
        self.assertEqual(hotel["check_in_time"], "15:00")
        self.assertEqual(hotel["check_out"], "2027-06-17")
        self.assertEqual(hotel["check_out_time"], "13:30")
        self.assertEqual(train["operator"], "EuroRail")
        self.assertEqual(train["train_number"], "ICE 721")
        self.assertEqual(train["ticket_number"], "TKT-8811")
        self.assertEqual(train["departure_location"], "Berlin")
        self.assertEqual(train["destination"], "Munich")
        self.assertEqual(train["departure_time"], "18:15")
        self.assertEqual(bus["operator"], "CityLink")
        self.assertEqual(bus["bus_number"], "B33")
        self.assertEqual(bus["departure_location"], "Bristol")
        self.assertEqual(bus["destination"], "London")
        self.assertEqual(bus["departure_date"], "2027-07-20")
        self.assertEqual(event["event_name"], "Jazz in the Park")
        self.assertEqual(event["venue"], "Central Gardens")
        self.assertEqual(event["booking_reference"], "EVT-7788")
        self.assertEqual(event["event_date"], "2027-08-03")
        self.assertEqual(event["start_time"], "6:45 PM")
        self.assertEqual(event["end_time"], "9:00 PM")

    def test_ambiguous_dates_and_times_are_not_guessed(self):
        details = extract_travel_context({
            "id": 38,
            "category": "flight",
            "body": (
                "Flight number: AA 17\n"
                "Departure date: 04/05/2027\n"
                "Departure time: 8:30"
            ),
        })

        self.assertNotIn("departure_date", details)
        self.assertNotIn("departure_time", details)
        self.assertEqual(details["uncertain_fields"]["departure_date"]["value"], "04/05/2027")
        self.assertEqual(details["uncertain_fields"]["departure_time"]["value"], "8:30")
        self.assertIsNone(details["booking_reference"])

    def test_api_returns_uncertain_fields_as_partial_extraction(self):
        received = email_routes.receive_demo_email(email_routes.DemoEmailRequest(
            sender="Airline",
            subject="Flight date update",
            body="Departure date: 04/05/2027",
            category="flight",
        ))

        result = email_routes.extract_email_details(received["email"]["id"])

        self.assertEqual(result["status"], "success")
        self.assertEqual(result["extraction_status"], "partial")
        self.assertEqual(
            result["extracted_details"]["uncertain_fields"]["departure_date"]["value"],
            "04/05/2027",
        )

    def test_receive_and_extract_are_idempotent(self):
        request = email_routes.DemoEmailRequest(
            sender="Air India",
            recipient="traveler@example.com",
            subject="AI-504 booking",
            body="Flight number: AI-504\nDestination: Bengaluru\nDeparture date: 2026-12-05",
            category="flight",
            idempotency_key="email-1",
        )
        received = email_routes.receive_demo_email(request)
        email_id = received["email"]["id"]
        duplicate = email_routes.receive_demo_email(request)
        first_extract = email_routes.extract_email_details(email_id)
        second_extract = email_routes.extract_email_details(email_id)

        self.assertEqual(received["status"], "success")
        self.assertEqual(duplicate["status"], "duplicate")
        self.assertEqual(first_extract["extraction_status"], "success")
        self.assertTrue(second_extract["duplicate"])
        self.assertEqual(email_routes.get_extracted_emails()["count"], 1)

    def test_read_status_and_demo_sent_storage_require_explicit_calls(self):
        before = email_routes.get_inbox("sent")["count"]
        read_result = email_routes.update_read_status(
            1,
            email_routes.ReadStatusRequest(is_read=True),
        )
        draft = create_reschedule_draft(
            recipient="organizer@example.com",
            event_name="Project meeting",
            original_start="6:00 PM",
            original_end="7:00 PM",
            proposed_start="8:30 PM",
            proposed_end="9:00 PM",
            reason="a reported flight delay",
        )
        self.assertTrue(read_result["email"]["is_read"])
        self.assertEqual(draft["status"], "draft")
        self.assertTrue(draft["requires_approval"])
        self.assertEqual(email_routes.get_inbox("sent")["count"], before)

        sent = email_routes.store_demo_sent_message(email_routes.DemoSendRequest(
            idempotency_key="send-1",
            recipient=draft["recipient"],
            subject=draft["subject"],
            body=draft["body"],
            source_email_id=1,
        ))
        repeated = email_routes.store_demo_sent_message(email_routes.DemoSendRequest(
            idempotency_key="send-1",
            recipient=draft["recipient"],
            subject=draft["subject"],
            body=draft["body"],
            source_email_id=1,
        ))
        self.assertEqual(sent["status"], "success")
        self.assertEqual(sent["email"]["status"], "stored_in_demo_sent")
        self.assertTrue(repeated["duplicate"])
        self.assertEqual(len(email_routes.get_inbox("sent")["emails"]), 1)

    def test_draft_without_confirmed_availability_asks_recipient_for_a_time(self):
        draft = create_reschedule_draft(
            recipient="organizer@example.com",
            event_name="Project meeting",
            original_start="Dec 5, 2026, 6:00 PM",
            original_end="Dec 5, 2026, 7:00 PM",
            proposed_start=None,
            proposed_end=None,
            reason="a reported flight delay",
        )

        self.assertIn("Dec 5, 2026, 6:00 PM–Dec 5, 2026, 7:00 PM", draft["body"])
        self.assertIn("suggest a suitable alternative time", draft["body"])
        self.assertNotIn("8:30 PM", draft["body"])
        self.assertEqual(draft["status"], "draft")

    def test_reschedule_draft_rejects_missing_or_invalid_recipient(self):
        with self.assertRaises(ValidationError):
            email_routes.RescheduleDraftRequest(
                event_name="Project meeting",
                original_start="Dec 5, 2026, 6:00 PM",
                original_end="Dec 5, 2026, 7:00 PM",
                reason="a reported flight delay",
            )

        with self.assertRaises(HTTPException) as raised:
            email_routes.create_reschedule_message(email_routes.RescheduleDraftRequest(
                recipient="not-an-email",
                event_name="Project meeting",
                original_start="Dec 5, 2026, 6:00 PM",
                original_end="Dec 5, 2026, 7:00 PM",
                reason="a reported flight delay",
            ))

        self.assertEqual(raised.exception.status_code, 422)

    def test_newer_delay_updates_flight_and_retains_existing_trip_association(self):
        original = email_routes.receive_demo_email(email_routes.DemoEmailRequest(
            sender="Air India",
            subject="AI-504 booking",
            body=(
                "Airline: Air India\n"
                "Flight number: AI-504\n"
                "From: Mumbai\n"
                "To: Bengaluru\n"
                "Departure date: 2026-12-05\n"
                "Departure time: 4:00 PM\n"
                "Arrival date: 2026-12-05\n"
                "Arrival time: 6:00 PM"
            ),
            category="flight",
            trip_id="trip-123",
        ))
        email_routes.extract_email_details(original["email"]["id"])

        delay = email_routes.receive_demo_email(email_routes.DemoEmailRequest(
            sender="Air India",
            subject="AI-504 delayed",
            body=(
                "Flight number: AI-504\n"
                "Departure date: 2026-12-05\n"
                "Original departure: 4:00 PM\n"
                "Original arrival: 6:00 PM\n"
                "Delay: 2 hours\n"
                "Updated departure: 6:00 PM\n"
                "Updated arrival: 8:00 PM"
            ),
            category="flight",
            trip_id="",
        ))
        email_routes.extract_email_details(delay["email"]["id"])

        flight = email_routes.get_trip_summary()["trip_summary"]["flight"]
        self.assertEqual(flight["email_id"], delay["email"]["id"])
        self.assertEqual(flight["trip_id"], "trip-123")
        self.assertEqual(flight["departure_time"], "4:00 PM")
        self.assertEqual(flight["updated_departure_time"], "6:00 PM")
        self.assertEqual(flight["updated_arrival_time"], "8:00 PM")
        self.assertEqual(flight["delay_minutes"], 120)

    def test_committing_same_key_twice_preserves_one_original_sent_message(self):
        received = email_routes.receive_demo_email(email_routes.DemoEmailRequest(
            sender="Airline",
            subject="Flight booking",
            body="Flight number: AB123",
            category="flight",
            trip_id="trip-456",
        ))
        request = email_routes.DemoSendRequest(
            idempotency_key="stable-draft-commit",
            recipient="organizer@example.com",
            subject="Reschedule request",
            body="Please suggest a suitable time.",
            source_email_id=received["email"]["id"],
            trip_id="trip-456",
            conflict_id="calendar-event-9",
        )
        first = email_routes.store_demo_sent_message(request)
        repeated = email_routes.store_demo_sent_message(email_routes.DemoSendRequest(
            idempotency_key=request.idempotency_key,
            recipient=request.recipient,
            subject="Changed on retry",
            body="Changed content must not create another record.",
            source_email_id=request.source_email_id,
            trip_id=request.trip_id,
            conflict_id=request.conflict_id,
        ))

        self.assertFalse(first.get("duplicate", False))
        self.assertTrue(repeated["duplicate"])
        self.assertEqual(repeated["email"]["subject"], "Reschedule request")
        self.assertEqual(repeated["email"]["source_email_id"], received["email"]["id"])
        self.assertEqual(repeated["email"]["trip_id"], "trip-456")
        self.assertEqual(repeated["email"]["conflict_id"], "calendar-event-9")
        self.assertEqual(email_routes.get_inbox("sent")["count"], 1)

    def test_messages_and_extractions_persist_across_module_restart(self):
        email_routes.get_inbox("inbox")
        received = email_routes.receive_demo_email(email_routes.DemoEmailRequest(
            sender="Air India",
            recipient="traveler@example.com",
            subject="AI-504 booking",
            body=(
                "Flight number: AI-504\n"
                "Destination: Bengaluru\n"
                "Departure date: 2026-12-05"
            ),
            category="flight",
            idempotency_key="received-persist-1",
            trip_id="trip-123",
        ))
        email_id = received["email"]["id"]
        received_at = received["email"]["received_at"]
        email_routes.update_read_status(
            email_id,
            email_routes.ReadStatusRequest(is_read=True),
        )
        extraction = email_routes.extract_email_details(email_id)
        summary_before_restart = email_routes.get_trip_summary()
        sent = email_routes.store_demo_sent_message(email_routes.DemoSendRequest(
            idempotency_key="sent-persist-1",
            recipient="traveler@example.com",
            subject="Reschedule request",
            body="Draft content",
            source_email_id=email_id,
            trip_id="trip-123",
        ))
        sent_at = sent["email"]["sent_at"]

        importlib.reload(email_routes)

        inbox = email_routes.get_inbox("inbox")["emails"]
        persisted_received = next(email for email in inbox if email["id"] == email_id)
        persisted_sent = email_routes.get_inbox("sent")["emails"][0]
        summary_after_restart = email_routes.get_trip_summary()

        self.assertEqual(persisted_received["received_at"], received_at)
        self.assertEqual(persisted_received["trip_id"], "trip-123")
        self.assertTrue(persisted_received["is_read"])
        self.assertEqual(persisted_received["extraction_status"], "success")
        self.assertEqual(persisted_received["extracted_details"], extraction["extracted_details"])
        self.assertEqual(persisted_sent["sent_at"], sent_at)
        self.assertEqual(persisted_sent["trip_id"], "trip-123")
        self.assertEqual(summary_after_restart, summary_before_restart)
        self.assertEqual(
            set(summary_after_restart["trip_summary"]),
            {
                "destination", "flight", "hotel", "departure_date", "check_in", "check_out",
                "trip_name", "origin", "return_date", "trip_status", "purpose",
            },
        )
        self.assertEqual(email_routes.get_extracted_emails()["count"], 1)

    def test_duplicate_receive_extraction_and_send_are_prevented_after_restart(self):
        email_routes.get_inbox("inbox")
        received_request = email_routes.DemoEmailRequest(
            sender="Rail Demo",
            recipient="traveler@example.com",
            subject="Train ticket",
            body="Operator: Demo Rail\nDeparture location: Pune\nDestination: Mumbai\nTravel date: 2026-12-06",
            category="train",
            idempotency_key="receive-once",
        )
        received = email_routes.receive_demo_email(received_request)
        email_id = received["email"]["id"]
        email_routes.extract_email_details(email_id)
        email_routes.store_demo_sent_message(email_routes.DemoSendRequest(
            idempotency_key="send-once",
            recipient="traveler@example.com",
            subject="Follow up",
            body="Demo message",
            source_email_id=email_id,
        ))

        importlib.reload(email_routes)

        self.assertEqual(
            email_routes.receive_demo_email(received_request)["status"],
            "duplicate",
        )
        self.assertTrue(email_routes.extract_email_details(email_id)["duplicate"])
        repeated_send = email_routes.store_demo_sent_message(email_routes.DemoSendRequest(
            idempotency_key="send-once",
            recipient="traveler@example.com",
            subject="Follow up",
            body="Demo message",
            source_email_id=email_id,
        ))
        self.assertTrue(repeated_send["duplicate"])
        self.assertEqual(email_routes.get_inbox("sent")["count"], 1)


if __name__ == "__main__":
    unittest.main()
