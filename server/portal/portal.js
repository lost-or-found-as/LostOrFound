// server/portal/portal.js
// T1.9FH: the business portal (hidden, behind ORG_PORTAL_ENABLED). Plain JavaScript, served by
// the API server under /portal; every call goes to the same server's /org routes with the
// user's Supabase session. All user-facing text comes from ./locales/<lang>.json.
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const app = document.getElementById("app");
const state = { t: {}, lang: "no", supa: null, session: null, me: null, orgId: null, reports: [], filter: "", q: "", unread: 0, inbox: [], thread: null, trust: null, poll: null, item: null, itemEdit: null, itemPhoto: 0 };

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const t = (key, params) => {
  let s = state.t[key] ?? key;
  for (const [k, v] of Object.entries(params || {})) s = s.replaceAll(`{{${k}}}`, String(v));
  return esc(s);
};
// Text for an input's value (not HTML), so nothing is escaped.
const tRaw = (key, params) => {
  let s = state.t[key] ?? key;
  for (const [k, v] of Object.entries(params || {})) s = s.replaceAll(`{{${k}}}`, String(v));
  return s;
};
const errorText = (code) => (state.t[`error.${code}`] ? t(`error.${code}`) : t("common.error"));
const fmtDate = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(state.lang === "no" ? "nb-NO" : "en-GB", { day: "numeric", month: "short" });
};

async function api(path, opts = {}) {
  const token = state.session?.access_token;
  const res = await fetch(path, {
    ...opts,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(opts.headers || {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body?.error || `HTTP_${res.status}`), { code: body?.error || `HTTP_${res.status}` });
  return body;
}

// ---------- Screens ----------

function loading() {
  app.innerHTML = `<div class="center"><p class="sub">${t("common.loading")}</p></div>`;
}

function loginErrorText(error) {
  const code = String(error?.code || "");
  const msg = String(error?.message || "");
  if (code === "otp_disabled" || /signups not allowed/i.test(msg)) return t("login.noAccount");
  if (code === "over_email_send_rate_limit" || error?.status === 429) return t("login.rateLimited");
  if (error?.status === 401 || /api key/i.test(msg)) return t("login.badConfig");
  return t("common.error");
}

function loginScreen(message) {
  app.innerHTML = `<div class="center"><form class="box" id="login">
<div><div style="font-weight:900;font-size:20px">${t("app.title")}</div><p class="sub">${t("app.subtitle")}</p></div>
<h1>${t("login.title")}</h1><p class="sub">${t("login.body")}</p>
${message ? `<div class="notice ${message.tone}">${message.html}</div>` : ""}
<label>${t("login.email")}<input type="email" name="email" autocomplete="email" required></label>
<button class="btn" type="submit">${t("login.sendLink")}</button>
<div class="or">${t("login.or")}</div>
<button class="btn ghost" type="button" id="google">${t("login.google")}</button>
</form></div>`;
  // The sign-in link comes back to the portal itself; a pending invitation waits in localStorage.
  const back = location.origin + location.pathname;
  document.getElementById("login").onsubmit = async (e) => {
    e.preventDefault();
    const email = new FormData(e.target).get("email");
    const { error } = await state.supa.auth.signInWithOtp({ email: String(email), options: { emailRedirectTo: back, shouldCreateUser: false } });
    // T1.9FN: say why, so a wrong address or a rate limit is not just «something went wrong».
    if (error) console.warn("[portal] sign-in link failed", error.status, error.code, error.message);
    loginScreen(error ? { tone: "err", html: loginErrorText(error) } : { tone: "ok", html: t("login.linkSent") });
  };
  document.getElementById("google").onclick = () => state.supa.auth.signInWithOAuth({ provider: "google", options: { redirectTo: back } });
}

function shell(active, inner) {
  const org = state.me?.organizations?.find((o) => o.organizationId === state.orgId);
  const nav = (key, href, badge) => `<a class="nav${active === key ? " on" : ""}" href="${href}">${t(`nav.${key}`)}${badge ? `<span class="badge" aria-label="${t("inbox.unreadLabel", { n: badge })}">${badge}</span>` : ""}</a>`;
  app.innerHTML = `<div class="shell"><nav class="side" aria-label="${t("app.title")}">
<div class="brand">Lost or Found</div><div class="orgname">${esc(org?.name || "")}</div>
${state.orgId ? nav("overview", `#/org/${state.orgId}`) + nav("register", `#/org/${state.orgId}/register`) + nav("inbox", `#/org/${state.orgId}/inbox`, state.unread) + nav("members", `#/org/${state.orgId}/members`) + (org?.role === "ADMIN" ? nav("settings", `#/org/${state.orgId}/settings`) : "") : ""}
${state.me?.platformAdmin ? nav("newOrg", "#/new-org") : ""}
${(state.me?.organizations?.length || 0) > 1 ? nav("switch", "#/") : ""}
<div class="foot"><span>${t("nav.signedInAs", { email: state.session?.user?.email || "" })}</span><button class="linkbtn" id="logout">${t("nav.logout")}</button></div>
</nav><main class="main">${inner}</main></div>`;
  document.getElementById("logout").onclick = async () => {
    await state.supa.auth.signOut();
    location.hash = "#/";
    location.reload();
  };
}

function orgPicker() {
  const list = state.me?.organizations || [];
  if (list.length === 1) {
    location.hash = `#/org/${list[0].organizationId}`;
    return;
  }
  const items = list.map((o) => `<a class="card" style="text-decoration:none;color:#0F172A;font-weight:800" href="#/org/${o.organizationId}">${esc(o.name)}<div class="sub">${t(`kind.${o.kind}`)} · ${t(`role.${o.role}`)}</div></a>`).join("");
  shell("", `<h1>${t("orgs.pick")}</h1>${items || `<div class="notice info">${t("orgs.none")}</div>`}`);
}

async function overview(orgId) {
  state.orgId = orgId;
  shell("overview", `<p class="sub">${t("common.loading")}</p>`);
  try {
    const [{ reports }] = await Promise.all([api(`/org/${orgId}/reports`), loadCatalog().catch(() => null)]);
    state.reports = reports || [];
    drawOverview();
  } catch (e) {
    shell("overview", `<div class="notice err">${errorText(e.code)}</div>`);
  }
}

function drawOverview() {
  const all = state.reports;
  const count = (s) => all.filter((r) => r.portalStatus === s).length;
  const q = state.q.toLowerCase();
  const shown = all.filter((r) => (!state.filter || r.portalStatus === state.filter) && (!q || `${r.title} ${itemName(r)} ${r.location_label || ""} ${r.brand || ""}`.toLowerCase().includes(q)));
  const chip = (s, label) => `<button class="chip${state.filter === s ? " on" : ""}" data-f="${s}">${label}</button>`;
  const rows = shown
    .map((r) => `<tr class="clickrow" data-open="${esc(r.id)}"><td class="thumbcell">${r.thumbnailUrl ? `<img class="rowthumb" src="${esc(r.thumbnailUrl)}" alt="" loading="lazy">` : `<div class="rowthumb"></div>`}</td><td style="font-weight:700"><a class="rowlink" href="#/org/${state.orgId}/item/${esc(r.id)}">${esc(itemName(r))}</a></td><td class="muted">${esc(shortPlace(r.location_label))}${r.occurred_at || r.created_at ? `, ${fmtDate(r.occurred_at || r.created_at)}` : ""}</td><td><span class="st st-${r.portalStatus}">${t(`status.${r.portalStatus}`)}</span></td><td class="muted">${r.matchCount || 0}</td><td class="muted">${esc(r.registeredBy || "")}</td></tr>`)
    .join("");
  shell("overview", `<h1>${t("overview.title")}</h1>
<div class="tiles">
<div class="tile"><div class="l">${t("overview.tile.total")}</div><div class="v">${all.length}</div></div>
<div class="tile"><div class="l">${t("overview.tile.match")}</div><div class="v">${count("MATCH")}</div></div>
<div class="tile"><div class="l">${t("overview.tile.expiring")}</div><div class="v">${count("EXPIRING")}</div></div>
<div class="tile"><div class="l">${t("overview.tile.handedOver")}</div><div class="v">${count("HANDED_OVER")}</div></div>
</div>
<div class="row"><label class="search" style="flex-direction:row;font-weight:400"><span class="sr" style="position:absolute;left:-9999px">${t("overview.searchLabel")}</span><input id="q" value="${esc(state.q)}" placeholder="${t("overview.search")}"></label>
${chip("", t("filter.all"))}${chip("NEW", t("status.NEW"))}${chip("MATCH", t("status.MATCH"))}${chip("EXPIRING", t("status.EXPIRING"))}${chip("HANDED_OVER", t("status.HANDED_OVER"))}</div>
${shown.length ? `<div class="tablebox"><table><thead><tr><th>${t("overview.col.photo")}</th><th>${t("overview.col.item")}</th><th>${t("overview.col.found")}</th><th>${t("overview.col.status")}</th><th>${t("overview.col.matches")}</th><th>${t("overview.col.registeredBy")}</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<div class="notice info">${t("overview.empty")}</div>`}`);
  const input = document.getElementById("q");
  input.oninput = () => {
    state.q = input.value;
    const pos = input.selectionStart;
    drawOverview();
    const again = document.getElementById("q");
    again.focus();
    again.setSelectionRange(pos, pos);
  };
  document.querySelectorAll("[data-f]").forEach((b) => (b.onclick = () => { state.filter = b.dataset.f; drawOverview(); }));
  // T1.9FN: the whole row opens the item; the title is the link for keyboard and screen readers.
  document.querySelectorAll("tr[data-open]").forEach((row) => (row.onclick = (e) => { if (!e.target.closest("a")) location.hash = `#/org/${state.orgId}/item/${row.dataset.open}`; }));
}

async function members(orgId) {
  state.orgId = orgId;
  shell("members", `<p class="sub">${t("common.loading")}</p>`);
  try {
    const { members: list } = await api(`/org/${orgId}/members`);
    const org = state.me?.organizations?.find((o) => o.organizationId === orgId);
    const isAdmin = org?.role === "ADMIN";
    const rows = (list || []).map((m) => `<tr><td style="font-weight:700">${esc(m.name || "")}${m.name ? "" : t("members.noName")}${m.you ? ` (${t("members.you")})` : ""}</td><td class="muted">${t(`role.${m.role}`)}</td></tr>`).join("");
    shell("members", `<h1>${t("members.title")}</h1>
<div class="tablebox"><table style="min-width:360px"><tbody>${rows}</tbody></table></div>
<h2 style="margin:8px 0 0;font-size:18px">${t("members.invite")}</h2>
${isAdmin ? `<form class="card row" id="inv" style="align-items:end">
<label style="flex:1 1 260px">${t("members.email")}<input type="email" name="email" required></label>
<label>${t("members.role")}<select name="role"><option value="STAFF">${t("role.STAFF")}</option><option value="ADMIN">${t("role.ADMIN")}</option></select></label>
<button class="btn" type="submit">${t("members.send")}</button></form><div id="invOut"></div>` : `<div class="notice info">${t("members.adminOnly")}</div>`}`);
    const form = document.getElementById("inv");
    if (form) form.onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(form);
      const out = document.getElementById("invOut");
      try {
        const { invite } = await api(`/org/${orgId}/invites`, { method: "POST", body: JSON.stringify({ email: f.get("email"), role: f.get("role") }) });
        out.innerHTML = `<div class="notice ok">${t("members.inviteCreated", { email: invite.email })}<div class="linkout" id="lnk">${esc(invite.link)}</div><button class="btn ghost" type="button" id="cp">${t("members.copy")}</button></div>`;
        document.getElementById("cp").onclick = async (ev) => {
          await navigator.clipboard.writeText(invite.link).catch(() => undefined);
          ev.target.textContent = state.t["members.copied"];
        };
        form.reset();
      } catch (err) {
        out.innerHTML = `<div class="notice err">${errorText(err.code)}</div>`;
      }
    };
  } catch (e) {
    shell("members", `<div class="notice err">${errorText(e.code)}</div>`);
  }
}

