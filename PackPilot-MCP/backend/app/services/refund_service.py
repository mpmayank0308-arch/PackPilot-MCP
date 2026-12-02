"""Airline-specific flight disruption, refund guide, claim kit, and Gmail refund scanner."""

from __future__ import annotations

import re
from typing import Optional
from urllib.parse import quote

from app.integrations import google_client
from app.services import auth_service


AIRLINE_DIRECTORY: list[dict] = [
    {
        "id": "air-india",
        "airline_name": "Air India",
        "iata_codes": ["AI", "AIC"],
        "aliases": ["air india", "airindia"],
        "refund_portal_url": "https://www.airindia.com/in/en/manage/cancel-and-refund.html",
        "manage_booking_url": "https://www.airindia.com/in/en/manage/manage-booking.html",
        "support_email": "contactus@airindia.com",
        "support_phone": "+91-11-6932-9333",
        "supports_email_claim": True,
        "process_steps": [
            "Open Air India Manage Booking or Cancel & Refund portal with your PNR and last name.",
            "Select the disrupted segment and choose full refund to original payment mode (avoid travel voucher unless preferred).",
            "For delays >= 2 hours or cancellations without prior notice, request a Delay/Cancellation Certificate or DGCA compensation via Customer Support.",
            "Save the refund acknowledgement number; refunds to cards typically settle in 7-10 business days.",
        ],
        "required_documents": [
            "6-character PNR / Booking Reference",
            "E-ticket receipt & passenger last name",
            "Airline SMS/email delay or cancellation notice",
            "Original payment card / UPI reference",
        ],
    },
    {
        "id": "indigo",
        "airline_name": "IndiGo",
        "iata_codes": ["6E", "IGO"],
        "aliases": ["indigo", "interglobe"],
        "refund_portal_url": "https://www.goindigo.in/plan-b.html",
        "manage_booking_url": "https://www.goindigo.in/edit-booking.html",
        "support_email": "customer.experience@goindigo.in",
        "support_phone": "+91-124-6173838",
        "supports_email_claim": True,
        "process_steps": [
            "Open IndiGo Plan B using your PNR and email/last name to pick an alternate flight or instant full refund.",
            "Confirm cancellation/refund to original payment source (Plan B waives standard cancellation fees on eligible disruptions).",
            "If booked via an OTA (MakeMyTrip, Cleartrip, etc.), submit the Plan B refund reference to the OTA as well if payment went through them.",
        ],
        "required_documents": [
            "IndiGo PNR & registered email/last name",
            "Plan B eligibility SMS/email",
            "Booking payment transaction ID",
        ],
    },
    {
        "id": "air-india-express",
        "airline_name": "Air India Express",
        "iata_codes": ["IX", "AXB", "I5"],
        "aliases": ["air india express", "aix", "airasia india"],
        "refund_portal_url": "https://www.airindiaexpress.com/manage-booking",
        "manage_booking_url": "https://www.airindiaexpress.com/manage-booking",
        "support_email": "support@airindiaexpress.com",
        "support_phone": "+91-124-443-5600",
        "supports_email_claim": True,
        "process_steps": [
            "Log in to Air India Express Manage Booking with your PNR and email/last name.",
            "Select involuntary cancellation/delay refund to your original payment method.",
            "Email customer support with your PNR if the online portal does not waive the fee automatically.",
        ],
        "required_documents": ["PNR / Booking Reference", "E-ticket PDF", "Disruption notification"],
    },
    {
        "id": "akasa-air",
        "airline_name": "Akasa Air",
        "iata_codes": ["QP", "AKJ"],
        "aliases": ["akasa", "akasa air"],
        "refund_portal_url": "https://www.akasaair.com/manage-booking",
        "manage_booking_url": "https://www.akasaair.com/manage-booking",
        "support_email": "info@akasaair.com",
        "support_phone": "+91-9606-112131",
        "supports_email_claim": True,
        "process_steps": [
            "Visit Akasa Air Manage Booking and retrieve your itinerary with PNR + last name/email.",
            "Choose Full Refund under disruption options or contact Akasa Care with your PNR for involuntary waiver.",
        ],
        "required_documents": ["PNR", "Registered email / phone", "E-ticket"],
    },
    {
        "id": "spicejet",
        "airline_name": "SpiceJet",
        "iata_codes": ["SG", "SEJ"],
        "aliases": ["spicejet", "spice jet"],
        "refund_portal_url": "https://corporate.spicejet.com/ManageBooking.aspx",
        "manage_booking_url": "https://corporate.spicejet.com/ManageBooking.aspx",
        "support_email": "custrelations@spicejet.com",
        "support_phone": "+91-124-4983410",
        "supports_email_claim": True,
        "process_steps": [
            "Open SpiceJet Manage Booking and check flight disruption rebooking/refund eligibility.",
            "Request refund to original payment method (not SpiceJet Credit Shell unless desired) via support email if blocked online.",
        ],
        "required_documents": ["PNR", "E-ticket", "Cancellation/delay SMS or email"],
    },
    {
        "id": "singapore-airlines",
        "airline_name": "Singapore Airlines",
        "iata_codes": ["SQ", "SIA"],
        "aliases": ["singapore airlines", "singapore air", "sia"],
        "refund_portal_url": "https://www.singaporeair.com/en_UK/plan-and-book/your-booking/refunds/",
        "manage_booking_url": "https://www.singaporeair.com/en_UK/plan-and-book/your-booking/managebooking/",
        "support_email": None,
        "support_phone": "+65-6223-8888",
        "supports_email_claim": False,
        "process_steps": [
            "Retrieve your trip in Singapore Airlines Manage Booking using the 6-character booking reference.",
            "Submit the online Assistance / Refund Request form for unused segments caused by schedule changes or cancellations.",
            "Keep your case reference ID; card refunds typically process within 7 business days (up to 2 billing cycles for some banks).",
        ],
        "required_documents": ["6-character Booking Reference", "13-digit e-ticket number (618-...)", "Disruption notice"],
    },
    {
        "id": "scoot",
        "airline_name": "Scoot",
        "iata_codes": ["TR", "TGW"],
        "aliases": ["scoot", "flyscoot"],
        "refund_portal_url": "https://www.flyscoot.com/en/plan/booking-your-flight/manage-my-booking",
        "manage_booking_url": "https://www.flyscoot.com/en/plan/booking-your-flight/manage-my-booking",
        "support_email": None,
        "support_phone": "+65-3157-6434",
        "supports_email_claim": False,
        "process_steps": [
            "Open Scoot Manage My Booking with your booking reference and email.",
            "Select the disruption self-service link to pick a full refund to original payment mode instead of a Scoot voucher.",
        ],
        "required_documents": ["Scoot Booking Reference", "Booking email address", "Schedule change email"],
    },
    {
        "id": "emirates",
        "airline_name": "Emirates",
        "iata_codes": ["EK", "UAE"],
        "aliases": ["emirates"],
        "refund_portal_url": "https://www.emirates.com/english/help/forms/refund-request/",
        "manage_booking_url": "https://www.emirates.com/english/manage-booking/",
        "support_email": None,
        "support_phone": "+971-600-555-555",
        "supports_email_claim": False,
        "process_steps": [
            "Open the Emirates Refund Request form with your booking reference and last name.",
            "Select involuntary cancellation/delay refund and submit for all unused flight coupons.",
            "Track status under Manage Your Booking; refunds return to the original card.",
        ],
        "required_documents": ["Booking Reference (PNR)", "Ticket number (176-...)", "Passenger last name"],
    },
    {
        "id": "qatar-airways",
        "airline_name": "Qatar Airways",
        "iata_codes": ["QR", "QTR"],
        "aliases": ["qatar", "qatar airways"],
        "refund_portal_url": "https://www.qatarairways.com/en/help/refund-request.html",
        "manage_booking_url": "https://www.qatarairways.com/en/manage-booking.html",
        "support_email": None,
        "support_phone": "+974-4144-5555",
        "supports_email_claim": False,
        "process_steps": [
            "Go to Qatar Airways Manage Booking or the Refund Request portal.",
            "Choose refund to original payment method (waiving penalties for involuntary schedule disruptions > 2 hours or cancellations).",
        ],
        "required_documents": ["PNR / Booking Reference", "E-ticket number (157-...)", "Disruption email"],
    },
    {
        "id": "etihad",
        "airline_name": "Etihad Airways",
        "iata_codes": ["EY", "ETD"],
        "aliases": ["etihad", "etihad airways"],
        "refund_portal_url": "https://www.etihad.com/en/manage/refund-request",
        "manage_booking_url": "https://www.etihad.com/en/manage",
        "support_email": None,
        "support_phone": "+971-600-555-666",
        "supports_email_claim": False,
        "process_steps": [
            "Open Etihad Manage Booking and select Cancel / Request Refund.",
            "For involuntary disruption or > 3h schedule change, submit the online Refund Request form for a full fee-free refund.",
        ],
        "required_documents": ["Booking Reference", "Ticket number (607-...)", "Last name"],
    },
    {
        "id": "lufthansa",
        "airline_name": "Lufthansa",
        "iata_codes": ["LH", "DLH"],
        "aliases": ["lufthansa"],
        "refund_portal_url": "https://www.lufthansa.com/us/en/flight-irregularities",
        "manage_booking_url": "https://www.lufthansa.com/us/en/my-bookings",
        "support_email": None,
        "support_phone": "+49-69-86-799-799",
        "supports_email_claim": False,
        "process_steps": [
            "Open Lufthansa Flight Irregularities / My Bookings to cancel disrupted segments for a full ticket refund.",
            "For EU261 compensation (delays >= 3h at arrival or cancellations < 14 days before departure), submit the Lufthansa Compensation Claim form.",
            "Attach receipts for meals, hotel, or ground transport if overnight care was not provided directly.",
        ],
        "required_documents": ["Booking code (PNR)", "Ticket number (220-...)", "Boarding pass / delay confirmation", "Expense receipts (if any)"],
    },
    {
        "id": "british-airways",
        "airline_name": "British Airways",
        "iata_codes": ["BA", "BAW"],
        "aliases": ["british airways", "ba"],
        "refund_portal_url": "https://www.britishairways.com/travel/flight-disruption/public/en_gb",
        "manage_booking_url": "https://www.britishairways.com/travel/managebooking/public/en_gb",
        "support_email": None,
        "support_phone": "+44-344-493-0787",
        "supports_email_claim": False,
        "process_steps": [
            "Sign in to British Airways Manage My Booking to claim a full refund for a cancelled or significantly delayed flight.",
            "Submit a separate UK261/EU261 Compensation & Expenses claim via the BA Help portal.",
        ],
        "required_documents": ["6-character Booking Reference", "E-ticket number (125-...)", "Expense receipts"],
    },
    {
        "id": "air-france",
        "airline_name": "Air France",
        "iata_codes": ["AF", "AFR"],
        "aliases": ["air france"],
        "refund_portal_url": "https://wwws.airfrance.us/information/legal/edito-reclamation",
        "manage_booking_url": "https://wwws.airfrance.us/trip",
        "support_email": None,
        "support_phone": "+33-9-69-39-36-54",
        "supports_email_claim": False,
        "process_steps": [
            "Open Air France My Bookings to request an involuntary refund for cancelled/delayed segments.",
            "Use the online Claim form for EU261 monetary compensation and out-of-pocket expense reimbursement.",
        ],
        "required_documents": ["Booking Reference", "Ticket number (057-...)", "Boarding pass / receipts"],
    },
    {
        "id": "klm",
        "airline_name": "KLM",
        "iata_codes": ["KL", "KLM"],
        "aliases": ["klm", "klm royal dutch"],
        "refund_portal_url": "https://www.klm.com/information/refund-compensation",
        "manage_booking_url": "https://www.klm.com/trip",
        "support_email": None,
        "support_phone": "+31-20-474-7747",
        "supports_email_claim": False,
        "process_steps": [
            "Visit the KLM Refund & Compensation portal with your booking code and last name.",
            "Choose either full ticket refund (if you choose not to travel) or EU261 compensation + care reimbursement.",
        ],
        "required_documents": ["Booking code", "Ticket number (074-...)", "Receipts for expenses"],
    },
    {
        "id": "united",
        "airline_name": "United Airlines",
        "iata_codes": ["UA", "UAL"],
        "aliases": ["united", "united airlines"],
        "refund_portal_url": "https://www.united.com/en/us/refunds",
        "manage_booking_url": "https://www.united.com/en/us/manageres/mytrips",
        "support_email": None,
        "support_phone": "+1-800-864-8331",
        "supports_email_claim": False,
        "process_steps": [
            "Open United Refunds with your confirmation number and last name.",
            "Under US DOT rules, cancelled flights or significant delays (>= 3h domestic / >= 6h international) qualify for an automatic refund to original payment if you decline rebooking.",
        ],
        "required_documents": ["Confirmation number", "Ticket number (016-...)", "Passenger last name"],
    },
    {
        "id": "delta",
        "airline_name": "Delta Air Lines",
        "iata_codes": ["DL", "DAL"],
        "aliases": ["delta", "delta air lines"],
        "refund_portal_url": "https://www.delta.com/refund-form/",
        "manage_booking_url": "https://www.delta.com/my-trips/",
        "support_email": None,
        "support_phone": "+1-800-221-1212",
        "supports_email_claim": False,
        "process_steps": [
            "Open Delta's Refund Request form and enter your 13-digit e-ticket number and confirmation code.",
            "Confirm refund to original form of payment (US DOT automatic refund applies if flight is cancelled/significantly changed and rebooking is declined).",
        ],
        "required_documents": ["Confirmation number", "Ticket number (006-...)", "Last name"],
    },
    {
        "id": "american",
        "airline_name": "American Airlines",
        "iata_codes": ["AA", "AAL"],
        "aliases": ["american", "american airlines"],
        "refund_portal_url": "https://prefunds.aa.com/refunds/",
        "manage_booking_url": "https://www.aa.com/reservation/view/find-your-trip",
        "support_email": None,
        "support_phone": "+1-800-433-7300",
        "supports_email_claim": False,
        "process_steps": [
            "Go to American Airlines Prefunds portal with your ticket number and last name.",
            "Request an involuntary refund to original payment for cancelled or significantly delayed flights.",
        ],
        "required_documents": ["Record locator", "Ticket number (001-...)", "Last name"],
    },
]

