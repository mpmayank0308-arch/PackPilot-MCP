
from fastapi import APIRouter, Depends

from app.routes.auth import get_current_user
router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get("/summary")
def dashboard_summary(user: dict = Depends(get_current_user)):
    from app.services import auth_service
    from app.services.gmail_service import extract_bookings
    from app.integrations.google_client import GoogleGmailNotConnectedError, GoogleCalendarCredentialsError, GoogleGmailApiError

    try:
        bookings = extract_bookings(user["id"])
    except (GoogleGmailNotConnectedError, GoogleCalendarCredentialsError, GoogleGmailApiError):
        bookings = {"flights": [], "hotels": []}
    flight = next(iter(bookings["flights"]), None)
    hotel = next(iter(bookings["hotels"]), None)

    readiness_state = auth_service.get_user_readiness_state(user["id"])
    packing_completed = readiness_state["packing_list_generated"]
    weather_checked = readiness_state["weather_checked"]

    score = (
        (30 if flight else 0)
        + (30 if hotel else 0)
        + (20 if packing_completed else 0)
        + (20 if weather_checked else 0)
    )

    destination = (
        flight.get("destination") if flight
        else hotel.get("destination") if hotel
        else None
    )

    return {
        "status": "success",
        "readiness_score": score,
        "upcoming_trips": 1 if flight or hotel else 0,
        "pending_alerts": 0,
        "pending_approvals": len(auth_service.list_calendar_approvals(user["id"])),
        "trip": {
            "destination": destination,
            "flight": flight,
            "hotel": hotel
        },
        "checklist": {
            "flight_booking": flight is not None,
            "hotel_booking": hotel is not None,
            "packing_list": packing_completed,
            "weather_check": weather_checked
        }
    }
