// Complete Windows-1250 (CP1250) byte-to-Unicode map for 0x80..0xFF
const CP1250_HIGH: ReadonlyArray<number> = [
  0x20ac, 0x0081, 0x201a, 0x0083, 0x201e, 0x2026, 0x2020, 0x2021,
  0x0088, 0x2030, 0x0160, 0x2039, 0x015a, 0x0164, 0x017d, 0x0179,
  0x0090, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014,
  0x0098, 0x2122, 0x0161, 0x203a, 0x015b, 0x0165, 0x017e, 0x017a,
  0x00a0, 0x02c7, 0x02d8, 0x0141, 0x00a4, 0x0104, 0x00a6, 0x00a7,
  0x00a8, 0x00a9, 0x015e, 0x00ab, 0x00ac, 0x00ad, 0x00ae, 0x017b,
  0x00b0, 0x00b1, 0x02db, 0x0142, 0x00b4, 0x00b5, 0x00b6, 0x00b7,
  0x00b8, 0x0105, 0x015f, 0x00bb, 0x013d, 0x02dd, 0x013e, 0x017c,
  0x0154, 0x00c1, 0x00c2, 0x0102, 0x00c4, 0x0139, 0x0106, 0x00c7,
  0x010c, 0x00c9, 0x0118, 0x00cb, 0x011a, 0x00cd, 0x00ce, 0x010e,
  0x0110, 0x0143, 0x0147, 0x00d3, 0x00d4, 0x0150, 0x00d6, 0x00d7,
  0x0158, 0x016e, 0x00da, 0x0170, 0x00dc, 0x00dd, 0x0162, 0x00df,
  0x0155, 0x00e1, 0x00e2, 0x0103, 0x00e4, 0x013a, 0x0107, 0x00e7,
  0x010d, 0x00e9, 0x0119, 0x00eb, 0x011b, 0x00ed, 0x00ee, 0x010f,
  0x0111, 0x0144, 0x0148, 0x00f3, 0x00f4, 0x0151, 0x00f6, 0x00f7,
  0x0159, 0x016f, 0x00fa, 0x0171, 0x00fc, 0x00fd, 0x0163, 0x02d9,
];

// Complete ISO-8859-2 (Latin-2) byte-to-Unicode map for 0xA0..0xFF
const ISO8859_2_HIGH: ReadonlyArray<number> = [
  0x00a0, 0x0104, 0x02d8, 0x0141, 0x00a4, 0x013d, 0x015a, 0x00a7,
  0x00a8, 0x0160, 0x015e, 0x0164, 0x0179, 0x00ad, 0x017d, 0x017b,
  0x00b0, 0x0105, 0x02db, 0x0142, 0x00b4, 0x013e, 0x015b, 0x02c7,
  0x00b8, 0x0161, 0x015f, 0x0165, 0x017a, 0x02dd, 0x017e, 0x017c,
  0x0154, 0x00c1, 0x00c2, 0x0102, 0x00c4, 0x0139, 0x0106, 0x00c7,
  0x010c, 0x00c9, 0x0118, 0x00cb, 0x011a, 0x00cd, 0x00ce, 0x010e,
  0x0110, 0x0143, 0x0147, 0x00d3, 0x00d4, 0x0150, 0x00d6, 0x00d7,
  0x0158, 0x016e, 0x00da, 0x0170, 0x00dc, 0x00dd, 0x0162, 0x00df,
  0x0155, 0x00e1, 0x00e2, 0x0103, 0x00e4, 0x013a, 0x0107, 0x00e7,
  0x010d, 0x00e9, 0x0119, 0x00eb, 0x011b, 0x00ed, 0x00ee, 0x010f,
  0x0111, 0x0144, 0x0148, 0x00f3, 0x00f4, 0x0151, 0x00f6, 0x00f7,
  0x0159, 0x016f, 0x00fa, 0x0171, 0x00fc, 0x00fd, 0x0163, 0x02d9,
];

const POLISH_CHARS = new Set([
  "ą", "ć", "ę", "ł", "ń", "ó", "ś", "ź", "ż",
  "Ą", "Ć", "Ę", "Ł", "Ń", "Ó", "Ś", "Ź", "Ż",
]);

/**
 * Maps duplicate or compatibility Unicode symbols from external documents (PDF/DOCX)
 * onto the canonical code points verified in TI-Nspire OS system fonts.
 */
