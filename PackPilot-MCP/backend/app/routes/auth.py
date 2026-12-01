import os
from typing import Optional

from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response
from pydantic import BaseModel, EmailStr, Field, field_validator

from app.services import auth_service

router = APIRouter(prefix="/auth", tags=["Authentication"])

class SignupRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr = Field(max_length=254)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("full_name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        normalized = " ".join(value.split())
        if len(normalized) < 2:
            raise ValueError("Full name must contain at least two characters.")
        return normalized

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().casefold()

    @field_validator("password")
    @classmethod
    def enforce_password_strength(cls, value: str) -> str:
        if len(value) < 8:
            raise ValueError("Password must be at least 8 characters long.")
        return value


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().casefold()


class UpdateProfileRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)

    @field_validator("full_name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        normalized = " ".join(value.split())
        if len(normalized) < 2:
            raise ValueError("Full name must contain at least two characters.")
        return normalized


def _remote_address(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _cookie_secure() -> bool:
    if os.getenv("APP_ENV", "").casefold() == "production":
        return True
    configured = os.getenv("AUTH_COOKIE_SECURE")
    if configured is not None:
        value = configured.strip().casefold()
        if value in {"1", "true", "yes", "on"}:
            return True
        if value in {"0", "false", "no", "off"}:
            return False
        raise ValueError("AUTH_COOKIE_SECURE must be a boolean value.")
    return False


def _cookie_samesite() -> str:
    value = os.getenv("AUTH_COOKIE_SAMESITE", "lax").strip().casefold()
    if value not in {"lax", "strict", "none"}:
        raise ValueError("AUTH_COOKIE_SAMESITE must be lax, strict, or none.")
    if value == "none" and not _cookie_secure():
        raise ValueError("SameSite=None requires AUTH_COOKIE_SECURE=true or APP_ENV=production.")
    return value


def get_current_user(
    session_id: Optional[str] = Cookie(default=None, alias=auth_service.SESSION_COOKIE_NAME),
) -> dict:
    user = auth_service.get_user_for_session(session_id)
    if not user:
        raise HTTPException(status_code=401, detail="A valid session is required.")
    return user


@router.post("/signup", status_code=201)
def signup(data: SignupRequest):
    try:
        user = auth_service.create_user(
            full_name=data.full_name,
            email=str(data.email),
            password=data.password,
        )
    except auth_service.DuplicateEmailError:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    return {"message": "Account created successfully.", "user": user}


@router.post("/login")
def login(data: LoginRequest, request: Request, response: Response):
    cookie_secure = _cookie_secure()
    cookie_samesite = _cookie_samesite()
    remote_address = _remote_address(request)
    if not auth_service.check_login_rate_limit(str(data.email), remote_address):
        raise HTTPException(
            status_code=429,
            detail="Too many login attempts. Try again in 15 minutes.",
            headers={"Retry-After": "900"},
        )

    authenticated = auth_service.authenticate_and_create_session(
        email=str(data.email),
        password=data.password,
        remote_address=remote_address,
    )
    if not authenticated:
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    user, raw_session_id = authenticated
    response.set_cookie(
        key=auth_service.SESSION_COOKIE_NAME,
        value=raw_session_id,
        max_age=auth_service.SESSION_TTL_SECONDS,
        httponly=True,
        secure=cookie_secure,
        samesite=cookie_samesite,
        path="/",
    )
    return {"message": "Login successful.", "user": user}


@router.get("/me")
def current_user(user: dict = Depends(get_current_user)):
    return {"user": user}


@router.patch("/me")
def update_current_user(
    data: UpdateProfileRequest,
    user: dict = Depends(get_current_user),
):
    updated = auth_service.update_user_profile(user["id"], data.full_name)
    if not updated:
        raise HTTPException(status_code=404, detail="User account was not found.")
    return {"message": "Profile updated.", "user": updated}


@router.post("/logout")
def logout(
    response: Response,
    session_id: Optional[str] = Cookie(default=None, alias=auth_service.SESSION_COOKIE_NAME),
):
    cookie_secure = _cookie_secure()
    cookie_samesite = _cookie_samesite()
    auth_service.sign_out_and_disconnect(session_id)
    response.delete_cookie(
        key=auth_service.SESSION_COOKIE_NAME,
        httponly=True,
        secure=cookie_secure,
        samesite=cookie_samesite,
        path="/",
    )
    return {"message": "Logged out successfully."}
