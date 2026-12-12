// T1.9DX: pure helpers for Places API (New) autocomplete. No dependencies, so the checks can load them without the server packages.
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

// T1.9EH: «Søk» also finds place names (parks, stations, venues), not only street addresses:
// Places Text Search (New) first, near the map when the map's middle is known.
function textSearchBody({ q, language, lat, lng, region }) {
  const body = { textQuery: q, languageCode: language, pageSize: 6 };
  if (/^[a-z]{2}$/i.test(String(region || ""))) body.regionCode = String(region).toLowerCase();
  if (Number.isFinite(lat) && Number.isFinite(lng)) body.locationBias = { circle: { center: { latitude: lat, longitude: lng }, radius: 50000 } };
  return body;
}
function resultsFromTextSearch(json) {
  return (Array.isArray(json?.places) ? json.places : [])
    .slice(0, 6)
    .map((p) => {
      const name = p?.displayName?.text || "";
      const address = p?.formattedAddress || "";
      return {
        id: p?.id,
        label: name && address && !address.startsWith(name) ? `${name}, ${address}` : address || name,
        latitude: p?.location?.latitude,
        longitude: p?.location?.longitude,
      };
    })
    .filter((x) => x.id && x.label && Number.isFinite(x.latitude) && Number.isFinite(x.longitude));
}

module.exports = { autocompleteBody, suggestionsFromPlaces, textSearchBody, resultsFromTextSearch };
