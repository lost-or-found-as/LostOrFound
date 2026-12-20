// server/portal/portal.js
// T1.9FH: the business portal (hidden, behind ORG_PORTAL_ENABLED). Plain JavaScript, served by
// the API server under /portal; every call goes to the same server's /org routes with the
// user's Supabase session. All user-facing text comes from ./locales/<lang>.json.
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const app = document.getElementById("app");
const state = { t: {}, lang: "no", supa: null, session: null, me: null, orgId: null, reports: [], filter: "", q: "" };

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const t = (key, params) => {
  let s = state.t[key] ?? key;
  for (const [k, v] of Object.entries(params || {})) s = s.replaceAll(`{{${k}}}`, String(v));
  return esc(s);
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
    loginScreen(error ? { tone: "err", html: t("common.error") } : { tone: "ok", html: t("login.linkSent") });
  };
  document.getElementById("google").onclick = () => state.supa.auth.signInWithOAuth({ provider: "google", options: { redirectTo: back } });
}

function shell(active, inner) {
  const org = state.me?.organizations?.find((o) => o.organizationId === state.orgId);
  const nav = (key, href) => `<a class="nav${active === key ? " on" : ""}" href="${href}">${t(`nav.${key}`)}</a>`;
  app.innerHTML = `<div class="shell"><nav class="side" aria-label="${t("app.title")}">
<div class="brand">Lost or Found</div><div class="orgname">${esc(org?.name || "")}</div>
${state.orgId ? nav("overview", `#/org/${state.orgId}`) + nav("members", `#/org/${state.orgId}/members`) : ""}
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
    const { reports } = await api(`/org/${orgId}/reports`);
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
  const shown = all.filter((r) => (!state.filter || r.portalStatus === state.filter) && (!q || `${r.title} ${r.location_label || ""} ${r.brand || ""}`.toLowerCase().includes(q)));
  const chip = (s, label) => `<button class="chip${state.filter === s ? " on" : ""}" data-f="${s}">${label}</button>`;
  const rows = shown
    .map((r) => `<tr><td style="font-weight:700">${esc(r.title)}</td><td class="muted">${esc(r.location_label || "")}${r.occurred_at || r.created_at ? `, ${fmtDate(r.occurred_at || r.created_at)}` : ""}</td><td><span class="st st-${r.portalStatus}">${t(`status.${r.portalStatus}`)}</span></td><td class="muted">${r.matchCount || 0}</td><td class="muted">${esc(r.registeredBy || "")}</td></tr>`)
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
${shown.length ? `<div class="tablebox"><table><thead><tr><th>${t("overview.col.item")}</th><th>${t("overview.col.found")}</th><th>${t("overview.col.status")}</th><th>${t("overview.col.matches")}</th><th>${t("overview.col.registeredBy")}</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<div class="notice info">${t("overview.empty")}</div>`}`);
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

// ---------- Routing ----------

async function route() {
  const hash = location.hash.replace(/^#/, "") || "/";
  const invite = hash.match(/^\/invite\/([A-Za-z0-9_-]{20,})$/);
  if (!state.session) {
    // The sign-in link may open in a new tab: keep the invitation until the user is signed in.
    if (invite) try { localStorage.setItem("lof.portal.invite", invite[1]); } catch {}
    return loginScreen(invite ? { tone: "info", html: t("invite.body") } : null);
  }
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
  if (hash === "/new-org" && state.me.platformAdmin) return newOrg();
  if ((m = hash.match(/^\/org\/([0-9a-f-]{36})\/members$/))) return members(m[1]);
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