function newOrg() {
  const kinds = ["HOTEL", "SCHOOL", "SHOPPING_CENTRE", "TRANSPORT", "VENUE", "OTHER"].map((k) => `<option value="${k}">${t(`kind.${k}`)}</option>`).join("");
  shell("newOrg", `<h1>${t("newOrg.title")}</h1><form class="card" id="no" style="display:flex;flex-direction:column;gap:12px;max-width:480px">
<label>${t("newOrg.name")}<input type="text" name="name" maxlength="80" required></label>
<label>${t("newOrg.kind")}<select name="kind">${kinds}</select></label>
<button class="btn" type="submit">${t("newOrg.create")}</button><div id="noOut"></div></form>`);
  const form = document.getElementById("no");
  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    try {
      const { organization } = await api("/org", { method: "POST", body: JSON.stringify({ name: f.get("name"), kind: f.get("kind") }) });
      state.me = await api("/org/me");
      location.hash = `#/org/${organization.id}/members`;
      setTimeout(() => {
        const box = document.querySelector(".main");
        if (box) box.insertAdjacentHTML("afterbegin", `<div class="notice ok">${t("newOrg.created")}</div>`);
      }, 300);
    } catch (err) {
      document.getElementById("noOut").innerHTML = `<div class="notice err">${errorText(err.code)}</div>`;
    }
  };
}

function inviteScreen(token) {
  app.innerHTML = `<div class="center"><div class="box"><h1>${t("invite.title")}</h1><p class="sub">${t("invite.body")}</p>
<div id="invMsg"></div><button class="btn" id="acc">${t("invite.accept")}</button></div></div>`;
  document.getElementById("acc").onclick = async () => {
    const msg = document.getElementById("invMsg");
    try {
      const r = await api("/org/invites/accept", { method: "POST", body: JSON.stringify({ token }) });
      msg.innerHTML = `<div class="notice ok">${t("invite.done")}</div>`;
      state.me = await api("/org/me");
      setTimeout(() => (location.hash = `#/org/${r.organizationId}`), 1200);
    } catch (e) {
      msg.innerHTML = `<div class="notice err">${errorText(e.code)}</div>`;
    }
  };
}


