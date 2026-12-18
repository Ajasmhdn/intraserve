# IntraServe Backend (`server/`)

Node.js + Express 5 + Mongoose 9 REST API for IntraServe.

---

## Architecture & Modules (`src/`)

- **Entry & App Factory:** [src/server.js](src/server.js) boots config and database connectivity; [src/app.js](src/app.js) builds the Express app (`helmet`, `cors`, `16kb` strict JSON limit, `cookie-parser`, `/health`, and `/api/*` routers).
- **Database & Transactions:** [src/db.js](src/db.js) manages Mongoose connection and `withTransaction()` for atomic multi-document operations.
- **Models (`src/models/`):**
  - [User.js](src/models/User.js) — Accounts, `bcryptjs` password hashes (`select: false`), `sessionVersion`, `assignmentRevision`, and `accountHistory`.
  - [Ticket.js](src/models/Ticket.js) — Tickets, categories, lifecycle statuses, `statusHistory`, `assignmentHistory`, and query/text indexes.
  - [Comment.js](src/models/Comment.js) — Ticket discussion entries ordered chronologically.
- **Domain Modules:**
  - `src/auth/` — `csrf.js` (HMAC-SHA256 + `timingSafeEqual` + `Origin` check), `service.js` (Zod login validation, JWT signing/verification), `routes.js` (`/csrf`, `/login` with rate limiting, `/logout`, `/me`).
  - `src/tickets/` — `service.js` (role isolation via `scopeFilter`, ticket creation, transactional assignment/reassignment, lifecycle transitions with mandatory reopen reasons, comments) and `routes.js`.
  - `src/users/` — `service.js` (admin user creation, paginated directory search, transactional activation/deactivation with unresolved-ticket protection) and `routes.js`.
  - `src/dashboard/` — `service.js` (MongoDB aggregation scoped by `scopeFilter`) and `routes.js`.
- **Middleware (`src/middleware/`):** [requireAuth.js](src/middleware/requireAuth.js) and [errorHandler.js](src/middleware/errorHandler.js).

---

## Security & Validation Summary

- **JWT Cookies (`intraserve_session`):** `httpOnly: true`, `sameSite: "lax"`, `secure: true` in production, 15-minute expiration, verified against `User.isActive` and `User.sessionVersion`.
- **CSRF (`intraserve_csrf` + `X-CSRF-Token`):** Required on all `POST` and `PATCH` routes; verifies matching cookie/header, valid HMAC signature, and exact `Origin === CLIENT_ORIGIN`.
- **Validation:** Strict Zod schemas (`.strict()`) reject unexpected fields and prevent MongoDB operator injection or mass assignment.
- **Rate Limiting:** `POST /api/auth/login` limits requests to 10 per 15-minute window.

---

## Environment Variables (`server/.env`)

Copy `server/.env.example` to `server/.env` and configure:
- Required: `NODE_ENV`, `PORT`, `MONGO_URI`, `CLIENT_ORIGIN`, `JWT_SECRET` (>=32 chars), `CSRF_SECRET` (>=32 chars)
- Required for seeding: `SEED_ADMIN_NAME`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` (>=12 chars)
- Optional demo seeding (non-production only): `DEMO_ACCOUNTS_ENABLED`, `DEMO_EMPLOYEE_*`, `DEMO_SUPPORT_*`

---

## Commands

Run from the repository root (`--prefix server`) or inside `server/`:

```bash
# Install dependencies
npm install --prefix server

# Seed initial administrator
npm run seed:admin --prefix server

# Optional: seed demo employee & support accounts (requires DEMO_ACCOUNTS_ENABLED=true)
npm run seed:demo --prefix server

# Syntax-check all backend source files
npm run check --prefix server

# Run backend unit, API, security, and transaction test suite (39 tests)
npm test --prefix server

# Start API server (default port 4000)
npm start --prefix server
```
