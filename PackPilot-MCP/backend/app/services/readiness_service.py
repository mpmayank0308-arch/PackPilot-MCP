
def calculate_readiness(essentials: dict) -> dict:
    total = len(essentials)
    completed = sum(bool(value) for value in essentials.values())

    score = round((completed / total) * 100) if total else 0

    missing = [
        item for item, complete in essentials.items()
        if not complete
    ]

    return {
        "readiness_score": score,
        "completed": completed,
        "total": total,
        "missing_essentials": missing,
        "is_ready": score == 100,
    }
