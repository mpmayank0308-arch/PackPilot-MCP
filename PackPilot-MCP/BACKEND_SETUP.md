# PackPilot Backend Setup

## Requirements

- Python 3.9 or newer
- macOS virtual environment recommended

## Installation

```bash
cd /Users/gvankeethsai/Desktop/PackPilot-MCP/backend
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install -r requirements.txt
```

## Environment

Configure `backend/.env` locally. Do not commit secrets.

For team setup, copy `backend/.env.example` to `backend/.env` and fill in the
private values supplied by your team. Copy `frontend/.env.example` to
`frontend/.env.local` if you need to change the frontend API URL. Share actual
API keys and client secrets through a team password manager or another private
channel, then keep them out of GitHub commits and pull requests.

```dotenv
SUPABASE_URL=
SUPABASE_KEY=
PACKPILOT_AUTH_DB_PATH=./auth_store.sqlite3
CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000,http://localhost:8000,http://127.0.0.1:8000
APP_ENV=development
AUTH_COOKIE_SECURE=false
AUTH_COOKIE_SAMESITE=lax
PACKPILOT_FRONTEND_URL=http://localhost:3000
GOOGLE_OAUTH_CLIENT_ID=
GOOGLE_OAUTH_CLIENT_SECRET=
GOOGLE_OAUTH_REDIRECT_URI=http://localhost:8000/calendar/oauth/callback
GOOGLE_TOKEN_ENCRYPTION_KEY=
FLIGHT_API_KEY=
```

`FLIGHT_API_KEY` is the Aviationstack API key used by `POST /flights/check`.
The request expects the airline IATA code and flight number, for example `AI` and
`504`. Keep this key server-side and do not expose it in the frontend.

`PACKPILOT_AUTH_DB_PATH` is optional. Relative paths are resolved from the backend working directory. Production should set `APP_ENV=production` and use HTTPS; cookies are then always marked Secure.

Google Calendar OAuth setup, required Google Cloud configuration, and the approval workflow are documented in [CALENDAR_SETUP.md](./CALENDAR_SETUP.md).

## Database

Account sessions and Google OAuth credentials are stored in SQLite.

## Start

```bash
cd /Users/gvankeethsai/Desktop/PackPilot-MCP/backend
python3 -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- Swagger: http://127.0.0.1:8000/docs
- Health: http://127.0.0.1:8000/health

For the frontend, open a second terminal:

```bash
cd /Users/gvankeethsai/Desktop/PackPilot-MCP/frontend
npm install
npm run dev
```

Set `NEXT_PUBLIC_API_URL` to the backend origin when it is not `http://localhost:8000`.

## Tests

```bash
cd /Users/gvankeethsai/Desktop/PackPilot-MCP/backend
python3 -m unittest discover -s tests -v
```

## Travel APIs

- `GET /gmail/connect`, `/gmail/status`, `/gmail/bookings`
- `GET /calendar/connect`, `/calendar/status`, `/calendar/events`
- `GET /weather/?destination=...&target_date=YYYY-MM-DD`
- `POST /packing/generate`
- `POST /auth/signup`
- `POST /auth/login`
- `GET /auth/me`
- `POST /auth/logout`
- `POST /trips/` (authenticated, JSON trip fields only)
- `POST /trips/my` (authenticated, empty JSON body)

Authentication details and examples are in [AUTHENTICATION_SETUP.md](./AUTHENTICATION_SETUP.md).

## Troubleshooting

If `app.main:app` cannot be imported, run Uvicorn from the `backend` directory and verify `app/__init__.py` exists. Use `GET /health` to confirm initialization.
