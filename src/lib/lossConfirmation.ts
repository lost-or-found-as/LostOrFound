// src/lib/lossConfirmation.ts
// T1.9GT: «Bekreftelse på tap» for the insurance company. A one-page PDF made in the app from the
// owner's own case: case number, who reported it and when, the item with colour, brand and
// description, the place, the status and the first photo. It says plainly that it is not a police report. Nothing is sent to the server.
import { Platform, Share } from "react-native";
import { File, Paths } from "expo-file-system";
import { buildPdf, jpegSize, type PdfImage, type PdfLine } from "./simplePdf";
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

/** T1.9GT: whole days the case has been listed: from reporting until it was solved or closed, or until now. */
export function daysListed(r: LossReport, now = new Date()): number | null {
  const start = Date.parse(r.created_at || "");
  if (!Number.isFinite(start)) return null;
  const endIso = r.solved_at || r.closed_at;
  const end = endIso && Number.isFinite(Date.parse(endIso)) ? Date.parse(endIso) : now.getTime();
  return Math.max(0, Math.floor((end - start) / (24 * 60 * 60 * 1000)));
}

export function lossStatusKey(r: LossReport): TranslationKey {
  if (r.solved_at) return "lossConfirmation.status.found";
  if (r.closed_at || String(r.status || "").toUpperCase() === "CLOSED") return "lossConfirmation.status.closed";
  return "lossConfirmation.status.open";
}

/** The text of the confirmation, line by line (kept apart from the PDF so it can be tested). */
export type LossDetails = { item: string; colors?: string; brand?: string | null; description?: string; email?: string | null };

export function lossConfirmationLines(
  r: LossReport,
  details: LossDetails,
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
    row("lossConfirmation.reportedBy", details.email || null),
    row("lossConfirmation.reported", r.created_at ? formatDateTime(r.created_at) : null),
    row("lossConfirmation.lostAt", r.occurred_at ? formatDateTime(r.occurred_at) : null),
    row("lossConfirmation.daysListed", daysListed(r, now) == null ? null : String(daysListed(r, now))),
    row("lossConfirmation.item", details.item),
    row("lossConfirmation.colors", details.colors || null),
    row("lossConfirmation.brand", String(details.brand || "").trim() || null),
    row("lossConfirmation.description", String(details.description || "").trim() || null),
    row("lossConfirmation.place", r.location_label || null),
    row("lossConfirmation.statusLabel", t(lossStatusKey(r))),
    { text: t("lossConfirmation.notPolice"), size: 11, gapBefore: 18 },
    { text: t("lossConfirmation.contact", { case: caseNumber(r.id) }), size: 10, muted: true, gapBefore: 8 },
    { text: t("lossConfirmation.made", { date: formatDateTime(now.toISOString()) }), size: 10, muted: true, gapBefore: 2 },
  ].filter(Boolean) as PdfLine[];
}

/** The case's first photo as a JPEG for the PDF; null when it cannot be fetched or read. */
async function photoForPdf(url: string | null | undefined): Promise<PdfImage | null> {
  if (!url) return null;
  try {
    const target = new File(Paths.cache, `lof-loss-photo-${Date.now()}.jpg`);
    const file = await File.downloadFileAsync(url, target);
    const jpeg = await file.bytes();
    try {
      file.delete();
    } catch {}
    const size = jpegSize(jpeg);
    return size ? { jpeg, ...size } : null;
  } catch {
    return null;
  }
}

/** Makes the PDF and opens the phone's share sheet. Returns false when the phone cannot share files. */
export async function shareLossConfirmation(lines: PdfLine[], title: string, id: string, photoUrl?: string | null): Promise<boolean> {
  const image = await photoForPdf(photoUrl);
  const file = new File(Paths.cache, `${caseNumber(id)}.pdf`);
  try {
    if (file.exists) file.delete();
  } catch {}
  file.create();
  await file.write(buildPdf(lines, title, image));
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
