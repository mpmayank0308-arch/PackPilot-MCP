"""Destination forecasts from Open-Meteo's public API."""
from datetime import date

import requests

from app.integrations.open_meteo_client import get_coordinates, get_forecast


class WeatherProviderError(RuntimeError):
    pass


WEATHER_CODES = {
    0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
    45: "Fog", 48: "Fog", 51: "Light drizzle", 53: "Drizzle", 55: "Dense drizzle",
    61: "Light rain", 63: "Rain", 65: "Heavy rain", 71: "Light snow",
    73: "Snow", 75: "Heavy snow", 80: "Rain showers", 81: "Rain showers",
    82: "Heavy rain showers", 95: "Thunderstorm", 96: "Thunderstorm", 99: "Thunderstorm",
}


def get_destination_weather(destination: str, target_date: date) -> dict:
    try:
        location = get_coordinates(destination)
        forecast = get_forecast(location["latitude"], location["longitude"])
    except requests.RequestException as exc:
        raise WeatherProviderError("Open-Meteo is temporarily unavailable.") from exc

    daily = forecast.get("daily", {})
    dates = daily.get("time", [])
    target = target_date.isoformat()
    if target not in dates:
        raise ValueError("Open-Meteo has no forecast for the selected date (up to 16 days ahead).")
    index = dates.index(target)
    code = _daily_value(daily, "weather_code", index)
    return {
        "destination": location["name"],
        "country": location.get("country"),
        "date": target,
        "weather": WEATHER_CODES.get(code, "Not Available"),
        "temperature_max_c": _daily_value(daily, "temperature_2m_max", index),
        "temperature_min_c": _daily_value(daily, "temperature_2m_min", index),
        "rain_probability_percent": _daily_value(daily, "precipitation_probability_max", index),
        "rainfall_mm": _daily_value(daily, "precipitation_sum", index),
        "maximum_wind_speed_kmh": _daily_value(daily, "wind_speed_10m_max", index),
        "source": "Open-Meteo",
    }


def _daily_value(daily: dict, name: str, index: int):
    values = daily.get(name) or []
    return values[index] if len(values) > index else None
