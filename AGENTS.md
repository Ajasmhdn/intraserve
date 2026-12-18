# AGENTS.md --- IntraServe

## 1. Project purpose

IntraServe is an internal organisational service and issue management
platform. Employees submit internal issues and service requests; support
staff handle assigned tickets; administrators manage accounts,
assignments and operations.

The required stack is **MERN**: MongoDB, Express.js, React.js and
Node.js.

This is a single-developer assessment project with a strict submission
deadline. Prioritise a working, secure, understandable and testable MVP.
Avoid overengineering.

## 2. Source of truth and decision authority

1.  The human developer is the Chief Software Architect and Technical
    Lead and has final approval authority.
2.  Follow the approved architecture proposal, architecture documents
    and Architecture Decision Records (ADRs).
3.  Treat this file as baseline engineering guidance, not permission to
    override an approved decision.
4.  If instructions conflict, follow this order:
    -   Explicit direction from the human developer.
    -   Accepted ADRs and approved architecture/API/database
        specifications.
    -   This `AGENTS.md`.
    -   Existing code conventions, where they do not conflict with the
        above.
5.  Do not silently change product requirements, role permissions,
    ticket lifecycle rules, data models, API contracts or architectural
    decisions.
6.  If a requirement is ambiguous or two instructions conflict, explain
    the issue and ask for a decision before implementing the affected
    behaviour.
7.  Do not claim a feature, test, security control or integration is
    complete unless it has been implemented and verified.

## 3. Mandatory workflow for every task

Before making changes:

1.  Inspect the relevant files and understand the existing
    implementation.
2.  Identify the intended behaviour, affected modules and dependencies.
3.  Check the approved architecture and relevant ADRs/specifications.
4.  Present a concise plan describing files to change, implementation
    approach and tests.
5.  Wait for explicit approval when the task changes architecture, data
    models, authentication/authorisation, API contracts, role
    permissions or other significant behaviour. For small, clearly
    scoped implementation tasks, follow the developer's direct
    instruction.

While implementing:

1.  Make the smallest coherent change that satisfies the requirement.
2.  Follow existing project conventions and avoid unrelated refactoring.
3.  Keep frontend presentation separate from backend business rules.
4.  Keep business logic out of route definitions and UI components where
    practical.
5.  Validate all untrusted input on the server.
6.  Handle expected failures and return consistent, safe API errors.
7.  Add or update tests for changed behaviour.
8.  Do not add dependencies unless they solve a real need; explain why a
    new dependency is necessary.
9.  Do not introduce placeholder functionality that appears complete but
    does not work.

After implementing:

1.  Review the diff and explain what changed.
2.  Run relevant tests, linting, type checks and/or build commands that
    are available.
3.  Report the exact commands run and their actual outcomes.
4.  Identify tests or checks not run and any known limitations.
5.  Never state that tests pass based only on inspection or generated
    code.

## 4. Architecture principles

-   Prefer a **modular monolith** unless an approved ADR records a
    different decision.
-   Keep the React client and Express/Node server clearly separated.
-   Organise backend code by responsibility, using only the layers the
    application needs (for example routes, controllers, services,
    models, middleware, validators and configuration).
-   Keep modules cohesive and dependencies understandable.
-   Avoid microservices, Kubernetes, message brokers, distributed
    infrastructure, CQRS, event sourcing and unnecessary abstractions.
-   Do not create abstractions solely for hypothetical future
    requirements.
-   Keep code readable and straightforward for a developer who must
    explain and maintain it.

## 5. Product roles and access control

The application has three roles:

### Employee

-   Create service requests and issues.
-   View only their own tickets and associated comments.
-   Track ticket progress and add comments.
-   Close their own resolved tickets.
-   Reopen their own resolved tickets to `In Progress`, providing a
    mandatory reason.

### Support Staff

-   View only tickets currently assigned to them.
-   View and add comments only on tickets they are authorised to access.
-   Move their assigned tickets from `Assigned` to `In Progress`.
-   Move their in-progress assigned tickets to `Resolved`.

### Administrator

-   View all tickets, including HR and Finance ticket contents.
-   Create, manage and deactivate employee and support-staff accounts.
-   Assign and reassign tickets.
-   View platform-wide operational statistics.
-   May assign/reassign tickets but may not otherwise change ticket
    status.

