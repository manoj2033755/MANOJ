const state = {
  user: null,
  meta: { categories: [], conditions: [] },
  view: "browse",
  filters: { q: "", category: "", type: "", condition: "", maxPrice: "" },
  adminTab: "reports",
  reqBox: "received",
};

const root = document.getElementById("root");
const modalEl = document.getElementById("modal");
const toastEl = document.getElementById("toast");

const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (n) => (n === null || n === undefined ? "—" : `₹${Number(n).toLocaleString("en-IN")}`);
const dateText = (d) => {
  if (!d) return "—";
  const iso = String(d).replace(" ", "T");
  return new Date(`${iso}${iso.includes("T") ? "" : "Z"}`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};
const initials = (name) => (name || "?").trim().slice(0, 1).toUpperCase();

let toastTimer;
function toast(message) {
  toastEl.textContent = message;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toastEl.hidden = true), 2600);
}

async function api(path, { method = "GET", data } = {}) {
  const res = await fetch(path, {
    method,
    headers: data ? { "content-type": "application/json" } : undefined,
    body: data ? JSON.stringify(data) : undefined,
  });
  const payload = await res.json().catch(() => ({ error: "Unexpected server response." }));
  if (!res.ok) throw new Error(payload.error || "Request failed.");
  return payload;
}

/* ------------------------------------------------------------------ modal */

