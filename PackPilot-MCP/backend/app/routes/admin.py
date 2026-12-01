
from fastapi import APIRouter, Depends

from app.routes.auth import get_current_user
from app.services import auth_service

router = APIRouter(prefix="/admin", tags=["Admin"])


@router.get("/stats")
def admin_stats(user: dict = Depends(get_current_user)):
    return auth_service.get_workspace_admin_stats(user["id"])


@router.get("/activity")
def admin_activity(user: dict = Depends(get_current_user)):
    return {"activities": auth_service.list_workspace_activity(user["id"])}
