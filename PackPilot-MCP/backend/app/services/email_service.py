
import re
from datetime import datetime
from typing import Optional


_MONTH = r"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"
_WEEKDAY = r"(?:mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)"
_DATE = (
    rf"(?:(?:{_WEEKDAY})\.?,?\s*)?"
    rf"(?:\d{{4}}[-/.]\d{{1,2}}[-/.]\d{{1,2}}"
    rf"|\d{{1,2}}[./-]\d{{1,2}}(?:[./-]\d{{2,4}})?"
    rf"|{_MONTH}\.?\s+\d{{1,2}}(?:st|nd|rd|th)?(?:,?\s+\d{{4}})?"
    rf"|\d{{1,2}}(?:st|nd|rd|th)?\s+{_MONTH}\.?(?:,?\s+\d{{4}})?)"
)
_DATE_RE = re.compile(rf"(?<!\w)({_DATE})(?!\d)", re.IGNORECASE)
_TIME_RE = re.compile(
    r"(?<!\d)(?P<hour>(?:[01]?\d|2[0-3]))"
    r"(?:[:.](?P<minute>[0-5]\d))?"
    r"\s*(?P<meridiem>a\.?m\.?|p\.?m\.?)?(?!\d)",
    re.IGNORECASE,
)
_UPDATED_PREFIX = re.compile(r"\b(?:updated|new|rescheduled|revised)\s+$", re.IGNORECASE)


def normalize_destination(value: Optional[str]) -> Optional[str]:
    if not value:
        return value
    cleaned = str(value).strip().strip(" .,:;")
    compact = re.sub(r"\s+", " ", cleaned).strip().casefold()
    if compact in {"goa", "goa india", "goa, india", "dabolim", "dabolim airport", "goi"}:
        return "Goa, India"
    if compact in {"genoa", "genoa italy", "genoa, italy", "gen", "genova"}:
        return "Genoa, Italy"
    return cleaned


def _label_matches(
    text: str,
    labels: tuple[str, ...],
    exclude_updated: bool = False,
    require_separator: bool = False,
):
    alternatives = "|".join(re.escape(label) for label in sorted(labels, key=len, reverse=True))
    separator = (
        r"\s*(?:is|was|on|at|:|=|-)\s*"
        if require_separator
        else r"\s*(?:(?:is|was|on|at|:|=|-)\s*)?"
    )
    pattern = re.compile(
        rf"(?<!\w)(?:{alternatives})(?!\w){separator}",
        re.IGNORECASE,
    )
    for match in pattern.finditer(text):
        prefix = text[max(0, match.start() - 24):match.start()]
        if exclude_updated and _UPDATED_PREFIX.search(prefix):
            continue
        yield match


def _label_value(text: str, labels: tuple[str, ...]) -> Optional[str]:
    match = next(_label_matches(text, labels, require_separator=True), None)
    if not match:
        return None
    value = text[match.end():]
    boundary = re.search(r"[\n;|]", value)
    if boundary:
        value = value[:boundary.start()]
    field_boundary = re.search(
        r",\s*(?=(?:airline|carrier|flight|booking|pnr|origin|departure|"
        r"destination|arrival|hotel|property|check-in|check-out|train|bus|"
        r"event|venue|ticket|operator)\b)",
        value,
        re.IGNORECASE,
    )
    if field_boundary:
        value = value[:field_boundary.start()]
    return value.strip().rstrip(".,")