// ---------- T1.9FI: settings (where lost property is kept) ----------

function settings(orgId) {
  state.orgId = orgId;
  const org = state.me?.organizations?.find((o) => o.organizationId === orgId);
  shell("settings", `<h1>${t("settings.title")}</h1><div class="card" style="display:flex;flex-direction:column;gap:12px;max-width:640px">
<h2 style="margin:0;font-size:18px">${t("settings.place")}</h2><p class="sub">${t("settings.placeBody")}</p>
<div class="notice info" id="cur">${org?.address ? t("settings.current", { address: org.address }) : t("settings.none")}</div>
<form class="row" id="ps" style="align-items:end"><label style="flex:1 1 280px">${t("settings.search")}<input type="text" name="q" minlength="3" required></label><button class="btn" type="submit">${t("settings.searchButton")}</button></form>
<div id="hits" style="display:flex;flex-direction:column;gap:6px"></div></div>`);
  document.getElementById("ps").onsubmit = async (e) => {
    e.preventDefault();
    const q = new FormData(e.target).get("q");
    const hits = document.getElementById("hits");
    hits.innerHTML = `<p class="sub">${t("common.loading")}</p>`;
    try {
      const { results } = await api(`/org/${orgId}/as/geo/search?q=${encodeURIComponent(q)}&language=${state.lang}&region=no`);
      const list = (results || []).filter((r) => Number.isFinite(r.latitude) && Number.isFinite(r.longitude));
      if (!list.length) { hits.innerHTML = `<div class="notice info">${t("settings.noResults")}</div>`; return; }
      hits.innerHTML = list.map((r, i) => `<button class="btn ghost" style="justify-content:flex-start;text-align:left" data-i="${i}">${esc(r.label)}</button>`).join("");
      hits.querySelectorAll("[data-i]").forEach((b) => (b.onclick = async () => {
        const r = list[Number(b.dataset.i)];
        try {
          await api(`/org/${orgId}`, { method: "PATCH", body: JSON.stringify({ address: r.label, lat: r.latitude, lng: r.longitude }) });
          state.me = await api("/org/me");
          document.getElementById("cur").innerHTML = `${t("settings.saved")} ${t("settings.current", { address: r.label })}`;
          hits.innerHTML = "";
        } catch (err) {
          hits.innerHTML = `<div class="notice err">${errorText(err.code)}</div>`;
        }
      }));
    } catch (err) {
      hits.innerHTML = `<div class="notice err">${errorText(err.code)}</div>`;
    }
  };
}

// ---------- T1.9FI: register many found items ----------

async function loadCatalog() {
  if (!state.catalog) state.catalog = await api("/org/catalog");
  return state.catalog;
}

const nameIn = (entry) => (entry ? entry[state.lang] || entry.en || "" : "");

// T1.9FR: a place without country and postcode: «Main Street 8, 1169 Oslo, Norge» → «Main Street 8, Oslo».
const COUNTRIES = new Set(["norge", "norway", "sverige", "sweden", "danmark", "denmark"]);
function shortPlace(label) {
  const parts = String(label || "").split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1 && COUNTRIES.has(parts[parts.length - 1].toLowerCase())) parts.pop();
  return parts.map((p) => p.replace(/^\d{4,5}\s+(?=\S)/, "")).join(", ");
}

// T1.9FQ: a short name for lists. The app writes titles like «Funnet • Sport og friluft • Ball •
// Wilson • Gul»; the portal shows «Ball, Wilson, gul». A title a member typed is shown as typed.
function itemName(r) {
  const title = String(r?.title || "").trim();
  if (!title.includes(" • ")) return title;
  const cat = state.catalog;
  const kind = (r.subcategory_key && nameIn(cat?.items?.[r.subcategory_key])) || (r.category && nameIn(cat?.categories?.[r.category])) || "";
  const color = r.color ? nameIn(cat?.colors?.[r.color]) : "";
  const parts = [kind, r.brand, kind && color ? color.toLowerCase() : color].filter(Boolean);
  return parts.length ? parts.join(", ") : title.split(" • ").slice(1).join(", ") || title;
}

/** A JPEG copy of the photo, at most `max` px on the long side. */
function jpegCopy(file, max, quality) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error("IMAGE_INVALID"))), "image/jpeg", quality);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("IMAGE_INVALID")); };
    img.src = url;
  });
}
const toBase64 = (blob) => new Promise((resolve) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(",")[1] || "");
  r.readAsDataURL(blob);
});

async function register(orgId) {
  state.orgId = orgId;
  const org = state.me?.organizations?.find((o) => o.organizationId === orgId);
  if (!org?.hasPlace) {
    shell("register", `<h1>${t("register.title")}</h1><div class="notice info">${t("register.needPlace")}</div>${org?.role === "ADMIN" ? `<a class="btn" href="#/org/${orgId}/settings" style="align-self:flex-start">${t("nav.settings")}</a>` : ""}`);
    return;
  }
  shell("register", `<p class="sub">${t("common.loading")}</p>`);
  try { await loadCatalog(); } catch (e) { shell("register", `<div class="notice err">${errorText(e.code)}</div>`); return; }
  state.cards = [];
  state.common = { place: "", date: new Date().toISOString().slice(0, 10) };
  drawRegister(org);
}

function cardHtml(c, i) {
  const cat = state.catalog;
  const cats = Object.entries(cat.categories).sort((a, b) => nameIn(a[1]).localeCompare(nameIn(b[1])));
  const items = Object.entries(cat.items).filter(([k]) => (cat.itemCategories[k] || []).includes(c.category)).sort((a, b) => nameIn(a[1]).localeCompare(nameIn(b[1])));
  const colors = Object.entries(cat.colors);
  const opt = (v, label, on) => `<option value="${esc(v)}"${on ? " selected" : ""}>${esc(label)}</option>`;
  const badge = c.status === "analysing" ? t("register.analysing") : c.status === "saved" ? t("register.saved") : c.status === "error" ? `${t("register.failed")}: ${errorText(c.error)}` : c.suggested ? t("register.suggested") : c.analysisError === "IMAGE_ANALYSIS_DISABLED" ? t("register.analysisOff") : c.analysisError === "IMAGE_ANALYSIS_DAILY_LIMIT" ? t("register.analysisLimit") : t("register.noSuggestion");
  const tone = c.status === "saved" ? "ok" : c.status === "error" ? "err" : "info";
  const off = c.status === "saving" || c.status === "saved" ? " disabled" : "";
  return `<div class="card" style="display:flex;flex-direction:column;gap:8px" data-card="${i}">
<img src="${c.url}" alt="" style="width:100%;height:150px;object-fit:cover;border-radius:12px;background:#CBD5E1">
<label>${t("register.item")}<input type="text" data-k="title" value="${esc(c.title)}" maxlength="80"${off}></label>
<label>${t("register.category")}<select data-k="category"${off}>${opt("", "–", !c.category)}${cats.map(([k, v]) => opt(k, nameIn(v), k === c.category)).join("")}</select></label>
<label>${t("register.type")}<select data-k="item"${off}>${opt("", t("register.unknown"), !c.item)}${items.map(([k, v]) => opt(k, nameIn(v), k === c.item)).join("")}</select></label>
<label>${t("register.color")}<select data-k="color"${off}>${opt("", t("register.unknown"), !c.color)}${colors.map(([k, v]) => opt(k, nameIn(v), k === c.color)).join("")}</select></label>
<label>${t("register.description")}<input type="text" data-k="description" value="${esc(c.description)}" maxlength="300"${off}></label>
<div class="notice ${tone}" style="font-size:12px;padding:6px 8px">${badge}</div>
${c.status === "saved" ? "" : `<button class="btn ghost" type="button" data-rm="${i}"${off}>${t("register.remove")}</button>`}
</div>`;
}

