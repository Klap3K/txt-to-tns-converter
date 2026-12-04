import JSZip from "jszip";
import { decodeCp1250Byte, decodeTextSmart } from "./encoding";
import { extractTextFromProblemXml } from "./notepad-xml";
import { childElements, collectText, decodeXmlEntities, findDescendants, parseXmlTree, type XmlNode } from "./xml-mini";
import { parseTnsArchive } from "./zip-tns";

export type SupportedFormat =
  | "txt"
  | "md"
  | "pdf"
  | "docx"
  | "odt"
  | "rtf"
  | "xlsx"
  | "ods"
  | "csv"
  | "tsv"
  | "html"
  | "tdp"
  | "tns"
  | "text";

export interface ExtractedDocument {
  text: string;
  format: SupportedFormat;
  encoding?: string;
  pagesDetected?: number;
  warnings: string[];
}

function getExtension(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot >= 0 ? fileName.slice(dot + 1).toLowerCase() : "";
}

function startsWithBytes(data: Uint8Array, prefix: string): boolean {
  if (data.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) {
    if (data[i] !== prefix.charCodeAt(i)) return false;
  }
  return true;
}

function isZipMagic(data: Uint8Array): boolean {
  return data.length >= 4 && data[0] === 0x50 && data[1] === 0x4b && data[2] === 0x03 && data[3] === 0x04;
}

function isTnsMagic(data: Uint8Array): boolean {
  return startsWithBytes(data, "*TIMLP");
}

function ommlNodeToLatex(node: XmlNode): string {
  switch (node.localName) {
    case "oMath":
    case "oMathPara":
    case "e":
    case "r":
      return node.children
        .map((c) => (typeof c === "string" ? c : ommlNodeToLatex(c)))
        .join("");
    case "t":
      return collectText(node);
    case "f": {
      const numNode = childElements(node).find((c) => c.localName === "num");
      const denNode = childElements(node).find((c) => c.localName === "den");
      const num = numNode ? ommlNodeToLatex(numNode).trim() : "";
      const den = denNode ? ommlNodeToLatex(denNode).trim() : "";
      return `\\frac{${num}}{${den}}`;
    }
    case "rad": {
      const degNode = childElements(node).find((c) => c.localName === "deg");
      const eNode = childElements(node).find((c) => c.localName === "e");
      const deg = degNode ? ommlNodeToLatex(degNode).trim() : "";
      const body = eNode ? ommlNodeToLatex(eNode).trim() : "";
      return deg ? `\\sqrt[${deg}]{${body}}` : `\\sqrt{${body}}`;
    }
    case "sSup": {
      const eNode = childElements(node).find((c) => c.localName === "e");
      const supNode = childElements(node).find((c) => c.localName === "sup");
      const base = eNode ? ommlNodeToLatex(eNode).trim() : "";
      const sup = supNode ? ommlNodeToLatex(supNode).trim() : "";
      return `${base}^{${sup}}`;
    }
    case "sSub": {
      const eNode = childElements(node).find((c) => c.localName === "e");
      const subNode = childElements(node).find((c) => c.localName === "sub");
      const base = eNode ? ommlNodeToLatex(eNode).trim() : "";
      const sub = subNode ? ommlNodeToLatex(subNode).trim() : "";
      return `${base}_{${sub}}`;
    }
    case "sSubSup": {
      const eNode = childElements(node).find((c) => c.localName === "e");
      const subNode = childElements(node).find((c) => c.localName === "sub");
      const supNode = childElements(node).find((c) => c.localName === "sup");
      const base = eNode ? ommlNodeToLatex(eNode).trim() : "";
      const sub = subNode ? ommlNodeToLatex(subNode).trim() : "";
      const sup = supNode ? ommlNodeToLatex(supNode).trim() : "";
      return `${base}_{${sub}}^{${sup}}`;
    }
    case "d": {
      const dPr = childElements(node).find((c) => c.localName === "dPr");
      const begChr = dPr
        ? childElements(dPr).find((c) => c.localName === "begChr")?.attrs["val"] ?? "("
        : "(";
      const endChr = dPr
        ? childElements(dPr).find((c) => c.localName === "endChr")?.attrs["val"] ?? ")"
        : ")";
      const inner = childElements(node)
        .filter((c) => c.localName === "e")
        .map((c) => ommlNodeToLatex(c))
        .join(", ");
      return `${begChr}${inner}${endChr}`;
    }
    case "nary": {
      const naryPr = childElements(node).find((c) => c.localName === "naryPr");
      const chr = naryPr
        ? childElements(naryPr).find((c) => c.localName === "chr")?.attrs["val"] ?? "∫"
        : "∫";
      const subNode = childElements(node).find((c) => c.localName === "sub");
      const supNode = childElements(node).find((c) => c.localName === "sup");
      const eNode = childElements(node).find((c) => c.localName === "e");
      const sub = subNode ? ommlNodeToLatex(subNode).trim() : "";
      const sup = supNode ? ommlNodeToLatex(supNode).trim() : "";
      const body = eNode ? ommlNodeToLatex(eNode).trim() : "";
      const bounds = sub || sup ? `(${sub}${sup ? `→${sup}` : ""}) ` : "";
      return `${chr} ${bounds}${body}`;
    }
    case "limLow": {
      const eNode = childElements(node).find((c) => c.localName === "e");
      const limNode = childElements(node).find((c) => c.localName === "lim");
      const e = eNode ? ommlNodeToLatex(eNode).trim() : "";
      const lim = limNode ? ommlNodeToLatex(limNode).trim() : "";
      return lim ? `${e}(${lim})` : e;
    }
    case "rPr":
    case "fPr":
    case "radPr":
    case "dPr":
    case "naryPr":
    case "ctrlPr":
      return "";
    default:
      return childElements(node).map(ommlNodeToLatex).join("");
  }
}

