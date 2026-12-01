import os
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from supabase import create_client, Client
from supabase.lib.client_options import ClientOptions

load_dotenv(Path(__file__).resolve().parents[1] / ".env")

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")

supabase: Optional[Client] = None

if SUPABASE_URL and SUPABASE_KEY:
    supabase = create_client(SUPABASE_URL, SUPABASE_KEY)


def create_authenticated_client(access_token: str) -> Client:
    if not SUPABASE_URL or not SUPABASE_KEY:
        raise ValueError("Supabase is not configured")

    options = ClientOptions(
        headers={
            "Authorization": f"Bearer {access_token}"
        }
    )

    return create_client(
        SUPABASE_URL,
        SUPABASE_KEY,
        options=options
    )