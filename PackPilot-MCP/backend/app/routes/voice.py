from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.integrations import elevenlabs_client
from app.routes.auth import get_current_user
from app.services import refund_service
from app.services.voice_service import create_voice_briefing

router = APIRouter(prefix="/voice", tags=["Voice"])


class SynthesizeRequest(BaseModel):
    text: str = Field(min_length=1, max_length=5000)
    voice_id: Optional[str] = Field(default=None, max_length=100)


class OverviewVoiceRequest(BaseModel):
    flights: list[dict[str, Any]] = Field(default_factory=list)
    hotels: list[dict[str, Any]] = Field(default_factory=list)
    events: list[dict[str, Any]] = Field(default_factory=list)
    conflicts: list[dict[str, Any]] = Field(default_factory=list)
    pack_reminders: list[str] = Field(default_factory=list)
    voice_id: Optional[str] = Field(default=None, max_length=100)


class RefundSummaryVoiceRequest(BaseModel):
    airline: str = Field(min_length=1, max_length=120)
    flight_number: str = Field(min_length=1, max_length=40)
    booking_reference: Optional[str] = Field(default=None, max_length=64)
    origin: Optional[str] = Field(default=None, max_length=120)
    destination: Optional[str] = Field(default=None, max_length=120)
    departure_date: Optional[str] = Field(default=None, max_length=40)
    status: str = Field(default="scheduled", max_length=40)
    delay_minutes: int = Field(default=0, ge=0, le=10080)
    eligible: bool = False
    headline: str = Field(default="", max_length=300)
    frameworks: list[str] = Field(default_factory=list)
    process_steps: list[str] = Field(default_factory=list)
    tracked_claims_count: int = Field(default=0, ge=0)
    voice_id: Optional[str] = Field(default=None, max_length=100)


def _synthesize_or_fallback(script: str, voice_id: Optional[str] = None) -> dict:
    if not elevenlabs_client.is_configured():
        return {
            "provider": "browser_fallback",
            "configured": False,
            "audio_base64": None,
            "content_type": None,
            "fallback_reason": "Add ELEVENLABS_API_KEY to backend/.env for neural ElevenLabs voice.",
        }
    try:
        audio = elevenlabs_client.synthesize_speech(script, voice_id=voice_id)
        return {
            **audio,
            "configured": True,
            "fallback_reason": None,
        }
    except (elevenlabs_client.ElevenLabsConfigurationError, elevenlabs_client.ElevenLabsApiError) as exc:
        return {
            "provider": "browser_fallback",
            "configured": elevenlabs_client.is_configured(),
            "audio_base64": None,
            "content_type": None,
            "fallback_reason": str(exc),
        }


@router.get("/status")
def voice_status():
    return {
        "configured": elevenlabs_client.is_configured(),
        "provider": "elevenlabs" if elevenlabs_client.is_configured() else "browser_fallback",
        "voice_id": elevenlabs_client.get_voice_id(),
    }


@router.post("/synthesize")
def synthesize(data: SynthesizeRequest, user: dict = Depends(get_current_user)):
    del user
    try:
        return elevenlabs_client.synthesize_speech(data.text, voice_id=data.voice_id)
    except elevenlabs_client.ElevenLabsConfigurationError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except elevenlabs_client.ElevenLabsApiError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/overview")
