# Gmail read-only flight extraction

Enable the Gmail API in the existing Google Cloud project. Add `http://localhost:8000/gmail/oauth/callback` as an authorized redirect URI for the existing Web application OAuth client. If the consent screen is in testing, add the Google account as a test user. Gmail requests only `https://www.googleapis.com/auth/gmail.readonly`.

In `backend/.env`, use the existing `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, and `GOOGLE_TOKEN_ENCRYPTION_KEY` values. Optionally set `GOOGLE_GMAIL_REDIRECT_URI` if the backend URL differs from the local default. Keep all secrets out of source control.

Sign in to PackPilot, then open `GET /gmail/connect` in the same browser. After consenting, Google returns to the callback. `GET /gmail/status` reports the connection and `GET /gmail/flights` returns `{"flights": [{"airline": "Air India", "flight_number": "AI-504", "departure_time": "2026-12-01T07:39:46.046000Z", "current_status": "scheduled"}]}`. All three endpoints require the PackPilot session cookie.

The connection remains available while the user is signed in. Explicit sign-out removes the stored Gmail and Calendar credentials. The dashboard checks Gmail again every minute while visible and when the window regains focus, so newly received matching emails appear without reconnecting.

Extraction reads up to 100 matching Gmail messages and uses the rule-based flight and hotel parser. `GET /gmail/bookings` returns flights and hotels with any fields found; missing fields appear as `Not Available` in the interface. `GET /gmail/flights` returns only flights with airline, flight number, and an ISO departure timestamp with a timezone offset or `Z`. `current_status` comes from a flight status field when present. Gmail messages are not modified or sent.

## Destination weather

Destination weather uses Open-Meteo's public geocoding and forecast APIs. No weather API key is needed for non-commercial use. The backend requests the forecast for the Gmail flight destination and local departure date. Forecasts are available up to 16 days ahead; outside that range, the packing page generates basic essentials and explains why weather is unavailable. Attribute Open-Meteo when displaying its data.