function drawRegister(org) {
  const pending = state.cards.filter((c) => c.status !== "saved");
  const busy = state.cards.some((c) => c.status === "saving");
  shell("register", `<h1>${t("register.title")}</h1>
<label class="card" style="border:2px dashed #94A3B8;cursor:pointer;flex-direction:row;align-items:center;gap:16px;flex-wrap:wrap">
<span style="flex:1 1 280px"><span style="display:block;font-size:17px;font-weight:800;color:#0F172A">${t("register.drop")}</span><span class="sub">${t("register.dropBody")}</span></span>
<span class="btn ghost">${t("register.choose")}</span><input id="files" type="file" accept="image/*" multiple style="position:absolute;left:-9999px"></label>
<div class="row" style="align-items:end">
<label style="flex:1 1 280px">${t("register.place")}<input type="text" id="place" value="${esc(state.common.place)}" placeholder="${t("register.placeHint")}" maxlength="80"></label>
<label style="flex:0 1 200px">${t("register.date")}<input type="date" id="date" value="${esc(state.common.date)}" style="min-height:44px;border:1px solid #94A3B8;border-radius:12px;padding:0 12px;font:inherit"></label>
</div>
<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px">${state.cards.map(cardHtml).join("")}</div>
<div id="regMsg"></div>
${pending.length ? `<div class="row" style="justify-content:flex-end"><button class="btn" id="saveAll"${busy ? " disabled" : ""}>${busy ? t("register.saving") : t("register.saveAll", { count: pending.length })}</button></div>` : ""}`);
  document.getElementById("files").onchange = (e) => addFiles([...e.target.files], org);
  document.getElementById("place").oninput = (e) => (state.common.place = e.target.value);
  document.getElementById("date").oninput = (e) => (state.common.date = e.target.value);
  document.querySelectorAll("[data-card]").forEach((el) => {
    const c = state.cards[Number(el.dataset.card)];
    el.querySelectorAll("[data-k]").forEach((input) => {
      input.onchange = () => {
        c[input.dataset.k] = input.value;
        if (input.dataset.k === "category") { c.item = ""; drawRegister(org); }
        if (input.dataset.k === "item" && input.value) { c.title = nameIn(state.catalog.items[input.value]); drawRegister(org); }
      };
      if (input.tagName === "INPUT") input.oninput = () => (c[input.dataset.k] = input.value);
    });
  });
  document.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = () => { state.cards.splice(Number(b.dataset.rm), 1); drawRegister(org); }));
  const save = document.getElementById("saveAll");
  if (save) save.onclick = () => saveAll(org);
}

async function addFiles(files, org) {
  for (const file of files.slice(0, 40)) {
    const card = { file, url: URL.createObjectURL(file), title: "", category: "", item: "", color: "", description: "", status: "analysing", suggested: false };
    state.cards.push(card);
  }
  drawRegister(org);
  // One photo at a time, so the server is not flooded.
  for (const card of state.cards.filter((c) => c.status === "analysing")) {
    try {
      card.upload = await jpegCopy(card.file, 1600, 0.82);
      const small = await jpegCopy(card.file, 768, 0.7);
      const { suggestion, status } = await api(`/org/${state.orgId}/as/image-analysis`, { method: "POST", body: JSON.stringify({ images: [await toBase64(small)] }) });
      if (status !== "NO_ITEM" && suggestion?.category) {
        card.category = suggestion.category;
        card.item = suggestion.item || "";
        card.color = (suggestion.colors || [])[0] || "";
        card.title = suggestion.item ? nameIn(state.catalog.items[suggestion.item]) : nameIn(state.catalog.categories[suggestion.category]);
        card.suggested = true;
      }
    } catch (e) {
      // No suggestion: the member fills in the fields; the photo is still used.
      if (!card.upload) card.upload = card.file;
      card.analysisError = e.code || null;
    }
    card.status = "ready";
    drawRegister(org);
  }
}

async function saveAll(org) {
  const todo = state.cards.filter((c) => c.status === "ready" || c.status === "error");
  if (todo.some((c) => !c.category || c.title.trim().length < 2)) {
    document.getElementById("regMsg").innerHTML = `<div class="notice err">${t("register.missing")}</div>`;
    return;
  }
  const place = state.common.place.trim();
  const occurredAt = new Date(`${state.common.date || new Date().toISOString().slice(0, 10)}T12:00:00`).toISOString();
  for (const c of todo) {
    c.status = "saving";
    drawRegister(org);
    try {
      c.requestId = c.requestId || (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
      const { report } = await api(`/org/${state.orgId}/as/reports`, {
        method: "POST",
        body: JSON.stringify({
          type: "FOUND",
          category: c.category,
          subcategory_key: c.item || null,
          title: c.title.trim(),
          description: c.description.trim() || null,
          color: c.color || null,
          occurred_at: occurredAt,
          lat: org.lat,
          lng: org.lng,
          location_label: place ? `${org.name}, ${place}` : org.name,
          custody: "HANDED_IN",
          custody_place: org.name,
          client_request_id: c.requestId,
        }),
      });
      if (!c.photoSaved) {
        const signed = await api(`/org/${state.orgId}/as/storage/signed-upload`, { method: "POST", body: JSON.stringify({ reportId: report.id, ext: "jpg" }) });
        const put = await fetch(signed.signedUrl, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: c.upload || c.file });
        if (!put.ok) throw Object.assign(new Error("IMAGE_UPLOAD_FAILED"), { code: "IMAGE_UPLOAD_FAILED" });
        await api(`/org/${state.orgId}/as/reports/${report.id}/images`, { method: "POST", body: JSON.stringify({ path: signed.path, sort_order: 0 }) });
        c.photoSaved = true;
      }
      c.status = "saved";
    } catch (e) {
      c.status = "error";
      c.error = e.code || "common";
    }
    drawRegister(org);
  }
  if (state.cards.every((c) => c.status === "saved")) document.getElementById("regMsg").innerHTML = `<div class="notice ok">${t("register.allSaved")}</div>`;
}

// ---------- One item (T1.9FN) ----------

