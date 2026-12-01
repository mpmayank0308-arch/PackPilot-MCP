from fastapi import APIRouter, Depends, HTTPException, Path

from app.integrations import google_client
from app.routes.auth import get_current_user
from app.services import calendar_service

router = APIRouter(prefix="/approvals", tags=["Approvals"])


@router.get("/")
def get_approvals(user: dict = Depends(get_current_user)):
    approvals = calendar_service.list_approvals(user["id"])
    return {
        "approvals": [
            {
                "id": item["id"],
                "title": item["title"],
                "description": item["description"],
                "start_time": item["start_time"],
                "end_time": item["end_time"],
                "status": item["status"],
                "created_at": item["created_at"],
            }
            for item in approvals
        ]
    }


@router.post("/{approval_id}/approve")
def approve_action(
    approval_id: str = Path(pattern=r"^[a-f0-9]{32}$"),
    user: dict = Depends(get_current_user),
):
    try:
        approval = calendar_service.approve_event(user["id"], approval_id)
    except calendar_service.CalendarNotConnectedError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    except calendar_service.CalendarApprovalNotFoundError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    except google_client.GoogleCalendarConfigurationError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except google_client.GoogleCalendarCredentialsError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except google_client.GoogleCalendarNotConnectedError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    except google_client.GoogleCalendarApiError as error:
        raise HTTPException(status_code=502, detail=str(error)) from error
    except calendar_service.CalendarApprovalUpdateError as error:
        raise HTTPException(status_code=502, detail=str(error)) from error
    return {
        "message": "Calendar event created after approval.",
        "status": "created",
        "approval": {
            "id": approval["id"],
            "title": approval["title"],
            "google_event_id": approval["google_event_id"],
        },
    }