const TI_CANONICAL_CHAR_MAP: Record<string, string> = {
  "\u00b5": "\u03bc", // MICRO SIGN µ -> GREEK SMALL LETTER MU μ (U+03BC)
  "\u2126": "\u03a9", // OHM SIGN Ω -> GREEK CAPITAL LETTER OMEGA Ω (U+03A9)
  "\u2206": "\u0394", // INCREMENT ∆ -> GREEK CAPITAL LETTER DELTA Δ (U+0394)
  "\u03f5": "\u03b5", // LUNATE EPSILON ϵ -> GREEK SMALL LETTER EPSILON ε (U+03B5)
  "\u03d5": "\u03c6", // PHI SYMBOL ϕ -> GREEK SMALL LETTER PHI φ (U+03C6)
  "\u03d1": "\u03b8", // THETA SYMBOL ϑ -> GREEK SMALL LETTER THETA θ (U+03B8)
  "\u03f1": "\u03c1", // RHO SYMBOL ϱ -> GREEK SMALL LETTER RHO ρ (U+03C1)
  "\u03d6": "\u03c0", // PI SYMBOL ϖ -> GREEK SMALL LETTER PI π (U+03C0)
  "\u212b": "\u00c5", // ANGSTROM SIGN Å -> LATIN CAPITAL LETTER A WITH RING ABOVE Å (U+00C5)
  "\u2219": "\u00b7", // BULLET OPERATOR ∙ -> MIDDLE DOT · (U+00B7)
  "\u22c5": "\u00b7", // DOT OPERATOR ⋅ -> MIDDLE DOT · (U+00B7)
  "\u2225": "\u2afd", // PARALLEL TO ∥ -> DOUBLE SOLIDUS OPERATOR ⫽ (TI parallel glyph) or safe fallback
};

export function decodeCp1250(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    out += b < 0x80 ? String.fromCharCode(b) : String.fromCharCode(CP1250_HIGH[b - 0x80]);
  }
  return out;
}

export function decodeIso88592(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b < 0xa0) {
      out += String.fromCharCode(b);
    } else {
      out += String.fromCharCode(ISO8859_2_HIGH[b - 0xa0]);
    }
  }
  return out;
}

export function decodeCp1250Byte(byte: number): string {
  return byte < 0x80
    ? String.fromCharCode(byte)
    : String.fromCharCode(CP1250_HIGH[byte - 0x80]);
}

function scorePolishText(text: string): number {
  let score = 0;
  for (const ch of text) {
    if (POLISH_CHARS.has(ch)) score += 3;
    else if (ch === "š" || ch === "Š" || ch === "ˇ" || ch === "˛" || ch === "¤") score -= 2;
  }
  return score;
}

export interface DecodedTextResult {
  text: string;
  encoding: "utf-8" | "utf-16le" | "utf-16be" | "windows-1250" | "iso-8859-2";
}

/**
 * Decodes raw document bytes into normalized string with UTF-8/UTF-16/CP1250/ISO-8859-2 detection.
 */
export function decodeTextSmart(bytes: Uint8Array): DecodedTextResult {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return {
      text: new TextDecoder("utf-8").decode(bytes.subarray(3)),
      encoding: "utf-8",
    };
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return {
      text: new TextDecoder("utf-16le").decode(bytes.subarray(2)),
      encoding: "utf-16le",
    };
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return {
      text: new TextDecoder("utf-16be").decode(bytes.subarray(2)),
      encoding: "utf-16be",
    };
  }

  try {
    const strictUtf8 = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return { text: strictUtf8, encoding: "utf-8" };
  } catch {
    const cp1250 = decodeCp1250(bytes);
    const iso2 = decodeIso88592(bytes);
    if (scorePolishText(iso2) > scorePolishText(cp1250)) {
      return { text: iso2, encoding: "iso-8859-2" };
    }
    return { text: cp1250, encoding: "windows-1250" };
  }
}

/**
 * Normalizes duplicate/ambiguous mathematical Unicode characters to canonical TI-Nspire font code points.
 */
export function normalizeTiUnicode(text: string): string {
  let out = "";
  for (const ch of text) {
    out += TI_CANONICAL_CHAR_MAP[ch] ?? ch;
  }
  return out;
}

/**
 * Counts Unicode code points (required for TI.Notepad pp0 run boundaries).
 */
export function cpLength(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) i++;
    }
    count++;
  }
  return count;
}

/**
 * Strips XML 1.0 invalid control characters and normalizes line endings to LF.
 */
export function sanitizeForXml(text: string): string {
  const normalized = text.replace(/\r\n?/g, "\n");
  let out = "";
  for (const ch of normalized) {
    const cp = ch.codePointAt(0)!;
    if (
      cp === 0x09 ||
      cp === 0x0a ||
      cp === 0x0d ||
      (cp >= 0x20 && cp <= 0xd7ff) ||
      (cp >= 0xe000 && cp <= 0xfffd) ||
      (cp >= 0x10000 && cp <= 0x10ffff)
    ) {
      out += ch;
    }
  }
  return out;
}