async function itemScreen(orgId, reportId) {
  state.orgId = orgId;
  shell("overview", `<p class="sub">${t("common.loading")}</p>`);
  try {
    const [item] = await Promise.all([api(`/org/${orgId}/reports/${reportId}`), loadCatalog()]);
    state.item = item;
    state.itemEdit = null;
    state.itemPhoto = 0;
    drawItem(orgId);
  } catch (e) {
    shell("overview", `<a class="back" href="#/org/${orgId}">‹ ${t("item.back")}</a><div class="notice err">${errorText(e.code)}</div>`);
  }
}

function catalogName(kind, key) {
  return key ? nameIn(state.catalog?.[kind]?.[key]) || key : "";
}

function drawItem(orgId, notice) {
  const it = state.item;
  const r = it.report;
  const closed = it.portalStatus === "HANDED_OVER";
  const shown = it.images.filter((i) => i.url);
  const main = shown[state.itemPhoto] || shown[0];
  const photos = `<div class="photos">${main ? `<img class="mainphoto" src="${esc(main.url)}" alt="${t("item.photoAlt", { title: itemName(r) })}">` : `<div class="mainphoto nophoto">${t("item.noPhoto")}</div>`}
${shown.length > 1 ? `<div class="row">${shown.map((p, i) => `<button class="thumbbtn${i === state.itemPhoto ? " on" : ""}" type="button" data-photo="${i}" aria-label="${t("item.photoN", { n: i + 1 })}"><img src="${esc(p.url)}" alt=""></button>`).join("")}</div>` : ""}</div>`;
  const row = (label, value) => (value ? `<div class="k">${label}</div><div>${value}</div>` : "");
  const category = [catalogName("categories", r.category), catalogName("items", r.subcategory_key)].filter(Boolean).map(esc).join(" · ");
  const colorBrand = [catalogName("colors", r.color), r.brand].filter(Boolean).map(esc).join(" · ");
  const found = [shortPlace(r.location_label), r.occurred_at ? fmtDate(r.occurred_at) : ""].filter(Boolean).map(esc).join(", ");
  const facts = `<section class="facts" aria-label="${t("item.details")}">
${row(t("item.category"), category)}${row(t("item.colorBrand"), colorBrand)}${row(t("item.description"), esc(r.description || ""))}
${row(t("item.found"), found)}${row(t("item.kept"), r.custody_place ? t("item.keptAt", { place: r.custody_place }) : "")}
${row(t("item.registeredBy"), it.registeredBy ? `${esc(it.registeredBy)}, ${fmtDate(r.created_at)}` : fmtDate(r.created_at))}
${closed ? row(t("item.closed"), r.closed_at ? fmtDate(r.closed_at) : "") : row(t("item.visibleUntil"), r.visible_until ? fmtDate(r.visible_until) : "")}</section>`;
  const matches = it.matches
    .map((m) => m.chat
      ? `<div class="match on"><div style="flex:1 1 240px"><div style="font-weight:800">${t("item.matchConfirmed")}</div><div class="sub">${t("item.messages", { n: m.messages })}</div></div><a class="btn" href="#/org/${orgId}/inbox/${esc(m.id)}">${t("item.openChat")}</a></div>`
      : `<div class="match"><div style="flex:1 1 240px"><div style="font-weight:800">${t("item.matchPossible")}</div><div class="sub">${t("item.matchPossibleHelp")}</div></div></div>`)
    .join("");
  const actions = closed ? "" : `<div class="row"><button class="btn ghost" type="button" id="edit">${t("item.edit")}</button><button class="btn ghost" type="button" id="outside">${t("item.handedOutside")}</button></div>`;
  shell("overview", `<a class="back" href="#/org/${orgId}">‹ ${t("item.back")}</a>
<div class="row"><h1 style="flex:1 1 300px">${esc(itemName(r))}</h1><span class="st st-${it.portalStatus}">${t(`status.${it.portalStatus}`)}</span></div>
<div id="itemMsg" role="status">${notice ? `<div class="notice ${notice[0]}">${notice[1]}</div>` : ""}</div>
${state.itemEdit ? editHtml() : `<div class="itemtop">${photos}${facts}</div>
<section class="card" aria-label="${t("item.matches")}" style="display:flex;flex-direction:column;gap:10px"><h2 class="h2">${t("item.matchesN", { n: it.matches.length })}</h2>${matches || `<p class="sub">${t("item.noMatches")}</p>`}</section>
${actions}`}`);
  if (state.itemEdit) return wireEdit(orgId);
  document.querySelectorAll("[data-photo]").forEach((b) => (b.onclick = () => { state.itemPhoto = Number(b.dataset.photo); drawItem(orgId); }));
  const edit = document.getElementById("edit");
  if (edit) edit.onclick = () => {
    state.itemEdit = { title: r.title || "", category: r.category || "", item: r.subcategory_key || "", color: r.color || "", brand: r.brand || "", description: r.description || "" };
    drawItem(orgId);
  };
  const outside = document.getElementById("outside");
  if (outside) outside.onclick = async () => {
    if (!window.confirm(tRaw("item.handedOutsideConfirm"))) return;
    outside.disabled = true;
    try {
      await api(`/org/${orgId}/as/reports/${r.id}/close`, { method: "POST", body: "{}" });
      state.item = await api(`/org/${orgId}/reports/${r.id}`);
      drawItem(orgId, ["ok", t("item.handedOutsideDone")]);
    } catch (e) {
      outside.disabled = false;
      document.getElementById("itemMsg").innerHTML = `<div class="notice err">${errorText(e.code)}</div>`;
    }
  };
}

function editHtml() {
  const e = state.itemEdit;
  const cat = state.catalog;
  const opt = (v, label, on) => `<option value="${esc(v)}"${on ? " selected" : ""}>${esc(label)}</option>`;
  const cats = Object.entries(cat.categories).sort((a, b) => nameIn(a[1]).localeCompare(nameIn(b[1])));
  const items = Object.entries(cat.items).filter(([k]) => (cat.itemCategories[k] || []).includes(e.category)).sort((a, b) => nameIn(a[1]).localeCompare(nameIn(b[1])));
  const photos = state.item.images
    .map((p, i) => `<div class="editphoto">${p.url ? `<img src="${esc(p.url)}" alt="${t("item.photoN", { n: i + 1 })}">` : `<div class="nophoto">${t("item.noPhoto")}</div>`}<button class="btn ghost" type="button" data-rmphoto="${i}">${t("item.removePhoto")}</button></div>`)
    .join("");
  return `<form class="card editform" id="editForm">
<label>${t("register.item")}<input type="text" data-k="title" value="${esc(e.title)}" maxlength="80" required></label>
<div class="row"><label style="flex:1 1 220px">${t("register.category")}<select data-k="category">${cats.map(([k, v]) => opt(k, nameIn(v), k === e.category)).join("")}</select></label>
<label style="flex:1 1 220px">${t("register.type")}<select data-k="item">${opt("", t("register.unknown"), !e.item)}${items.map(([k, v]) => opt(k, nameIn(v), k === e.item)).join("")}</select></label></div>
<div class="row"><label style="flex:1 1 220px">${t("register.color")}<select data-k="color">${opt("", t("register.unknown"), !e.color)}${Object.entries(cat.colors).map(([k, v]) => opt(k, nameIn(v), k === e.color)).join("")}</select></label>
<label style="flex:1 1 220px">${t("item.brand")}<input type="text" data-k="brand" value="${esc(e.brand)}" maxlength="60"></label></div>
<label>${t("register.description")}<textarea data-k="description" rows="3" maxlength="300">${esc(e.description)}</textarea></label>
<div style="font-weight:800">${t("item.photos")}</div>
<div class="editphotos">${photos}<label class="addphoto">${t("item.addPhoto")}<input type="file" id="addPhoto" accept="image/*" style="position:absolute;left:-9999px"></label></div>
<div class="row"><button class="btn" type="submit">${t("item.save")}</button><button class="btn ghost" type="button" id="cancel">${t("item.cancel")}</button></div></form>`;
}

