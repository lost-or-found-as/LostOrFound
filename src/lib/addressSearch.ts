// src/lib/addressSearch.ts
// T1.9DX: address suggestions while typing (Google Places through our server, near the map's
// middle), shared by every map with an address field. A chosen suggestion without a position is
// looked up once with the same session token, which keeps Google's price per search low.
import { useEffect, useRef, useState } from "react";
import { API_BASE_URL } from "./config";
import { supabase } from "./supabase";

export type AddressSuggestion = { id: string; label: string; main?: string | null; secondary?: string | null; latitude?: number; longitude?: number };
export type Near = { latitude: number; longitude: number } | null | undefined;

const newSession = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

async function authHeader(): Promise<Record<string, string> | null> {
  const token = (await supabase.auth.getSession()).data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : null;
}

export function phoneRegion(): string {
  try {
    return String(require("expo-localization").getLocales()[0]?.regionCode || "").toLowerCase();
  } catch {
    return "";
  }
}

export async function fetchSuggestions(q: string, language: string, near: Near, session: string): Promise<AddressSuggestion[]> {
  const headers = await authHeader();
  if (!headers) return [];
  const params = new URLSearchParams({ q, language, session });
  if (near && Number.isFinite(near.latitude) && Number.isFinite(near.longitude)) {
    params.set("lat", String(near.latitude));
    params.set("lng", String(near.longitude));
  }
  const r = await fetch(`${API_BASE_URL}/geo/autocomplete?${params.toString()}`, { headers });
  if (!r.ok) return [];
  const j = await r.json().catch(() => null);
  return Array.isArray(j?.results) ? j.results : [];
}

/** The position of a suggestion: as it came, or looked up once. */
export async function resolveSuggestion(item: AddressSuggestion, language: string, session: string): Promise<AddressSuggestion | null> {
  if (Number.isFinite(Number(item.latitude)) && Number.isFinite(Number(item.longitude))) return item;
  const headers = await authHeader();
  if (!headers) return null;
  const r = await fetch(`${API_BASE_URL}/geo/place/${encodeURIComponent(item.id)}?language=${encodeURIComponent(language)}&session=${encodeURIComponent(session)}`, { headers });
  if (!r.ok) return null;
  const j = await r.json().catch(() => null);
  if (!Number.isFinite(Number(j?.latitude)) || !Number.isFinite(Number(j?.longitude))) return null;
  return { ...item, label: j.label || item.label, latitude: Number(j.latitude), longitude: Number(j.longitude) };
}

export const SUGGEST_MIN_CHARS = 3;
export const SUGGEST_DELAY_MS = 350;

/** Suggestions for what is typed, after a short pause. `paused` stops it (for example right after a pick). */
export function useAddressSuggestions(query: string, language: string, near: Near, paused = false) {
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const session = useRef(newSession());
  const seq = useRef(0);
  useEffect(() => {
    const q = query.trim();
    if (paused || q.length < SUGGEST_MIN_CHARS) {
      setSuggestions([]);
      setLoading(false);
      return;
    }
    const mine = ++seq.current;
    setLoading(true);
    const timer = setTimeout(() => {
      fetchSuggestions(q, language, near, session.current)
        .then((list) => mine === seq.current && setSuggestions(list))
        .catch(() => mine === seq.current && setSuggestions([]))
        .finally(() => mine === seq.current && setLoading(false));
    }, SUGGEST_DELAY_MS);
    return () => clearTimeout(timer);
    // near is a hint only; a new position does not restart the search.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, language, paused]);
  const resolve = async (item: AddressSuggestion) => {
    const r = await resolveSuggestion(item, language, session.current);
    session.current = newSession();
    setSuggestions([]);
    return r;
  };
  return { suggestions, loading, resolve, clear: () => setSuggestions([]) };
}
