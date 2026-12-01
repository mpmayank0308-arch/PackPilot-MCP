import unittest

from app.services.email_service import create_reschedule_draft, extract_travel_context


class EmailServiceTests(unittest.TestCase):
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
