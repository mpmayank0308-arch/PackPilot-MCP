import os
from pathlib import Path

from dotenv import load_dotenv
from fastapi.encoders import jsonable_encoder
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

BACKEND_DIR = Path(__file__).resolve().parents[1]
load_dotenv(BACKEND_DIR / ".env")

from app.routes import (  # noqa: E402
    admin, approvals, audits, auth, calendar, dashboard,
    flights, gmail, packing, refunds, trips, voice, weather,
)

app = FastAPI(
    title="PackPilot MCP API",
    description="AI-powered travel planning and automation API",
    version="1.0.0",
)

cors_origins = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000,http://localhost:8000,http://127.0.0.1:8000",
    ).split(",")
    if origin.strip()
]


@app.exception_handler(RequestValidationError)
async def sanitized_validation_error(
    request: Request,
    exception: RequestValidationError,
):
    errors = (
        [
            {
                "loc": error.get("loc", ()),
                "msg": error.get("msg", "Invalid request."),
                "type": error.get("type", "value_error"),
            }
            for error in exception.errors()
        ]
        if request.url.path.startswith("/auth/")
        else jsonable_encoder(exception.errors())
    )
    return JSONResponse(status_code=422, content={"detail": errors})


app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def validate_request_origin(request: Request, call_next):
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        origin = request.headers.get("origin")
        if origin and origin not in cors_origins:
            return JSONResponse(
                status_code=403,
                content={"detail": "Request origin is not allowed."},
            )
    return await call_next(request)


app.include_router(gmail.router)
app.include_router(flights.router)
app.include_router(packing.router)
app.include_router(weather.router)
app.include_router(auth.router)
app.include_router(trips.router)
app.include_router(dashboard.router)
app.include_router(audits.router)
app.include_router(approvals.router)
app.include_router(calendar.router)
app.include_router(voice.router)
app.include_router(admin.router)
app.include_router(refunds.router)


@app.get("/")
def home():
    return {"message": "Welcome to PackPilot MCP!"}


@app.get("/health")
def health():
    return {"status": "PackPilot MCP is running!"}
