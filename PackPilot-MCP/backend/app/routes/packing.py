
from datetime import date
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.services.packing_service import generate_packing_list

router = APIRouter(prefix="/packing", tags=["Packing"])

PACKING_LIST_GENERATED = False


class PackingRequest(BaseModel):
    destination: str
    departure_date: date
    return_date: Optional[date] = None
    purpose: str = "leisure"
    weather: str = "unknown"


@router.post("/generate")
def create_packing_list(data: PackingRequest):
    global PACKING_LIST_GENERATED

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

        PACKING_LIST_GENERATED = True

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
