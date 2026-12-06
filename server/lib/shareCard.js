"use strict";
// T1.9CJ: the picture Facebook (and other apps) show when a share link is posted: 1200 × 630,
// the case's first checked photo on the left, the kind (lost, found animal, came home), what it is,
// area and date on the right, and the logo. Never the owner, the exact place, the reward or an
// identifier: the same rules as the share page. Drawn as SVG and turned into PNG with
// @resvg/resvg-js and the Inter font shipped in server/assets (SIL Open Font License).
const fs = require("fs");
const path = require("path");

const W = 1200;
const H = 630;
const PHOTO_W = 560;
const TEXT_X = 616;
const TEXT_W = W - TEXT_X - 56;

const KIND_LOOK = Object.freeze({
  LOST: { bg: "#FEE2E2", fg: "#991B1B", panel: "#F1F5F9" },
  FOUND: { bg: "#DBEAFE", fg: "#1E3A8A", panel: "#EFF6FF" },
  HOME: { bg: "#DCFCE7", fg: "#14532D", panel: "#F0FDF4" },
});

const esc = (v) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** Splits text into at most maxLines lines of about maxChars; the last line gets "…" when cut. */
function wrap(text, maxChars, maxLines) {
  const words = String(text || "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (next.length <= maxChars) line = next;
    else {
      if (line) lines.push(line);
      line = w.length > maxChars ? `${w.slice(0, maxChars - 1)}…` : w;
    }
    if (lines.length === maxLines) break;
  }
  if (line && lines.length < maxLines) lines.push(line);
  const used = lines.join(" ").length;
  const all = words.join(" ").length;
  if (used < all && lines.length) {
    const last = lines[lines.length - 1];
    lines[lines.length - 1] = `${last.length >= maxChars ? last.slice(0, maxChars - 1) : last}…`;
  }
  return lines;
}

let cachedLogo = null;
function logoDataUri() {
  if (cachedLogo === null) {
    try {
      cachedLogo = `data:image/png;base64,${fs.readFileSync(path.join(__dirname, "..", "assets", "share-logo.png")).toString("base64")}`;
    } catch {
      cachedLogo = "";
    }
  }
  return cachedLogo;
}

/**
 * The card as SVG text. Pure: { kind: LOST|FOUND|HOME, kicker, heading, meta, ask, footer,
 * photo: data URI or null }.
 */
function cardSvg({ kind = "LOST", kicker, heading, meta, ask, footer, photo = null }) {
  const look = KIND_LOOK[kind] || KIND_LOOK.LOST;
  const kickerText = String(kicker || "").toUpperCase();
  const pillW = Math.round(Math.min(TEXT_W, 48 + kickerText.length * 19));
  const headingLines = wrap(heading, 19, 3);
  const metaLines = wrap(meta, 34, 2);
  const askLines = wrap(ask, 44, 2);
  let y = 182;
  const parts = [];
  for (const l of headingLines) {
    parts.push(`<text x="${TEXT_X}" y="${y}" font-family="Inter" font-weight="800" font-size="52" fill="#0F172A">${esc(l)}</text>`);
    y += 58;
  }
  y += 18;
  for (const l of metaLines) {
    parts.push(`<text x="${TEXT_X}" y="${y}" font-family="Inter" font-weight="700" font-size="28" fill="#334155">${esc(l)}</text>`);
    y += 38;
  }
  y += 14;
  for (const l of askLines) {
    parts.push(`<text x="${TEXT_X}" y="${y}" font-family="Inter" font-weight="500" font-size="24" fill="#475569">${esc(l)}</text>`);
    y += 33;
  }
  const logo = logoDataUri();
  const left = photo
    ? `<image href="${photo}" x="0" y="0" width="${PHOTO_W}" height="${H}" preserveAspectRatio="xMidYMid slice"/>`
    : `<rect x="0" y="0" width="${PHOTO_W}" height="${H}" fill="${look.panel}"/>${
        logo ? `<image href="${logo}" x="${PHOTO_W / 2 - 110}" y="${H / 2 - 110}" width="220" height="220" opacity="0.9"/>` : ""
      }`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<rect width="${W}" height="${H}" fill="#FFFFFF"/>
${left}
<rect x="${TEXT_X}" y="56" width="${pillW}" height="52" rx="26" fill="${look.bg}"/>
<text x="${TEXT_X + 24}" y="91" font-family="Inter" font-weight="800" font-size="26" letter-spacing="1.5" fill="${look.fg}">${esc(kickerText)}</text>
${parts.join("\n")}
${logo ? `<image href="${logo}" x="${TEXT_X}" y="530" width="60" height="60"/>` : ""}
<text x="${TEXT_X + 76}" y="557" font-family="Inter" font-weight="800" font-size="26" fill="#0F172A">Lost or Found</text>
<text x="${TEXT_X + 76}" y="586" font-family="Inter" font-weight="500" font-size="20" fill="#5E6B7F">${esc(footer || "lostorfound.app")}</text>
</svg>`;
}

const FONT_DIR = path.join(__dirname, "..", "assets", "fonts");
const FONT_FILES = ["Inter_800ExtraBold.ttf", "Inter_700Bold.ttf", "Inter_500Medium.ttf"].map((f) => path.join(FONT_DIR, f));

/** PNG bytes, or null when the renderer is not installed. */
function renderPng(svg) {
  let Resvg;
  try {
    ({ Resvg } = require("@resvg/resvg-js"));
  } catch {
    return null;
  }
  const r = new Resvg(svg, {
    fitTo: { mode: "width", value: W },
    font: { fontFiles: FONT_FILES, loadSystemFonts: false, defaultFontFamily: "Inter" },
  });
  return r.render().asPng();
}

// A small memory cache: Facebook fetches the picture a few times per share.
const cache = new Map();
const CACHE_MAX = 100;
const CACHE_MS = 60 * 60 * 1000;
function cacheGet(key, now = Date.now()) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (now - hit.at > CACHE_MS) {
    cache.delete(key);
    return null;
  }
  return hit.png;
}
function cacheSet(key, png, now = Date.now()) {
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(key, { png, at: now });
}

module.exports = { W, H, wrap, cardSvg, renderPng, cacheGet, cacheSet, KIND_LOOK };