def _normalize_date(value: str) -> tuple[Optional[str], Optional[str]]:
    raw = value.strip().rstrip(".,")
    date_match = _DATE_RE.search(raw)
    if date_match:
        raw = date_match.group(1)
    raw = re.sub(rf"^(?:{_WEEKDAY})\.?,?\s*", "", raw, flags=re.IGNORECASE)
    raw = re.sub(r"(\d)(st|nd|rd|th)\b", r"\1", raw, flags=re.IGNORECASE)

    named_formats = (
        "%B %d, %Y", "%b %d, %Y", "%B %d %Y", "%b %d %Y",
        "%d %B %Y", "%d %b %Y",
    )
    for date_format in named_formats:
        try:
            return datetime.strptime(raw, date_format).date().isoformat(), None
        except ValueError:
            pass

    year_first = re.fullmatch(r"(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})", raw)
    if year_first:
        try:
            normalized = raw.replace("/", "-").replace(".", "-")
            return datetime.strptime(normalized, "%Y-%m-%d").date().isoformat(), None
        except ValueError:
            return None, f"Invalid calendar date: {value.strip()}."

    numeric = re.fullmatch(
        r"(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?",
        raw,
    )
    if numeric:
        first, second, year = numeric.groups()
        if year is None:
            if int(first) <= 12 and int(second) <= 12:
                return None, f"Numeric date order and year are ambiguous: {value.strip()}."
            return None, f"Date has no year: {value.strip()}."
        if len(year) != 4:
            return None, f"Two-digit year is ambiguous: {value.strip()}."
        first, second, year = int(first), int(second), int(year)
        if first <= 12 and second <= 12:
            return None, f"Numeric date order is ambiguous: {value.strip()}."
        month, day = (first, second) if first <= 12 else (second, first)
        try:
            return datetime(year, month, day).date().isoformat(), None
        except ValueError:
            return None, f"Invalid calendar date: {value.strip()}."

    if re.fullmatch(rf"{_MONTH}\.?\s+\d{{1,2}}|\d{{1,2}}\s+{_MONTH}\.?", raw, re.IGNORECASE):
        return None, f"Date has no year: {value.strip()}."
    return None, f"Date format could not be safely interpreted: {value.strip()}."


def _strip_dates_from_time_value(value: str) -> str:
    def replace(match: re.Match) -> str:
        raw_date = match.group(1)
        has_month_name = re.search(_MONTH, raw_date, re.IGNORECASE) is not None
        has_numeric_year = (
            len(re.findall(r"[./-]", raw_date)) >= 2
            and re.search(r"[./-]\d{2,4}$", raw_date) is not None
        )
        has_year = has_numeric_year or re.search(r"\b\d{4}\b", raw_date) is not None
        return " " if has_month_name or has_year else raw_date

    return _DATE_RE.sub(replace, value)


def _date_field(
    text: str,
    labels: tuple[str, ...],
    field: str,
    uncertainties: dict,
    exclude_updated: bool = False,
) -> dict:
    for match in _label_matches(text, labels, exclude_updated=exclude_updated):
        value = text[match.end():]
        boundary = re.search(r"[\n;|]", value)
        if boundary:
            value = value[:boundary.start()]
        date_match = _DATE_RE.search(value)
        if not date_match:
            continue
        raw_date = date_match.group(1)
        normalized, reason = _normalize_date(raw_date)
        if normalized:
            return {field: normalized}
        uncertainties[field] = {"value": raw_date, "reason": reason}
    return {}


def _time_field(
    text: str,
    labels: tuple[str, ...],
    field: str,
    uncertainties: dict,
    exclude_updated: bool = False,
) -> dict:
    for match in _label_matches(text, labels, exclude_updated=exclude_updated):
        value = text[match.end():]
        boundary = re.search(r"[\n;|]", value)
        if boundary:
            value = value[:boundary.start()]
        value = _strip_dates_from_time_value(value)
        time_match = _TIME_RE.search(value)
        if not time_match:
            continue
        hour = int(time_match.group("hour"))
        minute = time_match.group("minute")
        meridiem = time_match.group("meridiem")
        if meridiem:
            if hour == 0 or hour > 12:
                uncertainties[field] = {
                    "value": time_match.group(0).strip(),
                    "reason": "The AM/PM time is invalid because its hour is outside the 1-12 range.",
                }
                continue
            result = f"{hour}:{minute or '00'} {meridiem.upper().replace('.', '')}"
            return {field: result}
        if hour == 0 or hour > 12:
            return {field: f"{hour:02d}:{minute or '00'}"}
        raw_time = time_match.group(0).strip()
        uncertainties[field] = {
            "value": raw_time,
            "reason": "Time has no AM/PM indicator and could represent more than one time.",
        }
    return {}


def _normalized_source_date(value: object, field: str, uncertainties: dict) -> Optional[str]:
    if value in (None, ""):
        return None
    normalized, reason = _normalize_date(str(value))
    if normalized:
        return normalized
    uncertainties[field] = {"value": str(value), "reason": reason}
    return None