function extractDocxParagraphText(pNode: XmlNode): string {
  let headingLevel = 0;
  let isListItem = false;
  const pPr = childElements(pNode).find((c) => c.localName === "pPr");
  if (pPr) {
    const pStyle = childElements(pPr).find((c) => c.localName === "pStyle");
    const styleVal = pStyle?.attrs["val"] ?? "";
    const m = /(?:Heading|Naglowek|Nagłówek|Title|Tytuł)(\d)?/i.exec(styleVal);
    if (m) {
      headingLevel = m[1] ? Math.min(4, Number.parseInt(m[1], 10)) : 1;
    }
    if (childElements(pPr).some((c) => c.localName === "numPr")) {
      isListItem = true;
    }
  }

  let out = "";
  const walk = (n: XmlNode) => {
    if (n.localName === "oMath" || n.localName === "oMathPara") {
      const latex = ommlNodeToLatex(n).trim();
      if (latex) out += `$${latex}$`;
      return;
    }
    if (n.localName === "t" || n.localName === "delText") {
      out += collectText(n);
      return;
    }
    if (n.localName === "tab") {
      out += "  ";
      return;
    }
    if (n.localName === "br" || n.localName === "cr") {
      out += "\n";
      return;
    }
    if (n.localName === "pPr" || n.localName === "rPr") {
      return;
    }
    for (const child of n.children) {
      if (typeof child !== "string") walk(child);
    }
  };
  walk(pNode);

  const trimmed = out.trim();
  if (!trimmed) return "";
  if (headingLevel > 0 && !trimmed.startsWith("#")) {
    return `${"#".repeat(headingLevel)} ${trimmed}`;
  }
  if (isListItem && !/^[•\-*]/.test(trimmed)) {
    return `• ${trimmed}`;
  }
  return out;
}