_INDIAN_KEYWORDS = {
    "india", "del", "delhi", "bom", "mumbai", "blr", "bengaluru", "bangalore",
    "maa", "chennai", "hyd", "hyderabad", "ccu", "kolkata", "goi", "goa",
    "cok", "kochi", "amd", "ahmedabad", "pnq", "pune", "jai", "jaipur",
}
_EU_UK_KEYWORDS = {
    "lhr", "lgw", "london", "fra", "frankfurt", "muc", "munich", "cdg", "paris",
    "ams", "amsterdam", "mad", "madrid", "bcn", "barcelona", "fco", "rome",
    "zrh", "zurich", "vie", "vienna", "dub", "dublin", "uk", "eu", "germany",
    "france", "netherlands", "italy", "spain",
}
_US_KEYWORDS = {
    "jfk", "ewr", "lga", "new york", "lax", "los angeles", "sfo", "san francisco",
    "ord", "chicago", "iad", "dca", "dfw", "atl", "sea", "bos", "mia", "usa", "united states",
}


def list_airline_directory(airline_query: Optional[str] = None) -> list[dict]:
    if not airline_query:
        return [dict(item) for item in AIRLINE_DIRECTORY]
    matched = match_airline_guide(airline_query)
    return [matched] if matched.get("id") != "generic" else [
        item for item in AIRLINE_DIRECTORY
        if airline_query.strip().lower() in item["airline_name"].lower()
    ]