def _normalized_source_time(value: object, field: str, uncertainties: dict) -> Optional[str]:
    if value in (None, ""):
        return None
    match = _TIME_RE.search(str(value))
    if not match:
        uncertainties[field] = {
            "value": str(value),
            "reason": "Time format could not be safely interpreted.",
        }
        return None
    hour = int(match.group("hour"))
    minute = match.group("minute")
    meridiem = match.group("meridiem")
    if meridiem:
        if hour == 0 or hour > 12:
            uncertainties[field] = {
                "value": match.group(0).strip(),
                "reason": "The AM/PM time is invalid because its hour is outside the 1-12 range.",
            }
            return None
        return f"{hour}:{minute or '00'} {meridiem.upper().replace('.', '')}"
    if hour == 0 or hour > 12:
        return f"{hour:02d}:{minute or '00'}"
    uncertainties[field] = {
        "value": match.group(0).strip(),
        "reason": "Time has no AM/PM indicator and could represent more than one time.",
    }
    return None


def _parse_delay(text: str) -> Optional[int]:
    match = re.search(
        r"\b(?:delayed(?:\s+(?:by|departure|arrival))?|late(?:\s+by)?|"
        r"delay(?:\s+(?:duration|of))?)\s*[:=]?\s*"
        r"(\d+(?:\.\d+)?)\s*(hours?|hrs?|minutes?|mins?)\b",
        text,
        re.IGNORECASE,
    )
    if not match:
        return None
    amount = float(match.group(1))
    unit = match.group(2).lower()
    return round(amount * 60) if unit.startswith(("hour", "hr")) else round(amount)


def _booking_reference(text: str) -> Optional[str]:
    labels = (
        "booking reference", "booking ref", "booking confirmation",
        "confirmation code", "confirmation number", "record locator",
        "reservation number", "reservation code", "ticket number",
        "ticket no", "pnr",
    )
    alternatives = "|".join(re.escape(label) for label in sorted(labels, key=len, reverse=True))
    match = re.search(
        rf"(?<!\w)(?:{alternatives})(?!\w)\s*(?:(?:is|:|=|#|-)\s*)?"
        r"([A-Z0-9][A-Z0-9-]{2,19})\b",
        text,
        re.IGNORECASE,
    )
    if not match:
        return None
    raw_value = match.group(1)
    if not any(character.isdigit() for character in raw_value) and not raw_value.isupper():
        return None
    value = raw_value.upper()
    return None if value in {"THE", "AND", "CAN", "WILL", "NOT", "BOOKING"} else value


def _set_place(
    raw_value: str,
    city_field: str,
    airport_field: str,
    fields: dict,
    uncertainties: dict,
) -> None:
    value = raw_value.strip().strip(" .,:;")
    if not value:
        return
    code = None
    city = value
    code_suffix = re.search(r"\(([A-Z0-9]{3,4})\)\s*$", value, re.IGNORECASE)
    code_prefix = re.match(r"^([A-Z0-9]{3,4})\s*\(([^)]+)\)$", value)
    code_tail = re.match(r"^(.+?)\s+([A-Z0-9]{3,4})$", value)
    if code_suffix:
        code = code_suffix.group(1).upper()
        city = value[:code_suffix.start()].strip()
    elif code_prefix:
        code = code_prefix.group(1).upper()
        city = code_prefix.group(2).strip()
    elif code_tail:
        code = code_tail.group(2).upper()
        city = code_tail.group(1).strip()
    elif re.fullmatch(r"[A-Z0-9]{3,4}", value, re.IGNORECASE):
        code = value.upper()
        city = ""

    airport_cities = {
        "GOI": "Goa, India",
        "GEN": "Genoa, Italy",
    }
    if code and code in airport_cities:
        city = airport_cities[code]

    if code and not fields.get(airport_field):
        fields[airport_field] = code
    if city and not re.search(r"\b(?:airport|terminal)\b", city, re.IGNORECASE):
        if not fields.get(city_field):
            fields[city_field] = city
    elif code and not fields.get(city_field):
        uncertainties.setdefault(
            city_field,
            {
                "value": value,
                "reason": "Airport was identified, but its departure or destination city was not explicit.",
            },
        )


