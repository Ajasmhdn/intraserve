# IntraServe Setup & Execution Guide

Follow these steps to install, configure, seed, and run IntraServe from a fresh clone.

---

## 1. Prerequisites

- **Node.js:** v20 or later recommended (verified locally on **Node v26.15.1** and **npm 11.21.3**).
- **MongoDB:**
  - **Recommended:** A **MongoDB Atlas** cluster (provides replica-set transaction support out of the box).
  - **Local alternative:** MongoDB running locally **as a replica set** (required because ticket assignment and support-account deactivation use MongoDB transactions).

---

## 2. MongoDB Atlas Setup & Network Access

1. Create a free or dedicated cluster in **MongoDB Atlas**.
2. Under **Database Access**, create a database user with read/write permissions for the `intraserve` database.
   - *Important:* These **MongoDB Atlas database credentials** (used inside `MONGO_URI`) are completely separate from your **IntraServe application administrator login** (`SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`).
3. Under **Network Access (IP Access List)**, add your machine's current public IP address (or the network CIDR you are running from). Without this, the backend will fail with a server-selection / IP whitelist error on startup.
4. Copy the Node.js connection string (`mongodb+srv://...`) and include the `/intraserve` database name before query parameters (for example, `mongodb+srv://<db_user>:<db_password>@<cluster>.mongodb.net/intraserve?retryWrites=true&w=majority`).

---

## 3. Environment Variable Configuration

### Backend (`server/.env`)
Create `server/.env` from `server/.env.example`:

```bash
cp server/.env.example server/.env
```

Edit `server/.env` with your local values (never commit `server/.env`):

| Variable | Requirement | Purpose |
| --- | --- | --- |
| `NODE_ENV` | `development`, `test`, or `production` | Controls cookie `Secure` flag and disables demo seeding in `production` |
| `PORT` | `1`–`65535` (default `4000`) | Port for the Express API |
| `MONGO_URI` | Non-empty MongoDB URI | Connection string for MongoDB Atlas or local replica set |
| `CLIENT_ORIGIN` | Valid URL (e.g. `http://localhost:5173`) | Allowed CORS origin and strict CSRF `Origin` header check |
| `JWT_SECRET` | Minimum **32** characters | Signs `intraserve_session` JWT cookies |
| `CSRF_SECRET` | Minimum **32** characters (distinct from `JWT_SECRET`) | HMAC key for `intraserve_csrf` tokens |
| `SEED_ADMIN_NAME` | Non-empty string | Initial administrator display name (used by seed scripts) |
| `SEED_ADMIN_EMAIL` | Valid email address | Initial administrator login email |
| `SEED_ADMIN_PASSWORD` | Minimum **12** characters | Initial administrator login password |

Optional variables for non-production demo seeding (`npm run seed:demo --prefix server`):

| Variable | Requirement | Purpose |
| --- | --- | --- |
| `DEMO_ACCOUNTS_ENABLED` | `true` or `false` (default `false`) | Must be `true` for `seed:demo` to create accounts |
| `DEMO_EMPLOYEE_NAME` / `EMAIL` / `PASSWORD` | Valid name, email, >=12-char password | Demo employee account (non-production only) |
| `DEMO_SUPPORT_NAME` / `EMAIL` / `PASSWORD` | Valid name, email, >=12-char password | Demo support staff account (non-production only) |

### Frontend (`client/.env`)
Create `client/.env` from `client/.env.example` (optional if using the default `http://localhost:4000`):

```bash
cp client/.env.example client/.env
```

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `http://localhost:4000` | Base URL of the IntraServe Express API |

> **Important:** `CLIENT_ORIGIN` in `server/.env` and the browser URL you open for the frontend (default `http://localhost:5173`) must match **exactly** (including protocol, host, and port), otherwise CORS and CSRF validation will reject requests.

---

## 4. Install Dependencies

From the repository root:

```bash
npm install --prefix server
npm install --prefix client
```

---

## 5. Seed Initial Administrator (and Optional Demo Accounts)

Create the initial administrator account in MongoDB (safe to re-run; idempotent):

```bash
npm run seed:admin --prefix server
```

*(Optional, development only)* To also seed demo `employee` and `support` accounts after setting `DEMO_ACCOUNTS_ENABLED=true` and `DEMO_*` values in `server/.env`:

```bash
npm run seed:demo --prefix server
```

---

## 6. Start Backend and Frontend

Run both processes in separate terminals from the repository root:

```bash
# Terminal 1 — Backend API
npm start --prefix server

# Terminal 2 — Frontend Vite dev server
npm run dev --prefix client
```

### Local URLs
- **Frontend UI:** `http://localhost:5173`
- **Backend API:** `http://localhost:4000`
- **Backend Health Check:** `http://localhost:4000/health` (returns `{"data":{"status":"ok"}}`)

---

## 7. Verification Commands

Run syntax checks, automated tests, and the frontend production build:

```bash
npm run check --prefix server
npm test --prefix server
npm test --prefix client
npm run build --prefix client
```

---

## 8. Troubleshooting

| Symptom | Likely Cause & Fix |
| --- | --- |
| `Invalid environment configuration: ...` on server start | Check `server/.env` for missing fields, `JWT_SECRET`/`CSRF_SECRET` under 32 characters, invalid `SEED_ADMIN_EMAIL`, or `SEED_ADMIN_PASSWORD` under 12 characters. |
| `Could not connect to any servers in your MongoDB Atlas cluster` | Your current IP address is not whitelisted in Atlas **Network Access**, or `MONGO_URI` credentials/cluster host are incorrect. |
| `Request could not be verified` (`403 CSRF_REJECTED`) | `CLIENT_ORIGIN` in `server/.env` does not match the browser origin (e.g., `127.0.0.1:5173` vs `localhost:5173`). Open the exact URL configured in `CLIENT_ORIGIN`. |
| Ticket assignment or support deactivation fails with transaction error locally | Local standalone `mongod` lacks replica-set transactions. Use MongoDB Atlas or start local MongoDB as a replica set. |
| `429 Too many login attempts` | Login rate limiter allows 10 attempts per 15 minutes per IP. Wait for the window to expire or restart the dev server. |
