-- RESOURCE HUB — schema (SQLite)
-- Tables follow the data design in the project synopsis, section 7.2.

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT    NOT NULL,
  email         TEXT    NOT NULL UNIQUE,
  password_hash TEXT    NOT NULL,
  role          TEXT    NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
  status        TEXT    NOT NULL DEFAULT 'active'  CHECK (status IN ('active', 'restricted')),
  created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS listings (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title        TEXT    NOT NULL,
  description  TEXT    NOT NULL DEFAULT '',
  category     TEXT    NOT NULL,
  type         TEXT    NOT NULL CHECK (type IN ('lend', 'sale')),
  condition    TEXT    NOT NULL DEFAULT 'good'
               CHECK (condition IN ('new', 'like-new', 'good', 'fair', 'worn')),
  image_url    TEXT,
  price        REAL,
  deposit      REAL,
  status       TEXT    NOT NULL DEFAULT 'available'
               CHECK (status IN ('available', 'requested', 'borrowed', 'reserved', 'sold', 'removed')),
  created_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS borrow_requests (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  listing_id  INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  borrower_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  start_date  TEXT    NOT NULL,
  due_date    TEXT    NOT NULL,
  message     TEXT    NOT NULL DEFAULT '',
  status      TEXT    NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending', 'approved', 'rejected', 'borrowed', 'returned', 'cancelled')),
  created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS reports (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  reporter_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  listing_id   INTEGER REFERENCES listings(id) ON DELETE SET NULL,
  reason       TEXT    NOT NULL,
  details      TEXT    NOT NULL DEFAULT '',
  status       TEXT    NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'dismissed')),
  created_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS activities (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  listing_id INTEGER REFERENCES listings(id) ON DELETE SET NULL,
  action     TEXT    NOT NULL,
  note       TEXT    NOT NULL DEFAULT '',
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_listings_owner    ON listings(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_listings_browse   ON listings(status, type, category);
CREATE INDEX IF NOT EXISTS idx_requests_borrower ON borrow_requests(borrower_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_requests_listing  ON borrow_requests(listing_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_status    ON reports(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activities_user   ON activities(user_id, created_at DESC);
