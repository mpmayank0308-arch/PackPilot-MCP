from datetime import datetime, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from pydantic import BaseModel, Field

from app.routes.auth import get_current_user
from app.services import auth_service, refund_service
from app.services.flight_service import FlightServiceError, check_flight_status

router = APIRouter(prefix="/refunds", tags=["Refunds"])

ClaimStatus = Literal["eligible", "submitted", "follow_up", "refunded"]


class AssessRefundRequest(BaseModel):
    airline: str = Field(min_length=1, max_length=120)
    flight_number: str = Field(min_length=1, max_length=32)
    departure_date: Optional[str] = Field(default=None, max_length=32)
    origin: Optional[str] = Field(default=None, max_length=120)
    destination: Optional[str] = Field(default=None, max_length=120)
    booking_reference: Optional[str] = Field(default=None, max_length=64)
    current_status: str = Field(default="scheduled", max_length=40)
    delay_minutes: int = Field(default=0, ge=0, le=10080)
    check_live: bool = False


class CreateRefundClaimRequest(BaseModel):
    airline: str = Field(min_length=1, max_length=120)
    flight_number: str = Field(min_length=1, max_length=32)
    booking_reference: Optional[str] = Field(default=None, max_length=64)
    origin: Optional[str] = Field(default=None, max_length=120)
    destination: Optional[str] = Field(default=None, max_length=120)
    departure_date: Optional[str] = Field(default=None, max_length=32)
    disruption_type: str = Field(default="delayed", min_length=1, max_length=40)
    delay_minutes: int = Field(default=0, ge=0, le=10080)
    claim_status: ClaimStatus = "eligible"
    notes: str = Field(default="", max_length=2000)


class UpdateRefundClaimRequest(BaseModel):
    claim_status: Optional[ClaimStatus] = None
    notes: Optional[str] = Field(default=None, max_length=2000)


@router.get("/directory")
def refund_directory(
    airline: Optional[str] = Query(default=None, max_length=120),
    user: dict = Depends(get_current_user),
):
    del user
    return {"airlines": refund_service.list_airline_directory(airline)}


@router.post("/assess")
def assess_refund(
    data: AssessRefundRequest,
    user: dict = Depends(get_current_user),
):
    status = data.current_status
    delay_minutes = data.delay_minutes
    origin = data.origin
    destination = data.destination
    live_error: Optional[str] = None
    live_checked = False

    if data.check_live:
        try:
            dep_dt = (
                datetime.fromisoformat(f"{data.departure_date[:10]}T00:00:00+00:00")
                if data.departure_date
                else datetime.now(timezone.utc)
            )
            live = check_flight_status(
                airline=data.airline,
                flight_number=data.flight_number,
                departure_time=dep_dt,
                current_status=data.current_status,
            )
            status = live.get("status") or status
            delay_minutes = int(live.get("delay_minutes") or delay_minutes or 0)
            origin = origin or live.get("origin")
            destination = destination or live.get("destination")
            live_checked = True
        except (FlightServiceError, ValueError) as exc:
            live_error = str(exc)

    result = refund_service.assess_flight_refund(
        user=user,
        airline=data.airline,
        flight_number=data.flight_number,
        departure_date=data.departure_date,
        origin=origin,
        destination=destination,
        booking_reference=data.booking_reference,
        current_status=status,
        delay_minutes=delay_minutes,
    )
    result["live_checked"] = live_checked
    result["live_error"] = live_error
    return result


@router.get("/claims")
def list_claims(user: dict = Depends(get_current_user)):
    return {"claims": auth_service.list_refund_claims(user["id"])}


@router.post("/claims", status_code=201)
def create_claim(
    data: CreateRefundClaimRequest,
    user: dict = Depends(get_current_user),
):
    claim = auth_service.create_refund_claim(user["id"], data.model_dump())
    return {"message": "Refund claim saved.", "claim": claim}


@router.patch("/claims/{claim_id}")
def update_claim(
    data: UpdateRefundClaimRequest,
    claim_id: str = Path(pattern=r"^[a-f0-9]{32}$"),
    user: dict = Depends(get_current_user),
):
    updated = auth_service.update_refund_claim(
        user["id"],
        claim_id,
        claim_status=data.claim_status,
        notes=data.notes,
    )
    if updated is None:
        raise HTTPException(status_code=404, detail="Refund claim was not found.")
    return {"message": "Refund claim updated.", "claim": updated}
