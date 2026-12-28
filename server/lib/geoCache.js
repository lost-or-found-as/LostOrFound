"use strict";
// T1.9GO: a short memory of Google answers, so the same point or search is not paid for twice
// (a map dragged back and forth, a pet case that shows the same sightings again). Kept for 10
// minutes only: Google's terms allow temporary caching for performance, not a stored copy.
// In memory per server instance; a restart starts empty.
const TTL_MS = 10 * 60 * 1000;
const MAX_ENTRIES = 2000;

function createGeoCache({ ttlMs = TTL_MS, max = MAX_ENTRIES, now = () => Date.now() } = {}) {
  const map = new Map();
  return {
    get(key) {
      const hit = map.get(key);
      if (!hit) return undefined;
      if (hit.expires <= now()) {
        map.delete(key);
        return undefined;
      }
      // Most recently used last, so the oldest is dropped first.
      map.delete(key);
      map.set(key, hit);
      return hit.value;
    },
    set(key, value) {
      map.delete(key);
      map.set(key, { value, expires: now() + ttlMs });
      while (map.size > max) map.delete(map.keys().next().value);
    },
    get size() {
      return map.size;
    },
  };
}

/** A point rounded to about 1 m, with the language: one key per address shown. */
function reverseKey(lat, lng, language) {
  return `r:${Number(lat).toFixed(5)},${Number(lng).toFixed(5)}:${String(language || "").toLowerCase()}`;
}

/** A search near a place rounded to about 1 km: the same words nearby give the same answer. */
function searchKey({ q, language, region, lat, lng }) {
  const near = Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) ? `${Number(lat).toFixed(2)},${Number(lng).toFixed(2)}` : "-";
  return `s:${String(q || "").trim().toLowerCase()}:${String(language || "").toLowerCase()}:${String(region || "").toLowerCase()}:${near}`;
}

module.exports = { TTL_MS, MAX_ENTRIES, createGeoCache, reverseKey, searchKey };