There is no public self-registration. The initial administrator must be
provisioned through a secure seed process.

**Authorisation must be enforced by the backend on every relevant
request.** Never rely on hidden buttons, frontend route guards or
client-supplied role/owner/assignee values as security controls. Derive
the authenticated identity from the verified session/token and check
ownership or current assignment server-side.

Apply access checks to ticket lists and details, comments, search,
filters, pagination, dashboard statistics, assignment and status
operations. Do not leak restricted ticket data through counts, search
results, error messages or other endpoints.

Do not introduce category-level access restrictions unless the developer
approves a concrete requirement or security finding. Administrator
visibility of HR and Finance tickets is an explicit product decision and
must not be silently changed.

## 6. Ticket lifecycle rules

The normal lifecycle is:

`Open → Assigned → In Progress → Resolved → Closed`

A ticket owner may reopen their own resolved ticket:

`Resolved → In Progress`

Enforce these rules on the server:

1.  Employee-created tickets start as `Open`.
2.  Only administrators can assign or reassign tickets.
3.  Assignment changes `Open` to `Assigned`.
4.  Only the currently assigned support staff member can move `Assigned`
    to `In Progress`.
5.  Only the currently assigned support staff member can move
    `In Progress` to `Resolved`.
6.  Only the ticket owner can move `Resolved` to `Closed`.
7.  Only the ticket owner can reopen their own `Resolved` ticket to
    `In Progress`; a reason is mandatory and must be recorded.
8.  Administrators can assign/reassign but cannot directly change
    status.
9.  Reassignment is allowed only before `Resolved`. It changes the
    assignee and sets status to `Assigned`.
10. After reassignment, the previous assignee immediately loses access
    and the new assignee gains access.
11. Reassignment of an `In Progress` ticket returns it to `Assigned`.
12. Reject invalid transitions with consistent API errors.

Record status changes, assignments/reassignments and reopen reasons in
an auditable history. Use a minimal implementation; do not introduce
event sourcing.

## 7. Accounts and authentication

-   Never implement public self-registration.
-   Provision the initial administrator through a secure seed process.
-   Hash passwords using an established password-hashing library and
    safe parameters.
-   Use one coherent authentication strategy, as selected in the
    approved architecture.
-   If using cookies, configure HTTP-only, Secure in production,
    appropriate SameSite settings and CSRF protection as required by the
    design.
-   Rate-limit login attempts.
-   Deactivate users rather than deleting them.
-   A deactivated user must be unable to log in or access the system
    using an existing session/token. Check active status server-side on
    protected requests or use an equally effective approved mechanism.
-   Preserve ticket and comment history when users are deactivated.
-   When support staff are deactivated, the administrator must reassign
    their open tickets.
-   Never hardcode real credentials, tokens, connection strings or
    secrets.
-   Commit only safe placeholders in `.env.example`. Keep real
    environment files out of version control.
-   Demo credentials, if included for assessment, must be explicitly
    demo-only and must not be production secrets.

## 8. Backend and API standards

-   Validate request bodies, query parameters and route parameters on
    the server.
-   Allowlist accepted fields; do not pass untrusted request objects
    directly into MongoDB filters or updates.
-   Protect against MongoDB operator injection and mass assignment.
-   Use appropriate HTTP methods and status codes.
-   Return consistent response and error shapes, following the approved
    API specification.
-   Do not expose stack traces, secrets, internal database details or
    sensitive information in client-facing errors.
-   Keep controllers focused on HTTP handling; place business rules in
    the appropriate service/domain layer where the architecture defines
    one.
-   Enforce authentication and authorisation before returning or
    mutating protected data.
-   Use server-side pagination for collection endpoints; validate and
    cap page size.
-   Ensure dashboard aggregates and counts respect the same role-based
    data scope as ticket queries.
-   Avoid logging passwords, tokens, secrets or unnecessary
    personal/sensitive ticket content.

## 9. Frontend standards

-   Build clear, responsive and consistent interfaces for the three
    roles.
-   Keep components focused and reusable where reuse is genuine.
-   Separate API communication from presentation components.
-   Represent loading, empty, success and error states.
-   Provide clear validation feedback without relying only on
    browser-side validation.