def _route_places(text: str) -> Optional[tuple[str, str]]:
    place = r"[A-Z0-9][A-Za-z0-9 .'’()/-]{0,70}?"
    match = re.search(
        rf"\bfrom\s*[:=]?\s*({place})\s+(?:to|->|→)\s+({place})"
        r"(?=\s+(?:is|was|on|at|scheduled|delayed|depart|arriv|boarding|flight|service)\b|[,;|\n.!?]|$)",
        text,
        re.IGNORECASE,
    )
    if not match:
        route_value = _label_value(text, ("route",))
        if route_value:
            route = re.match(r"(.+?)\s*(?:->|→|\s+to\s+)\s*(.+)", route_value, re.IGNORECASE)
            if route:
                return route.group(1).strip(), route.group(2).strip()
            airport_pair = re.fullmatch(r"\s*([A-Z]{3,4})\s*[-–—]\s*([A-Z]{3,4})\s*", route_value)
            if airport_pair:
                return airport_pair.group(1), airport_pair.group(2)
        return None
    return match.group(1).strip(), match.group(2).strip()


def _parse_flight(text: str, uncertainties: dict) -> dict:
    result: dict[str, object] = {}
    airline = _label_value(
        text,
        ("carrier", "operating carrier"),
    )
    if airline:
        result["airline"] = airline
    else:
        airline_match = re.search(
            r"\bairline\s*(?:is|:|=)\s*"
            r"([A-Z][A-Za-z0-9&.' -]{1,48}?)"
            r"(?=\s+(?:flight|from|to|depart|arriv|on)\b|[,;|\n.!?]|$)",
            text,
            re.IGNORECASE,
        )
        if not airline_match:
            airline_match = re.search(
                r"\b(?:operated by|flying with|fly with|booked with|"
                r"ticketed by|flight on)\s+"
                r"([A-Z][A-Za-z0-9&.' -]{1,48}?)"
                r"(?=\s+(?:flight|from|to|depart|arriv|on)\b|[,;|\n.!?]|$)",
                text,
                re.IGNORECASE,
            )
        if not airline_match:
            airline_match = re.search(
                r"\b(?:your|booked)\s+([A-Z][A-Za-z0-9&.' -]{1,48}?)\s+flight\b",
                text,
                re.IGNORECASE,
            )
        if airline_match:
            result["airline"] = airline_match.group(1).strip()

    booking = _booking_reference(text)
    if booking:
        result["booking_reference"] = booking

    flight_number = re.search(
        r"\bflight\s*(?:(?:number|no\.?|#)\s*)?[:#=-]?\s*"
        r"([A-Z]{1,3}[- ]?\d{1,5}[A-Z]?)\b",
        text,
        re.IGNORECASE,
    )
    if not flight_number:
        flight_number = re.search(
            r"\bflight\s*(?:(?:number|no\.?|#)\s*)?[:#=-]?\s*"
            r"((?:\d[A-Z]|[A-Z]{1,3})[- ]?\d{1,5}[A-Z]?)\b",
            text,
            re.IGNORECASE,
        )
    if not flight_number:
        flight_number = re.search(
            r"\bflight\s*(?:number|no\.?|#)\s*[:#=-]?\s*(\d{1,5}[A-Z]?)\b",
            text,
            re.IGNORECASE,
        )
    if flight_number:
        result["flight_number"] = flight_number.group(1).replace(" ", "").upper()

    for field, labels in {
        "origin": ("origin city", "departure city", "origin", "departure location"),
        "destination": ("destination city", "arrival city", "destination", "arrival location"),
    }.items():
        value = _label_value(text, labels)
        if value:
            _set_place(
                value,
                field,
                "origin_airport" if field == "origin" else "destination_airport",
                result,
                uncertainties,
            )

    multiline_from = re.search(r"(?im)^\s*from\s*:\s*(.+?)\s*$", text)
    if multiline_from and not re.search(r"\bto\b", multiline_from.group(1), re.IGNORECASE):
        _set_place(multiline_from.group(1), "origin", "origin_airport", result, uncertainties)
    multiline_to = re.search(r"(?im)^\s*to\s*:\s*(.+?)\s*$", text)
    if multiline_to:
        _set_place(multiline_to.group(1), "destination", "destination_airport", result, uncertainties)

    for field, labels in {
        "origin_airport": ("origin airport", "departure airport", "from airport"),
        "destination_airport": ("destination airport", "arrival airport", "to airport"),
    }.items():
        value = _label_value(text, labels)
        if value:
            _set_place(
                value,
                "origin" if field == "origin_airport" else "destination",
                field,
                result,
                uncertainties,
            )

    route = _route_places(text)
    if route:
        _set_place(route[0], "origin", "origin_airport", result, uncertainties)
        _set_place(route[1], "destination", "destination_airport", result, uncertainties)

    for field, labels in {
        "departure_date": (
            "original departure", "scheduled departure", "departure date",
            "depart date", "departure", "depart", "departing", "departs",
            "scheduled for",
        ),
        "arrival_date": (
            "original arrival", "scheduled arrival", "arrival date",
            "arrive date", "arrival", "arrive", "arriving", "arrives",
        ),
        "updated_departure_date": ("updated departure", "new departure", "rescheduled departure", "revised departure"),
        "updated_arrival_date": ("updated arrival", "new arrival", "rescheduled arrival", "revised arrival"),
    }.items():
        result.update(
            _date_field(
                text,
                labels,
                field,
                uncertainties,
                exclude_updated=field.startswith("departure_") or field.startswith("arrival_"),
            )
        )

    for field, labels in {
        "departure_time": (
            "original departure", "scheduled departure", "scheduled for", "departure time",
            "departure", "depart at", "departing", "departs", "leaves", "now departs",
        ),
        "arrival_time": (
            "original arrival", "scheduled arrival", "arrival time",
            "arrival", "arrive at", "arriving", "arrives",
        ),
        "updated_departure_time": (
            "updated departure", "new departure", "rescheduled departure",
            "revised departure", "now departing", "now departs", "now leaves",
        ),
        "updated_arrival_time": (
            "updated arrival", "new arrival", "rescheduled arrival",
            "revised arrival", "now arriving",
        ),
    }.items():
        result.update(
            _time_field(
                text,
                labels,
                field,
                uncertainties,
                exclude_updated=field in ("departure_time", "arrival_time"),
            )
        )

    delay = _parse_delay(text)
    if delay is not None:
        result["delay_minutes"] = delay
    flight_status = _label_value(text, ("flight status",))
    if flight_status:
        result["flight_status"] = flight_status
    return result


