
import requests

GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search"
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"


def _destination_candidates(destination: str) -> list[str]:
    normalized = " ".join(destination.split()).replace(" ,", ",").strip(" ,")
    if not normalized:
        return []
    candidates = [normalized]
    for part in (segment.strip() for segment in normalized.split(",")):
        if part and part not in candidates:
            candidates.append(part)
    return candidates


def get_coordinates(destination: str):
    results = []
    for query in _destination_candidates(destination):
        response = requests.get(
            GEOCODING_URL,
            params={
                "name": query,
                "count": 1,
                "language": "en",
                "format": "json"
            },
            timeout=15
        )
        response.raise_for_status()
        results = response.json().get("results", [])
        if results:
            break

    if not results:
        raise ValueError("Destination not found")

    place = results[0]

    return {
        "name": place["name"],
        "country": place.get("country"),
        "latitude": place["latitude"],
        "longitude": place["longitude"],
        "timezone": place.get("timezone", "auto")
    }


def get_forecast(latitude: float, longitude: float):
    response = requests.get(
        FORECAST_URL,
        params={
            "latitude": latitude,
            "longitude": longitude,
            "daily": (
                "weather_code,"
                "temperature_2m_max,"
                "temperature_2m_min,"
                "precipitation_probability_max,"
                "precipitation_sum,"
                "wind_speed_10m_max"
            ),
            "forecast_days": 16,
            "timezone": "auto"
        },
        timeout=20
    )

    response.raise_for_status()
    return response.json()