def match_airline_guide(airline: Optional[str], flight_number: Optional[str] = None) -> dict:
    raw_airline = (airline or "").strip()
    norm = re.sub(r"[^a-z0-9 ]+", " ", raw_airline.lower()).strip()

    # Extract IATA prefix from flight number (e.g., AI-504 -> AI, 6E2134 -> 6E)
    prefix = ""
    if flight_number:
        m = re.match(r"^\s*([A-Za-z0-9]{2,3}?)(?:[-\s]?\d+)", flight_number.strip())
        if m:
            prefix = m.group(1).upper()

    # 1. Exact IATA code or flight-number prefix match.
    for entry in AIRLINE_DIRECTORY:
        if raw_airline.upper() in entry["iata_codes"] or (prefix and prefix in entry["iata_codes"]):
            return dict(entry)

    # 2. Exact airline name or exact alias match.
    if norm:
        for entry in AIRLINE_DIRECTORY:
            if norm == entry["airline_name"].lower() or norm in entry["aliases"]:
                return dict(entry)

        # 3. Word-boundary alias match sorted longest-first so "air india express"
        # beats "air india" and 2-letter codes like "ba" never match substrings like "air baltic".
        candidates: list[tuple[int, dict]] = []
        for entry in AIRLINE_DIRECTORY:
            for alias in [entry["airline_name"].lower(), *entry["aliases"]]:
                if len(alias) < 3:
                    continue
                if re.search(rf"\b{re.escape(alias)}\b", norm):
                    candidates.append((len(alias), entry))
            if len(norm) >= 3 and norm in entry["airline_name"].lower():
                candidates.append((len(norm), entry))
        if candidates:
            candidates.sort(key=lambda pair: pair[0], reverse=True)
            return dict(candidates[0][1])

    display_name = raw_airline or "Your Airline"
    search_q = quote(f"{display_name} flight delay cancellation refund request")
    return {
        "id": "generic",
        "airline_name": display_name,
        "iata_codes": [prefix] if prefix else [],
        "aliases": [],
        "refund_portal_url": f"https://www.google.com/search?q={search_q}",
        "manage_booking_url": f"https://www.google.com/search?q={quote(display_name + ' manage booking')}",
        "support_email": None,
        "support_phone": None,
        "supports_email_claim": False,
        "process_steps": [
            f"Open {display_name}'s official Manage Booking page with your PNR / booking reference and last name.",
            "Verify whether the flight is marked cancelled or delayed >= 2-3 hours and request an involuntary refund to your original payment method.",
            "If booked through an online travel agency (OTA), contact the OTA with the airline disruption confirmation.",
            "Keep screenshots of the delay/cancellation notice and all meal/hotel receipts.",
        ],
        "required_documents": [
            "Booking reference / PNR",
            "E-ticket receipt & payment confirmation",
            "Official airline delay or cancellation notice",
        ],
    }


