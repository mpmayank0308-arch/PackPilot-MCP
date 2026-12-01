"""ElevenLabs Text-to-Speech integration client."""

from __future__ import annotations

import base64
import os
from typing import Optional

import requests

DEFAULT_VOICE_ID = "21m00Tcm4TlvDq8ikWAM"  # Rachel
DEFAULT_MODEL_ID = "eleven_multilingual_v2"
ELEVENLABS_TTS_URL = "https://api.elevenlabs.io/v1/text-to-speech"


class ElevenLabsConfigurationError(RuntimeError):
    pass


class ElevenLabsApiError(RuntimeError):
    pass


def is_configured() -> bool:
    return bool(os.getenv("ELEVENLABS_API_KEY", "").strip())


def get_voice_id(override: Optional[str] = None) -> str:
    if override and override.strip():
        return override.strip()
    return os.getenv("ELEVENLABS_VOICE_ID", DEFAULT_VOICE_ID).strip() or DEFAULT_VOICE_ID


def synthesize_speech(text: str, voice_id: Optional[str] = None) -> dict:
    """Convert text to MP3 audio via ElevenLabs TTS API and return base64 payload."""
    api_key = os.getenv("ELEVENLABS_API_KEY", "").strip()
    if not api_key:
        raise ElevenLabsConfigurationError(
            "ElevenLabs API key is not configured. Add ELEVENLABS_API_KEY to backend/.env."
        )

    cleaned = " ".join(text.split())
    if not cleaned:
        raise ValueError("Speech text cannot be empty.")

    target_voice = get_voice_id(voice_id)
    model_id = os.getenv("ELEVENLABS_MODEL_ID", DEFAULT_MODEL_ID).strip() or DEFAULT_MODEL_ID

    try:
        response = requests.post(
            f"{ELEVENLABS_TTS_URL}/{target_voice}",
            headers={
                "xi-api-key": api_key,
                "Content-Type": "application/json",
                "Accept": "audio/mpeg",
            },
            json={
                "text": cleaned[:4500],
                "model_id": model_id,
                "voice_settings": {
                    "stability": 0.45,
                    "similarity_boost": 0.75,
                },
            },
            timeout=25,
        )
    except requests.RequestException as exc:
        raise ElevenLabsApiError("Could not reach ElevenLabs TTS API.") from exc

    if response.status_code >= 400:
        detail = ""
        try:
            payload = response.json()
            detail = (
                payload.get("detail", {}).get("message")
                if isinstance(payload.get("detail"), dict)
                else str(payload.get("detail") or "")
            )
        except Exception:
            detail = response.text[:200]
        raise ElevenLabsApiError(
            f"ElevenLabs returned HTTP {response.status_code}: {detail or 'request failed'}"
        )

    encoded = base64.b64encode(response.content).decode("ascii")
    return {
        "provider": "elevenlabs",
        "voice_id": target_voice,
        "content_type": "audio/mpeg",
        "audio_base64": encoded,
    }
