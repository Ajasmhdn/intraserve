# IntraServe Codebase Guide

This document explains how IntraServe is structured, where key logic lives, and how the React frontend and Express/MongoDB backend work together.

---

## 1. Overall Architecture

IntraServe is a **modular monolith** split into two top-level applications:

- **`server/`** — Node.js + Express 5 + Mongoose 9 REST API containing all business rules, validation, authentication, role scoping, and database persistence.
- **`client/`** — React 19 + TypeScript + Vite 7 single-page application responsible for presentation, routing, form feedback, and CSRF-aware API calls.

There is a single source of truth for authorization and ticket workflow rules: **the backend**. Frontend route guards and conditional buttons exist strictly for usability.

---

## 2. Backend Structure & Responsibilities (`server/src/`)

| Path | Responsibility |
| --- | --- |
| `server/src/server.js` | Loads validated environment config, connects to MongoDB, starts Express, handles `SIGINT`/`SIGTERM`. |
| `server/src/app.js` | Express app factory (`createApp`) wiring `helmet`, `cors`, `16kb` strict JSON parser, `cookie-parser`, `/health`, `/api/*` routers, `notFound`, and `errorHandler`. Accepting model dependencies makes HTTP API tests fast and isolated. |
| `server/src/config/env.js` | Loads `.env` via `dotenv` and validates variables with Zod (`loadConfig`). Fails fast on invalid configuration. |
| `server/src/db.js` | Connects Mongoose (`connectDatabase`, 5s server selection timeout) and provides `withTransaction` using Mongoose sessions. |
| `server/src/middleware/requireAuth.js` | Extracts `intraserve_session` cookie, verifies JWT + active status + `sessionVersion`, attaches `req.user`. |
| `server/src/middleware/errorHandler.js` | Maps unknown routes (`404 NOT_FOUND`) and domain/unexpected errors to `{ error: { code, message } }` without leaking stack traces on 500s. |
| `server/src/models/` | Mongoose schemas and indexes for `User`, `Ticket`, and `Comment`. |
| `server/src/auth/` | `csrf.js` (HMAC token generation and verification), `service.js` (Zod login validation, bcrypt comparison, JWT signing/verification), `routes.js` (`/csrf`, `/login`, `/logout`, `/me`, login rate limiter). |
| `server/src/tickets/` | `service.js` (role scope filtering, ticket CRUD, atomic assignment, status transitions, comments) and `routes.js` (ObjectId param validation + CSRF on mutations). |
| `server/src/users/` | `service.js` (admin-only user creation, paginated directory search, transactional activation/deactivation) and `routes.js`. |
| `server/src/dashboard/` | `service.js` (`Ticket.aggregate` using `scopeFilter`) and `routes.js`. |
| `server/src/seed-admin.js` | Idempotent CLI (`npm run seed:admin`) creating the initial `admin` account from `SEED_ADMIN_*` env variables. |
| `server/src/seed-demo.js` | Explicit, opt-in non-production CLI (`npm run seed:demo`) creating demo `employee` and `support` accounts plus the seed admin. |

---

## 3. Frontend Structure & Responsibilities (`client/src/`)

| Path | Responsibility |
| --- | --- |
| `client/src/main.tsx` | Application entry point mounting `App` and importing `styles/app.css`. |
| `client/src/App.tsx` | Defines `BrowserRouter`, `AuthProvider`, and `AppRoutes` (public `/login`, authenticated routes, role-restricted `/tickets/new` and `/users`, fallback `NotFoundPage`). |
| `client/src/context/AuthContext.tsx` | Bootstraps session on mount via `GET /api/auth/me`; exposes `user`, `status`, `error`, `justLoggedOut`, `login`, `logout`, `refreshSession`. |
| `client/src/lib/api.ts` | Centralized `fetch` wrapper (`credentials: "include"`), CSRF cookie/memory cache + `X-CSRF-Token` injection, automatic single retry on `CSRF_REJECTED`, query builder omitting empty params, and `ApiClientError`. |
| `client/src/lib/format.ts` | Date/time formatting (`Intl.DateTimeFormat`), `shortId` display codes (`TKT-XXXXXX`, `USR-XXXXXX`), role labels, and status CSS class mapping. |
| `client/src/types/api.ts` | TypeScript interfaces matching backend payloads (`AuthUser`, `SafeUser`, `Ticket`, `TicketComment`, `DashboardStats`, `PaginatedResult`, `TICKET_CATEGORIES`, `TICKET_STATUSES`). |
| `client/src/components/` | `AppLayout` (sticky topbar, role-aware nav links, mobile drawer, sign-out), `ProtectedRoute` (session check + role redirect), `StatusBadge`, `PaginationControls`, `FeedbackBanner`, `PageStates` (`LoadingRows`, `EmptyState`). |
| `client/src/pages/` | `LoginPage`, `DashboardPage`, `TicketsPage`, `NewTicketPage`, `TicketDetailPage`, `UsersPage`. |
| `client/src/styles/` | Design tokens (`tokens.css`), base resets/focus/reduced-motion (`base.css`), and component primitives (`app.css`). |