function openModal(title, html) {
  modalEl.hidden = false;
  modalEl.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">
    <header><h3>${esc(title)}</h3><button class="x" data-close="1" aria-label="Close">✕</button></header>
    <div class="content">${html}</div>
  </div>`;
  modalEl.addEventListener("click", (e) => {
    if (e.target.dataset.close || e.target === modalEl) closeModal();
  });
  return modalEl.querySelector(".content");
}
function closeModal() {
  modalEl.hidden = true;
  modalEl.innerHTML = "";
}

/* ------------------------------------------------------------------ auth */

function renderAuth(mode = "login") {
  const login = mode === "login";
  root.innerHTML = `<div class="authWrap">
    <section class="authHero">
      <div class="brandMark"><span class="dot">◈</span> RESOURCE HUB</div>
      <div>
        <h1>Share what you have. Borrow what you need.</h1>
        <p>A campus platform for lending, borrowing, buying and selling useful student resources — books, calculators, lab tools and project parts.</p>
        <div class="heroPoints">
          <div>📚 <span><b>Lend &amp; borrow</b> with tracked return dates.</span></div>
          <div>🏷️ <span><b>Buy &amp; sell</b> unused items within your campus.</span></div>
          <div>🔎 <span><b>Search &amp; filter</b> by category, condition and price.</span></div>
          <div>🛡️ <span><b>Admin review</b> keeps listings trustworthy.</span></div>
        </div>
      </div>
      <small style="color:#a9cdba;font-size:11px">Academic project prototype · Payments and delivery are arranged directly between students.</small>
    </section>
    <section class="authPanel"><div class="authCard">
      <h2 style="font-size:23px;margin-bottom:6px">${login ? "Welcome back" : "Create your account"}</h2>
      <p style="color:var(--muted);font-size:13px;margin:0 0 20px">${login ? "Sign in to list, borrow or buy items." : "Use your college email to join the campus community."}</p>
      <div class="tabs">
        <button class="${login ? "on" : ""}" data-mode="login">Sign in</button>
        <button class="${login ? "" : "on"}" data-mode="register">Register</button>
      </div>
      <form id="authForm">
        <div id="authErr"></div>
        ${login ? "" : `<div class="field"><label for="name">Full name</label><input id="name" name="name" required autocomplete="name" placeholder="Anita Sharma"></div>`}
        <div class="field"><label for="email">College email</label><input id="email" name="email" type="email" required autocomplete="email" placeholder="you@college.edu"></div>
        <div class="field"><label for="password">Password</label><input id="password" name="password" type="password" required minlength="8" autocomplete="${login ? "current-password" : "new-password"}" placeholder="At least 8 characters"></div>
        <button class="btn block" style="margin-top:6px">${login ? "Sign in" : "Create account"}</button>
      </form>
      <p class="hint">${login ? "No account yet? Choose Register above." : "By registering you agree to use the platform only for genuine campus exchanges."}</p>
    </div></section>
  </div>`;

  root.querySelectorAll("[data-mode]").forEach((b) => (b.onclick = () => renderAuth(b.dataset.mode)));
  root.querySelector("#authForm").onsubmit = async (e) => {
    e.preventDefault();
    const form = new FormData(e.target);
    const errBox = root.querySelector("#authErr");
    errBox.innerHTML = "";
    try {
      const data = login
        ? { email: form.get("email"), password: form.get("password") }
        : { name: form.get("name"), email: form.get("email"), password: form.get("password") };
      const res = await api(login ? "/api/login" : "/api/register", { method: "POST", data });
      state.user = res.user;
      await boot();
      toast(login ? `Welcome back, ${res.user.name.split(" ")[0]}.` : "Account created.");
    } catch (err) {
      errBox.innerHTML = `<div class="err">${esc(err.message)}</div>`;
    }
  };
}

/* ------------------------------------------------------------------ shell */

const NAV = [
  ["browse", "🔎", "Browse resources"],
  ["mine", "📦", "My listings"],
  ["requests", "🔄", "Requests"],
  ["dashboard", "📊", "Dashboard"],
  ["admin", "🛡️", "Admin"],
];

function renderShell() {
  const nav = NAV.filter(([key]) => key !== "admin" || state.user.role === "admin");
  root.innerHTML = `<div class="shell">
    <aside class="side">
      <div class="brandMark"><span class="dot">◈</span> RESOURCE HUB</div>
      <nav class="nav">${nav
        .map(([key, icon, label]) => `<button data-nav="${key}" class="${state.view === key ? "on" : ""}"><span>${icon}</span>${label}</button>`)
        .join("")}</nav>
      <div class="sideFoot">
        <div class="userBox">
          <div class="avatar">${esc(initials(state.user.name))}</div>
          <div class="who"><b>${esc(state.user.name)}</b><small>${esc(state.user.role)}</small></div>
        </div>
        <button class="btn small ghost" id="logout" style="width:100%">Sign out</button>
      </div>
    </aside>
    <main class="main" id="view"></main>
  </div>`;

  root.querySelectorAll("[data-nav]").forEach((b) => (b.onclick = () => go(b.dataset.nav)));
  root.querySelector("#logout").onclick = async () => {
    await api("/api/logout", { method: "POST" }).catch(() => {});
    state.user = null;
    renderAuth("login");
  };
}

function go(view) {
  state.view = view;
  renderShell();
  renderView();
}

function head(title, subtitle, action = "") {
  return `<div class="top"><div><h2>${esc(title)}</h2><p>${esc(subtitle)}</p></div>${action}</div>`;
}

/* ------------------------------------------------------------------ views */

async function renderView() {
  const view = document.getElementById("view");
  if (state.view === "browse") return viewBrowse(view);
  if (state.view === "mine") return viewMine(view);
  if (state.view === "requests") return viewRequests(view);
  if (state.view === "dashboard") return viewDashboard(view);
  if (state.view === "admin") return viewAdmin(view);
}

/* browse ---------------------------------------------------------------- */

async function viewBrowse(el) {
  el.innerHTML =
    head("Browse resources", "Find books, tools and parts shared by students on campus.", `<button class="btn" id="newListing">+ New listing</button>`) +
    `<div class="chips" id="typeChips">
      ${[["", "All items"], ["lend", "For lending"], ["sale", "For sale"]]
        .map(([v, t]) => `<button data-type="${v}" class="${state.filters.type === v ? "on" : ""}">${t}</button>`)
        .join("")}
    </div>
    <form class="filters" id="filterForm">
      <div class="field"><label for="q">Search</label><input id="q" name="q" placeholder="Title, keyword or category" value="${esc(state.filters.q)}"></div>
      <div class="field"><label for="category">Category</label><select id="category" name="category"><option value="">All</option>
        ${state.meta.categories.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("")}</select></div>
      <div class="field"><label for="condition">Condition</label><select id="condition" name="condition"><option value="">Any</option>
        ${state.meta.conditions.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("")}</select></div>
      <div class="field"><label for="maxPrice">Max price</label><input id="maxPrice" name="maxPrice" type="number" min="0" placeholder="Any" value="${esc(state.filters.maxPrice)}"></div>
      <div class="field"><label>&nbsp;</label><button class="btn block" style="width:100%">Apply</button></div>
      <div class="field"><label>&nbsp;</label><button type="button" class="btn line block" id="reset" style="width:100%">Reset</button></div>
    </form>
    <div id="results"><p class="empty">Loading…</p></div>`;

  el.querySelector("#category").value = state.filters.category;
  el.querySelector("#condition").value = state.filters.condition;
  el.querySelector("#newListing").onclick = openNewListing;
  el.querySelectorAll("[data-type]").forEach(
    (b) =>
      (b.onclick = () => {
        state.filters.type = b.dataset.type;
        el.querySelectorAll("[data-type]").forEach((x) => x.classList.toggle("on", x === b));
        loadListings();
      })
  );
  el.querySelector("#filterForm").onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    state.filters = {
      q: f.get("q"), category: f.get("category"), condition: f.get("condition"),
      maxPrice: f.get("maxPrice"), type: state.filters.type,
    };
    loadListings();
  };
  el.querySelector("#reset").onclick = () => {
    state.filters = { q: "", category: "", type: "", condition: "", maxPrice: "" };
    el.querySelector("#q").value = "";
    el.querySelector("#category").value = "";
    el.querySelector("#condition").value = "";
    el.querySelector("#maxPrice").value = "";
    el.querySelectorAll("[data-type]").forEach((x) => x.classList.toggle("on", x.dataset.type === ""));
    loadListings();
  };

  loadListings();
}

async function loadListings() {
  const box = document.getElementById("results");
  if (!box) return;
  const params = new URLSearchParams();
  Object.entries(state.filters).forEach(([k, v]) => v && params.set(k, v));
  box.innerHTML = `<p class="empty">Loading…</p>`;
  try {
    const { listings } = await api(`/api/listings?${params}`);
    if (!listings.length) {
      box.innerHTML = `<p class="empty">No items match these filters yet. Try a wider search.</p>`;
      return;
    }
    box.innerHTML = `<div class="cards">${listings.map(card).join("")}</div>`;
    box.querySelectorAll("[data-open]").forEach((c) => (c.onclick = () => openListing(Number(c.dataset.open))));
  } catch (err) {
    box.innerHTML = `<div class="err">${esc(err.message)}</div>`;
  }
}

function card(l) {
  const thumb = l.image_url
    ? `<div class="thumb" style="background-image:url('${esc(l.image_url)}')"></div>`
    : `<div class="thumb">${l.type === "sale" ? "🏷️" : "📚"}</div>`;
  const priceLabel = l.type === "sale" ? money(l.price) : l.deposit ? `Deposit ${money(l.deposit)}` : "Free to borrow";
  return `<article class="card" data-open="${l.id}" style="cursor:pointer">
    ${thumb}
    <div class="body">
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <span class="badge ${l.type}">${l.type === "sale" ? "For sale" : "Lending"}</span>
        <span class="st ${esc(l.status)}">${esc(l.status)}</span>
      </div>
      <h3>${esc(l.title)}</h3>
      <p>${esc(l.category)} · ${esc(l.condition)}</p>
      <div class="foot">
        <span class="price">${priceLabel}</span>
        <small style="color:var(--muted)">${esc(l.owner_name)}</small>
      </div>
    </div>
  </article>`;
}

/* listing detail -------------------------------------------------------- */

async function openListing(id) {
  let listing;
  try {
    listing = (await api(`/api/listings/${id}`)).listing;
  } catch (err) {
    return toast(err.message);
  }
  const mine = listing.owner_id === state.user.id;
  const admin = state.user.role === "admin";
  const canBorrow = listing.type === "lend" && !mine && ["available", "requested"].includes(listing.status);
  const canBuy = listing.type === "sale" && !mine && ["available", "reserved"].includes(listing.status);

  const content = openModal(listing.title, `
    ${listing.image_url ? `<img src="${esc(listing.image_url)}" alt="" style="width:100%;max-height:260px;object-fit:cover;border-radius:12px;margin-bottom:14px">` : ""}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
      <span class="badge ${listing.type}">${listing.type === "sale" ? "For sale" : "For lending"}</span>
      <span class="st ${esc(listing.status)}">${esc(listing.status)}</span>
      <span class="st">${esc(listing.condition)}</span>
    </div>
    <p style="color:var(--muted);font-size:13px;margin:0 0 10px">${esc(listing.category)} · listed by <b>${esc(listing.owner_name)}</b> on ${dateText(listing.created_at)}</p>
    <p style="font-size:14px;line-height:1.65;white-space:pre-wrap">${esc(listing.description || "No description given.")}</p>
    <div class="panel" style="margin:14px 0;box-shadow:none">
      <div style="display:flex;gap:22px;flex-wrap:wrap;font-size:13px">
        <div><small style="color:var(--muted);display:block">${listing.type === "sale" ? "Asking price" : "Security deposit"}</small>
          <b>${listing.type === "sale" ? money(listing.price) : money(listing.deposit)}</b></div>
        <div><small style="color:var(--muted);display:block">Status</small><b style="text-transform:capitalize">${esc(listing.status)}</b></div>
        <div><small style="color:var(--muted);display:block">Open requests</small><b>${listing.pending_requests}</b></div>
      </div>
    </div>
    <div id="listingActs"></div>`);

  const acts = content.querySelector("#listingActs");

  if (canBorrow) {
    acts.innerHTML = `<form id="borrowForm">
      <h4 style="margin-bottom:10px">Request to borrow</h4>
      <div class="grid2">
        <div class="field"><label>From</label><input type="date" name="start_date" required></div>
        <div class="field"><label>Return by</label><input type="date" name="due_date" required></div>
      </div>
      <div class="field"><label>Message to the lender</label><textarea name="message" placeholder="Tell the lender when you need it and how you will collect it."></textarea></div>
      <div id="borrowErr"></div>
      <button class="btn">Send borrowing request</button>
    </form>`;
    acts.querySelector("#borrowForm").onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      try {
        await api(`/api/listings/${listing.id}/requests`, {
          method: "POST",
          data: { start_date: f.get("start_date"), due_date: f.get("due_date"), message: f.get("message") },
        });
        closeModal();
        toast("Request sent. The lender will respond.");
        renderView();
      } catch (err) {
        acts.querySelector("#borrowErr").innerHTML = `<div class="err">${esc(err.message)}</div>`;
      }
    };
  } else if (canBuy) {
    acts.innerHTML = `<div class="panel" style="box-shadow:none">
      <h4 style="margin-bottom:6px">Contact the seller</h4>
      <p style="font-size:13px;color:var(--muted);margin:0 0 10px">Agree on price, condition and a safe campus handover directly.</p>
      <p style="font-size:14px;margin:0"><b>${esc(listing.owner_name)}</b> · ${esc(listing.owner_email)}</p>
    </div>`;
  } else if (mine || admin) {
    acts.innerHTML = `<div style="display:flex;gap:8px;flex-wrap:wrap">
      <button class="btn line" id="editListing">Edit listing</button>
      <button class="btn danger" id="removeListing">Remove listing</button>
    </div>`;
    acts.querySelector("#editListing").onclick = () => openEditListing(listing);
    acts.querySelector("#removeListing").onclick = async () => {
      if (!confirm("Remove this listing?")) return;
      try {
        await api(`/api/listings/${listing.id}`, { method: "DELETE" });
        closeModal();
        toast("Listing removed.");
        renderView();
      } catch (err) {
        toast(err.message);
      }
    };
  } else {
    acts.innerHTML = `<p class="empty">This item is not available right now.</p>`;
  }

  if (!mine) {
    const report = document.createElement("button");
    report.className = "btn ghost small";
    report.textContent = "Report this listing";
    report.style.marginTop = "10px";
    report.onclick = () => openReport(listing.id);
    acts.appendChild(report);
  }
}

/* create / edit --------------------------------------------------------- */

function listingFormFields(l = {}) {
  return `<div class="field"><label>Title</label><input name="title" required maxlength="120" value="${esc(l.title || "")}" placeholder="Engineering Mathematics textbook"></div>
  <div class="grid2">
    <div class="field"><label>Category</label><select name="category">${state.meta.categories
      .map((c) => `<option ${l.category === c ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></div>
    <div class="field"><label>Condition</label><select name="condition">${state.meta.conditions
      .map((c) => `<option ${l.condition === c ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></div>
  </div>
  <div class="field"><label>Description</label><textarea name="description" maxlength="3000" placeholder="Edition, age, any marks, what is included…">${esc(l.description || "")}</textarea></div>
  <div class="field"><label>Photo (optional, JPG/PNG/WebP up to 3 MB)</label>
    <input name="photo" type="file" accept="image/jpeg,image/png,image/webp">
    <input name="image_url" value="${esc(l.image_url || "")}" placeholder="or keep an existing image link">
  </div>
  <div class="grid2">
    <div class="field"><label>Price (₹) — for sale</label><input name="price" type="number" min="0" step="1" value="${l.price ?? ""}"></div>
    <div class="field"><label>Deposit (₹) — for lending</label><input name="deposit" type="number" min="0" step="1" value="${l.deposit ?? ""}"></div>
  </div>`;
}

// Upload the chosen file, if any. Returns the image URL used by the listing.
async function photoUrl(form) {
  const file = form.get("photo");
  if (!file || !file.size) return form.get("image_url") || "";
  const payload = new FormData();
  payload.append("image", file);
  const res = await fetch("/api/uploads", { method: "POST", body: payload });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Image upload failed.");
  return data.url;
}

function openNewListing() {
  const content = openModal("New listing", `
    <form id="listingForm">
      <div class="field"><label>I want to</label>
        <select name="type"><option value="lend">Lend this item (borrow only)</option><option value="sale">Sell this item</option></select></div>
      ${listingFormFields()}
      <div id="formErr"></div>
      <div style="display:flex;gap:8px"><button class="btn">Publish listing</button><button type="button" class="btn ghost" data-close="1">Cancel</button></div>
    </form>`);
  content.querySelector("#listingForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const errBox = content.querySelector("#formErr");
    errBox.innerHTML = "";
    try {
      const image_url = await photoUrl(f);
      const fields = ["type", "title", "category", "condition", "description", "price", "deposit"];
      await api("/api/listings", {
        method: "POST",
        data: { ...Object.fromEntries(fields.map((k) => [k, f.get(k)])), image_url },
      });
      closeModal();
      toast("Listing published.");
      state.view = "browse";
      renderShell();
      renderView();
    } catch (err) {
      content.querySelector("#formErr").innerHTML = `<div class="err">${esc(err.message)}</div>`;
    }
  };
}

function openEditListing(l) {
  const statuses = l.type === "sale" ? ["available", "reserved", "sold", "removed"] : ["available", "requested", "borrowed", "unavailable"];
  const content = openModal("Edit listing", `
    <form id="editForm">
      ${listingFormFields(l)}
      <div class="field"><label>Listing status</label><select name="status">${statuses
        .map((s) => `<option ${l.status === s ? "selected" : ""}>${s}</option>`).join("")}</select></div>
      <div id="formErr"></div>
      <button class="btn">Save changes</button>
    </form>`);
  content.querySelector("#editForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const image_url = await photoUrl(f);
      const fields = ["title", "category", "condition", "description", "price", "deposit", "status"];
      await api(`/api/listings/${l.id}`, {
        method: "PATCH",
        data: { ...Object.fromEntries(fields.map((k) => [k, f.get(k)])), image_url },
      });
      closeModal();
      toast("Listing updated.");
      renderView();
    } catch (err) {
      content.querySelector("#formErr").innerHTML = `<div class="err">${esc(err.message)}</div>`;
    }
  };
}

function openReport(listingId) {
  const content = openModal("Report a listing", `
    <form id="reportForm">
      <div class="field"><label>What is wrong?</label>
        <select name="reason"><option>Misleading information</option><option>Inappropriate content</option><option>Suspected fraud</option><option>Item already unavailable</option><option>Other issue</option></select></div>
      <div class="field"><label>Details (optional)</label><textarea name="details" maxlength="1000"></textarea></div>
      <div id="formErr"></div>
      <button class="btn">Send report to admin</button>
    </form>`);
  content.querySelector("#reportForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await api("/api/reports", { method: "POST", data: { listing_id: listingId, reason: f.get("reason"), details: f.get("details") } });
      closeModal();
      toast("Report sent to the administrator.");
    } catch (err) {
      content.querySelector("#formErr").innerHTML = `<div class="err">${esc(err.message)}</div>`;
    }
  };
}

/* my listings ----------------------------------------------------------- */

async function viewMine(el) {
  el.innerHTML =
    head("My listings", "Items you offer for lending or sale.", `<button class="btn" id="newListing">+ New listing</button>`) +
    `<div id="mineList"><p class="empty">Loading…</p></div>`;
  el.querySelector("#newListing").onclick = openNewListing;
  try {
    const { listings } = await api(`/api/listings?ownerId=${state.user.id}&status=all`);
    const box = el.querySelector("#mineList");
    box.innerHTML = listings.length
      ? listings.map((l) => `<div class="row">
          <div class="meta"><b>${esc(l.title)}</b>
            <small>${esc(l.category)} · ${l.type === "sale" ? `sale ${money(l.price)}` : `lending · deposit ${money(l.deposit)}`} · ${esc(l.condition)}</small></div>
          <div class="acts">
            <span class="st ${esc(l.status)}">${esc(l.status)}</span>
            ${l.pending_requests ? `<span class="badge">${l.pending_requests} request${l.pending_requests > 1 ? "s" : ""}</span>` : ""}
            <button class="btn small line" data-view="${l.id}">Open</button>
            <button class="btn small ghost" data-edit="${l.id}">Edit</button>
            <button class="btn small danger" data-del="${l.id}">Remove</button>
          </div>
        </div>`).join("")
      : `<p class="empty">You have no listings yet. Use “New listing” to publish one.</p>`;
    box.querySelectorAll("[data-view]").forEach((b) => (b.onclick = () => openListing(Number(b.dataset.view))));
    box.querySelectorAll("[data-edit]").forEach(
      (b) => (b.onclick = () => openEditListing(listings.find((l) => l.id === Number(b.dataset.edit))))
    );
    box.querySelectorAll("[data-del]").forEach((b) => (b.onclick = async () => {
      if (!confirm("Remove this listing?")) return;
      try {
        await api(`/api/listings/${b.dataset.del}`, { method: "DELETE" });
        toast("Listing removed.");
        renderView();
      } catch (err) { toast(err.message); }
    }));
  } catch (err) {
    el.querySelector("#mineList").innerHTML = `<div class="err">${esc(err.message)}</div>`;
  }
}

/* requests -------------------------------------------------------------- */

async function viewRequests(el) {
  const tabs = [["received", "Received (as lender)"], ["sent", "Sent (as borrower)"]];
  el.innerHTML =
    head("Borrowing requests", "Approve, reject and track returns.") +
    `<div class="chips">${tabs
      .map(([v, t]) => `<button data-box="${v}" class="${state.reqBox === v ? "on" : ""}">${t}</button>`)
      .join("")}</div><div id="reqList"><p class="empty">Loading…</p></div>`;
  el.querySelectorAll("[data-box]").forEach((b) => (b.onclick = () => {
    state.reqBox = b.dataset.box;
    renderView();
  }));

  try {
    const { requests } = await api(`/api/requests?box=${state.reqBox}`);
    const box = el.querySelector("#reqList");
    if (!requests.length) {
      box.innerHTML = `<p class="empty">${state.reqBox === "received" ? "No one has requested your items yet." : "You have not sent any requests yet."}</p>`;
      return;
    }
    box.innerHTML = requests.map(requestRow).join("");
    box.querySelectorAll("[data-act]").forEach((b) => (b.onclick = () => act(b.dataset.id, b.dataset.act)));
  } catch (err) {
    el.querySelector("#reqList").innerHTML = `<div class="err">${esc(err.message)}</div>`;
  }
}

function requestRow(r) {
  const actions = [];
  const iLender = r.owner_id === state.user.id || state.user.role === "admin";
  const iBorrower = r.borrower_id === state.user.id || state.user.role === "admin";
  if (r.status === "pending" && iLender) actions.push(["accept", "Approve"], ["reject", "Reject"]);
  if (r.status === "pending" && iBorrower) actions.push(["cancel", "Cancel"]);
  if (r.status === "approved" && iLender) actions.push(["borrow", "Mark handed over"]);
  if (r.status === "approved" && iBorrower) actions.push(["cancel", "Cancel"]);
  if (r.status === "borrowed") actions.push(["return", "Mark returned"]);

  return `<div class="row">
    <div class="meta">
      <b>${esc(r.listing_title)} <span class="st ${esc(r.status)}">${esc(r.status)}</span></b>
      <small>${state.reqBox === "sent" ? `Lender: ${esc(r.owner_name)}` : `Borrower: ${esc(r.borrower_name)} (${esc(r.borrower_email)})`} ·
        ${r.start_date} → ${r.due_date}${r.message ? ` · “${esc(r.message)}”` : ""}</small>
    </div>
    <div class="acts">${actions.map(([a, t]) => `<button class="btn small ${a === "reject" || a === "cancel" ? "danger" : "line"}" data-act="${a}" data-id="${r.id}">${t}</button>`).join("")}</div>
  </div>`;
}

async function act(id, action) {
  try {
    await api(`/api/requests/${id}`, { method: "PATCH", data: { action } });
    toast("Request updated.");
    renderView();
  } catch (err) {
    toast(err.message);
  }
}

/* dashboard ------------------------------------------------------------- */

async function viewDashboard(el) {
  el.innerHTML = head("Dashboard", "Your activity at a glance.") + `<div id="dash"><p class="empty">Loading…</p></div>`;
  try {
    const d = await api("/api/dashboard");
    const s = d.stats;
    el.querySelector("#dash").innerHTML = `
      <div class="stats">
        <div class="stat"><small>My listings</small><b>${s.listings}</b></div>
        <div class="stat"><small>For sale</small><b>${s.forSale}</b></div>
        <div class="stat"><small>Awaiting my reply</small><b>${s.awaitingMyReply}</b></div>
        <div class="stat"><small>Borrowed by me</small><b>${s.borrowedByMe}</b></div>
      </div>
      <div class="split">
        <div class="panel">
          <h3>Recent requests received</h3>
          ${d.received.length ? d.received.slice(0, 6).map(requestRow).join("") : `<p class="empty">No requests yet.</p>`}
        </div>
        <div class="panel">
          <h3>Activity history</h3>
          <div class="list">${d.activity.length
            ? d.activity.map((a) => `<div class="act"><b>${esc(a.action.replace(/-/g, " "))}</b> — ${esc(a.note || "")}<br><small>${dateText(a.created_at)}</small></div>`).join("")
            : `<p class="empty">No activity yet.</p>`}</div>
        </div>
      </div>`;
    el.querySelectorAll("#dash [data-act]").forEach((b) => (b.onclick = () => act(b.dataset.id, b.dataset.act)));
  } catch (err) {
    el.querySelector("#dash").innerHTML = `<div class="err">${esc(err.message)}</div>`;
  }
}

/* admin ----------------------------------------------------------------- */

async function viewAdmin(el) {
  el.innerHTML =
    head("Administration", "Review reports, users and listings.") +
    `<div class="chips">${[["reports", "Reported listings"], ["users", "Users"], ["listings", "All listings"]]
      .map(([v, t]) => `<button data-tab="${v}" class="${state.adminTab === v ? "on" : ""}">${t}</button>`)
      .join("")}</div><div id="adminBox"><p class="empty">Loading…</p></div>`;
  el.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => {
    state.adminTab = b.dataset.tab;
    renderView();
  }));

  try {
    const data = await api("/api/admin");
    const box = el.querySelector("#adminBox");
    if (state.adminTab === "users") {
      box.innerHTML = data.users.map((u) => `<div class="row">
        <div class="meta"><b>${esc(u.name)}</b><small>${esc(u.email)} · ${esc(u.role)} · joined ${dateText(u.created_at)}</small></div>
        <div class="acts"><span class="st ${esc(u.status)}">${esc(u.status)}</span>
          ${u.role === "admin" ? "" : `<button class="btn small ${u.status === "active" ? "danger" : "line"}" data-user="${u.id}" data-status="${u.status === "active" ? "restricted" : "active"}">${u.status === "active" ? "Restrict" : "Restore"}</button>`}
        </div></div>`).join("");
      box.querySelectorAll("[data-user]").forEach((b) => (b.onclick = async () => {
        try {
          await api(`/api/admin/users/${b.dataset.user}`, { method: "PATCH", data: { status: b.dataset.status } });
          toast("User updated.");
          renderView();
        } catch (err) { toast(err.message); }
      }));
    } else if (state.adminTab === "listings") {
      box.innerHTML = data.listings.map((l) => `<div class="row">
        <div class="meta"><b>${esc(l.title)}</b><small>${esc(l.category)} · ${l.type} · ${esc(l.owner_name)}</small></div>
        <div class="acts"><span class="st ${esc(l.status)}">${esc(l.status)}</span>
          <button class="btn small line" data-view="${l.id}">Open</button>
          <button class="btn small danger" data-remove="${l.id}">Remove</button></div></div>`).join("");
      box.querySelectorAll("[data-view]").forEach((b) => (b.onclick = () => openListing(Number(b.dataset.view))));
      box.querySelectorAll("[data-remove]").forEach((b) => (b.onclick = async () => {
        if (!confirm("Remove this listing?")) return;
        try {
          await api(`/api/listings/${b.dataset.remove}`, { method: "DELETE" });
          toast("Listing removed.");
          renderView();
        } catch (err) { toast(err.message); }
      }));
    } else {
      box.innerHTML = data.reports.length
        ? data.reports.map((r) => `<div class="row">
            <div class="meta"><b>${esc(r.reason)} <span class="st ${esc(r.status)}">${esc(r.status)}</span></b>
              <small>${esc(r.listing_title || "Account report")} · by ${esc(r.reporter_name || "unknown")} · ${dateText(r.created_at)}${r.details ? ` · “${esc(r.details)}”` : ""}</small></div>
            <div class="acts">
              <button class="btn small line" data-report="${r.id}" data-status="reviewed">Mark reviewed</button>
              <button class="btn small ghost" data-report="${r.id}" data-status="dismissed">Dismiss</button>
            </div></div>`).join("")
        : `<p class="empty">No reports. The campus is tidy.</p>`;
      box.querySelectorAll("[data-report]").forEach((b) => (b.onclick = async () => {
        try {
          await api(`/api/admin/reports/${b.dataset.report}`, { method: "PATCH", data: { status: b.dataset.status } });
          toast("Report updated.");
          renderView();
        } catch (err) { toast(err.message); }
      }));
    }
  } catch (err) {
    el.querySelector("#adminBox").innerHTML = `<div class="err">${esc(err.message)}</div>`;
  }
}

/* boot ------------------------------------------------------------------ */

async function boot() {
  state.meta = await api("/api/meta").catch(() => state.meta);
  const me = await api("/api/me").catch(() => ({ user: null }));
  state.user = me.user;
  if (!state.user) return renderAuth("login");
  renderShell();
  renderView();
}

boot();
