
from datetime import datetime
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator

from app.routes.auth import get_current_user
from app.services import auth_service
from app.services.audit_service import (
    detect_schedule_collision,
    create_audit_finding,
)

router = APIRouter(prefix="/audits", tags=["Audits"])


class AuditRequest(BaseModel):
    flight_arrival: datetime
    event_start: datetime
    event_name: str = Field(default="Calendar event", min_length=1, max_length=200)
    buffer_minutes: int = Field(default=60, ge=0, le=1440)

    @field_validator("event_name")
    @classmethod
    def require_event_name(cls, value: str) -> str:
        cleaned = " ".join(value.split())
        if not cleaned:
            raise ValueError("Event name cannot be blank.")
        return cleaned


@router.get("/")
def get_audits(user: dict = Depends(get_current_user)):
    audits = auth_service.list_audits(user["id"])
    return {
        "status": "success",
        "total_findings": len(audits),
        "audits": audits,
    }


@router.post("/check")
def run_audit(
    data: AuditRequest,
    user: dict = Depends(get_current_user),
):
    try:
        result = detect_schedule_collision(
            flight_arrival=data.flight_arrival,
            event_start=data.event_start,
            buffer_minutes=data.buffer_minutes,
        )

        finding = None

        if result["has_collision"]:
            finding = create_audit_finding(
                finding_type="schedule_collision",
                description=(
                    f"Your flight arrival plus a "
                    f"{data.buffer_minutes}-minute travel buffer "
                    f"overlaps with {data.event_name}."
                ),
                severity="high",
            )

        audit = {
            "id": str(uuid4()),
            "event_name": data.event_name,
            "collision": result,
            "finding": finding,
            "status": "completed",
            "requires_review": result["requires_review"],
            # This score applies to this single collision check only.
            "check_score": 0 if result["has_collision"] else 100,
            "created_at": datetime.now().astimezone().isoformat(),
        }

        auth_service.create_audit(user["id"], audit)

        return {
            "message": "Audit completed successfully",
            "status": "success",
            "audit": audit,
        }

    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))


@router.get("/summary")
def get_audit_summary(user: dict = Depends(get_current_user)):
    summary = auth_service.get_audit_summary(user["id"])
    total = summary["total"]
    collisions = summary["collisions"]

    score = (
        round(((total - collisions) / total) * 100)
        if total > 0
        else None
    )

    return {
        "status": "success",
        "total_checks": total,
        "collisions": collisions,
        "clear_checks": summary["clear_checks"],
        "audit_score": score,
        "score_message": (
            "Based on completed collision checks"
            if total > 0
            else "No audit checks have been run yet"
        ),
    }
