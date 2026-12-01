import os
from datetime import datetime
from typing import Optional
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field, field_validator

from app.integrations import google_client
from app.routes.auth import get_current_user
from app.services import calendar_service

router = APIRouter(prefix="/calendar", tags=["Calendar"])


class CalendarEventRequest(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=4000)
    start_time: datetime
    end_time: datetime

    @field_validator("title")
    @classmethod
    def normalize_title(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("Event title is required.")
        return normalized

    @field_validator("start_time", "end_time")
    @classmethod
    def require_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("Event times must include a timezone.")
        return value

    @field_validator("description")
    @classmethod
    def normalize_description(cls, value: str) -> str:
        return value.strip()


def _frontend_callback_url(result: str) -> str:
    frontend = os.getenv("PACKPILOT_FRONTEND_URL", "http://localhost:3000").rstrip("/")
    parsed = urlparse(frontend)
    origin = f"{parsed.scheme}://{parsed.netloc}"
    allowed_origins = {
        value.strip()
        for value in os.getenv(
            "CORS_ORIGINS",
            "http://localhost:3000,http://127.0.0.1:3000",
        ).split(",")
        if value.strip()
    }
    if (
        not parsed.netloc
        or parsed.path not in {"", "/"}
        or parsed.query
        or parsed.fragment
        or origin not in allowed_origins
        or (
            os.getenv("APP_ENV", "").casefold() == "production"
            and parsed.scheme != "https"
        )
    ):
        raise HTTPException(
            status_code=500,
            detail="PACKPILOT_FRONTEND_URL must be an allowed frontend origin.",
        )
    return f"{origin}/dashboard/calendar?calendar={result}"


@router.get("/connect")
def connect_calendar(user: dict = Depends(get_current_user)):
    try:
        url = calendar_service.begin_oauth(user["id"])
    except google_client.GoogleCalendarConfigurationError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    return RedirectResponse(url, status_code=302)


@router.get("/oauth/callback")
def calendar_oauth_callback(
    state: str = Query(min_length=1, max_length=512),
    code: Optional[str] = Query(default=None, max_length=4096),
    error: Optional[str] = Query(default=None, max_length=128),
    user: dict = Depends(get_current_user),
):
    if error:
        try:
            calendar_service.consume_oauth_state(user["id"], state)
        except calendar_service.CalendarOAuthStateError as state_error:
            raise HTTPException(status_code=400, detail=str(state_error)) from state_error
        return RedirectResponse(_frontend_callback_url("denied"), status_code=303)
    if not code:
        raise HTTPException(status_code=400, detail="Google authorization did not return a code.")
    try:
        calendar_service.complete_oauth(user["id"], state, code)
    except calendar_service.CalendarOAuthStateError as state_error:
        raise HTTPException(status_code=400, detail=str(state_error)) from state_error
    except google_client.GoogleCalendarConfigurationError as config_error:
        raise HTTPException(status_code=503, detail=str(config_error)) from config_error
    except google_client.GoogleCalendarOAuthError:
        return RedirectResponse(_frontend_callback_url("error"), status_code=303)
    return RedirectResponse(_frontend_callback_url("connected"), status_code=303)


@router.get("/events")
def get_calendar_events(user: dict = Depends(get_current_user)):
    try:
        events = calendar_service.list_events(user["id"])
        status = calendar_service.get_status(user["id"])
    except google_client.GoogleCalendarNotConnectedError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    except google_client.GoogleCalendarCredentialsError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except google_client.GoogleCalendarConfigurationError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except google_client.GoogleCalendarApiError as error:
        raise HTTPException(status_code=502, detail=str(error)) from error
    return {"events": events, "status": status["status"]}


@router.get("/status")
def calendar_status(user: dict = Depends(get_current_user)):
    return calendar_service.get_status(user["id"])


@router.post("/events", status_code=201)
def request_calendar_event(
    data: CalendarEventRequest,
    user: dict = Depends(get_current_user),
):
    if data.end_time <= data.start_time:
        raise HTTPException(status_code=400, detail="End time must be after start time.")

    approval = calendar_service.create_approval(
        user["id"],
        {
            "title": data.title,
            "description": data.description,
            "start_time": data.start_time.isoformat(),
            "end_time": data.end_time.isoformat(),
        },
    )
    return {
        "message": "Calendar event request submitted for approval.",
        "status": "pending_approval",
        "approval_id": approval["id"],
        "event": {
            "title": approval["title"],
            "description": approval["description"],
            "start_time": approval["start_time"],
            "end_time": approval["end_time"],
        },
    }