def _parse_hotel(text: str, uncertainties: dict) -> dict:
    result: dict[str, object] = {}
    patterns = {
        "hotel_name": ("hotel name", "property name", "hotel", "property"),
        "hotel_location": ("hotel location", "property location", "location", "hotel address"),
        "reservation_status": ("reservation status", "booking status"),
    }
    for field, labels in patterns.items():
        value = _label_value(text, labels)
        if value:
            result[field] = value
    if not result.get("hotel_name"):
        hotel_match = re.search(
            r"\b(?:stay|reservation|booking)\s+at\s+(.+?)"
            r"(?=\s+(?:in|from|for|between|on)\b|[,;|\n.!?]|$)",
            text,
            re.IGNORECASE,
        )
        if hotel_match:
            result["hotel_name"] = hotel_match.group(1).strip()
    booking = _booking_reference(text)
    if booking:
        result["booking_reference"] = booking

    for field, labels in {
        "check_in": ("check-in date", "check in date", "check-in", "check in"),
        "check_out": ("check-out date", "check out date", "check-out", "check out"),
    }.items():
        result.update(_date_field(text, labels, field, uncertainties))
    for field, labels in {
        "check_in_time": ("check-in time", "check in time", "check-in", "check in"),
        "check_out_time": ("check-out time", "check out time", "check-out", "check out"),
    }.items():
        result.update(_time_field(text, labels, field, uncertainties))
    return result


