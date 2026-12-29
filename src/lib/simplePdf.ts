// src/lib/simplePdf.ts
// T1.9GT: a one-page A4 PDF with plain text lines, made in the app without a PDF library (so it
// can ship as an OTA). Helvetica with WinAnsi encoding covers Norwegian, Swedish, German and
// English letters; anything else becomes «?».

export type PdfLine = { text: string; size?: number; bold?: boolean; gapBefore?: number; muted?: boolean };
/** T1.9GT: one JPEG photo placed under the text (JPEG bytes go into the PDF as they are). */
export type PdfImage = { jpeg: Uint8Array; width: number; height: number };

/** Width and height of a JPEG, read from its frame header; null when it is not a JPEG we can place. */
export function jpegSize(b: Uint8Array): { width: number; height: number } | null {
  if (!b || b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    const len = (b[i + 2] << 8) | b[i + 3];
    // SOF0–SOF15, except DHT (C4), JPG (C8) and DAC (CC), carry the size.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      const height = (b[i + 5] << 8) | b[i + 6];
      const width = (b[i + 7] << 8) | b[i + 8];
      // Only colour (3 components) and grey (1) work with DeviceRGB / DeviceGray below.
      const comps = b[i + 9];
      return width > 0 && height > 0 && (comps === 3 || comps === 1) ? { width, height } : null;
    }
    i += 2 + len;
  }
  return null;
}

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
export function buildPdf(lines: PdfLine[], title = "", image: PdfImage | null = null): Uint8Array {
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
  // The photo goes under the text, at most 300 × 300 points, keeping its shape.
  let imageObj: { head: string; data: Uint8Array } | null = null;
  if (image && image.width > 0 && image.height > 0) {
    const scale = Math.min(300 / image.width, 300 / image.height, 1);
    const w = image.width * scale;
    const h = image.height * scale;
    const top = y - 18;
    if (top - h > MARGIN) {
      content += `q ${w.toFixed(1)} 0 0 ${h.toFixed(1)} ${MARGIN} ${(top - h).toFixed(1)} cm /Im1 Do Q\n`;
      const gray = jpegComponents(image.jpeg) === 1;
      imageObj = {
        head: `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /${gray ? "DeviceGray" : "DeviceRGB"} /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.jpeg.length} >>\nstream\n`,
        data: image.jpeg,
      };
    }
  }
  const resources = `/Font << /F1 4 0 R /F2 5 0 R >>${imageObj ? " /XObject << /Im1 8 0 R >>" : ""}`;
  const objects: (string | { head: string; data: Uint8Array })[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << ${resources} >> /Contents 6 0 R >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    `<< /Length ${content.length} >>\nstream\n${content}endstream`,
    `<< /Title (${pdfString(title)}) /Producer (Lost or Found) >>`,
  ];
  if (imageObj) objects.push(imageObj);
  // Parts are text (one byte per character) or the photo's bytes; offsets count bytes.
  const parts: (string | Uint8Array)[] = [];
  let size = 0;
  const add = (p: string | Uint8Array) => {
    parts.push(p);
    size += p.length;
  };
  add("%PDF-1.4\n");
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(size);
    add(`${i + 1} 0 obj\n`);
    if (typeof body === "string") add(body);
    else {
      add(body.head);
      add(body.data);
      add("\nendstream");
    }
    add("\nendobj\n");
  });
  const xref = size;
  let tail = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) tail += `${String(o).padStart(10, "0")} 00000 n \n`;
  tail += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  add(tail);
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    if (typeof p === "string") {
      for (let i = 0; i < p.length; i++) bytes[at++] = p.charCodeAt(i) & 0xff;
    } else {
      bytes.set(p, at);
      at += p.length;
    }
  }
  return bytes;
}

function jpegComponents(b: Uint8Array): number {
  let i = 2;
  while (i + 9 < b.length && b[i] === 0xff) {
    const marker = b[i + 1];
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return b[i + 9];
    i += 2 + ((b[i + 2] << 8) | b[i + 3]);
  }
  return 3;
}
