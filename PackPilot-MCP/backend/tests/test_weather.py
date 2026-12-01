import unittest
from datetime import date
from unittest.mock import patch

from app.integrations.open_meteo_client import get_coordinates
from app.services.weather_service import get_destination_weather


class WeatherTests(unittest.TestCase):
    def test_get_coordinates_falls_back_to_comma_parts(self):
        empty_resp = unittest.mock.MagicMock()
        empty_resp.json.return_value = {"results": []}
        hit_resp = unittest.mock.MagicMock()
        hit_resp.json.return_value = {
            "results": [{"name": "Singapore", "country": "Singapore", "latitude": 1.29, "longitude": 103.85}]
        }
        with patch("app.integrations.open_meteo_client.requests.get", side_effect=[empty_resp, empty_resp, hit_resp]) as get_mock:
            location = get_coordinates("Palau Ubin , Singapore")
        self.assertEqual(location["name"], "Singapore")
        self.assertEqual(get_mock.call_count, 3)

    def test_open_meteo_forecast_uses_destination_and_travel_date(self):
        location = {"name": "Goa", "country": "India", "latitude": 15.5, "longitude": 73.8}
        forecast = {"daily": {
            "time": ["2026-12-02", "2026-12-03"],
            "weather_code": [0, 80],
            "temperature_2m_max": [31, 30],
            "temperature_2m_min": [23, 22],
            "precipitation_probability_max": [10, 70],
            "precipitation_sum": [0, 8],
            "wind_speed_10m_max": [10, 12],
        }}
        with patch("app.services.weather_service.get_coordinates", return_value=location) as geocode, patch("app.services.weather_service.get_forecast", return_value=forecast) as weather:
            result = get_destination_weather("Goa", date(2026, 12, 3))
        geocode.assert_called_once_with("Goa")
        weather.assert_called_once_with(15.5, 73.8)
        self.assertEqual(result["weather"], "Rain showers")
        self.assertEqual(result["rain_probability_percent"], 70)
        self.assertEqual(result["source"], "Open-Meteo")


if __name__ == "__main__":
    unittest.main()