async function extractDocx(bytes: Uint8Array): Promise<ExtractedDocument> {
  const zip = await JSZip.loadAsync(bytes);
  const docFile = zip.file("word/document.xml");
  if (!docFile) {
    throw new Error("Nie znaleziono word/document.xml — plik DOCX może być uszkodzony.");
  }

  const lines: string[] = [];
  const processXml = (xmlStr: string) => {
    const tree = parseXmlTree(xmlStr);
    const body = findDescendants(tree, "body")[0] ?? tree;
    for (const block of childElements(body)) {
      if (block.localName === "p") {
        lines.push(extractDocxParagraphText(block));
      } else if (block.localName === "tbl") {
        for (const tr of childElements(block).filter((c) => c.localName === "tr")) {
          const cells = childElements(tr)
            .filter((c) => c.localName === "tc")
            .map((tc) =>
              findDescendants(tc, "p")
                .map((p) => extractDocxParagraphText(p).trim())
                .filter(Boolean)
                .join(" ")
            );
          if (cells.some(Boolean)) {
            lines.push(cells.join(" | "));
          }
        }
      }
    }
  };

  processXml(await docFile.async("string"));

  for (const extraName of ["word/footnotes.xml", "word/endnotes.xml"]) {
    const extraFile = zip.file(extraName);
    if (extraFile) {
      const tree = parseXmlTree(await extraFile.async("string"));
      const ps = findDescendants(tree, "p")
        .map((p) => extractDocxParagraphText(p).trim())
        .filter(Boolean);
      if (ps.length > 0) {
        lines.push("", "=== Przypisy ===", ...ps);
      }
    }
  }

  // Collapse excessive blank lines
  const compact = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return {
    text: compact,
    format: "docx",
    warnings: compact ? [] : ["Dokument DOCX nie zawiera tekstu."],
  };
}

function extractOdfTextNode(node: XmlNode): string {
  let out = "";
  for (const child of node.children) {
    if (typeof child === "string") {
      out += child;
      continue;
    }
    if (child.localName === "s") {
      const count = Number.parseInt(child.attrs["c"] || "1", 10) || 1;
      out += " ".repeat(Math.min(count, 16));
    } else if (child.localName === "tab") {
      out += "  ";
    } else if (child.localName === "line-break") {
      out += "\n";
    } else {
      out += extractOdfTextNode(child);
    }
  }
  return out;
}

async function extractOdt(bytes: Uint8Array): Promise<ExtractedDocument> {
  const zip = await JSZip.loadAsync(bytes);
  const contentFile = zip.file("content.xml");
  if (!contentFile) {
    throw new Error("Nie znaleziono content.xml w archiwum ODT.");
  }
  const tree = parseXmlTree(await contentFile.async("string"));
  const body = findDescendants(tree, "text")[0] ?? tree;
  const lines: string[] = [];

  const walk = (node: XmlNode) => {
    for (const child of childElements(node)) {
      if (child.localName === "h") {
        const level = Math.min(4, Number.parseInt(child.attrs["outline-level"] || "1", 10) || 1);
        const text = extractOdfTextNode(child).trim();
        if (text) lines.push(`${"#".repeat(level)} ${text}`);
      } else if (child.localName === "p") {
        lines.push(extractOdfTextNode(child).trimEnd());
      } else if (child.localName === "table") {
        for (const row of findDescendants(child, "table-row")) {
          const cells = childElements(row)
            .filter((c) => c.localName === "table-cell")
            .map((cell) =>
              findDescendants(cell, "p")
                .map((p) => extractOdfTextNode(p).trim())
                .filter(Boolean)
                .join(" ")
            );
          if (cells.some(Boolean)) lines.push(cells.join(" | "));
        }
      } else if (child.localName === "list" || child.localName === "list-item" || child.localName === "section") {
        walk(child);
      }
    }
  };
  walk(body);

  const text = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return {
    text,
    format: "odt",
    warnings: text ? [] : ["Dokument ODT jest pusty."],
  };
}