def overview_voice_summary(
    data: OverviewVoiceRequest,
    user: dict = Depends(get_current_user),
):
    parts: list[str] = [f"Hello {user.get('full_name') or 'traveler'}. Here is your PackPilot travel overview."]

    if data.flights:
        flight_summaries = []
        for f in data.flights[:5]:
            airline = f.get("airline") or "Flight"
            num = f.get("flight_number") or ""
            origin = f.get("origin") or "your origin"
            dest = f.get("destination") or "your destination"
            date = f.get("departure_date") or "upcoming date"
            status = f.get("current_status") or "scheduled"
            delay = f.get("delay_minutes")
            delay_note = f" delayed by {delay} minutes" if delay else ""
            flight_summaries.append(
                f"{airline} {num} from {origin} to {dest} on {date}, currently {status}{delay_note}"
            )
        parts.append(
            f"You have {len(data.flights)} flight{'s' if len(data.flights) != 1 else ''}: "
            + "; ".join(flight_summaries)
            + "."
        )
    else:
        parts.append("No flights are currently detected in Gmail.")

    if data.hotels:
        hotel = data.hotels[0]
        parts.append(
            f"Your stay is at {hotel.get('hotel_name', 'your hotel')} in "
            f"{hotel.get('destination') or 'your destination'}."
        )

    if data.events:
        titles = [str(ev.get("title") or "Untitled meeting") for ev in data.events[:5]]
        parts.append(
            f"You have {len(data.events)} upcoming calendar event{'s' if len(data.events) != 1 else ''}, "
            f"including {', '.join(titles)}."
        )
    else:
        parts.append("No upcoming Google Calendar events were found in the next 90 days.")

    if data.conflicts:
        conflict_lines = [
            f"{c.get('title', 'Schedule conflict')}: {c.get('reason') or c.get('recommendation') or ''}".strip()
            for c in data.conflicts[:4]
        ]
        parts.append(
            f"Attention: {len(data.conflicts)} schedule collision{'s' if len(data.conflicts) != 1 else ''} detected. "
            + " ".join(conflict_lines)
        )
    else:
        parts.append("Good news: no flight-to-meeting collisions were detected.")

    if data.pack_reminders:
        parts.append("Pre-flight packing reminders: " + "; ".join(data.pack_reminders[:3]) + ".")

    script = " ".join(parts)
    audio = _synthesize_or_fallback(script, voice_id=data.voice_id)
    return {"script": script, **audio}


@router.post("/refund-summary")
def refund_voice_summary(
    data: RefundSummaryVoiceRequest,
    user: dict = Depends(get_current_user),
):
    del user
    route = f"from {data.origin} to {data.destination}" if data.origin or data.destination else ""
    pnr = f"with booking reference {data.booking_reference}" if data.booking_reference else ""
    date_part = f"on {data.departure_date}" if data.departure_date else ""
    delay_part = f"with a {data.delay_minutes} minute delay" if data.delay_minutes > 0 else ""
    frameworks = ", ".join(data.frameworks) if data.frameworks else "standard airline conditions"
    first_step = data.process_steps[0] if data.process_steps else "Open the airline's refund portal."
    rights_info = refund_service.describe_rights_and_clauses(
        frameworks=data.frameworks,
        status=data.status,
        delay_minutes=data.delay_minutes,
    )

    script = (
        f"Refund claim report for {data.airline} flight {data.flight_number} {route} {date_part} {pnr}. "
        f"Current status is {data.status} {delay_part}. "
        f"{data.headline or ('Refund eligible.' if data.eligible else 'Advisory only.')} "
        f"Applicable rights: {frameworks}. "
        f"{rights_info['spoken_summary']} "
        f"Recommended first step: {first_step} "
        f"You currently have {data.tracked_claims_count} tracked refund claim"
        f"{'' if data.tracked_claims_count == 1 else 's'}."
    )
    script = " ".join(script.split())
    audio = _synthesize_or_fallback(script, voice_id=data.voice_id)
    return {"script": script, **audio}


class BriefingRequest(BaseModel):
    destination: Optional[str] = Field(default=None, max_length=200)
    departure_date: Optional[str] = Field(default=None, max_length=64)
    hotel: Any = None
    flight: Any = None
    readiness_score: int = Field(default=0, ge=0, le=100)
    reminders: list[str] = Field(default_factory=list)
    calendar_events: list[Any] = Field(default_factory=list)
    pending_tasks: list[Any] = Field(default_factory=list)
    email_summary: Optional[str] = Field(default=None, max_length=2000)


@router.post("/briefing")
def generate_briefing(
    data: BriefingRequest,
    user: dict = Depends(get_current_user),
):
    del user
    destination = data.destination
    departure_date = data.departure_date
    hotel = data.hotel
    flight = data.flight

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
        readiness_score=data.readiness_score,
        reminders=data.reminders,
    )
    result.update({
        "flight": flight,
        "hotel": hotel,
        "missing_information": missing,
        "calendar_events": data.calendar_events,
        "pending_tasks": data.pending_tasks,
        "email_summary": data.email_summary,
    })
    return result
