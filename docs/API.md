# IntraServe REST API Specification

Base URL (local development): `http://localhost:4000`

All JSON responses follow one of two envelopes:
- **Success:** `{ "data": { ... } }` (except `POST /api/auth/logout`, which returns `204 No Content`)
- **Error:** `{ "error": { "code": "<ERROR_CODE>", "message": "<Human-readable message>" } }`

### Common Security Requirements
- **Session Cookie:** Protected endpoints require a valid `intraserve_session` HTTP-only JWT cookie issued by `POST /api/auth/login`, belonging to an active user whose `sessionVersion` matches the token. Unauthenticated requests receive `401 UNAUTHENTICATED`.
- **CSRF Verification:** All `POST` and `PATCH` endpoints (including `/api/auth/login` and `/api/auth/logout`) require:
  1. `Origin` header matching `CLIENT_ORIGIN`
  2. `intraserve_csrf` cookie matching `X-CSRF-Token` request header
  3. Valid HMAC-SHA256 token issued by `GET /api/auth/csrf`
  Failure returns `403 CSRF_REJECTED`.
- **Strict Schemas:** Unexpected JSON fields or query parameters are rejected with `400 INVALID_INPUT`.

---

## Health

### `GET /health`
- **Auth:** Public
- **Response (`200`):** `{ "data": { "status": "ok" } }`

---

## Authentication (`/api/auth`)

### `GET /api/auth/csrf`
- **Auth:** Public
- **Behavior:** Issues a signed CSRF token in the `intraserve_csrf` cookie (`httpOnly: false`, `sameSite: "lax"`) and returns it in the JSON body.
- **Response (`200`):** `{ "data": { "csrfToken": "<nonce>.<hmac>" } }`

### `POST /api/auth/login`
- **Auth:** Public (CSRF required; rate-limited to 10 requests per 15 minutes -> `429 RATE_LIMITED`)
- **Body (strict):**
  - `email`: string (trimmed, lowercased email, max 254)
  - `password`: string (1–128 chars)
- **Response (`200`):** Sets `intraserve_session` cookie (15m TTL) and returns:
  ```json
  { "data": { "user": { "id": "...", "name": "...", "email": "...", "role": "employee" } } }
  ```
- **Errors:** `400 INVALID_INPUT`, `401 INVALID_CREDENTIALS` (also returned for deactivated accounts), `403 CSRF_REJECTED`, `429 RATE_LIMITED`.

### `POST /api/auth/logout`
- **Auth:** Public/Authenticated (CSRF required)
- **Response (`204`):** Clears `intraserve_session` cookie; empty body.

### `GET /api/auth/me`
- **Auth:** Session cookie required
- **Response (`200`):** `{ "data": { "user": { "id": "...", "name": "...", "email": "...", "role": "..." } } }`
- **Errors:** `401 UNAUTHENTICATED`.

---

## Dashboard (`/api/dashboard`)

### `GET /api/dashboard/stats`
- **Auth:** Any authenticated role (`employee`, `support`, `admin`)
- **Scope:**
  - `employee`: tickets where `owner === user.id`
  - `support`: tickets where `assignee === user.id`
  - `admin`: all tickets
- **Response (`200`):**
  ```json
  {
    "data": {
      "stats": {
        "total": 4,
        "byStatus": {
          "Open": 1,
          "Assigned": 1,
          "In Progress": 1,
          "Resolved": 1,
          "Closed": 0
        }
      }
    }
  }
  ```

---

## Tickets (`/api/tickets`)

Valid categories: `"IT Support"`, `"Human Resources"`, `"Administration"`, `"Infrastructure and Maintenance"`, `"Finance"`, `"General Requests"`.
Valid statuses: `"Open"`, `"Assigned"`, `"In Progress"`, `"Resolved"`, `"Closed"`.

### `POST /api/tickets`
- **Auth & Role:** Authenticated `employee` only (CSRF required)
- **Body (strict):**
  - `title`: string (3–160 chars)
  - `description`: string (3–5000 chars)
  - `category`: one of the 6 valid categories
- **Response (`201`):** `{ "data": { "ticket": { ... } } }` (server sets `owner`, `status: "Open"`, initial `statusHistory` entry, `assignee: null`).
- **Errors:** `400 INVALID_INPUT`, `403 FORBIDDEN`.

### `GET /api/tickets`
- **Auth & Role:** Any authenticated role; results are filtered by role scope (`owner`, `assignee`, or all).
- **Query Parameters (strict):**
  - `page`: integer >= 1 (default `1`)
  - `limit`: integer 1–100 (default `20`)
  - `status`: valid status enum (optional)
  - `category`: valid category enum (optional)
  - `q`: string 1–160 chars (optional; uses MongoDB `$text` search on `title` and `description`)
- **Response (`200`):**
  ```json
  { "data": { "items": [ ... ], "page": 1, "limit": 20, "total": 1, "pages": 1 } }
  ```
- **Errors:** `400 INVALID_INPUT`.

