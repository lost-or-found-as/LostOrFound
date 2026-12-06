"use strict";
// T1.9AK: the public page and the printable poster for a shared lost report.
// T1.9BR: also a found animal (picture, kind, area and date only), and tear-off tabs on the poster.
// Shown: what is lost (item or pet name, breed), photo, date, the town or area only, the owner's
// description and the pet's temperament. Never shown: the owner, the exact place, the chip number
// or any other identifier, the reward or the report id.
const { message } = require("./messages");
const { reportItemText } = require("./reportItemText");

const esc = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const ANIMALS = new Set(["DOG", "CAT", "BIRD", "RABBIT", "SMALL_PET", "REPTILE", "HORSE", "OTHER_PET", "CUSTOM"]);
const isAnimal = (r) => String(r?.category || "").toUpperCase() === "PETS" && ANIMALS.has(String(r?.subcategory_key || "").toUpperCase());

/** The town or area from a place label: the last part, without a postcode ("Tåsenveien 1, 0853 Oslo" -> "Oslo"). */
function areaName(label) {
  const parts = String(label || "").split(",").map((p) => p.trim()).filter(Boolean);
  const last = parts[parts.length - 1] || "";
  const withoutPostcode = last.replace(/^\d{3,6}\s+/, "").trim();
  if (!withoutPostcode || /^(norge|norway|noreg)$/i.test(withoutPostcode)) {
    const before = parts[parts.length - 2] || "";
    return before.replace(/^\d{3,6}\s+/, "").trim().slice(0, 60);
  }
  return withoutPostcode.slice(0, 60);
}