function wireEdit(orgId) {
  const e = state.itemEdit;
  const r = state.item.report;
  const say = (tone, html) => (document.getElementById("itemMsg").innerHTML = `<div class="notice ${tone}">${html}</div>`);
  const reloadItem = async (notice) => {
    state.item = await api(`/org/${orgId}/reports/${r.id}`);
    drawItem(orgId, notice);
  };
  document.querySelectorAll("#editForm [data-k]").forEach((input) => {
    const set = () => (e[input.dataset.k] = input.value);
    input.oninput = set;
    input.onchange = () => {
      set();
      if (input.dataset.k === "category") { e.item = ""; drawItem(orgId); }
    };
  });
  document.getElementById("cancel").onclick = () => { state.itemEdit = null; drawItem(orgId); };
  document.getElementById("editForm").onsubmit = async (ev) => {
    ev.preventDefault();
    if (e.title.trim().length < 2 || !e.category) return say("err", t("register.missing"));
    ev.submitter.disabled = true;
    try {
      await api(`/org/${orgId}/as/reports/${r.id}`, {
        method: "PATCH",
        body: JSON.stringify({ title: e.title.trim(), category: e.category, subcategory_key: e.item || null, color: e.color || null, brand: e.brand.trim() || null, description: e.description.trim() || null }),
      });
      state.itemEdit = null;
      await reloadItem(["ok", t("item.saved")]);
    } catch (err) {
      ev.submitter.disabled = false;
      say("err", errorText(err.code));
    }
  };
  document.querySelectorAll("[data-rmphoto]").forEach((b) => (b.onclick = async () => {
    const photo = state.item.images[Number(b.dataset.rmphoto)];
    if (!photo || !window.confirm(tRaw("item.removePhotoConfirm"))) return;
    b.disabled = true;
    try {
      await api(`/org/${orgId}/as/reports/${r.id}/images/remove`, { method: "POST", body: JSON.stringify({ path: photo.path }) });
      state.item = await api(`/org/${orgId}/reports/${r.id}`);
      drawItem(orgId, ["ok", t("item.photoRemoved")]);
    } catch (err) {
      b.disabled = false;
      say("err", errorText(err.code));
    }
  }));
  document.getElementById("addPhoto").onchange = async (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    say("info", t("item.uploading"));
    try {
      const upload = await jpegCopy(file, 1600, 0.82);
      const signed = await api(`/org/${orgId}/as/storage/signed-upload`, { method: "POST", body: JSON.stringify({ reportId: r.id, ext: "jpg" }) });
      const put = await fetch(signed.signedUrl, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: upload });
      if (!put.ok) throw Object.assign(new Error("IMAGE_UPLOAD_FAILED"), { code: "IMAGE_UPLOAD_FAILED" });
      await api(`/org/${orgId}/as/reports/${r.id}/images`, { method: "POST", body: JSON.stringify({ path: signed.path, sort_order: state.item.images.length }) });
      state.item = await api(`/org/${orgId}/reports/${r.id}`);
      drawItem(orgId, ["ok", t("item.photoAdded")]);
    } catch (err) {
      say("err", errorText(err.code));
    }
  };
}

// ---------- Inbox (T1.9FK) ----------
// The app's own chats on the organization's found items. Members answer as the organization;
// the owner sees the organization's name, the portal also shows which member wrote.

const fmtTime = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const loc = state.lang === "no" ? "nb-NO" : "en-GB";
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString(loc, { day: "numeric", month: "short" });
};

async function refreshUnread(orgId) {
  try {
    const r = await api(`/org/${orgId}/inbox`);
    state.inbox = r.items || [];
    state.unread = r.unread || 0;
  } catch {
    // The badge is a nicety; the portal works without it.
  }
}

function stopPoll() {
  if (state.poll) clearInterval(state.poll);
  state.poll = null;
}

async function inboxScreen(orgId, matchId) {
  state.orgId = orgId;
  stopPoll();
  shell("inbox", `<p class="sub">${t("common.loading")}</p>`);
  try {
    await loadInbox(orgId, matchId);
  } catch (e) {
    shell("inbox", `<h1>${t("inbox.title")}</h1><div class="notice err">${errorText(e.code)}</div>`);
    return;
  }
  drawInbox(orgId, matchId);
  // New messages show up without a reload; a half-written answer is kept.
  state.poll = setInterval(async () => {
    if (!location.hash.includes(`/org/${orgId}/inbox`)) return stopPoll();
    // Not while someone is typing a code or a question; the answer box itself is kept.
    const el = document.activeElement;
    if (el && el.id !== "reply" && /^(INPUT|TEXTAREA)$/.test(el.tagName) && el.value) return;
    try {
      await loadInbox(orgId, matchId);
      drawInbox(orgId, matchId);
    } catch {}
  }, 20000);
}

async function loadInbox(orgId, matchId) {
  const [list] = await Promise.all([api(`/org/${orgId}/inbox`), loadCatalog().catch(() => null)]);
  state.inbox = list.items || [];
  state.thread = null;
  state.trust = null;
  if (matchId) {
    const [thread, trust] = await Promise.all([
      api(`/org/${orgId}/inbox/${matchId}`),
      api(`/org/${orgId}/as/trust/MATCH/${matchId}`).catch(() => null),
    ]);
    state.thread = thread;
    state.trust = trust;
    const item = state.inbox.find((i) => i.matchId === matchId);
    if (item) item.unread = false;
  }
  state.unread = state.inbox.filter((i) => i.unread).length;
}

function drawInbox(orgId, matchId) {
  const draft = document.getElementById("reply")?.value || "";
  const focused = document.activeElement?.id;
  const items = state.inbox
    .map((i) => `<a class="conv${i.matchId === matchId ? " on" : ""}${i.unread ? " unread" : ""}" href="#/org/${orgId}/inbox/${i.matchId}">
<div class="convtop"><span class="convtitle">${esc(itemName(i))}</span><span class="convtime">${i.last ? fmtTime(i.last.at) : ""}</span></div>
<div class="convsub">${i.handedOver ? `<span class="st st-HANDED_OVER">${t("status.HANDED_OVER")}</span> ` : ""}${t("inbox.fromOwner")}</div>
<div class="convlast">${i.last ? `${i.last.fromOrg ? `${t("inbox.you")}: ` : ""}${esc(i.last.body)}` : t("inbox.noMessages")}</div></a>`)
    .join("");
  const list = `<div class="convs">${items || `<div class="notice info">${t("inbox.empty")}</div>`}</div>`;
  shell("inbox", `<h1>${t("inbox.title")}</h1><div class="inbox">${list}${matchId ? threadHtml() : `<section class="thread empty"><p class="sub">${state.inbox.length ? t("inbox.pick") : t("inbox.emptyHelp")}</p></section>`}</div>`);
  if (!matchId || !state.thread) return;
  wireThread(orgId, matchId);
  const reply = document.getElementById("reply");
  if (reply && draft) reply.value = draft;
  if (focused === "reply") reply?.focus();
  const msgs = document.getElementById("msgs");
  if (msgs) msgs.scrollTop = msgs.scrollHeight;
}