async function extractXlsx(bytes: Uint8Array): Promise<ExtractedDocument> {
  const zip = await JSZip.loadAsync(bytes);
  const sharedStrings: string[] = [];
  const ssFile = zip.file("xl/sharedStrings.xml");
  if (ssFile) {
    const ssTree = parseXmlTree(await ssFile.async("string"));
    for (const si of findDescendants(ssTree, "si")) {
      const ts = findDescendants(si, "t").map((t) => collectText(t)).join("");
      sharedStrings.push(ts || collectText(si));
    }
  }

  // Read sheet names from workbook.xml if present
  const sheetNames: string[] = [];
  const wbFile = zip.file("xl/workbook.xml");
  if (wbFile) {
    const wbTree = parseXmlTree(await wbFile.async("string"));
    for (const sheet of findDescendants(wbTree, "sheet")) {
      sheetNames.push(sheet.attrs["name"] || `Arkusz ${sheetNames.length + 1}`);
    }
  }

  const sheetPaths = Object.keys(zip.files)
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const na = Number.parseInt(/\d+/.exec(a)?.[0] || "0", 10);
      const nb = Number.parseInt(/\d+/.exec(b)?.[0] || "0", 10);
      return na - nb;
    });

  if (sheetPaths.length === 0) {
    throw new Error("Nie znaleziono arkuszy w pliku XLSX.");
  }

  const lines: string[] = [];
  for (let idx = 0; idx < sheetPaths.length; idx++) {
    const sheetXml = await zip.file(sheetPaths[idx])!.async("string");
    const tree = parseXmlTree(sheetXml);
    const title = sheetNames[idx] || `Arkusz ${idx + 1}`;
    lines.push(`=== ${title} ===`);

    for (const row of findDescendants(tree, "row")) {
      const cells: string[] = [];
      for (const c of childElements(row).filter((n) => n.localName === "c")) {
        const refMatch = /^([A-Z]+)\d+$/i.exec(c.attrs["r"] || "");
        let targetColIdx = cells.length;
        if (refMatch) {
          let col = 0;
          for (const ch of refMatch[1].toUpperCase()) {
            col = col * 26 + (ch.charCodeAt(0) - 64);
          }
          targetColIdx = Math.max(0, col - 1);
        }
        while (cells.length < targetColIdx) {
          cells.push("");
        }

        const type = c.attrs["t"] || "";
        const vNode = childElements(c).find((n) => n.localName === "v");
        const isNode = childElements(c).find((n) => n.localName === "is");
        let val = "";
        if (type === "s" && vNode) {
          const sIdx = Number.parseInt(collectText(vNode), 10);
          val = sharedStrings[sIdx] ?? "";
        } else if (type === "inlineStr" && isNode) {
          val = findDescendants(isNode, "t").map((t) => collectText(t)).join("");
        } else if (type === "b" && vNode) {
          val = collectText(vNode) === "1" ? "TRUE" : "FALSE";
        } else if (vNode) {
          val = collectText(vNode);
        }
        cells[targetColIdx] = val.trim();
      }
      if (cells.some(Boolean)) {
        lines.push(cells.join(" | "));
      }
    }
    lines.push("");
  }

  const text = lines.join("\n").trim();
  return {
    text,
    format: "xlsx",
    warnings: text ? [] : ["Arkusz XLSX jest pusty."],
  };
}