def _evaluate_eligibility(
    *,
    airline_id: str,
    status: str,
    delay_minutes: int,
    origin: Optional[str],
    destination: Optional[str],
) -> dict:
    norm_status = status.strip().lower()
    is_cancelled = norm_status in {"cancelled", "canceled"}
    is_delayed = norm_status == "delayed" or delay_minutes >= 60

    route_tokens = {
        token.strip().lower()
        for value in (origin or "", destination or "")
        for token in re.split(r"[,/\s()-]+", value)
        if token.strip()
    }
    in_india = bool(route_tokens & _INDIAN_KEYWORDS) or airline_id in {
        "air-india", "indigo", "air-india-express", "akasa-air", "spicejet",
    }
    in_eu_uk = bool(route_tokens & _EU_UK_KEYWORDS) or airline_id in {
        "lufthansa", "british-airways", "air-france", "klm",
    }
    in_us = bool(route_tokens & _US_KEYWORDS) or airline_id in {
        "united", "delta", "american",
    }

    frameworks: list[str] = []
    if in_india:
        frameworks.append("India DGCA CAR")
    if in_eu_uk:
        frameworks.append("EU261 / UK261")
    if in_us:
        frameworks.append("US DOT Automatic Refund Rule")
    if not frameworks:
        frameworks.append("Airline Conditions of Carriage")

    if is_cancelled:
        return {
            "eligible": True,
            "disruption_type": "cancelled",
            "severity": "high",
            "headline": "Full refund or free rebooking eligible (Flight Cancelled)",
            "summary": (
                "Because the flight is cancelled, you are generally entitled to a full refund to your "
                "original payment method (or free rebooking) plus meal/accommodation care or statutory "
                "compensation depending on notice period."
            ),
            "frameworks": frameworks,
        }

    if delay_minutes >= 180 or (is_delayed and delay_minutes == 0):
        detail = (
            f"Delay of {delay_minutes} minutes meets major disruption thresholds."
            if delay_minutes >= 180
            else "Flight is marked delayed; check exact delay duration against airline thresholds."
        )
        return {
            "eligible": True,
            "disruption_type": "delayed",
            "severity": "high" if delay_minutes >= 180 else "medium",
            "headline": (
                f"Refund / compensation likely eligible ({delay_minutes}m delay)"
                if delay_minutes >= 180
                else "Flight delayed — review refund & care thresholds"
            ),
            "summary": (
                f"{detail} Under {', '.join(frameworks)}, delays >= 3 hours (or >= 6h US international) "
                "typically unlock full refund if you choose not to travel, meals/refreshments, and potential compensation."
            ),
            "frameworks": frameworks,
        }

    if delay_minutes >= 60:
        return {
            "eligible": False,
            "disruption_type": "delayed",
            "severity": "medium",
            "headline": f"Minor delay ({delay_minutes}m) — monitor before cancelling",
            "summary": (
                f"A {delay_minutes}-minute delay usually does not qualify for an involuntary full refund yet. "
                "Wait for official airline delay/cancellation notice before cancelling so you do not forfeit fare rules."
            ),
            "frameworks": frameworks,
        }

    return {
        "eligible": False,
        "disruption_type": norm_status or "scheduled",
        "severity": "low",
        "headline": "No major delay or cancellation detected yet",
        "summary": (
            "Your flight currently shows no cancellation or major delay. You can still review the "
            "airline's refund steps or run a live status check below."
        ),
        "frameworks": frameworks,
    }


