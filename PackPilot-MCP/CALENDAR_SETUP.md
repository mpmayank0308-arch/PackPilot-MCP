# Google Calendar Setup

Google Calendar is separate from PackPilot login. PackPilot users authenticate with the existing server-side session cookie; each user then authorizes their own Google Calendar account.

## Google Cloud configuration

1. Select or create a Google Cloud project and enable the **Google Calendar API**.
2. Configure the OAuth consent screen. While the app is in testing, add the Google account you will use as a test user.
3. Create an OAuth client ID with application type **Web application**.
4. Add this exact authorized redirect URI for local development:

   ```text
   http://localhost:8000/calendar/oauth/callback
   ```

5. Add the OAuth client ID and secret to the backend environment. Do not commit the secret or paste it into source files.

PackPilot requests `https://www.googleapis.com/auth/calendar.events.owned`, which permits access to events on calendars the user owns. The backend only lists the primary calendar and creates events through the explicit approval flow; it does not expose edit or delete operations.

## Backend environment

Add these values to `backend/.env`:

```dotenv
GOOGLE_OAUTH_CLIENT_ID=your-web-client-id
GOOGLE_OAUTH_CLIENT_SECRET=your-web-client-secret
GOOGLE_OAUTH_REDIRECT_URI=http://localhost:8000/calendar/oauth/callback
GOOGLE_TOKEN_ENCRYPTION_KEY=your-generated-fernet-key
PACKPILOT_FRONTEND_URL=http://localhost:3000
CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
APP_ENV=development
AUTH_COOKIE_SECURE=false
AUTH_COOKIE_SAMESITE=lax
```

Generate a Fernet key locally:

```bash
cd backend
python3 -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

Keep the encryption key stable and private. OAuth credentials are encrypted in the existing `PACKPILOT_AUTH_DB_PATH` SQLite database. Losing or changing the key makes stored Calendar credentials unreadable; users must reconnect. The schema is extended using additive `CREATE TABLE IF NOT EXISTS` statements, so existing user, session, and trip records are not reset.

Use `localhost` consistently for the frontend, backend API, and OAuth redirect during local development. The browser must send the PackPilot HttpOnly session cookie when it returns from Google's top-level OAuth redirect.

## User flow

1. Sign in to PackPilot and open **Dashboard → Calendar**.
2. Select **Connect Google Calendar**, then grant access on Google's consent screen.
3. Upcoming primary-calendar events are read from Google and displayed in the dashboard.
4. Submitting an event only creates a user-owned pending approval in SQLite.
5. Select **Approve & create** for a pending item. The backend checks the active PackPilot session and approval ownership before calling Google Calendar.

`GET /calendar/connect`, `/calendar/status`, `/calendar/events`, `/approvals/`, and the approval action all require a valid PackPilot session. The callback validates a one-time state value tied to the same user. Raw OAuth credentials are encrypted before persistence, and only the user who created an approval can execute it.

Calendar shows **Connected** after authorization. The connection stays available until the user explicitly signs out; sign-out removes stored Calendar and Gmail credentials.

## Start and test

Start the backend and frontend using the commands in [BACKEND_SETUP.md](./BACKEND_SETUP.md). Then sign in and connect the Google account in the calendar page.

Run the backend tests:

```bash
cd backend
python3 -m unittest discover -s tests -v
```

Calendar tests use mocked Google responses; they verify that no external Google account or live event is needed to test approval ownership and token storage.

## Production settings

- Use HTTPS for the frontend, backend, and OAuth callback. Register the exact HTTPS callback URL with the Google OAuth client.
- Set `APP_ENV=production`, `AUTH_COOKIE_SECURE=true`, and `AUTH_COOKIE_SAMESITE=lax` when the frontend and backend are same-site. For genuinely cross-site frontend/API origins, use `AUTH_COOKIE_SAMESITE=none` with Secure cookies and keep `CORS_ORIGINS` restricted to the exact frontend origin.
- Set `PACKPILOT_FRONTEND_URL` to the frontend origin and include that exact origin in `CORS_ORIGINS`.
- Provide `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URI`, and a stable `GOOGLE_TOKEN_ENCRYPTION_KEY` through the deployment's secret manager.
- Protect backups of `PACKPILOT_AUTH_DB_PATH` and the Fernet key together. Redact OAuth callback query parameters from HTTP access logs.
- If the OAuth consent screen is in testing mode, Google limits access to configured test users and may expire test refresh tokens.
