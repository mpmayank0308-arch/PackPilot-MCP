
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator

from app.routes.auth import get_current_user
from app.services import auth_service
from app.services.packing_service import generate_packing_list

router = APIRouter(prefix="/packing", tags=["Packing"])


class PackingRequest(BaseModel):
    destination: str = Field(min_length=1, max_length=200)
    departure_date: date
    return_date: Optional[date] = None
    purpose: str = Field(default="leisure", max_length=50)
    weather: str = Field(default="unknown", max_length=200)

    @field_validator("destination")
    @classmethod
    def require_destination(cls, value: str) -> str:
        cleaned = " ".join(value.split())
        if not cleaned:
            raise ValueError("Destination is required.")
        return cleaned


@router.post("/generate")
def create_packing_list(
    data: PackingRequest,
    user: dict = Depends(get_current_user),
):
    if data.return_date and data.return_date < data.departure_date:
        raise HTTPException(
            status_code=400,
            detail="Return date cannot be before departure date"
        )

    try:
        result = generate_packing_list(
            destination=data.destination,
            departure_date=data.departure_date,
            return_date=data.return_date,
            purpose=data.purpose,
            weather=data.weather
        )

        auth_service.mark_packing_list_generated(user["id"])

        return {
            "message": "Packing list generated successfully",
            "data": result
        }

    except Exception as error:
        print("PACKING ERROR:", repr(error))
        raise HTTPException(
            status_code=500,
            detail="Could not generate packing list"
        )