_FRAMEWORK_CLAUSE_GUIDES: dict[str, dict[str, str]] = {
    "India DGCA CAR": {
        "cancelled": (
            "India DGCA CAR (Section 3, Series M, Part IV, Paras 3.3, 3.7 & 3.8): "
            "right to a full refund to the original payment method (within 7 days for card payments, without cancellation fees) "
            "or alternate flight, free meals/refreshments while waiting, and statutory compensation where applicable."
        ),
        "major_delay": (
            "India DGCA CAR (Section 3, Series M, Part IV, Paras 3.4, 3.7 & 3.8): "
            "right to free meals/refreshments (at 2h+ for short flights / 3h-4h+), hotel accommodation for overnight delays, "
            "and full involuntary refund or alternate flight for qualifying extended delays (6h+ domestic / 24h+ block time)."
        ),
        "minor_delay": (
            "India DGCA CAR (Section 3, Series M, Part IV, Paras 3.4 & 3.8): "
            "right to meals and refreshments (at 2h+ for block time <= 2.5h, or 3h+ for 2.5h-5h) and right to escalate to "
            "full involuntary refund without penalty under Paras 3.4.2 & 3.7 if the delay crosses threshold or becomes a cancellation."
        ),
        "default": (
            "India DGCA CAR (Section 3, Series M, Part IV, Paras 3.3, 3.4, 3.7 & 3.8): "
            "protects passenger right to care, penalty-free involuntary refund, and statutory compensation upon disruption."
        ),
    },
    "EU261 / UK261": {
        "cancelled": (
            "EU261 / UK261 (Regulation (EC) No 261/2004 & UK261, Articles 5, 7, 8, 9, 14 & 15): "
            "right to reimbursement within 7 days or re-routing (Art. 8), meals/hotel care (Art. 9), written rights notice (Art. 14), "
            "and fixed statutory compensation of EUR 250-600 / GBP 220-520 (Art. 7) unless extraordinary circumstances apply."
        ),
        "major_delay": (
            "EU261 / UK261 (Regulation (EC) No 261/2004 & UK261, Articles 6, 7, 8, 9, 14 & 15): "
            "right to care including meals, refreshments, communications, and overnight hotel (Art. 9); fixed statutory compensation "
            "of EUR 250-600 / GBP 220-520 for 3h+ arrival delay (Art. 7); and full reimbursement within 7 days at 5h+ delay (Art. 8(1)(a))."
        ),
        "minor_delay": (
            "EU261 / UK261 (Regulation (EC) No 261/2004 & UK261, Articles 6, 7, 8, 9, 14 & 15): "
            "right to care (meals, refreshments, and two communications under Art. 6 & Art. 9 starting at 2h+ depending on route distance), "
            "written notice of passenger rights (Art. 14), statutory compensation under Art. 7 if arrival delay reaches 3h+, "
            "and full reimbursement under Art. 8 if departure delay reaches 5h+."
        ),
        "default": (
            "EU261 / UK261 (Articles 5-9, 14 & 15): "
            "protects passenger rights to care, reimbursement, and statutory compensation, which cannot be waived by airline terms (Art. 15)."
        ),
    },
    "US DOT Automatic Refund Rule": {
        "cancelled": (
            "US DOT Automatic Refund Rule (14 CFR Part 260, §§ 260.4-260.5 & 49 U.S.C. § 41712): "
            "right to an automatic, prompt refund to the original payment method (7 business days for credit cards; 20 calendar days otherwise) "
            "without forcing travel vouchers."
        ),
        "major_delay": (
            "US DOT Automatic Refund Rule (14 CFR Part 260, §§ 260.4-260.5 & 49 U.S.C. § 41712): "
            "right to an automatic prompt refund to the original payment method for significantly delayed flights "
            "(>= 3h domestic / >= 6h international) when choosing not to travel."
        ),
        "minor_delay": (
            "US DOT Automatic Refund Rule (14 CFR Part 260 & 49 U.S.C. § 41712): "
            "prohibits unfair or deceptive withholding of original-payment refunds or forcing vouchers if the delay reaches "
            "significant thresholds (>= 3h domestic / >= 6h international) or the flight is cancelled."
        ),
        "default": (
            "US DOT Automatic Refund Rule (14 CFR Part 260 & 49 U.S.C. § 41712): "
            "requires prompt original-payment refunds for cancelled or significantly delayed flights."
        ),
    },
    "Airline Conditions of Carriage": {
        "cancelled": (
            "Airline Conditions of Carriage & Montreal Convention (1999) Article 19: "
            "obligates the carrier to provide rebooking or an involuntary refund and remedies for delay/non-performance damages."
        ),
        "major_delay": (
            "Airline Conditions of Carriage & Montreal Convention (1999) Article 19: "
            "establishes carrier liability for delay damages and contractual care/rebooking obligations unless all reasonable measures were taken."
        ),
        "minor_delay": (
            "Airline Conditions of Carriage & Montreal Convention (1999) Article 19: "
            "obligates the carrier to provide schedule care and remedies for delay damages if the disruption worsens."
        ),
        "default": (
            "Airline Conditions of Carriage & Montreal Convention (1999) Article 19: "
            "governs carrier obligations for schedule disruptions, involuntary refunds, and delay liability."
        ),
    },
}

