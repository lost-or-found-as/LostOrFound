import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "./supabase";

// T1.9FY: what has been read is kept per account, not per phone. Before, two accounts on the
// same phone shared it, so a chat read as one account counted as read for the other (tester 25.12:
// Home showed 0 new messages for the other side). The old shared map is the starting point for
// each account, so nothing already read turns unread after the update.
const LEGACY_KEY = "lastSeenAtByMatch";
const keyFor = (userId: string) => `${LEGACY_KEY}.${userId}`;

type Map = Record<string, string>; // matchId -> ISO timestamp

async function currentUserId(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.user?.id ?? null;
  } catch {
    return null;
  }
}

async function readMap(key: string): Promise<Map | null> {
  const raw = await AsyncStorage.getItem(key);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    return value && typeof value === "object" ? (value as Map) : {};
  } catch {
    return {};
  }
}

export async function getLastSeenMap(): Promise<Map> {
  const userId = await currentUserId();
  if (userId) {
    const own = await readMap(keyFor(userId));
    if (own) return own;
  }
  return (await readMap(LEGACY_KEY)) ?? {};
}

export async function setLastSeen(matchId: string) {
  const map = await getLastSeenMap();
  map[matchId] = new Date().toISOString();
  const userId = await currentUserId();
  await AsyncStorage.setItem(userId ? keyFor(userId) : LEGACY_KEY, JSON.stringify(map));
  // T1.9CC: the Meldinger count and the icon number update at once.
  require("./noticeCounts").noticesChanged();
}
