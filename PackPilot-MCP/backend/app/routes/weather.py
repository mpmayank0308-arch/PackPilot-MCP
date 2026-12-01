
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query

from app.routes.auth import get_current_user
from app.services import auth_service
from app.services.weather_service import get_destination_weather, WeatherProviderError

router = APIRouter(prefix="/weather", tags=["Weather"])


@router.get("/")
def destination_weather(
    destination: str = Query(..., min_length=2),
    target_date: date = Query(default_factory=date.today),
    user: dict = Depends(get_current_user),
):
    cleaned_destination = " ".join(destination.split())
    if len(cleaned_destination) < 2:
        raise HTTPException(status_code=422, detail="Destination must contain at least 2 non-space characters.")

    try:
        result = get_destination_weather(cleaned_destination, target_date)

        auth_service.mark_weather_checked(user["id"])

        return {
            "message": "Weather retrieved successfully",
            "data": result
        }

    except WeatherProviderError as error:
        raise HTTPException(status_code=502, detail=str(error))

    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))
