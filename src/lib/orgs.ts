// src/lib/orgs.ts
// T1.9FJ: staff of an organization (hotel, school, centre) can register a found item for it from
// the app. The organizations come from the server's /org/me; while the business portal is hidden
// (ORG_PORTAL_ENABLED off) that route answers 404 and the list is empty, so nothing shows.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { API_BASE_URL } from "./config";
import { supabase } from "./supabase";

export type MyOrganization = { organizationId: string; name: string; role: "ADMIN" | "STAFF" };

const CHOICE_KEY = "lof.register.forOrganization";

/** The user's organizations, or an empty list (guest, not a member, portal hidden, offline). */
export async function fetchMyOrganizations(): Promise<MyOrganization[]> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return [];
    const res = await fetch(`${API_BASE_URL}/org/me`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return [];
    const body = await res.json().catch(() => ({}));
    const list = Array.isArray(body?.organizations) ? body.organizations : [];
    return list
      .filter((o: any) => o?.organizationId && o?.name && o?.status === "ACTIVE")
      .map((o: any) => ({ organizationId: String(o.organizationId), name: String(o.name), role: o.role === "ADMIN" ? "ADMIN" : "STAFF" }));
  } catch {
    return [];
  }
}

/** The organization chosen last time (kept on this phone), or null for «myself». */
export async function loadOrganizationChoice(): Promise<string | null> {
  try {
    return (await AsyncStorage.getItem(CHOICE_KEY)) || null;
  } catch {
    return null;
  }
}

export async function saveOrganizationChoice(organizationId: string | null): Promise<void> {
  try {
    if (organizationId) await AsyncStorage.setItem(CHOICE_KEY, organizationId);
    else await AsyncStorage.removeItem(CHOICE_KEY);
  } catch {
    // Only a convenience; the choice is shown on the screen every time.
  }
}

/** Where calls go when registering for an organization: the server acts as the organization. */
export const organizationBase = (organizationId: string) => `/org/${encodeURIComponent(organizationId)}/as`;