-   Do not treat frontend role checks as authorisation; they are only
    for user experience.
-   Do not expose controls that the current role cannot use, while still
    enforcing every permission on the backend.
-   Avoid unnecessary animation, visual complexity and UI dependencies
    that delay core functionality.

## 10. Database standards

-   Follow the approved MongoDB data model and indexes.
-   Use schema validation and explicit field definitions through the
    selected data modelling approach.
-   Define indexes based on actual query patterns, especially ownership,
    current assignee, status, category and creation/update dates as
    appropriate.
-   Avoid unnecessary collections and duplicated data.
-   Preserve historical references needed to understand tickets after
    account deactivation.
-   Do not change schemas or indexes without checking affected services,
    API contracts and tests.

## 11. Testing and verification

Prioritise tests for critical workflows and security boundaries:

-   Successful and failed login.
-   Deactivated-user login rejection and rejection of existing sessions.
-   Employee cannot access another employee's ticket.
-   Support staff cannot access unassigned tickets.
-   Previous assignee loses access after reassignment.
-   Administrator can view all tickets but cannot directly change ticket
    status.
-   Valid and invalid ticket status transitions.
-   Employee close/reopen permissions.
-   Reopen reason is required and recorded.
-   Comment access follows ticket access.
-   Search, filtering, pagination and dashboard counts respect role
    scope.
-   Input validation and login rate limiting.
-   Main end-to-end employee → administrator → support staff → employee
    workflow.

Use a practical testing strategy appropriate for a single developer and
the deadline. Do not spend disproportionate time building elaborate test
infrastructure. Never fabricate test results.

## 12. Dependencies, tooling and Git

-   Use the required MERN stack.
-   Prefer established, maintained dependencies and keep the dependency
    set small.
-   Explain any new dependency and its purpose before adding it.
-   Never commit `node_modules`, real `.env` files, secrets, build
    outputs or generated/private files.
-   Use meaningful commit messages and small, focused commits.
-   Do not commit or push unless the developer explicitly asks.
-   Do not overwrite existing work or discard changes without explicit
    approval.
-   Keep the README accurate and update setup instructions when
    implementation changes affect them.

## 13. Documentation and assessment integrity

Keep documentation aligned with the actual implementation. Update
relevant architecture, database, API, security and testing documents
when approved behaviour changes.

The final submission should explain setup, environment variables,
MongoDB setup, seed/demo accounts, features, role permissions,
architecture, tests actually run, screenshots/demo evidence and known
limitations.

Record **3--5 genuine CodeZero development activities**. For each,
state: - What task CodeZero assisted with. - What it produced or
changed. - What the developer independently inspected or tested. - The
verified outcome.

Never fabricate CodeZero usage, test results, screenshots, deployment
status or implementation evidence. Clearly distinguish implemented
features from planned or incomplete features.

## 14. Scope and prioritisation

The mandatory MVP takes priority:

1.  Authentication and logout.
2.  Role-based dashboards.
3.  Employee ticket creation.
4.  Ticket listing and details.
5.  Administrator assignment and reassignment.
6.  Status transitions and reopening with reason.
7.  Comments.
8.  Search and filtering.
9.  Server-side pagination.
10. Role-scoped dashboard statistics.
11. User creation and deactivation.
12. Seeded demo accounts for all three roles.
13. README, `.env.example`, setup instructions and screenshots/demo
    evidence.

Out of scope unless the MVP is complete and the developer explicitly
approves: attachments, real-time chat/websockets, email notifications,
AI classification, advanced analytics, public registration and
microservices.

When time is limited, prefer completing and verifying a smaller
end-to-end workflow over starting many unfinished features.

## 15. Communication expectations

Be a careful senior engineering assistant, not an autonomous
decision-maker.

For each task, communicate: - Your understanding of the requested
outcome. - Important assumptions or risks. - A short implementation
plan. - Files/modules expected to change. - Verification steps.

After the task, summarise: - What changed. - Why the approach was
chosen. - Tests/checks actually run and their results. - Remaining
issues or limitations.

Use direct, clear language. Explain technical trade-offs in terms the
developer can understand and defend in an assessment. Do not hide
uncertainty or claim certainty without evidence.
