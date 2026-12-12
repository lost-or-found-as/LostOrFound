"use strict";
const { Router } = require("express");
const { requireUserOrGuest } = require("../mw/auth");
const router = Router();
function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error(`Timeout (${ms}ms)`)), ms))]);
}
function apiKey(res) {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) res.status(500).json({ error: "Missing GOOGLE_MAPS_API_KEY on server" });
  return key;
}
router.get("/reverse", requireUserOrGuest, async (req, res) => {
  try {
    const lat = Number(req.query.lat), lng = Number(req.query.lng);
    const language = String(req.query.language || "no");
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return res.status(400).json({ error: "Invalid lat/lng" });
    const key = apiKey(res); if (!key) return;
    const url = "https://maps.googleapis.com/maps/api/geocode/json" +
      `?latlng=${encodeURIComponent(`${lat},${lng}`)}&key=${encodeURIComponent(key)}&language=${encodeURIComponent(language)}`;
    const r = await withTimeout(fetch(url), 12000);
    const json = await r.json().catch(() => null);
    const results = json?.results;
    const street = Array.isArray(results) ? results.find((x) => Array.isArray(x?.types) && x.types.includes("street_address")) : null;
    return res.json({ label: street?.formatted_address || results?.[0]?.formatted_address || null, status: json?.status ?? null, error_message: json?.error_message ?? null });
  } catch (e) { return res.status(500).json({ error: e?.message || "Server error" }); }
});
router.get("/search", requireUserOrGuest, async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    const language = String(req.query.language || "no");
    if (q.length < 3) return res.status(400).json({ error: "QUERY_TOO_SHORT" });
    const key = apiKey(res); if (!key) return;
    const url = "https://maps.googleapis.com/maps/api/geocode/json" +
      `?address=${encodeURIComponent(q)}&key=${encodeURIComponent(key)}&language=${encodeURIComponent(language)}` +
      // T1.9DX: the phone's region, not always Norway (the app opens in every country).
      (/^[a-z]{2}$/i.test(String(req.query.region || "")) ? `&region=${String(req.query.region).toLowerCase()}` : "");
    const r = await withTimeout(fetch(url), 12000);
    const json = await r.json().catch(() => null);
    const results = Array.isArray(json?.results) ? json.results.slice(0, 6).map((x) => ({
      id: x.place_id,
      label: x.formatted_address,
      latitude: x.geometry?.location?.lat,
      longitude: x.geometry?.location?.lng,
    })).filter((x) => Number.isFinite(x.latitude) && Number.isFinite(x.longitude)) : [];
    return res.json({ results, status: json?.status ?? null, error_message: json?.error_message ?? null });
  } catch (e) { return res.status(500).json({ error: e?.message || "Server error" }); }
});
// T1.9DX: suggestions while typing. Google Places Autocomplete (New) with a session token, near the
// map's middle; when Places is not enabled on the key, the plain geocoder answers instead (then
// every suggestion already has its position). Pure helpers are exported for the tests.
const PLACES_BASE = "https://places.googleapis.com/v1";

function autocompleteBody({ q, language, lat, lng, session }) {
  const body = { input: q, languageCode: language, sessionToken: session || undefined };
  if (Number.isFinite(lat) && Number.isFinite(lng)) body.locationBias = { circle: { center: { latitude: lat, longitude: lng }, radius: 50000 } };
  return body;
}
function suggestionsFromPlaces(json) {
  return (Array.isArray(json?.suggestions) ? json.suggestions : [])
    .map((s) => s?.placePrediction)
    .filter((p) => p?.placeId)
    .slice(0, 6)
    .map((p) => ({
      id: p.placeId,
      label: p.text?.text || p.structuredFormat?.mainText?.text || "",
      main: p.structuredFormat?.mainText?.text || null,
      secondary: p.structuredFormat?.secondaryText?.text || null,
    }))
    .filter((x) => x.label);
}

router.get("/autocomplete", requireUserOrGuest, async (req, res) => {
  try {
    const q = String(req.query.q || "").trim().slice(0, 120);
    const language = String(req.query.language || "no").slice(0, 8);
    if (q.length < 3) return res.json({ results: [] });
    const key = apiKey(res); if (!key) return;
    const lat = Number(req.query.lat), lng = Number(req.query.lng);
    const session = String(req.query.session || "").slice(0, 64);
    try {
      const r = await withTimeout(fetch(`${PLACES_BASE}/places:autocomplete`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key },
        body: JSON.stringify(autocompleteBody({ q, language, lat, lng, session })),
      }), 8000);
      const json = await r.json().catch(() => null);
      if (r.ok) return res.json({ results: suggestionsFromPlaces(json), source: "places" });
      console.warn("[geo] places autocomplete unavailable, using geocode", r.status, json?.error?.status || "");
    } catch (e) {
      console.warn("[geo] places autocomplete failed, using geocode", e?.message || e);
    }
    const url = "https://maps.googleapis.com/maps/api/geocode/json" +
      `?address=${encodeURIComponent(q)}&key=${encodeURIComponent(key)}&language=${encodeURIComponent(language)}`;
    const g = await withTimeout(fetch(url), 8000);
    const json = await g.json().catch(() => null);
    const results = (Array.isArray(json?.results) ? json.results : []).slice(0, 6).map((x) => ({
      id: x.place_id, label: x.formatted_address, latitude: x.geometry?.location?.lat, longitude: x.geometry?.location?.lng,
    })).filter((x) => Number.isFinite(x.latitude) && Number.isFinite(x.longitude));
    return res.json({ results, source: "geocode" });
  } catch (e) { return res.status(500).json({ error: "GEO_AUTOCOMPLETE_FAILED" }); }
});

// T1.9DX: the position of a chosen suggestion (same session token ends the Places session).
router.get("/place/:id", requireUserOrGuest, async (req, res) => {
  try {
    const id = String(req.params.id || "");
    if (!/^[A-Za-z0-9_-]{10,300}$/.test(id)) return res.status(400).json({ error: "PLACE_ID_INVALID" });
    const key = apiKey(res); if (!key) return;
    const language = String(req.query.language || "no").slice(0, 8);
    const session = String(req.query.session || "").slice(0, 64);
    const url = `${PLACES_BASE}/places/${encodeURIComponent(id)}?languageCode=${encodeURIComponent(language)}` + (session ? `&sessionToken=${encodeURIComponent(session)}` : "");
    const r = await withTimeout(fetch(url, { headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": "location,formattedAddress" } }), 8000);
    const json = await r.json().catch(() => null);
    const lat = json?.location?.latitude, lng = json?.location?.longitude;
    if (!r.ok || !Number.isFinite(lat) || !Number.isFinite(lng)) return res.status(404).json({ error: "PLACE_NOT_FOUND" });
    return res.json({ id, label: json.formattedAddress || null, latitude: lat, longitude: lng });
  } catch (e) { return res.status(500).json({ error: "GEO_PLACE_FAILED" }); }
});

module.exports = router;
module.exports.autocompleteBody = autocompleteBody;
module.exports.suggestionsFromPlaces = suggestionsFromPlaces;