async function extractOds(bytes: Uint8Array): Promise<ExtractedDocument> {
  const zip = await JSZip.loadAsync(bytes);
  const contentFile = zip.file("content.xml");
  if (!contentFile) {
    throw new Error("Nie znaleziono content.xml w pliku ODS.");
  }
  const tree = parseXmlTree(await contentFile.async("string"));
  const lines: string[] = [];
  for (const table of findDescendants(tree, "table")) {
    const name = table.attrs["name"] || "Arkusz";
    lines.push(`=== ${name} ===`);
    for (const row of childElements(table).filter((c) => c.localName === "table-row")) {
      const cells: string[] = [];
      for (const cell of childElements(row).filter((c) => c.localName === "table-cell")) {
        const val = findDescendants(cell, "p")
          .map((p) => extractOdfTextNode(p).trim())
          .filter(Boolean)
          .join(" ");
        const repeat = Math.min(16, Number.parseInt(cell.attrs["number-columns-repeated"] || "1", 10) || 1);
        if (val) {
          for (let r = 0; r < repeat; r++) cells.push(val);
        } else if (repeat < 8) {
          for (let r = 0; r < repeat; r++) cells.push("");
        }
      }
      if (cells.some(Boolean)) {
        lines.push(cells.join(" | "));
      }
    }
    lines.push("");
  }
  return {
    text: lines.join("\n").trim(),
    format: "ods",
    warnings: [],
  };
}

async function extractPdf(bytes: Uint8Array): Promise<ExtractedDocument> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  if (!(globalThis as Record<string, unknown>).pdfjsWorker) {
    const workerMod = await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
    (globalThis as Record<string, unknown>).pdfjsWorker = workerMod;
  }

  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  });

  let pdf;
  try {
    pdf = await loadingTask.promise;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/password/i.test(msg)) {
      throw new Error("Plik PDF jest zaszyfrowany hasłem — usuń hasło przed konwersją.");
    }
    throw new Error(`Nie udało się odczytać pliku PDF: ${msg}`);
  }
  const pages: string[] = [];

  try {
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();

      interface PlacedItem {
        str: string;
        x: number;
        y: number;
        height: number;
        width: number;
        hasEOL: boolean;
      }

      const items: PlacedItem[] = [];
      for (const item of textContent.items) {
        if ("str" in item && typeof item.str === "string") {
          const transform = item.transform as number[] | undefined;
          const x = transform?.[4] ?? 0;
          const y = transform?.[5] ?? 0;
          const fontH = Math.abs(transform?.[3] ?? 11) || 11;
          items.push({
            str: item.str,
            x,
            y,
            height: fontH,
            width: typeof item.width === "number" ? item.width : 0,
            hasEOL: Boolean(item.hasEOL),
          });
        }
      }

      // Group items into visual lines (tolerate small vertical shifts from sub/superscripts)
      const rows: PlacedItem[][] = [];
      for (const item of items) {
        if (!item.str && !item.hasEOL) continue;
        const tol = Math.max(4.5, Math.min(8, item.height * 0.45));
        let targetRow = rows.find((row) => Math.abs(row[0].y - item.y) <= tol);
        if (!targetRow) {
          targetRow = [];
          rows.push(targetRow);
        }
        targetRow.push(item);
      }

      rows.sort((a, b) => b[0].y - a[0].y);
      const pageLines: string[] = [];
      for (const row of rows) {
        row.sort((a, b) => a.x - b.x);
        let line = "";
        let prevEnd = -Infinity;
        for (const it of row) {
          if (!it.str) continue;
          if (
            line.length > 0 &&
            !line.endsWith(" ") &&
            !it.str.startsWith(" ") &&
            it.x - prevEnd > 2.0
          ) {
            line += " ";
          }
          line += it.str;
          prevEnd = it.x + it.width;
        }
        const cleaned = line.trimEnd();
        if (cleaned) pageLines.push(cleaned);
      }

      const pageText = pageLines.join("\n").trim();
      if (pageText) {
        pages.push(pdf.numPages > 1 ? `=== Strona ${pageNum} ===\n${pageText}` : pageText);
      }
    }
  } finally {
    await pdf.cleanup();
    await loadingTask.destroy();
  }

  const warnings: string[] = [];
  if (pages.length === 0) {
    warnings.push(
      "W pliku PDF nie znaleziono warstwy tekstowej (może to być skan obrazkowy — wymagany OCR)."
    );
  }

  return {
    text: pages.join("\n\n"),
    format: "pdf",
    pagesDetected: pdf.numPages,
    warnings,
  };
}