### `GET /api/tickets/:id`
- **Auth & Role:** Any authenticated role (within role scope)
- **Params:** `id` (24-char hex ObjectId)
- **Response (`200`):** `{ "data": { "ticket": { ... } } }`
- **Errors:** `400 INVALID_ID`, `404 NOT_FOUND` (missing or outside caller's scope).

### `PATCH /api/tickets/:id/assignment`
- **Auth & Role:** Authenticated `admin` only (CSRF required)
- **Params:** `id` (24-char hex ObjectId)
- **Body (strict):**
  - `assigneeId`: 24-char hex ObjectId of an active `support` user
- **Behavior:** Runs in a MongoDB transaction; assigns or reassigns tickets whose status is not `Resolved` or `Closed`, updates `status` to `"Assigned"`, and appends to `assignmentHistory` and `statusHistory`.
- **Response (`200`):** `{ "data": { "ticket": { ... } } }`
- **Errors:** `400 INVALID_ID`, `400 INVALID_INPUT`, `403 FORBIDDEN`, `404 NOT_FOUND` (ticket missing or already `Resolved`/`Closed`), `409 ASSIGNEE_UNAVAILABLE`.

### `PATCH /api/tickets/:id/status`
- **Auth & Role:** Assigned `support` user or ticket owner `employee` (CSRF required; `admin` receives `403 FORBIDDEN`)
- **Params:** `id` (24-char hex ObjectId)
- **Body (strict):**
  - `status`: `"In Progress"` | `"Resolved"` | `"Closed"`
  - `reason`: string 3–1000 chars (optional overall; **required** when employee transitions `Resolved -> In Progress`)
- **Allowed Transitions:**
  - `support` (current assignee): `Assigned -> In Progress`, `In Progress -> Resolved`
  - `employee` (owner): `Resolved -> Closed`, `Resolved -> In Progress` (with `reason`)
- **Response (`200`):** `{ "data": { "ticket": { ... } } }`
- **Errors:** `400 INVALID_ID`, `400 INVALID_INPUT`, `400 REOPEN_REASON_REQUIRED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 INVALID_TRANSITION`.

### `GET /api/tickets/:id/comments`
- **Auth & Role:** Any authenticated role with read access to ticket `:id`
- **Response (`200`):** `{ "data": { "items": [ ... ] } }` sorted chronologically (`createdAt: 1`).
- **Errors:** `400 INVALID_ID`, `404 NOT_FOUND`.

### `POST /api/tickets/:id/comments`
- **Auth & Role:** Ticket owner `employee` or current assignee `support` (CSRF required; `admin` receives `403 FORBIDDEN`)
- **Body (strict):**
  - `body`: string 1–2000 chars
- **Response (`201`):** `{ "data": { "comment": { ... } } }`
- **Errors:** `400 INVALID_ID`, `400 INVALID_INPUT`, `403 FORBIDDEN`, `404 NOT_FOUND`.

---

## Users (`/api/users`)

### `GET /api/users`
- **Auth & Role:** Authenticated `admin` only (`403 FORBIDDEN` otherwise)
- **Query Parameters (strict):**
  - `page`: integer >= 1 (default `1`)
  - `limit`: integer 1–100 (default `20`)
  - `role`: `"employee"` | `"support"` | `"admin"` (optional)
  - `isActive`: `"true"` | `"false"` (optional)
  - `q`: string 1–120 chars (optional; case-insensitive regex match on `name` or `email`)
- **Response (`200`):** `{ "data": { "items": [ SafeUser ], "page": 1, "limit": 20, "total": 3, "pages": 1 } }` (never includes `passwordHash`).

### `POST /api/users`
- **Auth & Role:** Authenticated `admin` only (CSRF required)
- **Body (strict):**
  - `name`: string 1–120 chars
  - `email`: valid email, max 254 chars (normalized lowercase)
  - `password`: string 12–128 chars (non-truncating bcrypt check)
  - `role`: `"employee"` | `"support"`
- **Response (`201`):** `{ "data": { "user": SafeUser } }`
- **Errors:** `400 INVALID_INPUT`, `403 FORBIDDEN`, `409 EMAIL_IN_USE`.

### `PATCH /api/users/:id/status`
- **Auth & Role:** Authenticated `admin` only (CSRF required)
- **Params:** `id` (24-char hex ObjectId)
- **Body (strict):**
  - `isActive`: boolean
- **Behavior:** Runs in a MongoDB transaction. Refuses updates to `admin` accounts (`403 PROTECTED_ACCOUNT`). Blocks deactivating `support` users who have unresolved assigned tickets (`status` not in `Resolved`/`Closed`). Increments `sessionVersion` and `assignmentRevision` on deactivation and appends to `User.accountHistory`.
- **Response (`200`):** `{ "data": { "user": SafeUser } }`
- **Errors:** `400 INVALID_ID`, `400 INVALID_INPUT`, `403 FORBIDDEN`, `403 PROTECTED_ACCOUNT`, `404 NOT_FOUND`, `409 ACTIVE_TICKETS_REMAIN`.
