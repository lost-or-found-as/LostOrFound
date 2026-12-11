// src/lib/funnel.ts
// T1.9DP: where people drop off in registration. Sends a step name only (no user, no device, no
// case); each step counts once per visit to the form. Never blocks or fails the form.
import { useCallback, useRef } from "react";
import { API_BASE_URL } from "./config";

export type FunnelFlow = "register_lost" | "register_found";
export type FunnelStep = "open" | "what" | "where" | "submit" | "missing" | "done" | "fail";

export function sendFunnelStep(flow: FunnelFlow, step: FunnelStep): void {
  void fetch(`${API_BASE_URL}/metrics/funnel`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ flow, step }),
  }).catch(() => undefined);
}

/** Returns step(name): counted once per visit (a new visit is a new form). */
export function useFunnel(flow: FunnelFlow, enabled: boolean) {
  const sent = useRef(new Set<string>());
  return useCallback(
    (step: FunnelStep) => {
      if (!enabled) return;
      const key = `${flow}:${step}`;
      if (sent.current.has(key)) return;
      sent.current.add(key);
      sendFunnelStep(flow, step);
    },
    [flow, enabled],
  );
}
