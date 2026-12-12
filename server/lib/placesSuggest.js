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

module.exports = { autocompleteBody, suggestionsFromPlaces };
