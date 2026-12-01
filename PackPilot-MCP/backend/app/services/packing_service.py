
from datetime import date
from typing import Optional

def generate_packing_list(
    destination: str,
    departure_date: date,
    return_date: Optional[date] = None,
    purpose: str = "leisure",
    weather: str = "unknown"
):
    days = 1
    if return_date:
        days = max(1, (return_date - departure_date).days + 1)

    items = [
        {"item": "Clothing", "quantity": min(days, 7), "category": "Clothing"},
        {"item": "Underwear", "quantity": min(days, 7), "category": "Clothing"},
        {"item": "Socks", "quantity": min(days, 7), "category": "Clothing"},
        {"item": "Comfortable shoes", "quantity": 1, "category": "Clothing"},
        {"item": "Toothbrush and toothpaste", "quantity": 1, "category": "Toiletries"},
        {"item": "Personal toiletries", "quantity": 1, "category": "Toiletries"},
        {"item": "Phone and charger", "quantity": 1, "category": "Electronics"},
        {"item": "Travel documents and ID", "quantity": 1, "category": "Essentials"},
        {"item": "Wallet and payment cards", "quantity": 1, "category": "Essentials"},
        {"item": "Reusable water bottle", "quantity": 1, "category": "Essentials"}
    ]

    weather_lower = weather.lower()

    if any(word in weather_lower for word in ["rain", "shower", "drizzle", "thunderstorm"]):
        items.extend([
            {"item": "Umbrella", "quantity": 1, "category": "Weather"},
            {"item": "Rain jacket", "quantity": 1, "category": "Weather"}
        ])

    if any(word in weather_lower for word in ["cold", "snow", "fog"]):
        items.extend([
            {"item": "Warm jacket", "quantity": 1, "category": "Weather"},
            {"item": "Warm clothing", "quantity": 1, "category": "Weather"}
        ])

    if any(word in weather_lower for word in ["clear", "sun", "hot"]):
        items.extend([
            {"item": "Sunglasses", "quantity": 1, "category": "Weather"},
            {"item": "Sunscreen", "quantity": 1, "category": "Weather"},
            {"item": "Cap or hat", "quantity": 1, "category": "Weather"}
        ])

    if purpose.lower() in ["business", "work"]:
        items.extend([
            {"item": "Formal outfit", "quantity": 1, "category": "Business"},
            {"item": "Laptop and charger", "quantity": 1, "category": "Business"}
        ])

    return {
        "destination": destination,
        "duration_days": days,
        "purpose": purpose,
        "packing_list": items,
        "total_items": len(items)
    }
