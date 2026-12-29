// src/lib/simplePdf.ts
// T1.9GT: a one-page A4 PDF with plain text lines, made in the app without a PDF library (so it
// can ship as an OTA). Helvetica with WinAnsi encoding covers Norwegian, Swedish, German and
// English letters; anything else becomes «?».

export type PdfLine = { text: string; size?: number; bold?: boolean; gapBefore?: number; muted?: boolean };

const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN = 56;

// Unicode characters that WinAnsi stores in the 0x80–0x9F range.
const WIN_ANSI_EXTRA: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87,
  0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91,
  0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98,
  0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
};

/** One byte per character: WinAnsi code, or «?» when the font cannot show it. */
export function winAnsiCode(ch: string): number {
  const cp = ch.codePointAt(0) ?? 63;
  if (cp === 0x09 || cp === 0x0a || cp === 0x0d) return 32;
  if (cp >= 0x20 && cp <= 0x7e) return cp;
  if (cp >= 0xa0 && cp <= 0xff) return cp;
  return WIN_ANSI_EXTRA[cp] ?? 63;
}

/** Text as a PDF string literal body: WinAnsi bytes, with ( ) \ escaped. */
export function pdfString(text: string): string {
  let out = "";
  for (const ch of Array.from(String(text ?? ""))) {
    const code = winAnsiCode(ch);
    if (code === 0x28 || code === 0x29 || code === 0x5c) out += "\\" + String.fromCharCode(code);
    else out += String.fromCharCode(code);
  }
  return out;
}

/** Breaks a line into pieces that fit the page (Helvetica averages about half the font size per character). */
export function wrapText(text: string, size: number, width = PAGE_W - 2 * MARGIN): string[] {
  const max = Math.max(10, Math.floor(width / (size * 0.5)));
  const words = String(text ?? "").split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (next.length > max && line) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

/** The whole PDF as bytes. Text runs top-down; lines that do not fit on the page are left out. */
export function buildPdf(lines: PdfLine[], title = ""): Uint8Array {
  let y = PAGE_H - MARGIN;
  let content = "";
  for (const l of lines) {
    const size = l.size ?? 11;
    y -= l.gapBefore ?? 0;
    for (const piece of wrapText(l.text, size)) {
      y -= size * 1.35;
      if (y < MARGIN) break;
      const gray = l.muted ? "0.4 0.4 0.4 rg" : "0 0 0 rg";
      content += `BT ${gray} /${l.bold ? "F2" : "F1"} ${size} Tf ${MARGIN} ${y.toFixed(1)} Td (${pdfString(piece)}) Tj ET\n`;
    }
  }
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    `<< /Length ${content.length} >>\nstream\n${content}endstream`,
    `<< /Title (${pdfString(title)}) /Producer (Lost or Found) >>`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) pdf += `${String(o).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  // Every character is one byte (0–255), so string length is the byte length used above.
  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 0xff;
  return bytes;
}
