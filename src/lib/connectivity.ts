// src/lib/connectivity.ts
// T1.9DE: knows whether the app can reach the internet, without a native package. Every fetch
// to our server or Supabase is watched: a network failure marks the app offline, any answer
// marks it online. While offline the server is asked every 10 seconds (and when the app comes
// back to the front). Back online shows «Tilkoblet igjen» for 3 seconds.
// The next native build can add expo-network for an instant signal; this stays as the fallback.
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { API_BASE_URL } from "./config";

export type ConnectivityState = "online" | "offline" | "back";

let state: ConnectivityState = "online";
const listeners = new Set<() => void>();
let pollTimer: ReturnType<typeof setInterval> | null = null;
let backTimer: ReturnType<typeof setTimeout> | null = null;
let originalFetch: typeof fetch | null = null;

const POLL_MS = 10_000;
const BACK_MS = 3_000;

function set(next: ConnectivityState) {
  if (state === next) return;
  state = next;
  listeners.forEach((l) => l());
}

/** A request failed because there is no connection (not a timeout or a server error). */
export function isNetworkFailure(e: unknown): boolean {
  const err = e as { name?: string; message?: string } | null;
  if (!err || err.name === "AbortError") return false;
  return (
    err.name === "TypeError" ||
    /network request failed|failed to fetch|fetch failed|network ?error|load failed|internet connection appears to be offline|not connected to the internet|offline/i.test(String(err.message || ""))
  );
}

/**
 * T1.9EL: fetch itself threw (no answer at all) and nobody aborted it. In flight mode the wording
 * differs between iOS, Android and fetch versions ("fetch failed", "Network Error" …), so the
 * watch no longer depends on it: a request to our server that gets no answer means no connection.
 */
export function noAnswer(e: unknown): boolean {
  const err = e as { name?: string } | null;
  return !!err && err.name !== "AbortError";
}

function goOffline() {
  if (backTimer) {
    clearTimeout(backTimer);
    backTimer = null;
  }
  set("offline");
  if (!pollTimer) pollTimer = setInterval(() => void check(), POLL_MS);
}

function goOnline() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (state !== "offline") return;
  set("back");
  backTimer = setTimeout(() => {
    backTimer = null;
    set("online");
  }, BACK_MS);
}

/** Ask the server once; used while offline. */
export async function check(): Promise<boolean> {
  const f = originalFetch ?? fetch;
  try {
    await f(`${API_BASE_URL}/`, { method: "GET" });
    goOnline();
    return true;
  } catch (e) {
    if (noAnswer(e)) goOffline();
    return false;
  }
}

function watched(url: string) {
  return url.startsWith(API_BASE_URL) || /\.supabase\.co\//.test(url);
}

/** Wrap the global fetch once, at start-up. */
export function installConnectivityWatch() {
  if (originalFetch) return;
  originalFetch = globalThis.fetch.bind(globalThis);
  const base = originalFetch;
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = typeof input === "string" ? input : String(input?.url ?? input ?? "");
    try {
      const res = await base(input, init);
      if (watched(url)) goOnline();
      return res;
    } catch (e) {
      if (watched(url) && noAnswer(e)) goOffline();
      throw e;
    }
  }) as typeof fetch;
  AppState.addEventListener("change", (s) => {
    if (s === "active" && state === "offline") void check();
  });
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useConnectivity(): ConnectivityState {
  return useSyncExternalStore(subscribe, () => state, () => "online");
}
