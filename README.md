# IntraServe

**IntraServe** is an internal organisational service and ticket management platform built with the **MERN** stack (MongoDB, Express.js, React, Node.js) and TypeScript. It gives employees a structured channel to raise internal requests, administrators a controlled triage and account-provisioning workspace, and support staff a focused queue to resolve assigned issues with a complete audit trail.

---

## Table of Contents

1. [Problem Statement & Objectives](#problem-statement--objectives)
2. [Key Features & Role-Based Functionality](#key-features--role-based-functionality)
3. [Technology Stack](#technology-stack)
4. [Architecture Overview](#architecture-overview)
5. [Project Structure](#project-structure)
6. [Application Screenshots](#application-screenshots)
7. [Authentication & Security Overview](#authentication--security-overview)
8. [Database Design Overview](#database-design-overview)
9. [Installation & Setup](#installation--setup)
10. [Testing Summary](#testing-summary)
11. [Code0 AI Development Experience](#code0-ai-development-experience)
12. [Known Limitations & Future Improvements](#known-limitations--future-improvements)
13. [Credits](#credits)

---

## Problem Statement & Objectives

Internal service requests in growing organisations often arrive through ad-hoc messages or emails, making it hard to track ownership, enforce access boundaries for sensitive requests (such as HR or Finance), or verify when an issue was resolved or reopened.

**Objectives:**
- Provide a single, role-scoped internal ticketing workflow from submission through verified closure.
- Enforce strict server-side isolation so employees see only their own tickets and support staff see only tickets currently assigned to them.
- Restrict account provisioning to administrators (no public self-registration) with safe deactivation rules and immediate session invalidation.
- Keep the codebase structured as a clean, testable modular monolith that another engineering team can understand, audit, and maintain.

---

## Key Features & Role-Based Functionality

### Employee
- Authenticate via HTTP-only cookie sessions with CSRF protection.
- View personal dashboard ticket counts (`GET /api/dashboard/stats`) and recent tickets.
- Submit service requests across six categories (`IT Support`, `Human Resources`, `Administration`, `Infrastructure and Maintenance`, `Finance`, `General Requests`).
- Search, filter by status or category, and paginate owned tickets with URL-synced query state.
- View ticket details, discussion thread, status history, and assignment history, and post comments.
- Confirm closure (`Resolved -> Closed`) or reopen a resolved ticket (`Resolved -> In Progress`) with a mandatory reason.

### Support Staff
- View scoped dashboard statistics and an assigned ticket queue.
- Inspect assigned ticket details, read/post comments, and view status and assignment history.
- Advance ticket status (`Assigned -> In Progress -> Resolved`).
- Immediately lose access to a ticket if an administrator reassigns it to another specialist.

### Administrator
- View organisation-wide dashboard statistics and browse all tickets (including HR and Finance).
- Assign `Open` tickets and reassign unresolved tickets (`Open`, `Assigned`, or `In Progress`) to active support staff (`PATCH /api/tickets/:id/assignment`).
- Read ticket details, comments, and audit history (administrators cannot directly transition ticket status or post comments).
- Provision employee and support accounts (`POST /api/users`), filter/search/paginate users (`GET /api/users`), and deactivate or reactivate non-admin accounts (`PATCH /api/users/:id/status`).
- Protected against deactivating support staff who still hold unresolved assigned tickets (`409 ACTIVE_TICKETS_REMAIN`).

---

## Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend (`client/`)** | React 19, TypeScript 5.8, Vite 7, Tailwind CSS v4, React Router 7, Lucide icons |
| **Backend (`server/`)** | Node.js, Express 5, Mongoose 9, MongoDB Atlas, Zod 4, `jsonwebtoken`, `bcryptjs`, `helmet`, `cors`, `cookie-parser`, `express-rate-limit` |
| **Testing** | Node.js built-in test runner (`node --test`), Vitest 3, React Testing Library, `jsdom` |

---

## Architecture Overview

IntraServe uses a **modular monolith** architecture with clear separation between the React SPA (`client/`) and the Express REST API (`server/`). Business rules, state transitions, role scoping, and MongoDB transactions live in backend service modules (`server/src/*/service.js`), never inside route handlers or React components. Key backend design decisions are recorded in [ADR 0001](docs/adr/0001-user-account-lifecycle-and-dashboard.md).

```mermaid
flowchart LR
    Browser["React + TypeScript SPA (client/, Vite :5173)"]
    API["Express 5 REST API (server/, :4000)"]
    Auth["auth/ (JWT cookie, HMAC CSRF, rate limit)"]
    Tickets["tickets/ (lifecycle, assignment, comments)"]
    Users["users/ (account provisioning, deactivation)"]
    Dash["dashboard/ (scoped aggregations)"]
    DB[("MongoDB Atlas (intraserve)")]

    Browser -->|"HTTPS/HTTP fetch + credentials: include + X-CSRF-Token"| API
    API --> Auth
    API --> Tickets
    API --> Users
    API --> Dash
    Auth --> DB
    Tickets --> DB
    Users --> DB
    Dash --> DB
```

---

## Project Structure

```text
intraserve/
├── client/                     # React + TypeScript + Vite frontend
│   ├── src/
│   │   ├── components/         # AppLayout, ProtectedRoute, StatusBadge, PaginationControls, FeedbackBanner, PageStates
│   │   ├── context/            # AuthContext session bootstrap & login/logout state
│   │   ├── lib/                # CSRF-aware API client (api.ts) and display formatters (format.ts)
│   │   ├── pages/              # LoginPage, DashboardPage, TicketsPage, NewTicketPage, TicketDetailPage, UsersPage
│   │   ├── styles/             # Design tokens (tokens.css, base.css, app.css)
│   │   ├── test/               # Vitest + React Testing Library workflow tests
│   │   └── types/              # TypeScript API contracts
│   ├── .env.example
│   ├── package.json
│   └── README.md
├── server/                     # Node.js + Express + Mongoose backend
│   ├── src/
│   │   ├── auth/               # CSRF HMAC verification, login/logout/me routes, JWT service
│   │   ├── config/             # Zod-validated environment configuration (env.js)
│   │   ├── dashboard/          # Role-scoped aggregation pipeline
│   │   ├── middleware/         # requireAuth and centralized errorHandler
│   │   ├── models/             # User, Ticket, Comment Mongoose schemas & indexes
│   │   ├── tickets/            # Ticket CRUD, atomic assignment, status transitions, comments
│   │   ├── users/              # Admin user management & transaction-guarded deactivation
│   │   ├── app.js              # Express app factory (CORS, Helmet, JSON limit, routes)
│   │   ├── db.js               # MongoDB connection and transaction helper
│   │   ├── seed-admin.js       # Initial administrator seeding script
│   │   ├── seed-demo.js        # Optional non-production demo seeding script
│   │   └── server.js           # HTTP server startup and graceful shutdown
│   ├── test/                   # 39 backend unit, API, security, and transaction tests
│   ├── .env.example
│   └── README.md
├── docs/
│   ├── adr/0001-user-account-lifecycle-and-dashboard.md
│   ├── screenshots/            # Live UI screenshots across roles
│   ├── API.md                  # Complete REST API specification
│   └── TESTING.md              # Verification scope, results, and limitations
├── .env.example
├── .gitignore
├── AGENTS.md
├── CODEBASE.md                 # Engineering architecture & code guide
├── SETUP.md                    # Step-by-step installation & execution guide
└── README.md
```

---

## Application Screenshots

The screenshots below were captured from the live Vite frontend connected to the Express API server (using in-memory model adapters for the UI capture session):

| Workflow | Screenshot |
| --- | --- |
| **Sign-in Workspace** | ![IntraServe Sign-in](docs/screenshots/01-login.png) |
| **Employee — Ticket Detail After Creation** | ![Employee Ticket Detail](docs/screenshots/02-employee-ticket-detail.png) |
| **Administrator — Operations Dashboard** | ![Administrator Dashboard](docs/screenshots/03-admin-dashboard.png) |
| **Administrator — User Directory** | ![Administrator User Directory](docs/screenshots/04-admin-users.png) |
| **Administrator — Assignment & Audit History** | ![Admin Assigned Ticket](docs/screenshots/05-admin-assigned-ticket.png) |
| **Support Staff — Resolution & Discussion** | ![Support Resolved Ticket](docs/screenshots/06-support-resolved-ticket.png) |

---

## Authentication & Security Overview

- **HTTP-only JWT session cookie (`intraserve_session`):** Issued on `POST /api/auth/login` with a 15-minute expiry (`issuer: "intraserve"`, `audience: "intraserve-web"`), `httpOnly: true`, `sameSite: "lax"`, and `secure: true` in `production`. No tokens are stored in `localStorage` or `sessionStorage`.
- **HMAC-signed double-submit CSRF protection (`intraserve_csrf` + `X-CSRF-Token`):** All `POST` and `PATCH` routes verify the origin against `CLIENT_ORIGIN`, match the cookie and header values, and validate the HMAC-SHA256 signature with `timingSafeEqual`.
- **Session invalidation on deactivation:** Every user document stores `sessionVersion` (checked on every `authenticate` call) and `isActive`. Deactivating a user increments `sessionVersion`, immediately rejecting any active cookie.
- **Rate limiting & strict input validation:** `POST /api/auth/login` is rate-limited (10 requests per 15 minutes); all request bodies, params, and query strings use `.strict()` Zod schemas to prevent operator injection and mass assignment.
- **Security headers & CORS:** `helmet()` enabled, `x-powered-by` disabled, JSON payloads capped at `16kb`, and CORS restricted to `CLIENT_ORIGIN` with `credentials: true`.

---

## Database Design Overview

Three Mongoose collections store application data:
- **`User` (`server/src/models/User.js`):** `name`, unique lowercase `email`, `passwordHash` (`select: false`), `role` (`employee` | `support` | `admin`), `isActive`, `deactivatedAt`, `sessionVersion`, `assignmentRevision`, and embedded `accountHistory`.
- **`Ticket` (`server/src/models/Ticket.js`):** `title`, `description`, `category`, `status` (`Open` -> `Assigned` -> `In Progress` -> `Resolved` -> `Closed`), `owner` (`User` ref), `assignee` (`User` ref or `null`), embedded `statusHistory` (with optional `reason` on reopen), and `assignmentHistory`. Indexed for owner queries, assignee+status queues, category+status filters, and `$text` search on `title` and `description`.
- **`Comment` (`server/src/models/Comment.js`):** `ticket` (`Ticket` ref), `author` (`User` ref), `body`, indexed by `{ ticket: 1, createdAt: 1 }`.

Ticket assignment (`PATCH /api/tickets/:id/assignment`) and support-account deactivation (`PATCH /api/users/:id/status`) run inside **MongoDB transactions** (`server/src/db.js`) incrementing `User.assignmentRevision` so concurrent assignment and deactivation cannot leave an unresolved ticket assigned to a deactivated support account.

---

## Installation & Setup

Full step-by-step instructions (including MongoDB Atlas cluster & IP whitelist setup, environment variables, initial admin seeding, and troubleshooting) are in **[SETUP.md](SETUP.md)**.

Quick start after configuring `server/.env` and `client/.env`:

```bash
# Install dependencies
npm install --prefix server
npm install --prefix client

# Seed initial administrator (requires SEED_ADMIN_* in server/.env)
npm run seed:admin --prefix server

# Run backend API (http://localhost:4000) and frontend (http://localhost:5173)
npm start --prefix server
npm run dev --prefix client
```

---

## Testing Summary

Detailed coverage, commands, and mocked-vs-live boundaries are documented in **[docs/TESTING.md](docs/TESTING.md)**.

| Suite / Check | Command | Outcome | Notes |
| --- | --- | --- | --- |
| Backend syntax check | `npm run check --prefix server` | **PASS** (20 files) | `node --check` on all `server/src/*.js` entry points |
| Backend test suite | `npm test --prefix server` | **PASS** (39 / 39) | Unit, HTTP API, RBAC, CSRF, rate limit, transaction & seed tests (in-memory stubs) |
| Frontend test suite | `npm test --prefix client` | **PASS** (7 / 7) | Vitest + React Testing Library workflow tests (mocked `fetch`) |
| Frontend production build | `npm run build --prefix client` | **PASS** | `tsc -b` strict typecheck + `vite build` |
| MongoDB Atlas connection | Read-only `connectDatabase` + `ping` | **PASS** | Verified connection to `intraserve` database without mutating records |

---

## Code0 AI Development Experience

In accordance with assessment requirements, Code0 (VS Code Extension) was used across the backend planning and implementation phases, with every generated artifact independently audited and verified. Subsequent frontend development, integration testing, and documentation curation were completed in Google Antigravity after Code0/Claude Code usage limits were reached.

1. **Phase 1 — Authentication & Security Foundation** *(Code0 Plan `6b24a9e3aed68358e152a81e`, commit `f55d17f`)*
   - **Problem:** Build a secure, cookie-based authentication foundation without public registration or localStorage token exposure.
   - **How Code0 assisted:** Generated the Express app factory (`server/src/app.js`), Zod env loader (`server/src/config/env.js`), `User` model, HMAC-signed CSRF protection (`server/src/auth/csrf.js`), JWT session auth, and initial admin seeding (`server/src/seed-admin.js`).
   - **Independent verification:** Audited `timingSafeEqual` CSRF validation, `select("+passwordHash")`, `httpOnly`/`sameSite` cookie options, and `express-rate-limit` rules; verified all 9 tests in `server/test/auth.test.js`.
   - **Outcome:** Authentication and CSRF boundaries established and verified before any ticket routes were added.

2. **Phase 2 — Ticket Lifecycle, Assignment & Audit Trail** *(Code0 Plan `6b24ed141e966c2ba1d40ddf`, commit `2d72a9d`)*
   - **Problem:** Implement role-isolated ticket CRUD, administrator assignment/reassignment, strict status transitions, mandatory reopen reasons, and comment access control.
   - **How Code0 assisted:** Created `Ticket` and `Comment` schemas, `scopeFilter` isolation logic, `tickets/service.js` transition guards, and `tickets/routes.js`.
   - **Independent verification:** Inspected transition rules to confirm administrators cannot change statuses or post comments, former assignees lose access immediately after reassignment, and reopening from `Resolved` requires a reason; verified with `server/test/ticket.test.js` and `server/test/ticket-api.test.js`.
   - **Outcome:** Full ticket lifecycle enforced on the server and validated across unit and HTTP API tests.

3. **Phase 3 — User Account Lifecycle, Scoped Dashboard & Transaction Safety** *(Code0 Plan `6b24f79f9fdaa47ee65175f5`, commit `8063c79`)*
   - **Problem:** Add admin account provisioning, safe deactivation, role-scoped dashboard totals, and close a concurrency race between ticket assignment and support deactivation.
   - **How Code0 assisted:** Added `users/` and `dashboard/` modules, `withTransaction` in `server/src/db.js`, `User.sessionVersion` and `User.assignmentRevision` coordination, optional `seed-demo.js`, and [ADR 0001](docs/adr/0001-user-account-lifecycle-and-dashboard.md).
   - **Independent verification:** Reviewed transaction enlistment across `assignTicket` and `updateAccountStatus`, verified `ACTIVE_TICKETS_REMAIN` conflict handling, audited `.env` exclusion from Git, and ran `npm run check` + all 39 `npm test` assertions in `server/`.
   - **Outcome:** Backend completed, verified at 39/39 passing tests, and merged to `main` via PR #1.

---

## Known Limitations & Future Improvements

### Known Limitations
- **MongoDB Replica Set Requirement:** Transactions in `assignTicket` and `updateAccountStatus` require MongoDB Atlas or a local MongoDB replica set; standalone local `mongod` instances do not support multi-document transactions.
- **Actor Display Names for Non-Admins:** `GET /api/users` is restricted to administrators. Consequently, on ticket detail pages viewed by employees or support staff, other participants display as `"You"` (when matching the signed-in user) or `USR-XXXXXX` short IDs rather than full names.
- **In-Memory Rate Limiter:** `express-rate-limit` uses the default in-memory store, which resets on server restart and does not share counters across multiple API instances.
- **Search Matching Strategy:** Ticket search uses MongoDB `$text` indexing (word/stem matching), whereas user directory search uses case-insensitive regular expressions.
- **Live Atlas E2E Execution:** Backend and frontend test suites use in-memory/mocked adapters rather than mutating the live MongoDB Atlas cluster during automated test runs; full Atlas seeding and browser-against-Atlas execution remain an explicit operator verification step.

### Future Improvements
- Populate limited author/assignee display names (`name`, `role`) on ticket and comment API projections for authorized viewers so non-admins see readable participant names without opening `GET /api/users`.
- Add automated integration tests against an ephemeral MongoDB Memory Server / replica-set test container.
- Add pagination or filtering for ticket audit history and account history in the UI.
- Support optional file attachments and email notifications if requirements expand beyond MVP scope.

---

## Credits

- **Developer & Technical Lead:** Ajas Muhammed N (`Ajasmhdn`)
- **Reference Docs:** [CODEBASE.md](CODEBASE.md) · [SETUP.md](SETUP.md) · [docs/API.md](docs/API.md) · [docs/TESTING.md](docs/TESTING.md) · [ADR 0001](docs/adr/0001-user-account-lifecycle-and-dashboard.md)
