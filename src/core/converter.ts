import {
  DEFAULT_MAX_CHARS_PER_PAGE,
  DEFAULT_WRAP_WIDTH,
  splitTextIntoProblems,
} from "./chunker";
import { normalizeTiUnicode, sanitizeForXml } from "./encoding";
import { extractDocumentText, type SupportedFormat } from "./extractors";
import {
  buildProblemXml,
  detectUnverifiedTiChars,
  type MathMode,
  type PreviewPage,
} from "./notepad-xml";
import { buildTnsArchive, type TnsXmlInput } from "./zip-tns";

export interface ConvertOptions {
  documentName?: string;
  fontSize?: 9 | 10 | 11;
  wrapWidth?: number;
  maxCharsPerPage?: number;
  styleHeadings?: boolean;
  mathMode?: MathMode;
}

export interface ConversionResult {
  tnsBytes: Uint8Array;
  outputFileName: string;
  extractedText: string;
  pages: PreviewPage[];
  problemCount: number;
  totalChars: number;
  detectedFormat: SupportedFormat;
  encoding?: string;
  warnings: string[];
}

const MAX_PROBLEM_XML_BYTES = 54000;

export function sanitizeOutputFileName(baseName: string): string {
  const stem = baseName
    .replace(/\.[^.]+$/, "")
    .replace(/[\\/:*?"<>|]/g, "_")
    .trim();
  return `${stem || "notatki"}.tns`;
}

function splitChunkIfXmlTooLarge(
  chunk: string,
  titleBase: string,
  renderOpts: {
    fontSize: 9 | 10 | 11;
    wrapWidth: number;
    styleHeadings: boolean;
    mathMode: MathMode;
  },
  encoder: TextEncoder
): string[] {
  const built = buildProblemXml(chunk, titleBase, renderOpts);
  const byteLen = encoder.encode(built.xml).length;
  if (byteLen <= MAX_PROBLEM_XML_BYTES || chunk.length <= 200) {
    return [chunk];
  }

  const lines = chunk.split("\n");
  if (lines.length <= 1) {
    const mid = Math.floor(chunk.length / 2);
    return [
      ...splitChunkIfXmlTooLarge(chunk.slice(0, mid), titleBase, renderOpts, encoder),
      ...splitChunkIfXmlTooLarge(chunk.slice(mid), titleBase, renderOpts, encoder),
    ];
  }

  const midLine = Math.floor(lines.length / 2);
  const left = lines.slice(0, midLine).join("\n");
  const right = lines.slice(midLine).join("\n");
  return [
    ...splitChunkIfXmlTooLarge(left, titleBase, renderOpts, encoder),
    ...splitChunkIfXmlTooLarge(right, titleBase, renderOpts, encoder),
  ];
}

/**
 * Converts plain or formatted text directly into a TI-Nspire .tns binary buffer + preview model.
 */
export function convertTextToTns(
  rawText: string,
  options: ConvertOptions = {}
): Omit<ConversionResult, "detectedFormat" | "encoding" | "warnings"> & {
  warnings: string[];
} {
  const docName = (options.documentName || "notatki").replace(/\.[^.]+$/, "");
  const fontSize = options.fontSize ?? 11;
  const wrapWidth = options.wrapWidth ?? DEFAULT_WRAP_WIDTH;
  const maxCharsPerPage = options.maxCharsPerPage ?? DEFAULT_MAX_CHARS_PER_PAGE;
  const styleHeadings = options.styleHeadings ?? true;
  const mathMode = options.mathMode ?? "smart";

  const cleanText = normalizeTiUnicode(sanitizeForXml(rawText));
  const warnings: string[] = [];

  const unverified = detectUnverifiedTiChars(cleanText);
  if (unverified.length > 0) {
    warnings.push(
      `Uwaga: znaki spoza zweryfikowanego zestawu czcionki TI-Nspire (${unverified.join(" ")}) mogą wymagać sprawdzenia na kalkulatorze.`
    );
  }

  const effectiveText = cleanText.trim().length > 0 ? cleanText : "(Brak tekstu do konwersji)";
  if (cleanText.trim().length === 0) {
    warnings.push("Dokument nie zawierał żadnego tekstu — utworzono stronę zastępczą.");
  }

  const initialChunks = splitTextIntoProblems(effectiveText, maxCharsPerPage);
  const renderOpts = { fontSize, wrapWidth, styleHeadings, mathMode };
  const encoder = new TextEncoder();

  const chunks: string[] = [];
  for (const c of initialChunks) {
    chunks.push(...splitChunkIfXmlTooLarge(c, docName.slice(0, 14) || "notatki", renderOpts, encoder));
  }

  const problems: TnsXmlInput[] = [];
  const pages: PreviewPage[] = [];

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const problemTitle =
      chunks.length > 1 ? `${docName.slice(0, 14)}_${i + 1}` : docName.slice(0, 20) || "notatki";
    const built = buildProblemXml(chunk, problemTitle, renderOpts);
    const xmlByteSize = encoder.encode(built.xml).length;
    problems.push({
      name: `Problem${i + 1}.xml`,
      xml: built.xml,
    });
    pages.push({
      index: i + 1,
      title: problemTitle,
      charCount: chunk.length,
      xmlByteSize,
      lines: built.previewLines,
    });
  }

  const tnsBytes = buildTnsArchive(problems);

  return {
    tnsBytes,
    outputFileName: sanitizeOutputFileName(docName),
    extractedText: cleanText,
    pages,
    problemCount: problems.length,
    totalChars: cleanText.length,
    warnings,
  };
}

/**
 * Extracts text from any supported document buffer and converts it into a TI-Nspire .tns file.
 */
export async function convertFileToTns(
  fileName: string,
  bytes: Uint8Array,
  options: ConvertOptions = {}
): Promise<ConversionResult> {
  const extracted = await extractDocumentText(fileName, bytes);
  const baseResult = convertTextToTns(extracted.text, {
    ...options,
    documentName: options.documentName ?? fileName,
  });

  return {
    ...baseResult,
    detectedFormat: extracted.format,
    encoding: extracted.encoding,
    warnings: [...extracted.warnings, ...baseResult.warnings],
  };
}
