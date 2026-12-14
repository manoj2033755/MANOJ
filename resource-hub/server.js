import { db, log } from "./db.js";
import { createHmac, randomBytes } from "node:crypto";
import { join } from "node:path";
import { mkdirSync } from "node:fs";

const DIR = import.meta.dir;
const PORT = Number(process.env.PORT || 3000);
const SECRET = process.env.SESSION_SECRET || "dev-only-secret-change-me";
const COOKIE = "rh_session";
const WEEK = 7 * 24 * 60 * 60;
const UPLOAD_DIR = join(DIR, "data", "uploads");
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

mkdirSync(UPLOAD_DIR, { recursive: true });

const CATEGORIES = ["Books", "Electronics", "Calculators", "Lab Equipment", "Project Components", "Stationery", "Other"];
const CONDITIONS = ["new", "like-new", "good", "fair", "worn"];
const STATUS_BY_TYPE = {
  sale: ["available", "reserved", "sold", "removed"],
  lend: ["available", "requested", "borrowed", "unavailable"],
};

const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...extra },
  });
const fail = (error, status = 400) => json({ error }, status);

const signId = (id) => createHmac("sha256", SECRET).update(String(id)).digest("hex");
const clean = (value) => String(value ?? "").trim();
const money = (value) => {
  if (value === "" || value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
};
const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(clean(value));
const imageUrl = (value) => {
  const v = clean(value);
  if (!v) return null;
  if (/^\/uploads\/[a-z0-9-]+\.(jpg|png|webp)$/.test(v)) return v;
  return /^https?:\/\/\S+$/i.test(v) ? v : null;
};

// ------------------------------------------------------------ session cookie

function readCookie(req) {
  for (const part of (req.headers.get("cookie") || "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === COOKIE) return decodeURIComponent(rest.join("="));
  }
  return null;
}

const sessionCookie = (id) => `${COOKIE}=${id}.${signId(id)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${WEEK}`;
const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`;

function currentUser(req) {
  const token = readCookie(req);
  if (!token) return null;
  const [rawId, sig] = token.split(".");
  const id = Number(rawId);
  if (!Number.isInteger(id) || sig !== signId(id)) return null;
  const user = db.query("SELECT id,name,email,role,status,created_at FROM users WHERE id=?").get(id);
  return !user || user.status !== "active" ? null : user;
}

// ------------------------------------------------------- request protection

// Only our own page may change data. A browser always sends Origin on POST/PATCH/DELETE.
function sameOrigin(req) {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.get("host");
  } catch {
    return false;
  }
}

const hits = new Map();

function isBlocked(key) {
  const now = Date.now();
  const recent = (hits.get(key) || []).filter((t) => now - t < 60 * 60 * 1000);
  hits.set(key, recent);
  return recent.filter((t) => now - t < 10 * 60 * 1000).length >= 10;
}
const addHit = (key) => hits.set(key, [...(hits.get(key) || []), Date.now()]);
const clearHits = (key) => hits.delete(key);

async function body(req) {
  const type = req.headers.get("content-type") || "";
  if (!type.includes("application/json")) return null;
  const data = await req.json().catch(() => null);
  return data && typeof data === "object" ? data : {};
}

// ---------------------------------------------------------------- queries

const LISTING_SELECT = `
  SELECT l.*, u.name AS owner_name, u.email AS owner_email,
         (SELECT COUNT(*) FROM borrow_requests r WHERE r.listing_id = l.id AND r.status = 'pending') AS pending_requests
  FROM listings l JOIN users u ON u.id = l.owner_id`;

const REQUEST_SELECT = `
  SELECT r.*, l.title AS listing_title, l.type AS listing_type, l.owner_id,
         owner.name AS owner_name, borrower.name AS borrower_name, borrower.email AS borrower_email
  FROM borrow_requests r
  JOIN listings l ON l.id = r.listing_id
  JOIN users owner ON owner.id = l.owner_id
  JOIN users borrower ON borrower.id = r.borrower_id`;

// ------------------------------------------------------------------- auth

async function register(req, ip) {
  if (isBlocked(`register:${ip}`)) return fail("Too many sign-up attempts. Try again later.", 429);
  addHit(`register:${ip}`);

  const p = await body(req);
  if (!p) return fail("Send JSON.", 415);
  const name = clean(p.name);
  const email = clean(p.email).toLowerCase();
  const password = String(p.password ?? "");
  if (name.length < 2) return fail("Enter your full name.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("Enter a valid email address.");
  if (password.length < 8) return fail("Use a password with at least 8 characters.");
  if (db.query("SELECT 1 FROM users WHERE email=?").get(email)) return fail("This email is already registered.", 409);

  const hash = await Bun.password.hash(password, { algorithm: "bcrypt", cost: 10 });
  const user = db
    .query("INSERT INTO users (name,email,password_hash) VALUES (?,?,?) RETURNING id,name,email,role,status,created_at")
    .get(name, email, hash);
  log(user.id, null, "account", "Registered a new account");
  return json({ user }, 201, { "set-cookie": sessionCookie(user.id) });
}

async function login(req, ip) {
  const key = `login:${ip}`;
  if (isBlocked(key)) return fail("Too many sign-in attempts. Wait 10 minutes and try again.", 429);

  const p = await body(req);
  if (!p) return fail("Send JSON.", 415);
  const email = clean(p.email).toLowerCase();
  const row = db.query("SELECT * FROM users WHERE email=?").get(email);
  const valid = row && (await Bun.password.verify(String(p.password ?? ""), row.password_hash));
  if (!valid) {
    addHit(key);
    return fail("Invalid email or password.", 401);
  }
  clearHits(key);
  if (row.status !== "active") return fail("This account is restricted. Contact the administrator.", 403);
  const user = { id: row.id, name: row.name, email: row.email, role: row.role, status: row.status, created_at: row.created_at };
  return json({ user }, 200, { "set-cookie": sessionCookie(row.id) });
}

// ---------------------------------------------------------------- listings

function listListings(url) {
  const q = clean(url.searchParams.get("q"));
  const category = clean(url.searchParams.get("category"));
  const type = clean(url.searchParams.get("type"));
  const condition = clean(url.searchParams.get("condition"));
  const maxPrice = money(url.searchParams.get("maxPrice"));
  const ownerId = Number(url.searchParams.get("ownerId")) || null;
  const status = clean(url.searchParams.get("status"));

  let sql = `${LISTING_SELECT} WHERE 1=1`;
  const params = [];
  if (q) {
    sql += " AND (l.title LIKE ? OR l.description LIKE ? OR l.category LIKE ?)";
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (CATEGORIES.includes(category)) { sql += " AND l.category=?"; params.push(category); }
  if (type === "lend" || type === "sale") { sql += " AND l.type=?"; params.push(type); }
  if (CONDITIONS.includes(condition)) { sql += " AND l.condition=?"; params.push(condition); }
  if (maxPrice !== null) { sql += " AND (l.price IS NULL OR l.price <= ?)"; params.push(maxPrice); }
  if (status && status !== "all") { sql += " AND l.status=?"; params.push(status); }
  else if (!ownerId) { sql += " AND l.status <> 'removed'"; }
  if (ownerId) { sql += " AND l.owner_id=?"; params.push(ownerId); }
  sql += " ORDER BY l.created_at DESC LIMIT 200";
  return json({ listings: db.query(sql).all(...params) });
}

function getListing(id) {
  const listing = db.query(`${LISTING_SELECT} WHERE l.id=?`).get(id);
  return listing ? json({ listing }) : fail("Listing not found.", 404);
}

async function createListing(req, user) {
  const p = await body(req);
  if (!p) return fail("Send JSON.", 415);
  const title = clean(p.title);
  const type = clean(p.type);
  const category = clean(p.category);
  const condition = clean(p.condition) || "good";
  const price = money(p.price);

  if (title.length < 3 || title.length > 120) return fail("Title must be 3 to 120 characters.");
  if (!CATEGORIES.includes(category)) return fail("Choose a valid category.");
  if (!STATUS_BY_TYPE[type]) return fail("Choose lend or sale.");
  if (!CONDITIONS.includes(condition)) return fail("Choose a valid condition.");
  if (type === "sale" && price === null) return fail("A sale listing needs an asking price.");
  if (clean(p.image_url) && !imageUrl(p.image_url)) return fail("Image must be an upload or an http(s) link.");

  const listing = db
    .query(
      `INSERT INTO listings (owner_id,title,description,category,type,condition,image_url,price,deposit)
       VALUES (?,?,?,?,?,?,?,?,?) RETURNING *`
    )
    .get(
      user.id, title, clean(p.description).slice(0, 3000), category, type, condition,
      imageUrl(p.image_url), type === "sale" ? price : null, type === "lend" ? money(p.deposit) : null
    );
  log(user.id, listing.id, "listing-created", `${type === "sale" ? "Listed for sale" : "Listed for lending"}: ${title}`);
  return json({ listing }, 201);
}

async function updateListing(req, user, id) {
  const listing = db.query("SELECT * FROM listings WHERE id=?").get(id);
  if (!listing) return fail("Listing not found.", 404);
  if (listing.owner_id !== user.id && user.role !== "admin") return fail("You can only edit your own listing.", 403);

  const p = await body(req);
  if (!p) return fail("Send JSON.", 415);
  const next = {
    title: p.title === undefined ? listing.title : clean(p.title),
    description: p.description === undefined ? listing.description : clean(p.description),
    category: p.category === undefined ? listing.category : clean(p.category),
    condition: p.condition === undefined ? listing.condition : clean(p.condition),
    price: p.price === undefined ? listing.price : money(p.price),
    deposit: p.deposit === undefined ? listing.deposit : money(p.deposit),
    status: p.status === undefined ? listing.status : clean(p.status),
    image_url: p.image_url === undefined ? listing.image_url : imageUrl(p.image_url),
  };

  if (next.title.length < 3) return fail("Title must be at least 3 characters.");
  if (!CATEGORIES.includes(next.category)) return fail("Choose a valid category.");
  if (!CONDITIONS.includes(next.condition)) return fail("Choose a valid condition.");
  if (!STATUS_BY_TYPE[listing.type].includes(next.status)) {
    return fail(`Status must be one of: ${STATUS_BY_TYPE[listing.type].join(", ")}.`);
  }
  if (listing.type === "sale" && next.price === null) return fail("A sale listing needs an asking price.");

  const updated = db
    .query(
      `UPDATE listings SET title=?,description=?,category=?,condition=?,image_url=?,price=?,deposit=?,status=?
       WHERE id=? RETURNING *`
    )
    .get(next.title, next.description.slice(0, 3000), next.category, next.condition,
      next.image_url, next.price, next.deposit, next.status, id);
  log(user.id, id, "listing-updated", `Updated listing and set status to ${next.status}`);
  return json({ listing: updated });
}

function removeListing(user, id) {
  const listing = db.query("SELECT * FROM listings WHERE id=?").get(id);
  if (!listing) return fail("Listing not found.", 404);
  if (listing.owner_id !== user.id && user.role !== "admin") return fail("You can only remove your own listing.", 403);
  db.query("UPDATE listings SET status='removed' WHERE id=?").run(id);
  db.query("UPDATE borrow_requests SET status='cancelled' WHERE listing_id=? AND status IN ('pending','approved')").run(id);
  log(user.id, id, "listing-removed", `Removed listing: ${listing.title}`);
  return json({ ok: true });
}

// ---------------------------------------------------------------- requests

async function createRequest(req, user, listingId) {
  const listing = db.query("SELECT * FROM listings WHERE id=?").get(listingId);
  if (!listing) return fail("Listing not found.", 404);
  if (listing.type !== "lend") return fail("This listing is for sale, not lending. Contact the owner instead.", 400);
  if (listing.owner_id === user.id) return fail("This is your own listing.", 400);
  if (!["available", "requested"].includes(listing.status)) return fail("This item is not available for borrowing now.", 409);

  const p = await body(req);
  if (!p) return fail("Send JSON.", 415);
  const start = clean(p.start_date);
  const due = clean(p.due_date);
  if (!isDate(start) || !isDate(due)) return fail("Choose a start date and a return date.");
  if (due < start) return fail("The return date must be after the start date.");
  if (db.query("SELECT 1 FROM borrow_requests WHERE listing_id=? AND borrower_id=? AND status IN ('pending','approved','borrowed')").get(listingId, user.id)) {
    return fail("You already have an open request for this item.", 409);
  }

  const request = db
    .query("INSERT INTO borrow_requests (listing_id,borrower_id,start_date,due_date,message) VALUES (?,?,?,?,?) RETURNING *")
    .get(listingId, user.id, start, due, clean(p.message).slice(0, 1000));
  db.query("UPDATE listings SET status='requested' WHERE id=? AND status='available'").run(listingId);
  log(user.id, listingId, "request-sent", `Borrow request for ${listing.title}`);
  return json({ request }, 201);
}

function listRequests(url, user) {
  const sent = clean(url.searchParams.get("box")) === "sent";
  const sql = sent
    ? `${REQUEST_SELECT} WHERE r.borrower_id=? ORDER BY r.created_at DESC LIMIT 200`
    : `${REQUEST_SELECT} WHERE l.owner_id=? ORDER BY r.created_at DESC LIMIT 200`;
  return json({ requests: db.query(sql).all(user.id) });
}

const TRANSITIONS = {
  accept: { from: ["pending"], to: "approved", actor: "lender", listing: "requested" },
  reject: { from: ["pending"], to: "rejected", actor: "lender", listing: "available" },
  borrow: { from: ["approved"], to: "borrowed", actor: "lender", listing: "borrowed" },
  return: { from: ["borrowed"], to: "returned", actor: "any", listing: "available" },
  cancel: { from: ["pending", "approved"], to: "cancelled", actor: "borrower", listing: "available" },
};

async function updateRequest(req, user, id) {
  const row = db.query(`${REQUEST_SELECT} WHERE r.id=?`).get(id);
  if (!row) return fail("Request not found.", 404);
  const admin = user.role === "admin";
  const isLender = row.owner_id === user.id || admin;
  const isBorrower = row.borrower_id === user.id || admin;

  const p = await body(req);
  if (!p) return fail("Send JSON.", 415);
  const action = clean(p.action);
  const rule = TRANSITIONS[action];
  if (!rule) return fail("Unknown action.");
  if (!rule.from.includes(row.status)) return fail(`Cannot ${action} a request that is ${row.status}.`, 409);
  if (rule.actor === "lender" && !isLender) return fail("Only the lender can do this.", 403);
  if (rule.actor === "borrower" && !isBorrower) return fail("Only the borrower can do this.", 403);
  if (rule.actor === "any" && !isLender && !isBorrower) return fail("You are not part of this request.", 403);

  db.query("UPDATE borrow_requests SET status=?, updated_at=datetime('now') WHERE id=?").run(rule.to, id);

  if (rule.listing === "available") {
    const others = db
      .query("SELECT 1 FROM borrow_requests WHERE listing_id=? AND id<>? AND status IN ('approved','borrowed','pending')")
      .get(row.listing_id, id);
    if (!others) db.query("UPDATE listings SET status='available' WHERE id=? AND status<>'removed'").run(row.listing_id);
  } else {
    db.query("UPDATE listings SET status=? WHERE id=? AND status<>'removed'").run(rule.listing, row.listing_id);
  }

  log(user.id, row.listing_id, `request-${rule.to}`, `${action} for ${row.listing_title}`);
  return json({ request: db.query(`${REQUEST_SELECT} WHERE r.id=?`).get(id) });
}

// ------------------------------------------------------- reports and admin

async function createReport(req, user) {
  const p = await body(req);
  if (!p) return fail("Send JSON.", 415);
  const listingId = Number(p.listing_id) || null;
  const reason = clean(p.reason);
  if (reason.length < 3) return fail("Tell us what is wrong with this listing.");
  if (listingId && !db.query("SELECT 1 FROM listings WHERE id=?").get(listingId)) return fail("Listing not found.", 404);
  const report = db
    .query("INSERT INTO reports (reporter_id,listing_id,reason,details) VALUES (?,?,?,?) RETURNING *")
    .get(user.id, listingId, reason.slice(0, 200), clean(p.details).slice(0, 1000));
  log(user.id, listingId, "report-sent", reason);
  return json({ report }, 201);
}

function adminOverview(user) {
  if (user.role !== "admin") return fail("Administrator access required.", 403);
  return json({
    users: db.query("SELECT id,name,email,role,status,created_at FROM users ORDER BY created_at DESC LIMIT 200").all(),
    listings: db.query(`${LISTING_SELECT} ORDER BY l.created_at DESC LIMIT 200`).all(),
    reports: db
      .query(
        `SELECT rp.*, u.name AS reporter_name, l.title AS listing_title
         FROM reports rp LEFT JOIN users u ON u.id=rp.reporter_id
         LEFT JOIN listings l ON l.id=rp.listing_id
         ORDER BY rp.created_at DESC LIMIT 200`
      )
      .all(),
  });
}

async function adminUser(req, user, id) {
  if (user.role !== "admin") return fail("Administrator access required.", 403);
  const p = await body(req);
  if (!p) return fail("Send JSON.", 415);
  const status = clean(p.status);
  if (!["active", "restricted"].includes(status)) return fail("Status must be active or restricted.");
  const target = db.query("SELECT * FROM users WHERE id=?").get(id);
  if (!target) return fail("User not found.", 404);
  if (target.role === "admin") return fail("You cannot change another administrator.", 403);
  db.query("UPDATE users SET status=? WHERE id=?").run(status, id);
  log(user.id, null, "admin-user", `${status === "restricted" ? "Restricted" : "Restored"} ${target.email}`);
  return json({ ok: true });
}

async function adminReport(req, user, id) {
  if (user.role !== "admin") return fail("Administrator access required.", 403);
  const p = await body(req);
  if (!p) return fail("Send JSON.", 415);
  const status = clean(p.status);
  if (!["open", "reviewed", "dismissed"].includes(status)) return fail("Unknown report status.");
  db.query("UPDATE reports SET status=? WHERE id=?").run(status, id);
  log(user.id, null, "admin-report", `Report ${id} marked ${status}`);
  return json({ ok: true });
}

function dashboard(user) {
  const myListings = db.query(`${LISTING_SELECT} WHERE l.owner_id=? AND l.status<>'removed' ORDER BY l.created_at DESC`).all(user.id);
  const received = db.query(`${REQUEST_SELECT} WHERE l.owner_id=? ORDER BY r.created_at DESC LIMIT 20`).all(user.id);
  const sent = db.query(`${REQUEST_SELECT} WHERE r.borrower_id=? ORDER BY r.created_at DESC LIMIT 20`).all(user.id);
  const activity = db
    .query(
      `SELECT a.*, l.title AS listing_title FROM activities a
       LEFT JOIN listings l ON l.id=a.listing_id
       WHERE a.user_id=? ORDER BY a.created_at DESC LIMIT 12`
    )
    .all(user.id);
  return json({
    stats: {
      listings: myListings.length,
      forSale: myListings.filter((l) => l.type === "sale" && l.status !== "sold").length,
      awaitingMyReply: received.filter((r) => r.status === "pending").length,
      borrowedByMe: sent.filter((r) => ["approved", "borrowed"].includes(r.status)).length,
    },
    myListings, received, sent, activity,
  });
}

// ---------------------------------------------------------------- uploads

function imageExt(bytes) {
  if (bytes.length > 2 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "png";
  const tag = (from, to) => String.fromCharCode(...bytes.slice(from, to));
  if (bytes.length > 12 && tag(0, 4) === "RIFF" && tag(8, 12) === "WEBP") return "webp";
  return null;
}

async function uploadImage(req, user) {
  const type = req.headers.get("content-type") || "";
  if (!type.includes("multipart/form-data")) return fail("Send the image as a file upload.", 415);
  const form = await req.formData().catch(() => null);
  const file = form?.get("image");
  if (!file || typeof file === "string") return fail("Choose an image file.");
  if (file.size > MAX_IMAGE_BYTES) return fail("Image must be 3 MB or smaller.", 413);

  const bytes = new Uint8Array(await file.arrayBuffer());
  const ext = imageExt(bytes);
  if (!ext) return fail("Use a JPG, PNG or WebP image.");
  const name = `${Date.now().toString(36)}-${randomBytes(6).toString("hex")}.${ext}`;
  await Bun.write(join(UPLOAD_DIR, name), bytes);
  log(user.id, null, "image-uploaded", name);
  return json({ url: `/uploads/${name}` }, 201);
}

// ---------------------------------------------------------------- router

async function handleApi(req, url, user, ip) {
  const path = url.pathname.replace(/\/+$/, "");
  const method = req.method;
  const id = Number(path.split("/").pop());

  if (method !== "GET" && !sameOrigin(req)) return fail("Request blocked: wrong origin.", 403);
  const type = req.headers.get("content-type") || "";
  if (method !== "GET" && !path.endsWith("/uploads") &&
      (type.includes("application/x-www-form-urlencoded") || type.includes("multipart/form-data"))) {
    return fail("Send JSON.", 415);
  }

  if (path === "/api/register" && method === "POST") return register(req, ip);
  if (path === "/api/login" && method === "POST") return login(req, ip);
  if (path === "/api/logout" && method === "POST") return json({ ok: true }, 200, { "set-cookie": clearCookie() });
  if (path === "/api/me") return json({ user: user ?? null });
  if (path === "/api/meta") return json({ categories: CATEGORIES, conditions: CONDITIONS });

  const need = () => (user ? null : fail("Login required.", 401));

  if (path === "/api/listings" && method === "GET") return listListings(url);
  if (path === "/api/listings" && method === "POST") return need() ?? createListing(req, user);
  if (/^\/api\/listings\/\d+$/.test(path)) {
    if (method === "GET") return getListing(id);
    const no = need();
    if (no) return no;
    if (method === "PATCH") return updateListing(req, user, id);
    if (method === "DELETE") return removeListing(user, id);
  }
  if (/^\/api\/listings\/\d+\/requests$/.test(path) && method === "POST") {
    return need() ?? createRequest(req, user, Number(path.split("/")[3]));
  }
  if (path === "/api/requests" && method === "GET") return need() ?? listRequests(url, user);
  if (/^\/api\/requests\/\d+$/.test(path) && method === "PATCH") return need() ?? updateRequest(req, user, id);
  if (path === "/api/reports" && method === "POST") return need() ?? createReport(req, user);
  if (path === "/api/uploads" && method === "POST") return need() ?? uploadImage(req, user);
  if (path === "/api/dashboard" && method === "GET") return need() ?? dashboard(user);
  if (path === "/api/admin" && method === "GET") return need() ?? adminOverview(user);
  if (/^\/api\/admin\/users\/\d+$/.test(path) && method === "PATCH") return need() ?? adminUser(req, user, id);
  if (/^\/api\/admin\/reports\/\d+$/.test(path) && method === "PATCH") return need() ?? adminReport(req, user, id);
  return fail("Not found.", 404);
}

// ---------------------------------------------------------------- static

const HEADERS = {
  "content-security-policy":
    "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "same-origin",
};

async function serveStatic(pathname) {
  if (pathname.startsWith("/uploads/")) {
    const name = pathname.slice("/uploads/".length);
    if (!/^[a-z0-9-]+\.(jpg|png|webp)$/.test(name)) return null;
    const file = Bun.file(join(UPLOAD_DIR, name));
    if (!(await file.exists())) return null;
    return new Response(file, { headers: { ...HEADERS, "cache-control": "public, max-age=31536000, immutable" } });
  }
  const rel = pathname === "/" ? "/index.html" : pathname;
  if (rel.includes("..")) return null;
  const file = Bun.file(join(DIR, "public", rel));
  if (await file.exists()) return new Response(file, { headers: { ...HEADERS, "cache-control": "no-cache" } });
  const index = Bun.file(join(DIR, "public", "index.html"));
  return new Response(index, { headers: { ...HEADERS, "content-type": "text/html; charset=utf-8" } });
}

const server = Bun.serve({
  port: PORT,
  hostname: "127.0.0.1",
  async fetch(req) {
    const url = new URL(req.url);
    const user = currentUser(req);
    try {
      if (url.pathname.startsWith("/api/")) {
        return await handleApi(req, url, user, server.requestIP(req)?.address || "local");
      }
      return await serveStatic(url.pathname);
    } catch (error) {
      console.error(error);
      return fail("Something went wrong. Please try again.", 500);
    }
  },
});

console.log(`RESOURCE HUB running on http://127.0.0.1:${server.port}`);
