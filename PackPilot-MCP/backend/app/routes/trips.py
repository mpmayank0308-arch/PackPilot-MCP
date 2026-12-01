
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.routes.auth import get_current_user
from app.services import auth_service

router = APIRouter(
    prefix="/trips",
    tags=["Trips"]
)


class CreateTripRequest(BaseModel):
    trip_name: str = Field(min_length=1, max_length=200)
    origin: str = Field(min_length=1, max_length=200)
    destination: str = Field(min_length=1, max_length=200)
    departure_date: date
    return_date: Optional[date] = None
    trip_status: str = Field(default="planned", min_length=1, max_length=50)
    purpose: Optional[str] = Field(default=None, max_length=500)

@router.post("/")
def create_trip(data: CreateTripRequest, user: dict = Depends(get_current_user)):
    if data.return_date and data.return_date < data.departure_date:
        raise HTTPException(status_code=422, detail="Return date cannot be before departure date.")
    trip = auth_service.create_trip(user["id"], {
        **data.model_dump(),
        "departure_date": data.departure_date.isoformat(),
        "return_date": data.return_date.isoformat() if data.return_date else None,
    })
    return {"message": "Trip created successfully.", "trip": trip}


@router.post("/my")
def get_my_trips(user: dict = Depends(get_current_user)):
    return {
        "message": "Trips retrieved successfully.",
        "trips": auth_service.list_trips(user["id"]),
    }