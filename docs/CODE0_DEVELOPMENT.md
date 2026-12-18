## Overview

Code0 (VS Code Extension) was used as the AI development assistant throughout the IntraServe development process, supporting planning, design, implementation, integration, testing, debugging, and documentation. Key architectural decisions, implementation changes, and test results were independently reviewed and verified during development.

## Code0 Contributions

1. **Project planning and requirements:** Assisted with analysing the assessment requirements, defining the application scope, identifying the three user roles, and organising the work into implementation phases.
2. **Architecture and database design:** Supported the modular MERN architecture, MongoDB/Mongoose data model, indexes, ticket lifecycle, and account-management design.
3. **Backend development:** Assisted with Express API implementation, authentication and CSRF protection, role-based access control, ticket operations, user management, and dashboard functionality.
4. **Frontend development and integration:** Supported the React application structure, page and component planning, API integration, and alignment of frontend workflows with backend permissions.
5. **Testing, debugging, and documentation:** Assisted with preparing backend tests, resolving development and database connectivity issues, checking frontend integration, and preparing setup, API, architecture, and testing documentation.

## Verification Summary

The implementation was checked through the following project results:

- Backend syntax check: **PASS** (20 files).
- Backend tests: **39 / 39 PASS** (using in-memory model/session stubs).
- Frontend tests: **7 / 7 PASS** (using mocked `fetch`).
- Frontend production build and TypeScript check: **PASS**.
- MongoDB Atlas read-only connectivity check: **PASS**.
- Browser workflow checks were performed against the Vite preview and Express API using in-memory adapters. Full automated end-to-end testing against the live Atlas database was not performed.