_FRAMEWORK_VIOLATION_CITATIONS: dict[str, str] = {
    "India DGCA CAR": "India DGCA CAR Section 3, Series M, Part IV (Paras 3.3, 3.4, 3.7 & 3.8)",
    "EU261 / UK261": "EU261 / UK261 (Articles 5, 6, 7, 8, 9, 14 & the Art. 15 non-waiver clause)",
    "US DOT Automatic Refund Rule": "14 CFR Part 260 (§§ 260.4-260.5) & 49 U.S.C. § 41712",
    "Airline Conditions of Carriage": "Montreal Convention Article 19 & Airline Conditions of Carriage",
}


def describe_rights_and_clauses(
    *,
    frameworks: list[str],
    status: str,
    delay_minutes: int,
) -> dict:
    norm_status = (status or "").strip().lower()
    if norm_status in {"cancelled", "canceled"}:
        bucket = "cancelled"
    elif delay_minutes >= 180 or (norm_status == "delayed" and delay_minutes == 0):
        bucket = "major_delay"
    elif norm_status == "delayed" or delay_minutes >= 60:
        bucket = "minor_delay"
    else:
        bucket = "default"

    active_frameworks = frameworks or ["Airline Conditions of Carriage"]
    clauses = [
        _FRAMEWORK_CLAUSE_GUIDES.get(fw, _FRAMEWORK_CLAUSE_GUIDES["Airline Conditions of Carriage"])[bucket]
        for fw in active_frameworks
    ]
    citations = [
        _FRAMEWORK_VIOLATION_CITATIONS.get(fw, fw)
        for fw in active_frameworks
    ]
    citations_text = "; ".join(citations)

    if bucket in {"cancelled", "major_delay"}:
        violation_notice = (
            f"Denying necessary involuntary refund, care (meals/refreshments/hotel), or statutory disruption compensation—"
            f"or forcing travel vouchers without explicit passenger consent—violates your statutory rights to reimbursement, "
            f"care, written notice, and compensation under {citations_text}."
        )
    elif bucket == "minor_delay":
        violation_notice = (
            f"Denying required delay care (meals, refreshments, and communications where distance/time thresholds apply), "
            f"withholding written notice of passenger rights, forcing vouchers without consent, or refusing involuntary refund "
            f"and statutory compensation if the delay worsens to qualifying thresholds (>= 3h/5h/6h or cancellation) "
            f"violates {citations_text}."
        )
    else:
        violation_notice = (
            f"If the flight is subsequently delayed or cancelled and necessary care, involuntary refund, or statutory "
            f"compensation is denied (or vouchers are forced without consent), it violates {citations_text}."
        )

    spoken_summary = (
        f"Applicable rights and clauses: {' '.join(clauses)} "
        f"Rights violated if denied: {violation_notice}"
    )
    return {
        "clauses": clauses,
        "violation_notice": violation_notice,
        "spoken_summary": spoken_summary,
    }


