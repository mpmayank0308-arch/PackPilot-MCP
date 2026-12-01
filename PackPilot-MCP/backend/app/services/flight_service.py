
import json
import os
from datetime import datetime
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


AVIATIONSTACK_URL = "https://api.aviationstack.com/v1/flights"
DEFAULT_TIMEOUT_SECONDS = 10


class FlightServiceError(RuntimeError):
    """A user-safe error raised when the flight provider cannot be used."""


class FlightInputError(ValueError):
    """Raised when airline code or flight number input is invalid."""


def _flight_iata(airline: str, flight_number: str) -> str:
    airline_code = "".join(character for character in airline.upper() if character.isalnum())
    number = "".join(character for character in flight_number.upper() if character.isalnum())
    if not airline_code or not number:
        raise FlightInputError("Airline code and flight number are required.")
    return f"{airline_code}{number}"


def _provider_request(flight_iata: str) -> dict:
    api_key = os.getenv("FLIGHT_API_KEY", "").strip()
    if not api_key:
        raise FlightServiceError(
            "Live flight status is not configured. Add FLIGHT_API_KEY to backend/.env."
        )

    query = urlencode({"access_key": api_key, "flight_iata": flight_iata})
    request = Request(
        f"{AVIATIONSTACK_URL}?{query}",
        headers={"Accept": "application/json", "User-Agent": "PackPilot/1.0"},
    )
    try:
        with urlopen(request, timeout=DEFAULT_TIMEOUT_SECONDS) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except HTTPError as error:
        raise FlightServiceError(
            f"Flight provider returned HTTP {error.code}."
        ) from error
    except (URLError, TimeoutError, json.JSONDecodeError) as error:
        raise FlightServiceError("Flight provider could not be reached.") from error

    if payload.get("error"):
        provider_error = payload["error"]
        message = provider_error.get("message", "Flight provider request failed.")
        raise FlightServiceError(message)
    flights = payload.get("data") or []
    if not flights:
        raise FlightServiceError(f"No live flight was found for {flight_iata}.")
    return flights[0]


def check_flight_status(
    airline: str,
    flight_number: str,
    departure_time: datetime,
    current_status: str = "scheduled",
):
    flight_iata = _flight_iata(airline, flight_number)
    flight = _provider_request(flight_iata)
    status = flight.get("flight_status") or current_status.lower()
    departure = flight.get("departure") or {}
    arrival = flight.get("arrival") or {}
    scheduled_departure = departure.get("scheduled") or departure_time.isoformat()
    actual_departure = departure.get("actual") or departure.get("estimated")
    delay_minutes = departure.get("delay") or 0

    return {
        "airline": (flight.get("airline") or {}).get("name") or airline,
        "flight_number": (flight.get("flight") or {}).get("iata") or flight_iata,
        "scheduled_departure": scheduled_departure,
        "estimated_departure": actual_departure,
        "status": status,
        "delay_minutes": delay_minutes,
        "origin": departure.get("iata"),
        "destination": arrival.get("iata"),
        "scheduled_arrival": arrival.get("scheduled"),
        "estimated_arrival": arrival.get("estimated") or arrival.get("actual"),
        "message": f"Flight status retrieved from Aviationstack: {status}.",
    }