/**
 * Stateful RTF text extractor supporting Polish Windows-1250 (\'xx) and Unicode (\uN) escapes.
 */
export function extractRtfText(bytes: Uint8Array): string {
  const raw = new TextDecoder("latin1").decode(bytes);
  const skipDestinations = new Set([
    "fonttbl",
    "colortbl",
    "stylesheet",
    "info",
    "pict",
    "object",
    "header",
    "footer",
    "headerl",
    "headerr",
    "headerf",
    "footerl",
    "footerr",
    "footerf",
    "footnote",
    "listtable",
    "listoverridetable",
    "revtbl",
    "rsidtbl",
    "generator",
    "xmlnstbl",
    "themedata",
    "colorschememapping",
    "latentstyles",
    "datastore",
  ]);

  interface RtfGroupState {
    uc: number;
    ignorable: boolean;
  }

  const stack: RtfGroupState[] = [{ uc: 1, ignorable: false }];
  let out = "";
  let skipFallbackChars = 0;
  let i = 0;

  while (i < raw.length) {
    const ch = raw[i];
    const top = stack[stack.length - 1];

    if (ch === "{") {
      stack.push({ uc: top.uc, ignorable: top.ignorable });
      i++;
      continue;
    }

    if (ch === "}") {
      if (stack.length > 1) stack.pop();
      skipFallbackChars = 0;
      i++;
      continue;
    }

    if (ch === "\r" || ch === "\n") {
      i++;
      continue;
    }

    if (ch === "\\") {
      i++;
      if (i >= raw.length) break;
      const next = raw[i];

      if (next === "*" && i + 1 < raw.length) {
        top.ignorable = true;
        i++;
        continue;
      }

      if (next === "\\") {
        if (!top.ignorable) out += "\\";
        i++;
        continue;
      }
      if (next === "{" || next === "}") {
        if (!top.ignorable) out += next;
        i++;
        continue;
      }
      if (next === "~") {
        if (!top.ignorable) out += " ";
        i++;
        continue;
      }
      if (next === "-") {
        i++;
        continue;
      }
      if (next === "_") {
        if (!top.ignorable) out += "-";
        i++;
        continue;
      }
      if (next === "'" && i + 2 < raw.length) {
        const hex = raw.slice(i + 1, i + 3);
        const byteVal = Number.parseInt(hex, 16);
        if (!top.ignorable && Number.isFinite(byteVal)) {
          if (skipFallbackChars > 0) {
            skipFallbackChars--;
          } else {
            out += decodeCp1250Byte(byteVal);
          }
        }
        i += 3;
        continue;
      }

      // Control word: \[a-zA-Z]+(-?\d+)? ?
      const ctrlMatch = /^([a-zA-Z]+)(-?\d+)? ?/.exec(raw.slice(i));
      if (ctrlMatch) {
        const word = ctrlMatch[1];
        const param = ctrlMatch[2] ? Number.parseInt(ctrlMatch[2], 10) : undefined;
        i += ctrlMatch[0].length;

        if (skipDestinations.has(word)) {
          top.ignorable = true;
          continue;
        }
        if (word === "bin" && param !== undefined && param > 0) {
          i += param;
          continue;
        }
        if (word === "uc" && param !== undefined) {
          top.uc = Math.max(0, param);
          continue;
        }
        if (word === "u" && param !== undefined) {
          const code = param < 0 ? param + 65536 : param;
          if (!top.ignorable) {
            out += String.fromCodePoint(code);
          }
          skipFallbackChars = top.uc;
          continue;
        }
        if (!top.ignorable) {
          if (word === "par" || word === "line") out += "\n";
          else if (word === "tab") out += "  ";
          else if (word === "emdash") out += "—";
          else if (word === "endash") out += "–";
          else if (word === "lquote") out += "‘";
          else if (word === "rquote") out += "’";
          else if (word === "ldblquote") out += "“";
          else if (word === "rdblquote") out += "”";
          else if (word === "bullet") out += "•";
        }
        continue;
      }

      i++;
      continue;
    }

    if (!top.ignorable) {
      if (skipFallbackChars > 0) {
        skipFallbackChars--;
      } else {
        out += ch;
      }
    }
    i++;
  }

  return out.replace(/\n{3,}/g, "\n\n").trim();
}

