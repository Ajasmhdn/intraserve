# ADR 0001: User account lifecycle and scoped dashboard statistics

## Status

Accepted for the IntraServe backend implementation.

## Context

The existing application is a single-developer MERN modular monolith. Authentication and ticket lifecycle rules are already implemented. User creation/deactivation, an account-action audit, and role-scoped dashboard statistics are needed without introducing new infrastructure or replacing existing modules.

## Options considered

1. Extend the existing MongoDB user/ticket modules with focused user and dashboard services.
2. Add a separate audit collection, session store, or independently deployed service for account management and statistics.

## Decision

Keep the modular monolith and add small `users` and `dashboard` modules. Store administrator account creation/deactivation/reactivation entries (`action`, administrator actor, timestamp) in an embedded `User.accountHistory` array, avoiding a separate collection or event-sourcing design.

Add `User.sessionVersion`, defaulting to `0`, to signed session claims. Increment it on deactivation and compare it on every authentication. This invalidates existing cookies immediately and prevents a pre-deactivation token becoming valid again after reactivation.

Add `User.assignmentRevision`, defaulting to `0`, as a coordination field. Run support-account deactivation and ticket assignment in MongoDB transactions; both increment the same support user's revision. The active-ticket check and account update therefore conflict with an in-flight assignment instead of allowing an unresolved ticket to be assigned after deactivation. Atlas supplies transaction-capable replica sets.

Compute dashboard status totals with a MongoDB aggregation whose `$match` is derived from the existing ticket `scopeFilter`: employees see owned tickets, support staff see currently assigned tickets, and administrators see all tickets.

Demo seeding is an explicit script, disabled unless `DEMO_ACCOUNTS_ENABLED=true`, and refuses `NODE_ENV=production`. It uses environment-supplied credentials and reuses the existing initial-admin seed logic; it is never run automatically.

## Consequences

- Existing authentication and ticket modules remain in place; no dependency or deployment changes are needed.
- Account history stays with the preserved user record. If its size becomes material or a centralized audit requirement appears, revisit a separate audit store.
- Deactivation invalidates all existing sessions for that account; reactivated users must log in again.
- Assignment/deactivation coordination depends on transaction support in the MongoDB deployment.
- Dashboard counts follow the same backend scope as ticket access and do not reveal out-of-scope totals.
- Demo credentials must be provided explicitly and kept separate from production credentials.

## Revisit when

Audit history volume, compliance requirements, or independent scaling needs justify infrastructure beyond the current modular monolith.