function threadHtml() {
  const th = state.thread;
  const r = th.report;
  const org = esc(th.orgName || "");
  const bubbles = th.messages
    .map((m) => `<div class="msg ${m.fromOrg ? "out" : "in"}">${esc(m.body)}<div class="meta">${m.fromOrg ? (m.author ? `${org} (${esc(m.author)})` : org) : t("inbox.owner")} · ${fmtTime(m.at)}</div></div>`)
    .join("");
  const head = `<div class="threadhead">${r.thumbnailUrl ? `<img class="thumb" src="${esc(r.thumbnailUrl)}" alt="">` : `<div class="thumb"></div>`}
<div style="flex:1 1 200px"><div class="threadtitle">${esc(itemName(r))}</div><div class="sub">${esc(shortPlace(r.locationLabel))}${r.occurredAt ? `, ${fmtDate(r.occurredAt)}` : ""}</div></div>
${r.handedOver ? `<span class="st st-HANDED_OVER">${t("status.HANDED_OVER")}</span>` : `<button class="btn ghost" id="pickup" type="button">${t("inbox.pickup")}</button><button class="btn green" id="handover" type="button" aria-expanded="false" aria-controls="handoverBox">${t("inbox.markHandedOver")}</button>`}</div>`;
  return `<section class="thread" aria-label="${t("inbox.conversation")}">${head}
${r.handedOver ? "" : handoverHtml()}
<div class="msgs" id="msgs">${bubbles || `<p class="sub" style="text-align:center">${t("inbox.noMessages")}</p>`}</div>
<form class="replybar" id="replyForm"><label class="grow"><span class="sr">${t("inbox.replyLabel")}</span><textarea id="reply" rows="2" maxlength="1000" placeholder="${t("inbox.replyPlaceholder")}"></textarea></label><button class="btn" type="submit">${t("inbox.send")}</button></form>
<div id="threadMsg" role="status"></div></section>`;
}

function handoverHtml() {
  const tr = state.trust;
  const q = tr?.question;
  let question = "";
  if (q) {
    const judge = q.status === "ANSWERED"
      ? `<div class="row"><button class="btn green" type="button" data-judge="yes" data-q="${esc(q.id)}">${t("inbox.answerMatches")}</button><button class="btn ghost" type="button" data-judge="no" data-q="${esc(q.id)}">${t("inbox.answerWrong")}</button></div>`
      : "";
    question = `<div class="qbox"><div><b>${t("inbox.question")}:</b> ${esc(q.question)}</div>
<div>${q.answer ? `<b>${t("inbox.answer")}:</b> ${esc(q.answer)}` : `<span class="sub">${t("inbox.waitingAnswer")}</span>`}</div>
<div class="sub">${t(`inbox.qstatus.${q.status}`)}</div>${judge}</div>`;
  }
  const ask = tr?.canAsk
    ? `<form class="row" id="askForm"><label class="grow"><span class="sr">${t("inbox.askLabel")}</span><input type="text" id="askText" maxlength="200" placeholder="${t("inbox.askPlaceholder")}"></label><button class="btn ghost" type="submit">${t("inbox.ask")}</button></form>`
    : "";
  const locked = tr?.handover?.locked ? `<div class="notice err">${t("error.CODE_LOCKED")}</div>` : "";
  return `<div class="handover" id="handoverBox" hidden>
<p class="sub">${t("inbox.handoverHelp")}</p>${locked}
<form class="row" id="codeForm"><label class="grow"><span class="sr">${t("inbox.codeLabel")}</span><input type="text" id="code" inputmode="numeric" autocomplete="off" maxlength="12" placeholder="${t("inbox.codePlaceholder")}"></label><button class="btn green" type="submit">${t("inbox.confirmHandover")}</button></form>
<div class="sub">${t("inbox.noCode")} <button class="linkbtn dark" type="button" id="propose">${t("inbox.askOwnerConfirm")}</button></div>
<div class="sep"></div><div style="font-weight:800">${t("inbox.checkTitle")}</div><p class="sub">${t("inbox.checkHelp")}</p>${question}${ask}</div>`;
}

function wireThread(orgId, matchId) {
  const say = (tone, html) => (document.getElementById("threadMsg").innerHTML = `<div class="notice ${tone}">${html}</div>`);
  const as = (path, body) => api(`/org/${orgId}/as${path}`, { method: "POST", body: JSON.stringify(body || {}) });
  const reload = async (msg) => {
    await loadInbox(orgId, matchId);
    drawInbox(orgId, matchId);
    if (msg) say(msg[0], msg[1]);
  };
  const busy = async (btn, fn) => {
    if (btn) btn.disabled = true;
    try { await fn(); } catch (e) { say("err", errorText(e.code)); } finally { if (btn && document.body.contains(btn)) btn.disabled = false; }
  };
  document.getElementById("replyForm").onsubmit = (e) => {
    e.preventDefault();
    const box = document.getElementById("reply");
    const body = box.value.trim();
    if (!body) return;
    busy(e.submitter, async () => {
      await as(`/matches/${matchId}/messages`, { body });
      box.value = "";
      await reload();
    });
  };
  const pickup = document.getElementById("pickup");
  if (pickup) pickup.onclick = () => {
    const box = document.getElementById("reply");
    box.value = state.thread.address ? tRaw("inbox.pickupTemplate", { address: state.thread.address }) : tRaw("inbox.pickupTemplateNoAddress");
    box.focus();
  };
  const toggle = document.getElementById("handover");
  if (toggle) toggle.onclick = () => {
    const box = document.getElementById("handoverBox");
    box.hidden = !box.hidden;
    toggle.setAttribute("aria-expanded", String(!box.hidden));
    if (!box.hidden) document.getElementById("code")?.focus();
  };
  const codeForm = document.getElementById("codeForm");
  if (codeForm) codeForm.onsubmit = (e) => {
    e.preventDefault();
    const code = document.getElementById("code").value.replace(/\s+/g, "");
    if (!code) return;
    busy(e.submitter, async () => {
      await as(`/trust/MATCH/${matchId}/handover`, { code });
      await reload(["ok", t("inbox.handedOverDone")]);
    });
  };
  const propose = document.getElementById("propose");
  if (propose) propose.onclick = () => busy(propose, async () => {
    await as("/resolutions/propose", { contextType: "MATCH", contextId: matchId });
    say("ok", t("inbox.ownerAsked"));
  });
  const askForm = document.getElementById("askForm");
  if (askForm) askForm.onsubmit = (e) => {
    e.preventDefault();
    const question = document.getElementById("askText").value.trim();
    if (!question) return;
    busy(e.submitter, async () => {
      await as(`/trust/MATCH/${matchId}/question`, { question });
      await reload(["ok", t("inbox.questionSent")]);
      openHandover();
    });
  };
  document.querySelectorAll("[data-judge]").forEach((b) => (b.onclick = () => busy(b, async () => {
    await as(`/trust/question/${b.dataset.q}/judge`, { matches: b.dataset.judge === "yes" });
    await reload();
    openHandover();
  })));
}

