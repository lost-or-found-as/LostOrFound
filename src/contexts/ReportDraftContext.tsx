// src/contexts/ReportDraftContext.tsx
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { fallbackCenter } from "../lib/fallbackCenter";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { File } from "expo-file-system";

export type ReportType = "LOST" | "FOUND";

export type SearchArea = {
  id: string;
  kind: "CIRCLE" | "ROUTE" | "POLYGON";
  label?: string;
  radiusMeters?: number;
  points: Array<{ latitude: number; longitude: number }>;
};

export type ReportLocation = {
  latitude: number;
  longitude: number;
  address?: string;
  /** Selected radius in meters, when applicable. */
  radiusMeters?: number;
  /** True only after the user has actively confirmed the map selection. */
  confirmed?: boolean;
};

export type ReportDraft = {
  type?: ReportType;
  category?: string;
  subcategoryKey?: string;
  subcategoryCustom?: string;

  description?: string;
  color?: string;
  colorSecondary?: string;
  brand?: string;
  // T1.9AW: optional size in the user's own words ("M", "38", "128 cm"); never for animals.
  itemSize?: string;
  rewardNOK?: string;
  // T1.9DR: the reward's currency (empty: the phone's own currency). rewardNOK keeps its old name.
  rewardCurrency?: string;
  occurredAtISO?: string;
  // T1.9K (new registration): how precisely the date is known, and where a found item is now.
  occurredPrecision?: "EXACT" | "MONTH" | "YEAR";
  custody?: "WITH_FINDER" | "LEFT_AT_PLACE" | "HANDED_IN" | "";
  custodyPlace?: string;
  locationLabel?: string;
  // T1.9V: private identifier (frame number, serial number, IMEI, chip number).
  identifierKind?: "FRAME_NUMBER" | "SERIAL_NUMBER" | "IMEI" | "CHIP_NUMBER" | "OTHER";
  identifierValue?: string;
  // T1.9AJ: pets (animals only): name, breed and how to approach it.
  petName?: string;
  petBreed?: string;
  petTemperament?: "SHY" | "CALM" | "";

  location: ReportLocation | null;
  searchAreas: SearchArea[];
  // T1.9CQ: photos picked but not sent yet (local file addresses), so they survive leaving the form.
  images?: string[];
};

const STORAGE_KEY = "@lostfound:reportDraft:v1";

const initialDraft: ReportDraft = {
  type: "LOST",
  category: "PERSONAL",
  subcategoryKey: "",
  subcategoryCustom: "",
  description: "",
  color: "",
  colorSecondary: "",
  brand: "",
  itemSize: "",
  rewardNOK: "0",
  rewardCurrency: "",
  occurredAtISO: undefined,
  // T1.9DB: a new draft starts in the capital of the phone's country, not always in Oslo.
  location: { ...fallbackCenter(), radiusMeters: 500, confirmed: false },
  searchAreas: [],
  images: [],
};

type Ctx = {
  draft: ReportDraft;
  loading: boolean; // True while the draft is being restored from storage
  /** Update a field in the draft. */
  setField: <K extends keyof ReportDraft>(key: K, value: ReportDraft[K]) => void;
  /** Update the report location. */
  setLocation: (loc: ReportLocation | null) => void;
  /** Reset the complete draft. */
  reset: () => Promise<void>;
  /** Persist immediately before navigation to authentication. */
  flush: () => Promise<void>;
};

const ReportDraftContext = createContext<Ctx | undefined>(undefined);

export const ReportDraftProvider: React.FC<React.PropsWithChildren> = ({ children }) => {
  const [draft, setDraft] = useState<ReportDraft>(initialDraft);
  const [loading, setLoading] = useState(true);

  // Debounce save
  const timerRef = useRef<any>(null);
  const lastDraftRef = useRef<ReportDraft>(initialDraft);

  const writeNow = useCallback(async (value: ReportDraft) => {
    try {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    } catch (e: any) {
      console.log("[ReportDraft] AsyncStorage write error:", e?.message ?? e);
    }
  }, []);

  const scheduleSave = useCallback(
    (value: ReportDraft) => {
      lastDraftRef.current = value;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        writeNow(lastDraftRef.current);
      }, 300);
    },
    [writeNow]
  );

  const setField = useCallback(<K extends keyof ReportDraft>(key: K, value: ReportDraft[K]) => {
    setDraft((prev) => {
      const next = { ...prev, [key]: value };
      scheduleSave(next);
      return next;
    });
  }, [scheduleSave]);

  const setLocation = useCallback((loc: ReportLocation | null) => {
    setDraft((prev) => {
      const next = { ...prev, location: loc };
      scheduleSave(next);
      return next;
    });
  }, [scheduleSave]);

  const reset = useCallback(async () => {
    setDraft(initialDraft);
    if (timerRef.current) clearTimeout(timerRef.current);
    lastDraftRef.current = initialDraft;
    try {
      await AsyncStorage.removeItem(STORAGE_KEY);
    } catch (e: any) {
      console.log("[ReportDraft] AsyncStorage remove error:", e?.message ?? e);
    }
  }, []);

  const flush = useCallback(async () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    await writeNow(lastDraftRef.current);
  }, [writeNow]);

  // Rehydrate on mount
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (!mounted) return;
        if (raw) {
          const parsed = JSON.parse(raw);
          const hydrated = { ...initialDraft, ...(parsed || {}) };
          // Remove the old implicit default reward. Users who explicitly chose another amount keep it.
          if (String(hydrated.rewardNOK ?? "") === "199") hydrated.rewardNOK = "0";
          // T1.9CQ: the phone may have cleared a photo's temporary file since; drop those.
          hydrated.images = (Array.isArray(hydrated.images) ? hydrated.images : []).filter((uri: unknown) => {
            try {
              return typeof uri === "string" && new File(uri).exists;
            } catch {
              return false;
            }
          });
          setDraft(hydrated);
          lastDraftRef.current = hydrated;
        } else {
          setDraft(initialDraft);
          lastDraftRef.current = initialDraft;
        }
      } catch (e: any) {
        console.log("[ReportDraft] AsyncStorage read error:", e?.message ?? e);
        setDraft(initialDraft);
        lastDraftRef.current = initialDraft;
      } finally {
        if (mounted) setLoading(false);
      }
    })();

    return () => {
      mounted = false;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const value = useMemo<Ctx>(
    () => ({ draft, loading, setField, setLocation, reset, flush }),
    [draft, loading, setField, setLocation, reset, flush]
  );

  return <ReportDraftContext.Provider value={value}>{children}</ReportDraftContext.Provider>;
};

export const useReportDraft = () => {
  const ctx = useContext(ReportDraftContext);
  if (!ctx) throw new Error("useReportDraft must be used within ReportDraftProvider");
  return ctx;
};
