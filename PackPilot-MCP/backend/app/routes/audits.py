
from datetime import datetime
from typing import List, Optional
from uuid import uuid4

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.services.audit_service import (
    detect_schedule_collision,
    create_audit_finding,
)

router = APIRouter(prefix="/audits", tags=["Audits"])

# Temporary in-memory storage for the MVP.
# Findings reset when the backend restarts.
AUDIT_FINDINGS = []


class AuditRequest(BaseModel):
    flight_arrival: datetime
    event_start: datetime
    event_name: str = "Calendar event"
    buffer_minutes: int = Field(default=60, ge=0, le=1440)


@router.get("/")
def get_audits():
    return {
        "status": "success",
        "total_findings": len(AUDIT_FINDINGS),
        "audits": AUDIT_FINDINGS,
    }


@router.post("/check")
def run_audit(data: AuditRequest):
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

        AUDIT_FINDINGS.append(audit)

        return {
            "message": "Audit completed successfully",
            "status": "success",
            "audit": audit,
        }

    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))


@router.get("/summary")
def get_audit_summary():
    total = len(AUDIT_FINDINGS)
    collisions = sum(
        1 for item in AUDIT_FINDINGS
        if item["requires_review"]
    )

    score = (
        round(((total - collisions) / total) * 100)
        if total > 0
        else None
    )

    return {
        "status": "success",
        "total_checks": total,
        "collisions": collisions,
        "clear_checks": total - collisions,
        "audit_score": score,
        "score_message": (
            "Based on completed collision checks"
            if total > 0
            else "No audit checks have been run yet"
        ),
    }
