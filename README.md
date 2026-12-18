# IntraServe

**IntraServe** is an internal company service and issue management platform built with the **MERN** stack (MongoDB, Express.js, React, Node.js) and TypeScript. Employees submit internal requests, administrators triage and assign tickets to support staff and manage user accounts, and support specialists progress assigned tickets through resolution with full audit history.

---

## Features & Role Workflows

### Employee
- Sign in and sign out via HTTP-only JWT cookie sessions with CSRF protection.
- View personal dashboard statistics (`GET /api/dashboard/stats`) and recent tickets.
- Submit new service requests across six internal categories (`IT Support`, `Human Resources`, `Administration`, `Infrastructure and Maintenance`, `Finance`, `General Requests`).
- Search, filter by status/category, and paginate personal tickets (URL-synced state).
- View ticket details, discussion comments, status history, and assignment history.
- Close `Resolved` tickets or reopen them (`Resolved -> In Progress`) with a mandatory reopen reason.
- Strict isolation: employees can only view and interact with their own tickets.

### Support Staff
- View scoped dashboard counts and assigned ticket queue.
- Open assigned ticket details, read and post comments, and inspect audit history.
- Advance ticket status (`Assigned -> In Progress -> Resolved`).
- Strict isolation: support staff can only access tickets currently assigned to them and lose access immediately upon reassignment.

### Administrator
- View organisation-wide dashboard statistics and browse all tickets.
- Assign `Open` tickets and reassign active tickets to active support specialists (`PATCH /api/tickets/:id/assignment`).
- Read ticket details, comments, and audit trails (administrators intentionally cannot change ticket statuses or post comments).
- Provision employee and support accounts (`POST /api/users`), search/filter/paginate the user directory (`GET /api/users`), and activate or deactivate accounts (`PATCH /api/users/:id/status`).
- Safeguards: support staff with unresolved assigned tickets cannot be deactivated (`409 ACTIVE_TICKETS_REMAIN`), and deactivating an account immediately invalidates existing sessions via `sessionVersion`.

---

## Tech Stack

- **Backend (`server/`):** Node.js, Express 5, MongoDB / Mongoose 9, Zod validation, `bcryptjs`, `jsonwebtoken`, `helmet`, `cors`, `cookie-parser`, `express-rate-limit`
- **Frontend (`client/`):** React 19, TypeScript, Vite 7, Tailwind CSS v4, React Router 7, Lucide icons
- **Testing & Verification:** Node built-in test runner (`node --test`) for backend unit/API/transaction tests; Vitest + React Testing Library for frontend workflow tests

---

## Application Architecture

IntraServe follows a **modular monolith** architecture with clear separation between the backend API (`server/`) and frontend SPA (`client/`):

```text
intraserve/
├── docs/
│   ├── adr/0001-user-account-lifecycle-and-dashboard.md
│   └── screenshots/
├── server/
│   ├── src/
│   │   ├── auth/        # CSRF double-submit + HMAC validation, JWT cookie auth, login rate limiting
│   │   ├── config/      # Zod-validated environment configuration
│   │   ├── dashboard/   # Role-scoped MongoDB aggregation stats
│   │   ├── middleware/  # requireAuth and centralized error handler
│   │   ├── models/      # User, Ticket, Comment Mongoose schemas & indexes
│   │   ├── tickets/     # Ticket CRUD, atomic assignment, lifecycle state machine, comments
│   │   ├── users/       # Admin user creation, listing, activation/deactivation
│   │   ├── app.js       # Express app factory
│   │   ├── db.js        # MongoDB connection and transaction helper
│   │   ├── seed-admin.js
│   │   └── seed-demo.js
│   └── test/            # 39 backend unit, API, security, and transaction tests
└── client/
    ├── src/
    │   ├── components/  # AppLayout, ProtectedRoute, StatusBadge, PaginationControls, FeedbackBanner
    │   ├── context/     # AuthContext session bootstrap & login/logout state
    │   ├── lib/         # CSRF-aware API client (credentials: include) and formatters
    │   ├── pages/       # Login, Dashboard, Tickets, NewTicket, TicketDetail, Users
    │   ├── styles/      # Design tokens (tokens.css, base.css, app.css)
    │   └── test/        # Frontend workflow tests
    ├── .env.example
    └── vite.config.ts
```

Key design decisions are documented in [ADR 0001](docs/adr/0001-user-account-lifecycle-and-dashboard.md).

---

## Setup & Installation

### Prerequisites
- **Node.js** 20+ (tested on Node v26.15.1) and **npm**
- **MongoDB Atlas** cluster (or a local MongoDB instance configured as a replica set, required for MongoDB transactions during ticket assignment and support-account deactivation)

### 1. Configure Environment Variables

**Backend (`server/.env`):**
Copy `server/.env.example` to `server/.env` and provide valid values:

```env
NODE_ENV=development
PORT=4000
MONGO_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/intraserve
CLIENT_ORIGIN=http://localhost:5173
JWT_SECRET=<at-least-32-random-characters>
CSRF_SECRET=<different-32-random-characters>
SEED_ADMIN_NAME=Demo Administrator
SEED_ADMIN_EMAIL=admin@example.test
SEED_ADMIN_PASSWORD=<at-least-12-characters>
```

Optional demo employee and support seeding (disabled by default, prohibited in `production`):

