# IntraServe Frontend (`client/`)

React + TypeScript + Vite single-page application for IntraServe.

---

## Architecture & Routing

The frontend separates API communication, authentication state, reusable UI primitives, and role-specific pages:

- **Entry & Routing:** [src/main.tsx](src/main.tsx) and [src/App.tsx](src/App.tsx)
  - `/login` — Public sign-in workspace ([`LoginPage`](src/pages/LoginPage.tsx))
  - `/dashboard` — Role-scoped statistics & recent tickets ([`DashboardPage`](src/pages/DashboardPage.tsx))
  - `/tickets` — URL-synced search, filters, and pagination ([`TicketsPage`](src/pages/TicketsPage.tsx))
  - `/tickets/new` — Employee-only ticket submission ([`NewTicketPage`](src/pages/NewTicketPage.tsx))
  - `/tickets/:id` — Ticket detail, discussion thread, status/assignment actions, and audit trails ([`TicketDetailPage`](src/pages/TicketDetailPage.tsx))
  - `/users` — Administrator-only user directory, account creation, and activation/deactivation ([`UsersPage`](src/pages/UsersPage.tsx))

---

## Authentication & API Client

- **Session state:** [src/context/AuthContext.tsx](src/context/AuthContext.tsx) checks the active HTTP-only cookie session on startup via `GET /api/auth/me` and handles login/logout transitions.
- **Route guards:** [src/components/ProtectedRoute.tsx](src/components/ProtectedRoute.tsx) redirects unauthenticated visitors to `/login` and redirects unauthorized roles back to `/dashboard`.
- **CSRF-aware HTTP client:** [src/lib/api.ts](src/lib/api.ts) always sends `credentials: "include"`, caches/fetches the `intraserve_csrf` token from `GET /api/auth/csrf`, attaches `X-CSRF-Token` on `POST`/`PATCH` calls, retries once on `CSRF_REJECTED`, and converts backend error payloads into `ApiClientError`.

---

## Shared Components & Styling

- [AppLayout.tsx](src/components/AppLayout.tsx) — Sticky top navigation bar with role-filtered destinations and mobile menu drawer.
- [StatusBadge.tsx](src/components/StatusBadge.tsx) — Semantic status indicators for `Open`, `Assigned`, `In Progress`, `Resolved`, and `Closed`.
- [PaginationControls.tsx](src/components/PaginationControls.tsx) — Server-backed pagination controls synced to URL search params.
- [FeedbackBanner.tsx](src/components/FeedbackBanner.tsx) & [PageStates.tsx](src/components/PageStates.tsx) — Accessible alert/status banners, skeleton loading rows, and empty states.
- **Styling (`src/styles/`):** `tokens.css` (OKLCH color tokens, spacing/type scales), `base.css` (accessible focus rings, reduced-motion support), and `app.css` (component classes + Tailwind CSS v4).

---

## Environment Variables

Copy `.env.example` to `.env` if overriding the default backend API URL:

```env
VITE_API_BASE_URL=http://localhost:4000
```

---

## Commands

Run from the repository root (`--prefix client`) or inside `client/`:

```bash
# Install dependencies
npm install --prefix client

# Start Vite development server (http://localhost:5173, strictPort: true)
npm run dev --prefix client

# Type-check only
npm run typecheck --prefix client

# Run Vitest + React Testing Library workflow tests
npm test --prefix client

# Strict TypeScript build + Vite production bundle
npm run build --prefix client

# Preview production bundle on port 5173
npm run preview --prefix client
```
