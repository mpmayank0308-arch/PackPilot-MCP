
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.routes.auth import get_current_user
from app.services.flight_service import FlightInputError, FlightServiceError, check_flight_status

router = APIRouter(prefix="/flights", tags=["Flights"])


class FlightRequest(BaseModel):
    airline: str = Field(min_length=1, max_length=120)
    flight_number: str = Field(min_length=1, max_length=32)
    departure_time: datetime
    current_status: str = Field(default="scheduled", max_length=40)


@router.post("/check")
def check_flight(
    data: FlightRequest,
    user: dict = Depends(get_current_user),
):
    del user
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
    except FlightInputError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    except FlightServiceError as error:
        raise HTTPException(status_code=502, detail=str(error)) from error
    except Exception as error:
        print("FLIGHT ERROR:", repr(error))
        raise HTTPException(
            status_code=500,
            detail="Could not check flight status"
        ) from error
