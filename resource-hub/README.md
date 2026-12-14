# RESOURCE HUB

Campus resource sharing and student-to-student marketplace, built from the project synopsis
(`RESOURCE_HUB_Project_Synopsis.pdf`).

Students lend, borrow, buy and sell useful items. An administrator reviews reports, users and listings.

## How the synopsis maps to the app

| Synopsis section | In this app |
| --- | --- |
| 5.1 Registration and authentication | Register / sign in / sign out, bcrypt password hashes, signed HttpOnly session cookie, `student` and `admin` roles |
| 5.2 Resource listing | Create, edit, remove listings. Title, category, description, condition, photo upload, type (lend or sale), price or deposit |
| 5.3 Borrowing and lending | Borrow request with start date, due date and message. Lender accepts or rejects. Handover and return are tracked |
| 5.4 Buy and sell | Sale listings with asking price and condition. "Contact seller" shows the owner email |
| 5.5 Search and filters | Keyword search, category, type, condition, maximum price |
| 5.6 History, notifications, administration | Dashboard counts, activity history, status labels, admin area with reports, users and listings |
| 6.5 Status values | Listing: available, requested, borrowed, unavailable, reserved, sold, removed. Request: pending, approved, rejected, borrowed, returned, cancelled |
| 7.2 Data entities | `users`, `listings`, `borrow_requests`, `reports`, `activities` |
| 8.2 Security | Password hashing, server-side validation on every field, ownership checks on edits and requests, admin-only routes, no plain-text secrets in the browser |
| 8.2 Threat protection | SameSite=Strict session cookie, Origin check and JSON-only writes (blocks forged cross-site posts), login and sign-up rate limit, upload type and size checks, CSP and nosniff headers |

Out of scope in this first version, as the synopsis states: payment processing, delivery and
formal dispute resolution. Buyers and sellers agree on handover directly.

## Run it

The app has no npm dependencies. It runs on Bun (1.1 or later).

```bash
cd resource-hub
bun seed.js     # optional demo data
PORT=3100 bun server.js
```

Open http://127.0.0.1:3100

Demo accounts after seeding:

| Role | Email | Password |
| --- | --- | --- |
| Admin | admin@campus.edu | Password123 |
| Student | anita@campus.edu | Password123 |
| Student | rahul@campus.edu | Password123 |

Change these before any real use. `SEQ_PASSWORD` (see `seed.js`) sets the demo password.

## Data store

The prototype uses SQLite through `bun:sqlite`. A database file is created at
`resource-hub/data/resource-hub.sqlite` on first start. `schema.sql` holds the full schema.
Uploaded images are saved to `resource-hub/data/uploads/` and served from `/uploads/`.
The server accepts JPG, PNG and WebP files up to 3 MB and checks the file signature, not the name.

The synopsis suggests PostgreSQL or MySQL. The same tables and rules move to PostgreSQL with
small changes: `INTEGER PRIMARY KEY AUTOINCREMENT` becomes `BIGSERIAL PRIMARY KEY`,
`TEXT DEFAULT (datetime('now'))` becomes `TIMESTAMPTZ DEFAULT NOW()`, and the query layer in
`db.js` and `server.js` moves to `pg`. The SQLite choice keeps the academic prototype runnable
with zero setup.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/register`, `/api/login`, `/api/logout` | Account and session |
| GET | `/api/me`, `/api/meta` | Current user, categories and conditions |
| GET | `/api/listings` | Browse with `q`, `category`, `type`, `condition`, `maxPrice`, `status`, `ownerId` |
| POST | `/api/listings` | Create a listing |
| GET/PATCH/DELETE | `/api/listings/:id` | Read, edit, remove |
| POST | `/api/listings/:id/requests` | Send a borrowing request |
| GET | `/api/requests?box=sent\|received` | My requests |
| PATCH | `/api/requests/:id` | `{ action: accept \| reject \| borrow \| return \| cancel }` |
| POST | `/api/uploads` | Upload a photo (`image` file field), returns `{ url }` |
| POST | `/api/reports` | Report a listing |
| GET | `/api/dashboard` | Counts, listings, requests, activity |
| GET | `/api/admin` | Users, listings, reports, stats (admin only) |
| PATCH | `/api/admin/users/:id`, `/api/admin/reports/:id` | Restrict a user, review a report |

## Next steps from the synopsis (section 9.3)

Payments, ratings and feedback, in-app messaging, QR handover confirmation, recommendations,
a mobile app and institutional single sign-on.
