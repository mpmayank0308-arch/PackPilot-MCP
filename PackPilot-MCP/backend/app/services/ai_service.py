
def generate_trip_summary(
    destination: str,
    readiness: dict,
    findings: list[dict],
) -> dict:
    return {
        "destination": destination,
        "readiness_score": readiness.get("readiness_score", 0),
        "missing_essentials": readiness.get(
            "missing_essentials", []
        ),
        "issues_found": len(findings),
        "summary": (
            f"Your trip to {destination} has "
            f"{len(findings)} items requiring review."
        ),
        "requires_review": bool(findings),
    }
