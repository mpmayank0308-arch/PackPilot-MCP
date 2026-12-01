
from datetime import date

from app.integrations.open_meteo_client import (
    get_coordinates,
    get_forecast
)


WEATHER_CODES = {
    0: "Clear sky",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Depositing rime fog",
    51: "Light drizzle",
    53: "Moderate drizzle",
    55: "Dense drizzle",
    61: "Slight rain",
    63: "Moderate rain",
    65: "Heavy rain",
    71: "Slight snowfall",
    73: "Moderate snowfall",
    75: "Heavy snowfall",
    80: "Rain showers",
    81: "Moderate rain showers",
    82: "Heavy rain showers",
    95: "Thunderstorm"
}


def get_destination_weather(destination: str, target_date: date):
    location = get_coordinates(destination)

    forecast = get_forecast(
        location["latitude"],
        location["longitude"]
    )

    daily = forecast.get("daily", {})
    dates = daily.get("time", [])

    target = target_date.isoformat()

    if target not in dates:
        raise ValueError(
            "Weather forecast is unavailable for this date. "
            "Open-Meteo provides forecasts up to 16 days ahead."
        )

    index = dates.index(target)

    weather_code = daily["weather_code"][index]

    return {
        "destination": location["name"],
        "country": location["country"],
        "date": target,
        "weather": WEATHER_CODES.get(
            weather_code,
            "Weather condition unavailable"
        ),
        "temperature_max_c": daily["temperature_2m_max"][index],
        "temperature_min_c": daily["temperature_2m_min"][index],
        "rain_probability_percent": (
            daily["precipitation_probability_max"][index]
        ),
        "rainfall_mm": daily["precipitation_sum"][index],
        "maximum_wind_speed_kmh": (
            daily["wind_speed_10m_max"][index]
        )
    }
