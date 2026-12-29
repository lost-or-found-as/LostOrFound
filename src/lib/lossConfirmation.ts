// src/lib/lossConfirmation.ts
// T1.9GT: «Bekreftelse på tap» for the insurance company. A one-page PDF made in the app from the
// owner's own case: case number, when it was reported and lost, the item, the approximate place
// and the status. It says plainly that it is not a police report. Nothing is sent to the server.
import { Platform, Share } from "react-native";
import { File, Paths } from "expo-file-system";
import { buildPdf, type PdfLine } from "./simplePdf";
import { sharingModule } from "./nativeExtras";
import type { TranslationKey } from "../i18n/locales/en";

type T = (key: TranslationKey, params?: Record<string, string | number>) => string;

export type LossReport = {
  id: string;
  created_at?: string | null;
  occurred_at?: string | null;
  location_label?: string | null;
  solved_at?: string | null;
  closed_at?: string | null;
  status?: string | null;
};

/** A short, readable case number from the case id: LOF-1A2B3C4D. */
export function caseNumber(id: string): string {
  return `LOF-${String(id || "").replace(/[^0-9a-f]/gi, "").slice(0, 8).toUpperCase()}`;
}

export function lossStatusKey(r: LossReport): TranslationKey {
  if (r.solved_at) return "lossConfirmation.status.found";
  if (r.closed_at || String(r.status || "").toUpperCase() === "CLOSED") return "lossConfirmation.status.closed";
  return "lossConfirmation.status.open";
}

/** The text of the confirmation, line by line (kept apart from the PDF so it can be tested). */
export function lossConfirmationLines(
  r: LossReport,
  item: string,
  t: T,
  formatDateTime: (iso: string) => string,
  now = new Date(),
): PdfLine[] {
  const row = (labelKey: TranslationKey, value: string | null | undefined): PdfLine | null =>
    value ? { text: `${t(labelKey)}: ${value}`, size: 12, gapBefore: 2 } : null;
  return [
    { text: t("lossConfirmation.title"), size: 22, bold: true },
    { text: t("lossConfirmation.issuer"), size: 10, muted: true, gapBefore: 2 },
    row("lossConfirmation.caseNumber", caseNumber(r.id)),
    row("lossConfirmation.reported", r.created_at ? formatDateTime(r.created_at) : null),
    row("lossConfirmation.lostAt", r.occurred_at ? formatDateTime(r.occurred_at) : null),
    row("lossConfirmation.item", item),
    row("lossConfirmation.place", r.location_label || null),
    row("lossConfirmation.statusLabel", t(lossStatusKey(r))),
    { text: t("lossConfirmation.notPolice"), size: 11, gapBefore: 18 },
    { text: t("lossConfirmation.contact", { case: caseNumber(r.id) }), size: 10, muted: true, gapBefore: 8 },
    { text: t("lossConfirmation.made", { date: formatDateTime(now.toISOString()) }), size: 10, muted: true, gapBefore: 2 },
  ].filter(Boolean) as PdfLine[];
}

/** Makes the PDF and opens the phone's share sheet. Returns false when the phone cannot share files. */
export async function shareLossConfirmation(lines: PdfLine[], title: string, id: string): Promise<boolean> {
  const file = new File(Paths.cache, `${caseNumber(id)}.pdf`);
  try {
    if (file.exists) file.delete();
  } catch {}
  file.create();
  await file.write(buildPdf(lines, title));
  const sharing = sharingModule();
  if (sharing) {
    await sharing.shareAsync(file.uri, { mimeType: "application/pdf", dialogTitle: title, UTI: "com.adobe.pdf" });
    return true;
  }
  if (Platform.OS === "ios") {
    await Share.share({ url: file.uri, title });
    return true;
  }
  return false;
}
