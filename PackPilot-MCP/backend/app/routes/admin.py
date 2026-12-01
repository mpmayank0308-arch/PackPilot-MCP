
from fastapi import APIRouter

router = APIRouter(prefix="/admin", tags=["Admin"])


@router.get("/stats")
def admin_stats():
    return {
        "total_users": 0,
        "total_trips": 0,
        "active_automations": 0,
        "pending_approvals": 0
    }


@router.get("/activity")
def admin_activity():
    return {"activities": []}