---

## 4. Authentication & CSRF Flow

1. On initial load, `AuthProvider` (`client/src/context/AuthContext.tsx`) calls `GET /api/auth/me` with `credentials: "include"`. A `401` transitions cleanly to `unauthenticated` without raising an error banner.
2. When submitting any `POST` or `PATCH` request (including `POST /api/auth/login`), `request()` in `client/src/lib/api.ts` ensures a CSRF token exists:
   - Reads the non-HTTP-only `intraserve_csrf` cookie or in-memory cache; if absent, fetches `GET /api/auth/csrf` (which sets the cookie and returns `{ data: { csrfToken } }`).
   - Sends the token in the `X-CSRF-Token` header.
   - If the server returns `403 CSRF_REJECTED`, refreshes the token once and retries.
3. On the server (`server/src/auth/csrf.js`), `requireCsrf` enforces three checks simultaneously:
   - `req.get("origin") === config.CLIENT_ORIGIN`
   - `req.cookies.intraserve_csrf === req.get("x-csrf-token")`
   - Valid 64-hex-nonce + 64-hex-HMAC signature verified via `crypto.timingSafeEqual`.
4. `POST /api/auth/login` (`server/src/auth/routes.js`, `service.js`) is protected by `express-rate-limit` (10 attempts per 15 minutes), verifies `isActive: true`, compares `passwordHash` with `bcryptjs`, and signs a 15-minute JWT containing `sub` (user ID) and `sessionVersion` inside the HTTP-only `intraserve_session` cookie.
5. `POST /api/auth/logout` clears `intraserve_session`, and `AuthContext` marks `justLoggedOut = true` so `ProtectedRoute` redirects to `/login` without carrying the previous route in `location.state.from` (preventing a subsequent user login from jumping to an admin-only URL).

---

## 5. Authorization Model

Authorization is enforced on every protected request via `requireAuth` (`server/src/middleware/requireAuth.js`) and service-layer guards:

- **Employee:**
  - Can create tickets (`POST /api/tickets`); `owner` is always set from `req.user.id`.
  - `scopeFilter` returns `{ owner: user.id }`. Attempting to view, comment on, or transition another employee's ticket returns `404 NOT_FOUND` to avoid leaking ticket existence.
  - Can transition their own `Resolved` ticket to `Closed` or back to `In Progress` (with mandatory `reason`).
- **Support Staff:**
  - `scopeFilter` returns `{ assignee: user.id }`.
  - Can view, comment on, and transition (`Assigned -> In Progress`, `In Progress -> Resolved`) only tickets currently assigned to them.
  - Reassignment by an admin overwrites `ticket.assignee`, so the previous assignee immediately gets `404 NOT_FOUND` on subsequent requests.
- **Administrator:**
  - `scopeFilter` returns `{}` (full visibility across all tickets and categories).
  - Can assign/reassign unresolved tickets (`PATCH /api/tickets/:id/assignment`) and manage non-admin users (`/api/users`).
  - Explicitly blocked (`403 FORBIDDEN`) from creating tickets, changing ticket status, or posting comments.

---

## 6. Ticket Lifecycle, Assignment & User Management