def _parse_transport(text: str, category: str, uncertainties: dict) -> dict:
    result: dict[str, object] = {}
    for field, labels in {
        "operator": (
            "operator", "carrier", "railway", "rail operator",
            "bus operator", "coach operator", "rail company",
            "train company", "bus company", "coach company",
        ),
        "ticket_number": ("ticket number", "ticket no", "ticket"),
        "departure_location": ("departure location", "departure city", "origin"),
        "destination": ("destination", "arrival location"),
    }.items():
        value = _label_value(text, labels)
        if value:
            result[field] = value
    result["booking_reference"] = _booking_reference(text)
    service_labels = (
        ("train number", "train no", "service number")
        if category == "train"
        else ("bus number", "bus no", "coach number", "service number")
    )
    service_number = _label_value(text, service_labels)
    if service_number:
        result["train_number" if category == "train" else "bus_number"] = service_number

    route = _route_places(text)
    if route:
        result.setdefault("departure_location", route[0])
        result.setdefault("destination", route[1])

    for field, labels in {
        "departure_date": (
            "travel date", "departure date", "departure", "depart date",
            "depart", "departing", "departs",
        ),
        "arrival_date": ("arrival date", "arrival", "arrive date", "arrive"),
    }.items():
        result.update(_date_field(text, labels, field, uncertainties))
    for field, labels in {
        "departure_time": ("departure time", "departure", "depart at", "departing", "departs"),
        "arrival_time": ("arrival time", "arrival", "arrive at", "arriving", "arrives"),
    }.items():
        result.update(_time_field(text, labels, field, uncertainties))
    return result


def _parse_event(text: str, uncertainties: dict) -> dict:
    result: dict[str, object] = {}
    for field, labels in {
        "event_name": ("event name", "event"),
        "venue": ("venue", "location"),
    }.items():
        value = _label_value(text, labels)
        if value:
            result[field] = value
    booking = _booking_reference(text)
    if booking:
        result["booking_reference"] = booking
    ticket_number = _label_value(text, ("ticket number", "ticket no", "ticket"))
    if ticket_number:
        result["ticket_number"] = ticket_number
    result.update(_date_field(text, ("event date", "date"), "event_date", uncertainties))
    for field, labels in {
        "start_time": ("start time", "starts at", "event starts"),
        "end_time": ("end time", "ends at", "event ends"),
    }.items():
        result.update(_time_field(text, labels, field, uncertainties))
    return result


def _parse_airport_transfer(text: str, uncertainties: dict) -> dict:
    result: dict[str, object] = {}
    for field, labels in {
        "operator": ("operator", "provider", "company"),
        "pickup_location": ("pickup location", "pickup"),
        "destination": ("destination", "drop-off location", "dropoff"),
    }.items():
        value = _label_value(text, labels)
        if value:
            result[field] = value
    booking = _booking_reference(text)
    if booking:
        result["booking_reference"] = booking
    result.update(_date_field(text, ("pickup date", "travel date", "date"), "pickup_date", uncertainties))
    result.update(_time_field(text, ("pickup time", "pickup at"), "pickup_time", uncertainties))
    return result