function formatDate(iso, lang) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(lang === "no" ? "nb-NO" : lang === "de" ? "de-DE" : "en-GB", { day: "numeric", month: "long", year: "numeric" }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

/** Plain values for the page; everything still needs escaping when it is put into HTML. */
function pageContent(report, lang) {
  const animal = isAnimal(report);
  const item = reportItemText(report, lang);
  // T1.9BR: a found animal can be shared too. Only picture, kind, area and date are shown, so
  // whoever owns it has to describe it themselves (no description, name or temperament).
  if (String(report?.type || "").toUpperCase() === "FOUND") {
    return {
      animal,
      found: true,
      kicker: message(lang, "share.foundPet"),
      heading: message(lang, "share.foundHeading"),
      subheading: item || "",
      shortName: item || message(lang, "share.foundPet"),
      since: report.occurred_at ? message(lang, "share.foundOn", { date: formatDate(report.occurred_at, lang) }) : "",
      area: areaName(report.location_label) ? message(lang, "share.area", { area: areaName(report.location_label) }) : "",
      description: "",
      temperament: "",
    };
  }
  const name = animal && report.pet_name ? String(report.pet_name).trim() : "";
  return {
    found: false,
    shortName: name || item || message(lang, "share.lost"),
    animal,
    kicker: animal ? message(lang, "share.lostPet") : message(lang, "share.lost"),
    heading: name || item || message(lang, "share.lost"),
    subheading: [name ? item : "", animal ? String(report.pet_breed || "").trim() : ""].filter(Boolean).join(" · "),
    since: report.occurred_at ? message(lang, "share.lostSince", { date: formatDate(report.occurred_at, lang) }) : "",
    area: areaName(report.location_label) ? message(lang, "share.area", { area: areaName(report.location_label) }) : "",
    description: String(report.description || "").trim().slice(0, 600),
    temperament:
      animal && (report.pet_temperament === "SHY" || report.pet_temperament === "CALM")
        ? message(lang, `share.temperament.${report.pet_temperament}`)
        : "",
  };
}

const STYLE = `:root{--bg:#F7F8FA;--card:#FFFFFF;--text:#0F172A;--muted:#475569;--border:#E5E7EB;--ink:#111827;--ink-text:#FFFFFF;--warn-bg:#FFFBEB;--warn-border:#FCD34D;--warn-text:#78350F}
@media (prefers-color-scheme: dark){:root{--bg:#0B1120;--card:#111827;--text:#E5E7EB;--muted:#9CA3AF;--border:#1F2937;--ink:#E5E7EB;--ink-text:#0B1120;--warn-bg:#2A2006;--warn-border:#92400E;--warn-text:#FDE68A}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:16px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif}
main{max-width:560px;margin:0 auto;padding:20px 16px 48px;display:flex;flex-direction:column;gap:14px}
.brand{font-weight:900;font-size:16px;color:var(--muted)}
.card{background:var(--card);border:1px solid var(--border);border-radius:18px;padding:16px;display:flex;flex-direction:column;gap:8px}
.photo{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:14px;background:var(--border)}
.kicker{display:inline-block;align-self:flex-start;background:#FFF1F2;color:#881337;font-weight:900;font-size:13px;letter-spacing:.06em;text-transform:uppercase;padding:4px 10px;border-radius:999px}
h1{margin:0;font-size:30px;line-height:1.15;letter-spacing:-.02em}.sub{margin:0;color:var(--muted);font-weight:700}
.meta{margin:0;font-weight:700}.desc{margin:0;white-space:pre-line}
.warn{background:var(--warn-bg);border:1px solid var(--warn-border);color:var(--warn-text);border-radius:14px;padding:12px 14px;font-weight:700}
.btn{display:flex;align-items:center;justify-content:center;min-height:50px;border-radius:14px;background:var(--ink);color:var(--ink-text);font-weight:900;text-decoration:none}
.btn2{display:flex;align-items:center;justify-content:center;min-height:48px;border-radius:14px;border:1px solid var(--border);color:var(--text);font-weight:800;text-decoration:none;background:var(--card)}
h2{margin:0;font-size:20px}p{margin:0}
.stores{display:flex;gap:8px;flex-wrap:wrap}.stores .btn{flex:1;min-width:140px}.get{background:#E8ECFB;border-color:#C7D2FE}.kicker.home{background:#DCFCE7;color:#14532D}
@media (prefers-color-scheme: dark){.get{background:#17203A;border-color:#2B3A66}}
.opt{display:block;padding:8px 0}textarea{width:100%;margin:8px 0 12px;padding:10px;border:1px solid var(--border);border-radius:10px;font:inherit;background:var(--card);color:var(--text)}.report-link{text-align:center}.report-link a{color:var(--muted)}`;

// T1.9CJ: Open Graph, so Facebook and other apps show a picture, a title and a line of text when
// the link is posted (og: { title, description, image, url }).
function ogTags(og) {
  if (!og) return "";
  const tags = [
    ["og:type", "website"],
    ["og:site_name", "Lost or Found"],
    ["og:title", og.title],
    ["og:description", og.description],
    ["og:url", og.url],
    ["og:image", og.image],
    ["og:image:width", og.image ? "1200" : ""],
    ["og:image:height", og.image ? "630" : ""],
  ]
    .filter(([, v]) => v)
    .map(([k, v]) => `<meta property="${k}" content="${esc(v)}">`);
  if (og.image) tags.push(`<meta name="twitter:card" content="summary_large_image">`);
  if (og.description) tags.push(`<meta name="description" content="${esc(og.description)}">`);
  return tags.join("");
}

function shell(lang, title, body, { noindex = true, og = null } = {}) {
  return `<!doctype html><html lang="${lang === "no" ? "nb" : esc(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${noindex ? '<meta name="robots" content="noindex">' : ""}<title>${esc(title)}</title>${ogTags(og)}<style>${STYLE}</style></head><body>${body}</body></html>`;
}

// T1.9CJ: the stores. Google Play only once its listing exists (PLAY_STORE_URL on the server).
const APP_STORE_URL = "https://apps.apple.com/app/id6778803831";
function storeLinks(lang, env = process.env) {
  const play = String(env.PLAY_STORE_URL || "").trim();
  return `<section class="card get">
<h2>${esc(message(lang, "share.getTitle"))}</h2>
<p>${esc(message(lang, "share.getBody"))}</p>
<div class="stores"><a class="btn" href="${APP_STORE_URL}">App Store</a>${play ? `<a class="btn" href="${esc(play)}">Google Play</a>` : ""}</div>
</section>`;
}

/** Texts for the Open Graph preview and the share picture. kind: LOST | FOUND | HOME. */
function shareText(report, lang, kind) {
  const c = pageContent(report, lang);
  const area = areaName(report?.location_label);
  if (kind === "HOME") {
    return {
      kicker: message(lang, "share.home.kicker"),
      heading: c.found ? c.subheading || c.shortName : c.heading,
      meta: [area, report?.solved_at ? message(lang, "share.home.on", { date: formatDate(report.solved_at, lang) }) : ""].filter(Boolean).join(" · "),
      ask: message(lang, "share.home.ask"),
      footer: message(lang, "share.home.footer"),
    };
  }
  return {
    kicker: c.kicker,
    heading: c.found ? c.subheading || c.shortName : c.heading,
    meta: [area, c.since].filter(Boolean).join(" · "),
    ask: message(lang, c.found ? "share.card.askFound" : "share.card.ask"),
    footer: "lostorfound.app",
  };
}

/** The public page. photoUrl may be null. */
function renderSharePage({ report, lang, photoUrl, posterUrl, reportUrl, og = null }) {
  const c = pageContent(report, lang);
  const body = `<main>
<span class="brand">Lost or Found</span>
<section class="card">
${photoUrl ? `<img class="photo" src="${esc(photoUrl)}" alt="${esc(c.heading)}">` : ""}
<span class="kicker">${esc(c.kicker)}</span>
<h1>${esc(c.heading)}</h1>
${c.subheading ? `<p class="sub">${esc(c.subheading)}</p>` : ""}
${c.since ? `<p class="meta">${esc(c.since)}</p>` : ""}
${c.area ? `<p class="meta">${esc(c.area)}</p>` : ""}
${c.description ? `<p class="desc">${esc(c.description)}</p>` : ""}
</section>
${c.temperament ? `<div class="warn">${esc(c.temperament)}</div>` : ""}
<section class="card">
<h2>${esc(message(lang, c.found ? "share.foundCta" : "share.seenIt"))}</h2>
<p>${esc(message(lang, c.found ? "share.foundCtaBody" : "share.seenItBody"))}</p>
<a class="btn" href="lostorfound://">${esc(message(lang, "share.openApp"))}</a>
</section>
${posterUrl ? `<a class="btn2" href="${esc(posterUrl)}">${esc(message(lang, "share.posterPrint"))}</a>` : ""}
${storeLinks(lang)}
${reportUrl ? `<p class="meta report-link"><a href="${esc(reportUrl)}" rel="nofollow">${esc(message(lang, "share.report.link"))}</a></p>` : ""}
</main>`;
  return shell(lang, `${c.kicker}: ${c.heading}`, body, { og });
}

/** T1.9CJ: the good news page for a solved case («Kom hjem»). */
function renderHomePage({ report, lang, photoUrl, og = null }) {
  const t = shareText(report, lang, "HOME");
  const body = `<main>
<span class="brand">Lost or Found</span>
<section class="card">
${photoUrl ? `<img class="photo" src="${esc(photoUrl)}" alt="${esc(t.heading)}">` : ""}
<span class="kicker home">${esc(t.kicker)}</span>
<h1>${esc(t.heading)}</h1>
${t.meta ? `<p class="meta">${esc(t.meta)}</p>` : ""}
<p>${esc(t.ask)}</p>
</section>
${storeLinks(lang)}
</main>`;
  return shell(lang, `${t.kicker}: ${t.heading}`, body, { og });
}

function renderClosedPage({ lang }) {
  const body = `<main><span class="brand">Lost or Found</span><section class="card"><h1>${esc(message(lang, "share.closedTitle"))}</h1><p>${esc(message(lang, "share.closedBody"))}</p><a class="btn2" href="https://lostorfound.app">Lost or Found</a></section></main>`;
  return shell(lang, message(lang, "share.closedTitle"), body);
}

// T1.9AY: anyone who opens a share page can report it (no sign-in). One report per visitor per day.
const REPORT_REASONS = ["PERSON", "HARASSMENT", "PERSONAL_INFO", "SPAM", "OTHER"];
function renderReportForm({ lang, action, backUrl }) {
  const options = REPORT_REASONS.map(
    (r, i) => `<label class="opt"><input type="radio" name="reason" value="${r}"${i === 0 ? " checked" : ""}> ${esc(message(lang, `content.reason.${r}`))}</label>`,
  ).join("\n");
  const body = `<main><span class="brand">Lost or Found</span><section class="card"><h1>${esc(message(lang, "share.report.title"))}</h1>
<p>${esc(message(lang, "share.report.intro"))}</p>
<form method="post" action="${esc(action)}">
${options}
<textarea name="comment" maxlength="300" rows="3"></textarea>
<button class="btn" type="submit">${esc(message(lang, "share.report.send"))}</button>
</form>
<a class="btn2" href="${esc(backUrl)}">${esc(message(lang, "share.report.back"))}</a></section></main>`;
  return shell(lang, message(lang, "share.report.title"), body);
}

function renderReportThanks({ lang }) {
  const body = `<main><span class="brand">Lost or Found</span><section class="card"><h1>${esc(message(lang, "share.report.thanks"))}</h1><a class="btn2" href="https://lostorfound.app">Lost or Found</a></section></main>`;
  return shell(lang, message(lang, "share.report.thanks"), body);
}

/** A4 poster: big kicker, photo, name, details, QR code (an SVG string, or null) and the link. */
// T1.9BR: six tear-off tabs at the bottom, each with a small QR code and the name, so people
// can take one home and scan it there.
const TEAR_OFF_TABS = 6;
function posterTabs(name, qrSvg) {
  const label = esc(String(name || "").slice(0, 22));
  return `<div class="tabs">${Array.from({ length: TEAR_OFF_TABS }, () => `<div class="tab"><div class="tq">${qrSvg}</div><span>${label}</span></div>`).join("")}</div>`;
}

function renderPoster({ report, lang, photoUrl, pageUrl, qrSvg }) {
  const c = pageContent(report, lang);
  const style = `@page{size:A4;margin:12mm}*{box-sizing:border-box}body{margin:0;font:16px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;color:#0F172A;background:#FFFFFF}
.page{max-width:186mm;margin:0 auto;padding:6mm 0;display:flex;flex-direction:column;gap:5mm}
.kicker{font-size:64px;font-weight:900;letter-spacing:.04em;text-transform:uppercase;color:#B91C1C;text-align:center;line-height:1}
.photo{width:100%;height:88mm;object-fit:cover;border-radius:6mm;background:#E5E7EB}\n.kicker.found{color:#1D4ED8}\n.tabs{display:grid;grid-template-columns:repeat(6,1fr);border-top:2px dashed #0F172A;margin-top:2mm}\n.tab{border-right:1px dashed #64748B;padding:2mm 1mm;display:flex;flex-direction:column;align-items:center;gap:1.5mm;height:34mm}\n.tab:last-child{border-right:0}.tab .tq{width:13mm;height:13mm}.tab .tq svg{width:100%;height:100%}\n.tab span{writing-mode:vertical-rl;transform:rotate(180deg);font-size:10px;font-weight:800;max-height:17mm;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
h1{margin:0;font-size:44px;text-align:center;line-height:1.1}.sub,.meta{margin:0;text-align:center;font-size:20px;font-weight:700;color:#334155}
.desc{margin:0;text-align:center;font-size:17px;white-space:pre-line}
.warn{border:2px solid #92400E;border-radius:4mm;padding:3mm 4mm;font-size:18px;font-weight:800;text-align:center;color:#78350F}
.bottom{display:flex;align-items:center;gap:6mm;border-top:2px solid #0F172A;padding-top:5mm}
.qr{width:42mm;height:42mm;flex-shrink:0}.qr svg{width:100%;height:100%}
.cta{font-size:24px;font-weight:900}.url{font-size:13px;color:#475569;word-break:break-all}
.bar{display:flex;align-items:center;justify-content:space-between;gap:12px;max-width:186mm;margin:0 auto;padding:12px 16px}
.bar p{margin:0;font-size:14px;color:#334155}
.print{flex-shrink:0;min-height:44px;padding:0 18px;border-radius:12px;border:0;background:#111827;color:#fff;font-weight:900;font-size:16px}
@media screen{body{background:#E5E7EB}.page{background:#FFFFFF;margin:0 12px 24px;padding:8mm 6mm;border-radius:4mm;box-shadow:0 2px 12px rgba(15,23,42,.15)}
@media (min-width:760px){.page{margin:0 auto 24px}}
@media (max-width:600px){.kicker{font-size:40px}h1{font-size:30px}.sub,.meta{font-size:17px}.photo{height:auto;aspect-ratio:4/3}.bottom{flex-direction:column;text-align:center}.qr{width:44vw;height:44vw}}}
@media print{.bar{display:none}}
@media (max-width:600px){.tab{height:28mm}.tab .tq{width:9mm;height:9mm}}`;
  const body = `<div class="bar"><p>${esc(message(lang, "share.posterHint"))}</p><button class="print" onclick="window.print()">${esc(message(lang, "share.posterPrint"))}</button></div>
<div class="page">
<div class="kicker${c.found ? " found" : ""}">${esc(c.kicker)}</div>
${photoUrl ? `<img class="photo" src="${esc(photoUrl)}" alt="${esc(c.heading)}">` : ""}
<h1>${esc(c.heading)}</h1>
${c.subheading ? `<p class="sub">${esc(c.subheading)}</p>` : ""}
${c.since || c.area ? `<p class="meta">${esc([c.since, c.area].filter(Boolean).join(" · "))}</p>` : ""}
${c.description ? `<p class="desc">${esc(c.description.slice(0, 280))}</p>` : ""}
${c.temperament ? `<div class="warn">${esc(c.temperament)}</div>` : ""}
<div class="bottom">${qrSvg ? `<div class="qr">${qrSvg}</div>` : ""}<div><div class="cta">${esc(message(lang, c.found ? "share.foundPosterScan" : "share.posterScan"))}</div><div>${esc(message(lang, c.found ? "share.foundPosterFooter" : "share.posterFooter"))}</div><div class="url">${esc(pageUrl)}</div></div></div>
${qrSvg ? posterTabs(c.shortName, qrSvg) : ""}
</div>`;
  return `<!doctype html><html lang="${lang === "no" ? "nb" : esc(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${esc(`${c.kicker}: ${c.heading}`)}</title><style>${style}</style></head><body>${body}</body></html>`;
}

module.exports = { isAnimal, TEAR_OFF_TABS, posterTabs, esc, shell, ogTags, storeLinks, shareText, renderHomePage, APP_STORE_URL, areaName, pageContent, renderSharePage, renderClosedPage, renderPoster, renderReportForm, renderReportThanks, REPORT_REASONS };