export function extractCsvText(rawText: string, forceDelimiter?: string): string {
  const lines = rawText.replace(/\r\n?/g, "\n").split("\n").filter((l) => l.length > 0);
  if (lines.length === 0) return "";

  let delimiter = forceDelimiter;
  if (!delimiter) {
    const sample = lines.slice(0, 5).join("\n");
    const tabs = (sample.match(/\t/g) || []).length;
    const semis = (sample.match(/;/g) || []).length;
    const commas = (sample.match(/,/g) || []).length;
    if (tabs >= semis && tabs >= commas && tabs > 0) delimiter = "\t";
    else if (semis > commas) delimiter = ";";
    else delimiter = ",";
  }

  const parsedRows: string[] = [];
  for (const line of lines) {
    const cells: string[] = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        cells.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    if (cells.some(Boolean)) {
      parsedRows.push(cells.join(" | "));
    }
  }
  return parsedRows.join("\n");
}

export function extractHtmlText(rawHtml: string): string {
  const cleaned = rawHtml
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|section|article|tr|li|blockquote|pre)>/gi, "\n")
    .replace(/<(h[1-4])\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, tag: string, inner: string) => {
      const lvl = Number.parseInt(tag[1], 10);
      return `\n${"#".repeat(lvl)} ${inner.replace(/<[^>]+>/g, " ").trim()}\n`;
    })
    .replace(/<li\b[^>]*>/gi, "• ")
    .replace(/<\/t[dh]>\s*<t[dh]\b[^>]*>/gi, " | ")
    .replace(/<[^>]+>/g, "");

  return decodeXmlEntities(cleaned)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function extractTdp(bytes: Uint8Array): Promise<ExtractedDocument> {
  // Handle PDF accidentally named .tdp
  if (startsWithBytes(bytes, "%PDF-")) {
    const pdfRes = await extractPdf(bytes);
    return {
      ...pdfRes,
      format: "tdp",
      warnings: [
        "Rozpoznano nagłówek PDF wewnątrz pliku .tdp — wyodrębniono tekst jak z PDF.",
        ...pdfRes.warnings,
      ],
    };
  }

  // Handle ZIP-packaged TDP container
  if (isZipMagic(bytes)) {
    const zip = await JSZip.loadAsync(bytes);
    if (zip.file("word/document.xml")) {
      const docxRes = await extractDocx(bytes);
      return { ...docxRes, format: "tdp" };
    }
    const textEntries: string[] = [];
    for (const [name, entry] of Object.entries(zip.files)) {
      if (entry.dir) continue;
      if (/\.(txt|md|xml|json|csv|ini|cfg)$/i.test(name)) {
        const content = await entry.async("uint8array");
        const decoded = decodeTextSmart(content).text.trim();
        if (decoded) {
          textEntries.push(`=== ${name} ===\n${decoded}`);
        }
      }
    }
    if (textEntries.length > 0) {
      return {
        text: textEntries.join("\n\n"),
        format: "tdp",
        warnings: [],
      };
    }
  }

  const decoded = decodeTextSmart(bytes);
  const trimmed = decoded.text.trim();
  // If XML-based TDP metadata, strip tags cleanly if XML
  if (trimmed.startsWith("<?xml") || /^<[a-zA-Z_][\w:-]*[\s>]/.test(trimmed)) {
    const xmlText = trimmed
      .replace(/<[^>]+>/g, " ")
      .replace(/[ \t]{2,}/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    return {
      text: xmlText || trimmed,
      format: "tdp",
      encoding: decoded.encoding,
      warnings: [],
    };
  }

  return {
    text: decoded.text,
    format: "tdp",
    encoding: decoded.encoding,
    warnings: [],
  };
}

function extractTnsText(bytes: Uint8Array): ExtractedDocument {
  const entries = parseTnsArchive(bytes);
  const problemEntries = entries
    .filter((e) => /^problem\d+\.xml$/i.test(e.name) && e.xmlText)
    .sort((a, b) => {
      const na = Number.parseInt(/\d+/.exec(a.name)?.[0] || "0", 10);
      const nb = Number.parseInt(/\d+/.exec(b.name)?.[0] || "0", 10);
      return na - nb;
    });

  const sections = problemEntries.map((entry, idx) => {
    const body = extractTextFromProblemXml(entry.xmlText || "");
    return problemEntries.length > 1 ? `=== Strona ${idx + 1} ===\n${body}` : body;
  });

  return {
    text: sections.join("\n\n").trim(),
    format: "tns",
    pagesDetected: problemEntries.length,
    warnings: [],
  };
}

/**
 * Extracts readable text from PDF, DOCX, ODT, XLSX, ODS, RTF, CSV, TSV, HTML, MD, TXT, TDP, TNS and other text files.
 */
export async function extractDocumentText(
  fileName: string,
  bytes: Uint8Array
): Promise<ExtractedDocument> {
  const ext = getExtension(fileName);

  if (ext === "tns" || isTnsMagic(bytes)) {
    return extractTnsText(bytes);
  }
  if (ext === "tdp") {
    return extractTdp(bytes);
  }
  if (ext === "pdf" || startsWithBytes(bytes, "%PDF-")) {
    return extractPdf(bytes);
  }
  if (ext === "docx") {
    return extractDocx(bytes);
  }
  if (ext === "odt") {
    return extractOdt(bytes);
  }
  if (ext === "xlsx") {
    return extractXlsx(bytes);
  }
  if (ext === "ods") {
    return extractOds(bytes);
  }
  if (ext === "rtf" || startsWithBytes(bytes, "{\\rtf")) {
    return {
      text: extractRtfText(bytes),
      format: "rtf",
      warnings: [],
    };
  }
  if (ext === "csv" || ext === "tsv") {
    const decoded = decodeTextSmart(bytes);
    return {
      text: extractCsvText(decoded.text, ext === "tsv" ? "\t" : undefined),
      format: ext,
      encoding: decoded.encoding,
      warnings: [],
    };
  }
  if (ext === "html" || ext === "htm" || ext === "xhtml") {
    const decoded = decodeTextSmart(bytes);
    return {
      text: extractHtmlText(decoded.text),
      format: "html",
      encoding: decoded.encoding,
      warnings: [],
    };
  }
  if (ext === "md" || ext === "markdown") {
    const decoded = decodeTextSmart(bytes);
    return {
      text: decoded.text,
      format: "md",
      encoding: decoded.encoding,
      warnings: [],
    };
  }

  // Fallback for .txt and any other text-like files (.log, .ini, .json, .xml, .py, .lua, etc.)
  const decoded = decodeTextSmart(bytes);
  const format: SupportedFormat = ext === "txt" ? "txt" : "text";

  // Check if file appears to be unsupported binary (many NUL bytes)
  let nulCount = 0;
  const sampleLen = Math.min(bytes.length, 512);
  for (let i = 0; i < sampleLen; i++) {
    if (bytes[i] === 0) nulCount++;
  }
  const warnings: string[] = [];
  if (decoded.encoding === "utf-8" && nulCount > 8) {
    warnings.push(
      `Plik .${ext || "bin"} wygląda na format binarny (np. stary .doc/.xls). Jeśli tekst jest nieczytelny, zapisz plik jako .docx, .pdf lub .txt.`
    );
  }

  return {
    text: decoded.text,
    format,
    encoding: decoded.encoding,
    warnings,
  };
}
