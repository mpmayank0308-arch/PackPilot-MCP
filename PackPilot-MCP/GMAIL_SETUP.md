# Gmail read-only flight extraction

Enable the Gmail API in the existing Google Cloud project. Add `http://localhost:8000/gmail/oauth/callback` as an authorized redirect URI for the existing Web application OAuth client. If the consent screen is in testing, add the Google account as a test user. Gmail requests only `https://www.googleapis.com/auth/gmail.readonly`.

In `backend/.env`, use the existing `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, and `GOOGLE_TOKEN_ENCRYPTION_KEY` values. Optionally set `GOOGLE_GMAIL_REDIRECT_URI` if the backend URL differs from the local default. Keep all secrets out of source control.

Sign in to PackPilot, then open `GET /gmail/connect` in the same browser. After consenting, Google returns to the callback. `GET /gmail/status` reports the connection and `GET /gmail/flights` returns `{"flights": [{"airline": "Air India", "flight_number": "AI-504", "departure_time": "2026-12-01T07:39:46.046000Z", "current_status": "scheduled"}]}`. All three endpoints require the PackPilot session cookie.

Extraction reads up to 50 inbox messages and returns only messages with airline, flight number, and an ISO departure timestamp with a timezone offset or `Z`. Messages without an unambiguous timezone are skipped. `current_status` comes from a flight status field when present; otherwise it defaults to `scheduled`. Gmail messages are not modified or sent.
