# BloodBridge: full stack (React + Express + PostgreSQL)

Connects hospitals with nearby, compatible and eligible blood donors. All data lives in PostgreSQL.

Live App: https://web-dev-capstone-blood-bridge.onrender.com

## Setup
```bash
docker compose up -d postgres        # PostgreSQL (or point DATABASE_URL at your own / Neon / Supabase)
npm run setup                        # installs frontend + server deps
cp server/.env.example server/.env   # then fill in the values below
npm --prefix server run seed         # optional: creates demo data if SEED_DEMO=true (admin also auto-bootstraps on start)
npm run server                       # API on :4000
npm run dev                          # app on http://localhost:5173
npm test
```
Production (single container): `docker compose up --build` runs PostgreSQL 16 + builds the frontend + serves the Express API & SPA on port `4000`.

## Keys and services (`server/.env`)
| Need | Variable | Notes |
|---|---|---|
| Database | `DATABASE_URL`, `PGSSL=true` for managed hosts | required |
| Sessions | `JWT_SECRET` (32+ chars) | required |
| Location search | `GEOCODER=nominatim` (free, no key) or `geoapify` + `GEOAPIFY_API_KEY` | set `GEO_CONTACT_EMAIL` for Nominatim |
| Email | `RESEND_API_KEY` **or** `SMTP_HOST/USER/PASS`, plus `MAIL_FROM` | failed emails queue & retry automatically |
| Map | OpenStreetMap tiles | no key needed |
| First admin | `ADMIN_EMAIL`, `ADMIN_PASSWORD` | auto-bootstrapped on server startup |

## What is built
- **Auth & Security**: bcrypt passwords, `httpOnly` `bb_token` + `bb_csrf` double-submit CSRF tokens, global API rate limiting, role checks, email verification at signup, and forgot/reset password flow.
- **Profiles & Matching**: Donor and hospital profile editing, real location picker (GPS or address search), donor-configurable matching radius (`1–200` km), single-source rules (`shared/rules.json`), and last-donation date guard.
- **Live Alerts & Email Queue**: Multi-process Server-Sent Events via PostgreSQL `LISTEN`/`NOTIFY`, automatic re-alerts when a donor's rest period ends, and exponential-backoff email retry queue.
- **Hospital & Admin Tools**: Verification document & registration-number upload, admin user disable/delete, audit log, maps on both donor and hospital dashboards, PDF donation certificates with signatory & seal, and timezone-aware reports + CSV export.
- **Deployment & CI**: Multi-stage `Dockerfile`, `docker-compose.yml`, and `.github/workflows/ci.yml`.


## Live Deployment
- **Live App**: https://web-dev-capstone-blood-bridge.onrender.com
- **API Health**: https://web-dev-capstone-blood-bridge.onrender.com/api/health
- **GitHub Repository**: https://github.com/adityajha92899-code/WEB---DEV-CAPSTONE-Blood-Bridge-

## Test Accounts & How to Log In
1. Open https://web-dev-capstone-blood-bridge.onrender.com and click **Log in** at the top right.
2. Enter any of the credentials below (BloodBridge automatically opens the matching Donor, Hospital, or Admin dashboard):

| Role | Email | Password |
|---|---|---|
| **Donor** | `aarav@donor.test` | `Donor@123` |
| **Hospital** (Verified) | `citycare@hospital.test` | `Hospital@123` |
| **Admin** | `admin@bloodbridge.app` | `ChangeMe-Admin-123` |

*You can also click **Join** to register multiple new Donor or Hospital accounts with any unique email and 8+ character password.*

## Screenshots
[screenshots/landing.png]
[screenshots/donor.png]
[screenshots/hospital.png]
[screenshots/admin.png]
