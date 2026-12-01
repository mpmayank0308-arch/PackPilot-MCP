from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import RedirectResponse

from app.integrations import google_client
from app.routes.auth import get_current_user
from app.services import gmail_service
from app.routes.calendar import _frontend_callback_url

router = APIRouter(prefix="/gmail", tags=["Gmail"])


@router.get("/status")
def status(user: dict = Depends(get_current_user)):
    return google_client.gmail_status(user["id"])


@router.get("/connect")
def connect(user: dict = Depends(get_current_user)):
    try:
        return RedirectResponse(gmail_service.begin_oauth(user["id"]), status_code=302)
    except google_client.GoogleCalendarConfigurationError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error


@router.get("/oauth/callback")
def callback(
    state: str = Query(min_length=1, max_length=512),
    code: str | None = Query(default=None, max_length=4096),
    error: str | None = Query(default=None, max_length=128),
    user: dict = Depends(get_current_user),
):
    def _gmail_redirect(result: str) -> RedirectResponse:
        target = (
            _frontend_callback_url(result)
            .replace("calendar=", "gmail=")
            .replace("/dashboard/calendar?", "/dashboard?")
        )
        return RedirectResponse(target, status_code=303)

    if not error and not code:
        raise HTTPException(status_code=400, detail="Google did not return an authorization code.")

    try:
        gmail_service.complete_oauth(user["id"], state, None if error else code)
    except gmail_service.GmailOAuthStateError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except google_client.GoogleCalendarConfigurationError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except google_client.GoogleCalendarOAuthError:
        return _gmail_redirect("error")
    if error:
        return _gmail_redirect("denied")
    return _gmail_redirect("connected")


@router.get("/flights")
def flights(user: dict = Depends(get_current_user)):
    try:
        return {"flights": gmail_service.extract_flights(user["id"])}
    except google_client.GoogleGmailNotConnectedError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except google_client.GoogleCalendarCredentialsError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except google_client.GoogleGmailApiError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@router.get("/bookings")
def bookings(user: dict = Depends(get_current_user)):
    try:
        return gmail_service.extract_bookings(user["id"])
    except google_client.GoogleGmailNotConnectedError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except google_client.GoogleCalendarCredentialsError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except google_client.GoogleGmailApiError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
