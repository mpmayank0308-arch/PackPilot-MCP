export interface ForecastDay {
  date: string;
  weatherCode: number;
  maxTemp: number;
  minTemp: number;
  precipitationChance: number;
}

export interface WeatherData {
  city: string;
  country: string;
  temperature: number;
  feelsLike: number;
  humidity: number;
  windSpeed: number;
  precipitation: number;
  weatherCode: number;
  isDay: boolean;
  forecast: ForecastDay[];
}

interface GeocodingResponse {
  results?: {
    name: string;
    country: string;
    latitude: number;
    longitude: number;
  }[];
}

interface ForecastResponse {
  current: {
    temperature_2m: number;
    apparent_temperature: number;
    relative_humidity_2m: number;
    precipitation: number;
    weather_code: number;
    is_day: number;
    wind_speed_10m: number;
  };
  daily: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max: number[];
  };
}

const GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";

const WEATHER_URL = "https://api.open-meteo.com/v1/forecast";

export function getWeatherDescription(code: number): string {
  if (code === 0) return "Clear sky";
  if ([1, 2].includes(code)) return "Mainly clear";
  if (code === 3) return "Overcast";
  if ([45, 48].includes(code)) return "Foggy";
  if ([51, 53, 55].includes(code)) return "Drizzle";
  if ([56, 57].includes(code)) return "Freezing drizzle";
  if ([61, 63, 65].includes(code)) return "Rain";
  if ([66, 67].includes(code)) return "Freezing rain";
  if ([71, 73, 75].includes(code)) return "Snowfall";
  if (code === 77) return "Snow grains";
  if ([80, 81, 82].includes(code)) return "Rain showers";
  if ([85, 86].includes(code)) return "Snow showers";
  if ([95, 96, 99].includes(code)) return "Thunderstorm";

  return "Weather information unavailable";
}

export async function fetchWeather(city: string): Promise<WeatherData> {
  const searchCity = city.trim();

  if (!searchCity) {
    throw new Error("Please provide a destination city.");
  }

  // Find destination coordinates.
  const geocodingUrl = new URL(GEOCODING_URL);
  geocodingUrl.searchParams.set("name", searchCity);
  geocodingUrl.searchParams.set("count", "1");
  geocodingUrl.searchParams.set("language", "en");
  geocodingUrl.searchParams.set("format", "json");

  const geocodingResponse = await fetch(geocodingUrl.toString());

  if (!geocodingResponse.ok) {
    throw new Error("Unable to find the destination city.");
  }

  const geocodingData = (await geocodingResponse.json()) as GeocodingResponse;

  const location = geocodingData.results?.[0];

  if (!location) {
    throw new Error(`No location found for "${searchCity}".`);
  }

  // Fetch weather for the destination coordinates.
  const weatherUrl = new URL(WEATHER_URL);

  weatherUrl.searchParams.set("latitude", String(location.latitude));
  weatherUrl.searchParams.set("longitude", String(location.longitude));

  weatherUrl.searchParams.set(
    "current",
    [
      "temperature_2m",
      "apparent_temperature",
      "relative_humidity_2m",
      "precipitation",
      "weather_code",
      "is_day",
      "wind_speed_10m",
    ].join(","),
  );

  weatherUrl.searchParams.set(
    "daily",
    [
      "weather_code",
      "temperature_2m_max",
      "temperature_2m_min",
      "precipitation_probability_max",
    ].join(","),
  );

  weatherUrl.searchParams.set("forecast_days", "5");
  weatherUrl.searchParams.set("timezone", "auto");

  const weatherResponse = await fetch(weatherUrl.toString());

  if (!weatherResponse.ok) {
    throw new Error("Unable to retrieve destination weather.");
  }

  const data = (await weatherResponse.json()) as ForecastResponse;

  return {
    city: location.name,
    country: location.country,
    temperature: data.current.temperature_2m,
    feelsLike: data.current.apparent_temperature,
    humidity: data.current.relative_humidity_2m,
    windSpeed: data.current.wind_speed_10m,
    precipitation: data.current.precipitation,
    weatherCode: data.current.weather_code,
    isDay: data.current.is_day === 1,

    forecast: data.daily.time.map((date, index) => ({
      date,
      weatherCode: data.daily.weather_code[index],
      maxTemp: data.daily.temperature_2m_max[index],
      minTemp: data.daily.temperature_2m_min[index],
      precipitationChance: data.daily.precipitation_probability_max[index],
    })),
  };
}
