
from datetime import date

from fastapi import APIRouter, HTTPException, Query

from app.services.weather_service import get_destination_weather

router = APIRouter(prefix="/weather", tags=["Weather"])

WEATHER_CHECKED = False


@router.get("/")
def destination_weather(
    destination: str = Query(..., min_length=2),
    target_date: date = Query(default_factory=date.today)
):
    global WEATHER_CHECKED

    try:
        result = get_destination_weather(destination, target_date)

        WEATHER_CHECKED = True

        return {
            "message": "Weather retrieved successfully",
            "data": result
        }

    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))

    except Exception as error:
        print("WEATHER API ERROR:", repr(error))
        raise HTTPException(
            status_code=502,
            detail="Weather service is temporarily unavailable"
        )
