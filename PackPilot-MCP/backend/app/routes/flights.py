
from datetime import datetime
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.services.flight_service import FlightServiceError, check_flight_status

router = APIRouter(prefix="/flights", tags=["Flights"])


class FlightRequest(BaseModel):
    airline: str
    flight_number: str
    departure_time: datetime
    current_status: str = "scheduled"


@router.post("/check")
def check_flight(data: FlightRequest):
    try:
        result = check_flight_status(
            airline=data.airline,
            flight_number=data.flight_number,
            departure_time=data.departure_time,
            current_status=data.current_status
        )
        return {
            "message": "Flight status checked successfully",
            "data": result
        }
    except FlightServiceError as error:
        raise HTTPException(status_code=502, detail=str(error)) from error
    except Exception as error:
        print("FLIGHT ERROR:", repr(error))
        raise HTTPException(
            status_code=500,
            detail="Could not check flight status"
        ) from error
