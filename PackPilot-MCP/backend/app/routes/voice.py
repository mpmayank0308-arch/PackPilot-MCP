
from fastapi import APIRouter
from app.services.voice_service import create_voice_briefing

router = APIRouter(prefix="/voice", tags=["Voice"])


@router.post("/briefing")
def generate_briefing(data: dict):
    destination = data.get("destination")
    departure_date = data.get("departure_date")
    hotel = data.get("hotel")
    flight = data.get("flight")

    if not destination:
        try:
            from app.routes.email import get_trip_summary
            trip = get_trip_summary().get("trip_summary") or {}
            destination = trip.get("destination")
            departure_date = departure_date or trip.get("departure_date")
            hotel = hotel or trip.get("hotel")
            flight = flight or trip.get("flight")
        except Exception:
            pass

    missing = []
    if not destination:
        missing.append("destination")
    if not departure_date:
        missing.append("departure_date")
    if not flight:
        missing.append("flight details")
    if not hotel:
        missing.append("hotel details")

    result = create_voice_briefing(
        destination=destination or "Unknown",
        departure_date=departure_date or "Not specified",
        readiness_score=data.get("readiness_score", 0),
        reminders=data.get("reminders", []),
    )
    result.update({
        "flight": flight,
        "hotel": hotel,
        "missing_information": missing,
        "calendar_events": data.get("calendar_events", []),
        "pending_tasks": data.get("pending_tasks", []),
        "email_summary": data.get("email_summary"),
    })
    return result
