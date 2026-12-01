
def create_voice_briefing(
    destination: str,
    departure_date: str,
    readiness_score: int,
    reminders: list[str],
) -> dict:
    reminder_text = ". ".join(reminders)

    script = (
        f"Here is your PackPilot travel briefing. "
        f"You are travelling to {destination} "
        f"on {departure_date}. "
        f"Your trip readiness score is {readiness_score} percent. "
        f"{reminder_text}"
    )

    return {
        "destination": destination,
        "script": script,
        "status": "ready_for_audio_generation",
    }