### Ticket Lifecycle (`server/src/tickets/service.js`)
- Creation (`createTicket`): Sets `status: "Open"`, appends initial `{ from: null, to: "Open", actor: user.id }` entry to `statusHistory`.
- Assignment (`assignTicket`): Admin-only, runs inside `withTransaction({ User, Ticket })`. Atomically verifies target user `{ _id, role: "support", isActive: true }` while incrementing `User.assignmentRevision`, verifies ticket status is not `Resolved` or `Closed`, updates `assignee` and sets `status = "Assigned"` (even if reassigning from `In Progress`), and appends to both `assignmentHistory` and `statusHistory`.
- Transitions (`transitionTicket`):
  - Support assignee: `Assigned -> In Progress`, `In Progress -> Resolved`.
  - Employee owner: `Resolved -> Closed`, or `Resolved -> In Progress` (requires `reason` of 3–1000 chars, returning `400 REOPEN_REASON_REQUIRED` if omitted).
  - All other transitions return `409 INVALID_TRANSITION`.

### User Management (`server/src/users/service.js`)
- `createUser`: Admin-only, allowlists `{ name, email, password, role }` (`employee` or `support`), checks `!bcrypt.truncates(password)` (min 12, max 128), hashes with cost factor `12`, records `{ action: "created", actor, at }` in `User.accountHistory`, maps Mongo duplicate key `11000` to `409 EMAIL_IN_USE`.
- `listUsers`: Admin-only, paginated (`limit` capped at 100), escapes regex special characters before building `$or` name/email filters.
- `updateAccountStatus`: Admin-only, runs inside `withTransaction({ User, Ticket })`. Refuses modifying `admin` accounts (`403 PROTECTED_ACCOUNT`). Before deactivating a `support` user, counts unresolved tickets (`status: { $nin: ["Resolved", "Closed"] }`) and rejects with `409 ACTIVE_TICKETS_REMAIN` if any exist. On deactivation, increments `sessionVersion` and `assignmentRevision` and records `accountHistory`.

---

## 7. Database Models & Indexes

- **`User` (`server/src/models/User.js`):** Unique index on `email`; compound index `{ role: 1, isActive: 1 }`.
- **`Ticket` (`server/src/models/Ticket.js`):**
  - `{ owner: 1, updatedAt: -1 }` — employee ticket listing & dashboard
  - `{ assignee: 1, status: 1, updatedAt: -1 }` — support queue & active-assignment count check
  - `{ status: 1, updatedAt: -1 }` — admin status filtering
  - `{ category: 1, status: 1, updatedAt: -1 }` — combined category/status filters
  - `{ title: "text", description: "text" }` — keyword search
- **`Comment` (`server/src/models/Comment.js`):** Index on `ticket` and `{ ticket: 1, createdAt: 1 }` for chronological thread loading.

---

## 8. Error Handling

- **Backend:** Services throw `domainError(status, code, message)`. `errorHandler` (`server/src/middleware/errorHandler.js`) preserves 4xx client messages and codes while logging 5xx errors server-side and returning generic `500 INTERNAL_ERROR` to clients.
- **Frontend:** `client/src/lib/api.ts` parses `{ error: { code, message } }` into `ApiClientError(status, code, message)`. Pages render accessible `FeedbackBanner` alerts (`role="alert"`) and preserve form inputs on error; `UsersPage` also inspects `code === "ACTIVE_TICKETS_REMAIN"` to provide a direct link to `/tickets` for reassignment.

---

## 9. Testing Structure

- **Backend (`server/test/`):** Uses Node's native `node:test` and `node:assert/strict` with `node:http` against `createApp(...)` and in-memory Mongoose-compatible model stubs:
  - `auth.test.js`, `ticket.test.js`, `ticket-api.test.js`, `user.test.js`, `user-api.test.js`, `dashboard.test.js`, `transactions.test.js`, `seed-demo.test.js` (39 tests total).
- **Frontend (`client/src/test/app.test.tsx`):** Uses Vitest + React Testing Library + `jsdom` with mocked `fetch` responses covering login + CSRF header verification, ticket submission, support transition + commenting, reopen validation, admin assignment isolation, `ACTIVE_TICKETS_REMAIN` conflict guidance, and role-based route redirection (7 tests total).
