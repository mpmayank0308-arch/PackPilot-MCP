# PackPilot Authentication Setup

PackPilot uses database-verified passwords and opaque, server-side sessions. It does not use JWTs, bearer tokens, OAuth, or Supabase Auth.

## Database schema

The backend creates these tables in the SQLite database configured by `PACKPILOT_AUTH_DB_PATH` (default: `backend/auth_store.sqlite3`):

- `users`: unique case-insensitive email, full name, Argon2id password hash, timestamps, and active state.
- `user_sessions`: user foreign key, unique SHA-256 hash of the opaque session identifier, timestamps, expiration, and active state.
- `user_trips`: trip records owned by a local user id. Reads and writes filter on the authenticated session user.
- `auth_login_limits`: hashed email/IP rate-limit buckets.

Tables are added with non-destructive `CREATE TABLE IF NOT EXISTS` statements. Existing Demo Inbox SQLite data and Supabase schemas are not migrated or reset. Trips created through the authenticated `/trips` API are stored in the local auth database; the existing Supabase RPCs are no longer used by those API routes.

## Password and session handling

- Passwords must be at least 12 characters and contain lowercase, uppercase, and numeric characters.
- Passwords are hashed using Argon2id. Plaintext passwords are never stored.
- Login generates a cryptographically random opaque session id. Only its SHA-256 hash is stored in SQLite.
- The raw id is returned only as an HttpOnly cookie; it is not included in JSON.
- Sessions expire after seven days by default. Expired or inactive sessions are rejected and marked inactive.
- Login is rate limited to five failed attempts per email/IP pair per 15-minute window.
- Unsafe requests with an `Origin` header are checked against the configured frontend origins.
- Cookies use `SameSite=Lax` by default. Set `AUTH_COOKIE_SAMESITE=none` only when the frontend and API are cross-site; `SameSite=None` requires a Secure cookie and HTTPS.

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `PACKPILOT_AUTH_DB_PATH` | `backend/auth_store.sqlite3` | SQLite file for users, sessions, and authenticated trips |
| `PACKPILOT_SESSION_TTL_SECONDS` | `604800` | Session lifetime; allowed range is 300 to 2592000 seconds |
| `PACKPILOT_SESSION_COOKIE_NAME` | `packpilot_session` | HttpOnly cookie name |
| `AUTH_COOKIE_SECURE` | false outside production | Set Secure for HTTPS deployments |
| `APP_ENV` | unset | `production` always enables Secure cookies |
| `AUTH_COOKIE_SAMESITE` | `lax` | Cookie SameSite policy: `lax`, `strict`, or `none` |
| `CORS_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Exact allowed frontend origins |
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000` | Frontend API origin |

Keep the frontend and backend origins configured consistently. Do not commit `.env` files.

## API examples

### Signup

```http
POST /auth/signup
Content-Type: application/json

{"full_name":"Demo User","email":"demo@example.com","password":"SecurePassword123"}
```

Returns `201` with a public user profile. Duplicate email returns `409`; invalid input returns `422`.

### Login

```http
POST /auth/login
Content-Type: application/json

{"email":"demo@example.com","password":"SecurePassword123"}
```

Returns the user profile and sets `packpilot_session` as an HttpOnly cookie. Invalid credentials return `401`; throttled attempts return `429`.

### Current user and logout

```http
GET /auth/me
POST /auth/logout
```

`/auth/me` returns `401` without a valid cookie. Logout invalidates the server-side row and clears the browser cookie. The frontend fetch wrapper sends cookies with `credentials: "include"` and stores no password or session id in web storage.

## Frontend and backend start

Backend:

```bash
cd backend
python3 -m pip install -r requirements.txt
python3 -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Frontend, in a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:3000/signup to create an account. Successful login redirects to the protected dashboard. `/dashboard/summary`, `/trips/`, and `/trips/my` also require a valid session cookie; trip records are private to the owning user.

## Authentication test

```bash
cd backend
python3 -m unittest discover -s tests -v
```

The tests cover signup validation and duplicates, password hashing, successful and failed login, session cookies, expiry, logout invalidation, login throttling, dashboard protection, and trip ownership isolation.