def build_claim_kit(
    *,
    guide: dict,
    passenger_name: str,
    passenger_email: str,
    flight_number: str,
    booking_reference: Optional[str],
    origin: Optional[str],
    destination: Optional[str],
    departure_date: Optional[str],
    status: str,
    delay_minutes: int,
    frameworks: list[str],
) -> dict:
    pnr = booking_reference or "NOT_PROVIDED"
    route = f"{origin or 'Origin'} -> {destination or 'Destination'}"
    date_label = departure_date or "Scheduled date"
    disruption_desc = (
        "flight cancellation"
        if status.lower() in {"cancelled", "canceled"}
        else f"flight delay of {delay_minutes} minutes"
        if delay_minutes > 0
        else f"flight disruption ({status})"
    )
    rights_info = describe_rights_and_clauses(
        frameworks=frameworks,
        status=status,
        delay_minutes=delay_minutes,
    )
    clauses_block = "\n".join(f"  * {clause}" for clause in rights_info["clauses"])

    subject = f"Refund / Compensation Request - {guide['airline_name']} {flight_number} (PNR: {pnr})"
    body = (
        f"Dear {guide['airline_name']} Customer Support,\n\n"
        f"I am requesting a full involuntary refund / applicable disruption care and compensation for my booking below:\n\n"
        f"- Passenger Name: {passenger_name}\n"
        f"- Registered Email: {passenger_email}\n"
        f"- Airline & Flight: {guide['airline_name']} {flight_number}\n"
        f"- Booking Reference (PNR): {pnr}\n"
        f"- Route: {route}\n"
        f"- Departure Date: {date_label}\n"
        f"- Disruption: {disruption_desc}\n"
        f"- Applicable Framework: {', '.join(frameworks)}\n"
        f"- Applicable Rights & Clauses:\n{clauses_block}\n"
        f"- Passenger Rights Violated if Necessary Compensation / Refund / Care Is Denied: "
        f"{rights_info['violation_notice']}\n\n"
        f"Please provide all applicable care and process any eligible refund/compensation to my original payment method, "
        f"and share the acknowledgement / reference ID.\n\n"
        f"Thank you,\n{passenger_name}"
    )

    mailto_url = None
    if guide.get("support_email"):
        mailto_url = (
            f"mailto:{guide['support_email']}?subject={quote(subject)}&body={quote(body)}"
        )

    return {
        "subject": subject,
        "body": body,
        "mailto_url": mailto_url,
        "copy_summary": (
            f"Airline: {guide['airline_name']} | Flight: {flight_number} | PNR: {pnr} | "
            f"Route: {route} | Date: {date_label} | Status: {disruption_desc}"
        ),
    }