def extract_travel_context(email: dict) -> dict:
    category = str(email.get("category") or email.get("type") or "other").lower()
    body = str(email.get("body") or "")
    text = "\n".join(filter(None, (str(email.get("subject") or ""), body)))
    uncertainties: dict[str, dict] = {}
    details = {
        "email_id": email.get("id", email.get("email_id")),
        "source_email_id": email.get("id", email.get("email_id")),
        "subject": email.get("subject", ""),
        "sender": email.get("sender", ""),
        "recipient": email.get("recipient"),
        "received_at": email.get("received_at"),
        "booking_reference": email.get("booking_reference"),
        "source": email.get("source", "demo_inbox"),
        "type": category,
        "booking_status": email.get("booking_status"),
    }
    if email.get("trip_id"):
        details["trip_id"] = email["trip_id"]
    for field in (
        "airline", "flight_number", "origin", "origin_airport", "destination",
        "destination_airport", "departure_date", "departure_time", "arrival_date",
        "arrival_time", "delay_minutes", "updated_departure_date",
        "updated_departure_time", "updated_arrival_date", "updated_arrival_time",
        "hotel_name", "hotel_location", "check_in", "check_out",
        "check_in_time", "check_out_time", "operator", "train_number", "bus_number",
        "ticket_number", "departure_location", "event_name", "venue", "event_date",
        "start_time", "end_time", "pickup_location", "pickup_date", "pickup_time",
        "flight_status", "reservation_status",
    ):
        value = email.get(field)
        if value is not None and value != "":
            details[field] = value

    date_fields = (
        "departure_date", "arrival_date", "updated_departure_date",
        "updated_arrival_date", "check_in", "check_out", "event_date", "pickup_date",
    )
    for field in date_fields:
        if field in details:
            normalized = _normalized_source_date(details[field], field, uncertainties)
            if normalized:
                details[field] = normalized
            else:
                details.pop(field)
    time_fields = (
        "departure_time", "arrival_time", "updated_departure_time",
        "updated_arrival_time", "check_in_time", "check_out_time",
        "start_time", "end_time", "pickup_time",
    )
    for field in time_fields:
        if field in details:
            normalized = _normalized_source_time(details[field], field, uncertainties)
            if normalized:
                details[field] = normalized
            else:
                details.pop(field)

    parsers = {
        "flight": lambda source, uncertain: _parse_flight(source, uncertain),
        "hotel": lambda source, uncertain: _parse_hotel(source, uncertain),
        "train": lambda source, uncertain: _parse_transport(source, "train", uncertain),
        "bus": lambda source, uncertain: _parse_transport(source, "bus", uncertain),
        "event": lambda source, uncertain: _parse_event(source, uncertain),
        "airport_transfer": lambda source, uncertain: _parse_airport_transfer(source, uncertain),
    }
    category_candidates = []
    if category == "other":
        cues = {
            "flight": r"\b(?:flight|airline|boarding pass|departure airport)\b",
            "hotel": r"\b(?:hotel|check-in|check-out|lodging)\b",
            "train": r"\b(?:train|railway|rail service)\b",
            "bus": r"\b(?:bus|coach service)\b",
            "event": r"\b(?:event|concert|venue|admission)\b",
        }
        category_candidates = [
            candidate
            for candidate, pattern in cues.items()
            if re.search(pattern, text, re.IGNORECASE)
        ]
        if len(category_candidates) == 1:
            category = category_candidates[0]
            details["type"] = category
        elif len(category_candidates) > 1:
            uncertainties["type"] = {
                "value": category_candidates,
                "reason": "The email contains indicators for multiple travel categories.",
            }

    parser_categories = (
        category_candidates if len(category_candidates) > 1 else [category]
    )
    for parser_category in parser_categories:
        parser = parsers.get(parser_category)
        if not parser:
            continue
        parsed_fields = parser(text, uncertainties)
        for field, value in parsed_fields.items():
            if details.get(field) in (None, ""):
                details[field] = value
            elif details[field] != value:
                uncertainties.setdefault(
                    field,
                    {
                        "value": value,
                        "reason": "The email contains conflicting values; the explicitly supplied value was retained.",
                    },
                )

    details["extraction_method"] = "deterministic"
    details["extraction_version"] = 2
    if uncertainties:
        details["uncertain_fields"] = uncertainties
    if details.get("destination"):
        details["destination"] = normalize_destination(details["destination"])
    if details.get("hotel_location"):
        details["hotel_location"] = normalize_destination(details["hotel_location"])
    return details


def create_email_draft(
    recipient: str,
    subject: str,
    body: str,
) -> dict:
    return {
        "recipient": recipient,
        "subject": subject,
        "body": body,
        "status": "draft",
        "requires_approval": True,
    }


def create_reschedule_draft(
    recipient: str,
    event_name: str,
    original_start: str,
    original_end: str,
    proposed_start: Optional[str],
    proposed_end: Optional[str],
    reason: str,
) -> dict:
    subject = f"Request to Reschedule {event_name}"
    alternative = (
        f"Would it be possible to reschedule to {proposed_start}–{proposed_end}? "
        "This suggested time is subject to your availability."
        if proposed_start and proposed_end
        else "Would you please suggest a suitable alternative time based on your availability?"
    )
    body = (
        "Hello,\n\n"
        f"Due to {reason}, I may not be able to attend {event_name} "
        f"at the originally scheduled time of {original_start}–{original_end}.\n\n"
        f"{alternative}\n\n"
        "I apologize for the inconvenience and appreciate your understanding.\n\n"
        "Thank you."
    )
    return create_email_draft(recipient, subject, body)
