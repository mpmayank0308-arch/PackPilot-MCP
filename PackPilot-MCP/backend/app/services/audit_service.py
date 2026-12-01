
from datetime import datetime


def detect_schedule_collision(
    flight_arrival: datetime,
    event_start: datetime,
    buffer_minutes: int = 60,
) -> dict:
    # Avoid comparing timezone-aware and timezone-naive values.
    arrival_is_aware = flight_arrival.utcoffset() is not None
    event_is_aware = event_start.utcoffset() is not None

    if arrival_is_aware != event_is_aware:
        raise ValueError(
            "Flight arrival and event start must both include a timezone or neither."
        )

    available_time = flight_arrival.timestamp() + buffer_minutes * 60
    collision = available_time > event_start.timestamp()

    return {
        "has_collision": collision,
        "flight_arrival": flight_arrival.isoformat(),
        "event_start": event_start.isoformat(),
        "buffer_minutes": buffer_minutes,
        "buffer_end": datetime.fromtimestamp(
            available_time,
            tz=flight_arrival.tzinfo,
        ).isoformat(),
        "requires_review": collision,
    }


def create_audit_finding(
    finding_type: str,
    description: str,
    severity: str = "medium",
) -> dict:
    return {
        "finding_type": finding_type,
        "description": description,
        "severity": severity,
        "status": "pending_review",
    }