```env
DEMO_ACCOUNTS_ENABLED=true
DEMO_EMPLOYEE_NAME=Demo Employee
DEMO_EMPLOYEE_EMAIL=employee@example.test
DEMO_EMPLOYEE_PASSWORD=<at-least-12-characters>
DEMO_SUPPORT_NAME=Demo Support
DEMO_SUPPORT_EMAIL=support@example.test
DEMO_SUPPORT_PASSWORD=<at-least-12-characters>
```

**Frontend (`client/.env`):**
Copy `client/.env.example` to `client/.env` if overriding the API URL (defaults to `http://localhost:4000`):

```env
VITE_API_BASE_URL=http://localhost:4000
```

### 2. Install Dependencies

```bash
npm install --prefix server
npm install --prefix client
```

### 3. Seed Initial Accounts

Seed the initial administrator account:

```bash
npm run seed:admin --prefix server
```

Optionally seed demo employee and support accounts (requires `DEMO_ACCOUNTS_ENABLED=true` and `DEMO_*` variables in `server/.env`):

```bash
npm run seed:demo --prefix server
```

---

## Running the Application

Start the backend API and frontend development server in separate terminals:

```bash
# Terminal 1 — Backend API (http://localhost:4000)
npm start --prefix server

# Terminal 2 — Frontend Client (http://localhost:5173)
npm run dev --prefix client
```

Open `http://localhost:5173` in your browser and sign in with your seeded administrator, support, or employee credentials.

### Verification Commands

```bash
# Backend syntax checks & test suite (39 tests)
npm run check --prefix server
npm test --prefix server

# Frontend TypeScript check, production build & test suite
npm run build --prefix client
npm test --prefix client
```

---

## Screenshots

End-to-end screenshots captured from the live Express + React application:

| View | Preview |
| --- | --- |
| Sign-in Workspace | ![IntraServe Sign-in](docs/screenshots/01-login.png) |
| Employee Ticket Detail | ![Employee Ticket Detail](docs/screenshots/02-employee-ticket-detail.png) |
| Administrator Dashboard | ![Administrator Dashboard](docs/screenshots/03-admin-dashboard.png) |
| Administrator User Directory | ![Administrator User Directory](docs/screenshots/04-admin-users.png) |
| Ticket Assignment & Audit Trail | ![Assigned Ticket](docs/screenshots/05-admin-assigned-ticket.png) |
| Support Resolution & Comments | ![Resolved Ticket](docs/screenshots/06-support-resolved-ticket.png) |

---

## AI Development Experience — Code0 (CodeZero)

Code0 (VS Code Extension) was used across planning and backend implementation phases, with every output independently reviewed and verified through automated tests:

1. **Authentication & Security Foundation (Plan `6b24a9e3aed68358e152a81e`, commit `f55d17f`)**
   - **How Code0 helped:** Structured the Express app factory, Zod environment config, Mongoose `User` schema, HMAC-signed double-submit CSRF middleware, HTTP-only JWT session cookies, and login rate limiting.
   - **Independent verification:** Audited `server/src/auth/csrf.js` and `server/src/auth/service.js` for timing-safe signature comparison, `select("+passwordHash")`, and inactive-user rejection; verified with `server/test/auth.test.js`.
   - **Outcome:** All authentication and CSRF boundary checks passed without exposing credentials or tokens to browser storage.

2. **Ticket Lifecycle, Assignment & Audit History (Plan `6b24ed141e966c2ba1d40ddf`, commit `2d72a9d`)**
   - **How Code0 helped:** Implemented the `Ticket` and `Comment` schemas, role-scoped `scopeFilter`, status transition rules (`Open -> Assigned -> In Progress -> Resolved -> Closed`), mandatory reopen reasons, and embedded audit trails.
   - **Independent verification:** Checked role guards in `server/src/tickets/service.js` (ensuring admins cannot change statuses or comment, support loses access after reassignment, and reopen requires a reason) and verified with `server/test/ticket.test.js` and `server/test/ticket-api.test.js`.
   - **Outcome:** Complete role-enforced ticket lifecycle validated by unit and HTTP API tests.

3. **User Lifecycle, Scoped Dashboard & Transaction Safety (Plan `6b24f79f9fdaa47ee65175f5`, commit `8063c79`)**
   - **How Code0 helped:** Added `users` and `dashboard` modules, documented [ADR 0001](docs/adr/0001-user-account-lifecycle-and-dashboard.md), wired `withTransaction` with `assignmentRevision` and `sessionVersion` coordination to close a race condition between ticket assignment and support deactivation, and added `seed-demo.js`.
   - **Independent verification:** Executed `npm run check --prefix server` and `npm test --prefix server` (39/39 tests passing across auth, ticket, user, dashboard, transaction, and demo-seeding suites), and audited `.env` exclusion from Git.
   - **Outcome:** Transaction-safe backend verified with zero remaining test failures.

*(Note: After reaching Code0/Claude Code usage limits, the React + TypeScript frontend client and end-to-end integration tests were completed in Google Antigravity against the existing backend contracts.)*

---

## Known Limitations

- **MongoDB Replica Set Requirement:** Ticket assignment and support-account deactivation run inside MongoDB transactions; MongoDB Atlas provides replica sets by default, while local MongoDB deployments must run as a replica set.
- **Actor Labels for Non-Admin Users:** Because `GET /api/users` is intentionally restricted to administrators, ticket detail pages for employees and support staff display `"You"` for their own ID and short user reference codes (`USR-XXXXXX`) for other actors rather than querying the user directory.
- **MVP Scope:** File attachments, email notifications, real-time WebSockets, and public self-registration are intentionally excluded.
