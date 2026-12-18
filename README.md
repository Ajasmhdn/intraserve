# intraserve
A MERN-based internal service and issue management platform for organisations, enabling employees to submit requests and support teams to manage, assign, and resolve them.

## Backend account and dashboard APIs

Administrators manage employee and support accounts through `GET` and `POST /api/users`; `PATCH /api/users/:id/status` activates or deactivates an account. User listing is paginated. Support accounts cannot be deactivated while they have assigned tickets that are not Resolved or Closed. `GET /api/dashboard/stats` returns ticket totals scoped to the signed-in user's access.

Ticket assignment and support-account deactivation use MongoDB transactions; Atlas supports this, while local MongoDB must run as a replica set.

All three demo roles can be provisioned explicitly. Set `DEMO_ACCOUNTS_ENABLED=true`, provide `DEMO_EMPLOYEE_*` and `DEMO_SUPPORT_*` values plus the existing `SEED_ADMIN_*` values in the server environment, then run `npm run seed:demo --prefix server`. Seeding is disabled by default, refuses production mode, and never prints credentials. Use only disposable demo credentials; the script is not run automatically.

The account lifecycle and dashboard design decisions are recorded in [ADR 0001](docs/adr/0001-user-account-lifecycle-and-dashboard.md).