function openHandover() {
  const box = document.getElementById("handoverBox");
  if (!box) return;
  box.hidden = false;
  document.getElementById("handover")?.setAttribute("aria-expanded", "true");
}

// ---------- Two-step sign-in (T1.9FO) ----------
// Accounts with an authenticator app (today: admins) confirm with its code before the portal
// opens, as in the app. Without it the server does not treat an admin as an admin.

async function needsSecondStep() {
  try {
    const { data } = await state.supa.auth.mfa.getAuthenticatorAssuranceLevel();
    return data?.nextLevel === "aal2" && data?.currentLevel !== "aal2";
  } catch {
    return false;
  }
}

function mfaScreen(message) {
  const email = state.session?.user?.email || "";
  app.innerHTML = `<div class="center"><form class="box" id="mfa">
<div><div style="font-weight:900;font-size:20px">${t("app.title")}</div><p class="sub">${t("app.subtitle")}</p></div>
<h1>${t("mfa.title")}</h1><p class="sub">${t("mfa.body")}</p>
<label>${t("mfa.code")}<input type="text" id="mfaCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required placeholder="123456" class="codeinput"></label>
${message ? `<div class="notice ${message.tone}" role="alert">${message.html}</div>` : ""}
<button class="btn" type="submit">${t("mfa.confirm")}</button>
<p class="sub" style="font-size:14px">${t("mfa.signedInAs", { email })} · <button class="linkbtn dark" type="button" id="mfaOut">${t("nav.logout")}</button></p>
</form></div>`;
  const input = document.getElementById("mfaCode");
  input.focus();
  document.getElementById("mfaOut").onclick = async () => {
    await state.supa.auth.signOut();
    location.hash = "#/";
    location.reload();
  };
  document.getElementById("mfa").onsubmit = async (e) => {
    e.preventDefault();
    const code = input.value.replace(/\D/g, "");
    if (code.length !== 6) return mfaScreen({ tone: "err", html: t("mfa.sixDigits") });
    e.submitter.disabled = true;
    try {
      const { data: factors, error: listError } = await state.supa.auth.mfa.listFactors();
      if (listError) throw listError;
      const factor = (factors?.totp || []).find((f) => f.status === "verified");
      if (!factor) return mfaScreen({ tone: "err", html: t("mfa.noFactor") });
      const { error } = await state.supa.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
      if (error) {
        console.warn("[portal] second step failed", error.status, error.code);
        const wrong = error.code === "mfa_verification_failed" || /invalid|expired/i.test(String(error.message || ""));
        return mfaScreen({ tone: "err", html: wrong ? t("mfa.wrong") : t("common.error") });
      }
      const { data } = await state.supa.auth.getSession();
      state.session = data.session;
      state.me = null;
      route();
    } catch (err) {
      console.warn("[portal] second step failed", err?.message || err);
      mfaScreen({ tone: "err", html: t("common.error") });
    }
  };
}

// ---------- Routing ----------

async function route() {
  const hash = location.hash.replace(/^#/, "") || "/";
  const invite = hash.match(/^\/invite\/([A-Za-z0-9_-]{20,})$/);
  if (!state.session) {
    // The sign-in link may open in a new tab: keep the invitation until the user is signed in.
    if (invite) try { localStorage.setItem("lof.portal.invite", invite[1]); } catch {}
    return loginScreen(invite ? { tone: "info", html: t("invite.body") } : null);
  }
  if (await needsSecondStep()) return mfaScreen();
  let pending = null;
  try { pending = localStorage.getItem("lof.portal.invite"); localStorage.removeItem("lof.portal.invite"); } catch {}
  if (invite) return inviteScreen(invite[1]);
  if (pending && /^[A-Za-z0-9_-]{20,}$/.test(pending)) { location.hash = `#/invite/${pending}`; return; }
  if (!state.me) {
    loading();
    try {
      state.me = await api("/org/me");
    } catch (e) {
      app.innerHTML = `<div class="center"><div class="box"><div class="notice err">${errorText(e.code)}</div><button class="btn" onclick="location.reload()">${t("common.retry")}</button></div></div>`;
      return;
    }
  }
  let m;
  stopPoll();
  const inOrg = hash.match(/^\/org\/([0-9a-f-]{36})/);
  if (inOrg && inOrg[1] !== state.orgId) state.unread = 0;
  if (inOrg && !/\/inbox/.test(hash)) void refreshUnread(inOrg[1]).then(() => { const b = document.querySelector('a.nav[href$="/inbox"]'); if (b && state.unread && !b.querySelector(".badge")) b.insertAdjacentHTML("beforeend", `<span class="badge" aria-label="${t("inbox.unreadLabel", { n: state.unread })}">${state.unread}</span>`); });
  if (hash === "/new-org" && state.me.platformAdmin) return newOrg();
  if ((m = hash.match(/^\/org\/([0-9a-f-]{36})\/item\/([0-9a-f-]{36})$/))) return itemScreen(m[1], m[2]);
  if ((m = hash.match(/^\/org\/([0-9a-f-]{36})\/inbox(?:\/([0-9a-f-]{36}))?$/))) return inboxScreen(m[1], m[2] || null);
  if ((m = hash.match(/^\/org\/([0-9a-f-]{36})\/members$/))) return members(m[1]);
  if ((m = hash.match(/^\/org\/([0-9a-f-]{36})\/register$/))) return register(m[1]);
  if ((m = hash.match(/^\/org\/([0-9a-f-]{36})\/settings$/))) return settings(m[1]);
  if ((m = hash.match(/^\/org\/([0-9a-f-]{36})$/))) return overview(m[1]);
  return orgPicker();
}

async function start() {
  const nav = (navigator.language || "").toLowerCase();
  state.lang = /^(nb|no|nn)/.test(nav) ? "no" : "en";
  document.documentElement.lang = state.lang === "no" ? "no" : "en";
  state.t = await fetch(`./locales/${state.lang}.json`).then((r) => r.json());
  document.title = state.t["app.title"];
  const cfg = await fetch("./config").then((r) => r.json());
  state.supa = createClient(cfg.supabaseUrl, cfg.anonKey, { auth: { persistSession: true, detectSessionInUrl: true, flowType: "pkce" } });
  const { data } = await state.supa.auth.getSession();
  state.session = data.session;
  state.supa.auth.onAuthStateChange((_e, session) => {
    const changed = !!session !== !!state.session;
    state.session = session;
    if (changed) { state.me = null; route(); }
  });
  window.addEventListener("hashchange", route);
  route();
}

loading();
start();