def find_gmail_refund_updates(
    user_id: int,
    flight_number: Optional[str] = None,
    booking_reference: Optional[str] = None,
) -> list[dict]:
    """Scan read-only Gmail messages for refund/credit/cancellation confirmations."""
    if not google_client.is_configured() or not auth_service.has_gmail_credentials(user_id):
        return []
    try:
        messages = google_client.list_gmail_messages(user_id)
    except Exception:
        return []

    refund_re = re.compile(
        r"\b(refund(?:ed|s)?|credit\s*note|reimburse(?:ment|d)?|compensation|voucher|cancelled|canceled)\b",
        re.IGNORECASE,
    )
    fn_clean = re.sub(r"[^a-z0-9]", "", (flight_number or "").lower())
    pnr_clean = re.sub(r"[^a-z0-9]", "", (booking_reference or "").lower())

    matches: list[dict] = []
    for msg in messages:
        subject = str(msg.get("subject") or "")
        body = str(msg.get("body") or "")
        combined = f"{subject}\n{body}"
        if not refund_re.search(combined):
            continue
        combined_clean = re.sub(r"[^a-z0-9]", "", combined.lower())
        if fn_clean and fn_clean not in combined_clean and (not pnr_clean or pnr_clean not in combined_clean):
            continue
        snippet = " ".join(body.split())[:220]
        matches.append(
            {
                "email_id": msg.get("id"),
                "subject": subject or "Airline refund update",
                "snippet": snippet,
            }
        )
        if len(matches) >= 5:
            break
    return matches


def assess_flight_refund(
    *,
    user: dict,
    airline: str,
    flight_number: str,
    departure_date: Optional[str] = None,
    origin: Optional[str] = None,
    destination: Optional[str] = None,
    booking_reference: Optional[str] = None,
    current_status: str = "scheduled",
    delay_minutes: int = 0,
    include_gmail_matches: bool = True,
) -> dict:
    guide = match_airline_guide(airline, flight_number)
    eligibility = _evaluate_eligibility(
        airline_id=guide["id"],
        status=current_status,
        delay_minutes=delay_minutes,
        origin=origin,
        destination=destination,
    )
    claim_kit = build_claim_kit(
        guide=guide,
        passenger_name=user.get("full_name") or "Passenger",
        passenger_email=user.get("email") or "",
        flight_number=flight_number,
        booking_reference=booking_reference,
        origin=origin,
        destination=destination,
        departure_date=departure_date,
        status=current_status,
        delay_minutes=delay_minutes,
        frameworks=eligibility["frameworks"],
    )
    gmail_updates = (
        find_gmail_refund_updates(user["id"], flight_number, booking_reference)
        if include_gmail_matches
        else []
    )

    return {
        "flight": {
            "airline": guide["airline_name"],
            "flight_number": flight_number,
            "booking_reference": booking_reference,
            "origin": origin,
            "destination": destination,
            "departure_date": departure_date,
            "status": current_status,
            "delay_minutes": delay_minutes,
        },
        "guide": guide,
        "eligibility": eligibility,
        "claim_kit": claim_kit,
        "gmail_refund_updates": gmail_updates,
    }
