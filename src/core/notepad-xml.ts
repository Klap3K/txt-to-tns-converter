import { wrapLine, DEFAULT_WRAP_WIDTH } from "./chunker";
import { cpLength, normalizeTiUnicode, sanitizeForXml } from "./encoding";
import {
  ASCII_TO_SUBSCRIPT,
  ASCII_TO_SUPERSCRIPT,
  SUBSCRIPT_CHAR_MAP,
  SUPERSCRIPT_CHAR_MAP,
} from "./symbols";
import { childElements, collectText, decodeXmlEntities, parseXmlTree, type XmlNode } from "./xml-mini";

export type MathMode = "smart" | "plain";

export interface NotepadRenderOptions {
  fontSize?: 9 | 10 | 11;
  wrapWidth?: number;
  styleHeadings?: boolean;
  mathMode?: MathMode;
}

export interface PreviewRun {
  kind: "text" | "heading" | "math" | "sub" | "sup";
  text: string;
}

export interface PreviewPage {
  index: number;
  title: string;
  charCount: number;
  xmlByteSize: number;
  lines: PreviewRun[][];
}

const MBOX_ATTR =
  '<mbox><attr iomode="1" digits="0" angle="0" symbol="1" wrap="true" warn="true" comp="2" active="true"/></mbox>';

/**
 * Characters outside the verified TI-Nspire system font glyph table when rendered as plain 1word text.
 */
const UNVERIFIED_TI_FONT_CHARS: Record<string, string> = {
  "∓": "±",
  "≡": "=",
  "∝": "~",
  "∂": "d",
  "⊥": "_|_",
};

const LATEX_SYMBOLS: Array<[RegExp, string]> = [
  [/\\cdot(?![A-Za-z])/g, "·"],
  [/\\times(?![A-Za-z])/g, "×"],
  [/\\div(?![A-Za-z])/g, "÷"],
  [/\\pm(?![A-Za-z])/g, "±"],
  [/\\leq(?![A-Za-z])|\\le(?![A-Za-z])/g, "≤"],
  [/\\geq(?![A-Za-z])|\\ge(?![A-Za-z])/g, "≥"],
  [/\\neq(?![A-Za-z])|\\ne(?![A-Za-z])/g, "≠"],
  [/\\approx(?![A-Za-z])/g, "≈"],
  [/\\infty(?![A-Za-z])/g, "∞"],
  [/\\to(?![A-Za-z])|\\rightarrow(?![A-Za-z])/g, "→"],
  [/\\Rightarrow(?![A-Za-z])/g, "⇒"],
  [/\\Leftrightarrow(?![A-Za-z])/g, "⇔"],
  [/\\alpha(?![A-Za-z])/g, "α"],
  [/\\beta(?![A-Za-z])/g, "β"],
  [/\\gamma(?![A-Za-z])/g, "γ"],
  [/\\Gamma(?![A-Za-z])/g, "Γ"],
  [/\\delta(?![A-Za-z])/g, "δ"],
  [/\\Delta(?![A-Za-z])/g, "Δ"],
  [/\\varepsilon(?![A-Za-z])|\\epsilon(?![A-Za-z])/g, "ε"],
  [/\\zeta(?![A-Za-z])/g, "ζ"],
  [/\\eta(?![A-Za-z])/g, "η"],
  [/\\theta(?![A-Za-z])/g, "θ"],
  [/\\Theta(?![A-Za-z])/g, "Θ"],
  [/\\iota(?![A-Za-z])/g, "ι"],
  [/\\kappa(?![A-Za-z])/g, "κ"],
  [/\\lambda(?![A-Za-z])/g, "λ"],
  [/\\Lambda(?![A-Za-z])/g, "Λ"],
  [/\\mu(?![A-Za-z])/g, "μ"],
  [/\\nu(?![A-Za-z])/g, "ν"],
  [/\\xi(?![A-Za-z])/g, "ξ"],
  [/\\Xi(?![A-Za-z])/g, "Ξ"],
  [/\\pi(?![A-Za-z])/g, "π"],
  [/\\Pi(?![A-Za-z])/g, "Π"],
  [/\\rho(?![A-Za-z])/g, "ρ"],
  [/\\sigma(?![A-Za-z])/g, "σ"],
  [/\\Sigma(?![A-Za-z])/g, "Σ"],
  [/\\tau(?![A-Za-z])/g, "τ"],
  [/\\upsilon(?![A-Za-z])/g, "υ"],
  [/\\varphi(?![A-Za-z])|\\phi(?![A-Za-z])/g, "φ"],
  [/\\Phi(?![A-Za-z])/g, "Φ"],
  [/\\chi(?![A-Za-z])/g, "χ"],
  [/\\psi(?![A-Za-z])/g, "ψ"],
  [/\\Psi(?![A-Za-z])/g, "Ψ"],
  [/\\omega(?![A-Za-z])/g, "ω"],
  [/\\Omega(?![A-Za-z])/g, "Ω"],
  [/\\int(?![A-Za-z])/g, "∫"],
  [/\\sum(?![A-Za-z])/g, "∑"],
  [/\\prod(?![A-Za-z])/g, "∏"],
];

export function escapeXml(text: string): string {
  return sanitizeForXml(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Reports any characters in input that are not confirmed in TI-Nspire's built-in font table.
 */
export function detectUnverifiedTiChars(text: string): string[] {
  const found = new Set<string>();
  for (const ch of text) {
    if (ch in UNVERIFIED_TI_FONT_CHARS) {
      found.add(ch);
    }
  }
  return Array.from(found);
}

function mathTextStyleAttr(fontSize: number): string {
  return `tc="1" fc="268435199" fn="TI-Nspire Sans" fs="${fontSize}" fst="0" fest="0" feun="0" fesub="0" fesup="0" cc="0"`;
}

function mathLeaf(text: string, fontSize: number): string {
  return `<leaf name="0text" ${mathTextStyleAttr(fontSize)}>${escapeXml(text)}</leaf>`;
}

function mathSlot(innerXml: string): string {
  return `<node name="0el">${innerXml}</node>`;
}

function readBracedGroup(src: string, start: number): { content: string; end: number } | null {
  if (src[start] !== "{") return null;
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") {
      depth--;
      if (depth === 0) {
        return { content: src.slice(start + 1, i), end: i + 1 };
      }
    }
  }
  return null;
}

function readBracketGroup(src: string, start: number): { content: string; end: number } | null {
  if (src[start] !== "[") return null;
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    if (src[i] === "[") depth++;
    else if (src[i] === "]") {
      depth--;
      if (depth === 0) {
        return { content: src.slice(start + 1, i), end: i + 1 };
      }
    }
  }
  return null;
}

function readParenGroup(src: string, start: number): { content: string; end: number } | null {
  if (src[start] !== "(") return null;
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    if (src[i] === "(") depth++;
    else if (src[i] === ")") {
      depth--;
      if (depth === 0) {
        return { content: src.slice(start + 1, i), end: i + 1 };
      }
    }
  }
  return null;
}

function replaceLatexSymbols(input: string): string {
  let out = normalizeTiUnicode(input);
  for (const [re, sym] of LATEX_SYMBOLS) {
    out = out.replace(re, sym);
  }
  return out.replace(/\s*·\s*/g, " · ");
}

function convertExprToTiNodes(expr: string, fontSize: number): string {
  const s = replaceLatexSymbols(expr.trim());
  if (!s) return "";

  let xml = "";
  let buf = "";
  let i = 0;

  const flushBuf = () => {
    if (buf.length > 0) {
      xml += mathLeaf(buf, fontSize);
      buf = "";
    }
  };

  while (i < s.length) {
    // \frac{num}{den}
    if (s.startsWith("\\frac", i)) {
      const g1 = readBracedGroup(s, i + 5);
      const g2 = g1 ? readBracedGroup(s, g1.end) : null;
      if (g1 && g2) {
        flushBuf();
        const numXml = convertExprToTiNodes(g1.content, fontSize) || mathLeaf(" ", fontSize);
        const denXml = convertExprToTiNodes(g2.content, fontSize) || mathLeaf(" ", fontSize);
        xml += `<node name="0fraction">${mathSlot(numXml)}${mathSlot(denXml)}</node>`;
        i = g2.end;
        continue;
      }
    }

    // \sqrt[n]{x} or \sqrt{x}
    if (s.startsWith("\\sqrt", i)) {
      let cursor = i + 5;
      const idxGroup = s[cursor] === "[" ? readBracketGroup(s, cursor) : null;
      if (idxGroup) cursor = idxGroup.end;
      const bodyGroup = readBracedGroup(s, cursor);
      if (bodyGroup) {
        flushBuf();
        const bodyXml = convertExprToTiNodes(bodyGroup.content, fontSize) || mathLeaf(" ", fontSize);
        if (idxGroup) {
          const idxXml = convertExprToTiNodes(idxGroup.content, fontSize) || mathLeaf("2", fontSize);
          xml += `<node name="0nroot">${mathSlot(bodyXml)}${mathSlot(idxXml)}</node>`;
        } else {
          xml += `<node name="0sqrt">${mathSlot(bodyXml)}</node>`;
        }
        i = bodyGroup.end;
        continue;
      }
    }

    // √(...) / ∛(...) / ∜(...) -> native 0sqrt / 0nroot
    if (s[i] === "√" || s[i] === "∛" || s[i] === "∜") {
      const degree = s[i] === "∛" ? "3" : s[i] === "∜" ? "4" : null;
      const grp = readParenGroup(s, i + 1) ?? readBracedGroup(s, i + 1);
      if (grp) {
        flushBuf();
        const innerXml = convertExprToTiNodes(grp.content, fontSize) || mathLeaf(" ", fontSize);
        if (degree) {
          xml += `<node name="0nroot">${mathSlot(innerXml)}${mathSlot(mathLeaf(degree, fontSize))}</node>`;
        } else {
          xml += `<node name="0sqrt">${mathSlot(innerXml)}</node>`;
        }
        i = grp.end;
        continue;
      }
      if (degree) {
        const tokenMatch = /^([A-Za-z0-9Α-Ωα-ωΔΦμ]+)/.exec(s.slice(i + 1));
        if (tokenMatch) {
          flushBuf();
          const innerXml = convertExprToTiNodes(tokenMatch[1], fontSize);
          xml += `<node name="0nroot">${mathSlot(innerXml)}${mathSlot(mathLeaf(degree, fontSize))}</node>`;
          i += 1 + tokenMatch[1].length;
          continue;
        }
      }
    }

    // \left| ... \right|
    if (s.startsWith("\\left|", i)) {
      const endIdx = s.indexOf("\\right|", i + 6);
      if (endIdx > i + 6) {
        flushBuf();
        const inner = convertExprToTiNodes(s.slice(i + 6, endIdx), fontSize);
        xml += `<node name="0abs">${mathSlot(inner)}</node>`;
        i = endIdx + 7;
        continue;
      }
    }

    // Simple |expr| without nested pipes
    if (s[i] === "|") {
      const close = s.indexOf("|", i + 1);
      if (close > i + 1 && !s.slice(i + 1, close).includes("|")) {
        flushBuf();
        const inner = convertExprToTiNodes(s.slice(i + 1, close), fontSize);
        xml += `<node name="0abs">${mathSlot(inner)}</node>`;
        i = close + 1;
        continue;
      }
    }

    // Explicit superscript ^{...} or ^x
    if (s[i] === "^" && i + 1 < s.length) {
      let expContent = "";
      let nextPos = i + 1;
      if (s[i + 1] === "{") {
        const grp = readBracedGroup(s, i + 1);
        if (grp) {
          expContent = grp.content;
          nextPos = grp.end;
        }
      } else {
        const m = /^[A-Za-z0-9+\-]+/.exec(s.slice(i + 1));
        if (m) {
          expContent = m[0];
          nextPos = i + 1 + m[0].length;
        }
      }
      if (expContent) {
        flushBuf();
        const expXml = convertExprToTiNodes(expContent, fontSize);
        xml += `<node name="0power">${mathSlot(expXml)}</node>`;
        i = nextPos;
        continue;
      }
    }

    // Explicit subscript _{...} or _x
    if (s[i] === "_" && i + 1 < s.length) {
      let subContent = "";
      let nextPos = i + 1;
      if (s[i + 1] === "{") {
        const grp = readBracedGroup(s, i + 1);
        if (grp) {
          subContent = grp.content;
          nextPos = grp.end;
        }
      } else {
        const m = /^[A-Za-z0-9]+/.exec(s.slice(i + 1));
        if (m) {
          subContent = m[0];
          nextPos = i + 1 + m[0].length;
        }
      }
      if (subContent) {
        flushBuf();
        const subXml = convertExprToTiNodes(subContent, fontSize);
        xml += `<node name="0mathSubscript">${mathSlot(subXml)}</node>`;
        i = nextPos;
        continue;
      }
    }

    // Unicode subscripts (e.g. μ₀ -> μ + 0mathSubscript(0))
    if (SUBSCRIPT_CHAR_MAP[s[i]]) {
      let ascii = "";
      while (i < s.length && SUBSCRIPT_CHAR_MAP[s[i]]) {
        ascii += SUBSCRIPT_CHAR_MAP[s[i]];
        i++;
      }
      flushBuf();
      xml += `<node name="0mathSubscript">${mathSlot(mathLeaf(ascii, fontSize))}</node>`;
      continue;
    }

    // Unicode superscripts (e.g. N² -> N + 0power(2))
    if (SUPERSCRIPT_CHAR_MAP[s[i]]) {
      let ascii = "";
      while (i < s.length && SUPERSCRIPT_CHAR_MAP[s[i]]) {
        ascii += SUPERSCRIPT_CHAR_MAP[s[i]];
        i++;
      }
      flushBuf();
      xml += `<node name="0power">${mathSlot(mathLeaf(ascii, fontSize))}</node>`;
      continue;
    }

    if (s[i] === "*") {
      if (!buf.endsWith(" ")) buf += " ";
      buf += "· ";
      i++;
      continue;
    }

    buf += s[i];
    i++;
  }

  flushBuf();
  return xml;
}

/**
 * Checks if a segment looks like a self-contained mathematical formula safe for a TI.Notepad math box.
 */
function looksLikeMathSegment(segment: string): boolean {
  const t = segment.trim();
  if (!t || t.length > 140) return false;
  if (/\\(?:frac|sqrt|left\|)/.test(t)) return true;
  if (/[∛∜]/.test(t) && t.split(/\s+/).length <= 8) return true;
  // Require formula shape with '=' and structural math operators/scripts/abs/roots, avoiding code snake_case variables
  if (/^[|A-Za-zΑ-Ωα-ωΔΦΣΠ][A-Za-z0-9Α-Ωα-ω₀-₉⁰-⁹_^{}().,+\-*/·×÷|\s\\]{0,80}=/.test(t)) {
    const hasFractionOrLatex =
      /\\(?:frac|sqrt|cdot|times)/.test(t) ||
      (/[A-Za-z0-9)]\s*\/\s*[A-Za-z0-9(]/.test(t) && !/https?:\/\//.test(t));
    const hasMathScript =
      /[₀-₉⁰-⁹^]/.test(t) || /_[{(A-Za-z0-9]{1,4}(?:[^A-Za-z]|$)/.test(t);
    const hasAbsOrRoot = /\|[^|\s][^|]*\|/.test(t) || /[√]/.test(t);
    const hasSnakeCaseCode = /[a-z]{3,}_[a-z]{3,}/.test(t);
    if (
      (hasFractionOrLatex || hasMathScript || hasAbsOrRoot) &&
      !hasSnakeCaseCode &&
      t.split(/\s+/).length <= 12
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Converts simple `a/b` fractions inside a short math expression into `\frac{a}{b}` when unambiguously a formula.
 */
function upgradeSimpleFractionsInEquation(expr: string): string {
  if (expr.includes("\\frac")) return expr;
  const eqIdx = expr.indexOf("=");
  if (eqIdx < 0) return expr;
  const lhs = expr.slice(0, eqIdx + 1);
  let rhs = expr.slice(eqIdx + 1).trim();
  const singleParenFrac = /^\(([^()]+)\)\s*\/\s*\(([^()]+)\)$/.exec(rhs);
  if (singleParenFrac) {
    rhs = `\\frac{${singleParenFrac[1]}}{${singleParenFrac[2]}}`;
    return `${lhs} ${rhs}`;
  }
  const simpleTokenFrac =
    /^([A-Za-z0-9Α-Ωα-ωΔΦμ·*²³₀-₉_^{}()]+)\s*\/\s*([A-Za-z0-9Α-Ωα-ωΔΦμ·*²³₀-₉_^{}()]+)$/.exec(rhs);
  if (simpleTokenFrac) {
    rhs = `\\frac{${simpleTokenFrac[1]}}{${simpleTokenFrac[2]}}`;
    return `${lhs} ${rhs}`;
  }
  return expr;
}

function normalizeMathPreviewText(expr: string): string {
  return replaceLatexSymbols(expr)
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "($1)/($2)")
    .replace(/\\sqrt\[3\]\{([^{}]+)\}/g, "∛($1)")
    .replace(/\\sqrt\[4\]\{([^{}]+)\}/g, "∜($1)")
    .replace(/\\sqrt(?:\[([^\]]+)\])?\{([^{}]+)\}/g, (_, idx, body) =>
      idx ? `${idx}√(${body})` : `√(${body})`
    )
    .replace(/\\left\|/g, "|")
    .replace(/\\right\|/g, "|")
    .trim();
}

function isHeadingLine(line: string): { isHeading: boolean; clean: string } {
  const trimmed = line.trim();
  if (!trimmed) return { isHeading: false, clean: "" };

  const mdMatch = /^#{1,4}\s+(.+)$/.exec(trimmed);
  if (mdMatch) {
    return { isHeading: true, clean: mdMatch[1].trim() };
  }
  if (/^={3,}\s*.+?\s*={3,}$/.test(trimmed)) {
    return { isHeading: true, clean: trimmed.replace(/^=+\s*|\s*=+$/g, "") };
  }
  return { isHeading: false, clean: line };
}

interface TextRunSegment {
  text: string;
  script: "normal" | "sub" | "sup";
}

/**
 * Splits a plain text line into native TI.Notepad runs so every subscript/superscript
 * (Unicode glyphs like ₀..₉, ₐ..ₓ, ⁰..⁹, ⁿ, ˣ OR explicit _{...} / ^{...})
 * is exported using TI-Nspire's native fesub/fesup attributes and safe ASCII/Greek glyphs.
 */
function tokenizePlainTextWithNativeScripts(text: string): TextRunSegment[] {
  const normalized = normalizeTiUnicode(text)
    .replace(/\\sqrt\[3\]\{([^{}]*)\}/g, "root($1,3)")
    .replace(/\\sqrt\[4\]\{([^{}]*)\}/g, "root($1,4)")
    .replace(/\\sqrt\{([^{}]*)\}/g, "√($1)")
    .replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, "($1)/($2)")
    .replace(/∛/g, "root3 ")
    .replace(/∜/g, "root4 ");

  const segments: TextRunSegment[] = [];
  const push = (chunk: string, script: "normal" | "sub" | "sup") => {
    if (!chunk) return;
    const prev = segments[segments.length - 1];
    if (prev && prev.script === script) {
      prev.text += chunk;
    } else {
      segments.push({ text: chunk, script });
    }
  };

  let i = 0;
  while (i < normalized.length) {
    if ((normalized[i] === "_" || normalized[i] === "^") && normalized[i + 1] === "{") {
      const grp = readBracedGroup(normalized, i + 1);
      if (grp) {
        const inner = replaceLatexSymbols(grp.content);
        push(inner, normalized[i] === "_" ? "sub" : "sup");
        i = grp.end;
        continue;
      }
    }

    const ch = normalized[i];
    if (SUBSCRIPT_CHAR_MAP[ch]) {
      push(SUBSCRIPT_CHAR_MAP[ch], "sub");
      i++;
      continue;
    }
    if (SUPERSCRIPT_CHAR_MAP[ch]) {
      push(SUPERSCRIPT_CHAR_MAP[ch], "sup");
      i++;
      continue;
    }

    push(ch, "normal");
    i++;
  }

  return segments;
}

function makeStyledWordLeaf(
  text: string,
  script: "normal" | "sub" | "sup",
  fontSize: number
): string {
  const len = cpLength(text);
  const entryId = script === "sub" ? "1" : script === "sup" ? "2" : "0";
  const fesub = script === "sub" ? "-1" : "0";
  const fesup = script === "sup" ? "-1" : "0";
  return (
    `<leaf name="1word" fi="1" np="1" id0="${entryId}" ` +
    `tc0="1" fc0="268435199" fn0="TI-Nspire Sans" fs0="${fontSize}" ` +
    `fst0="0" fest0="0" feun0="0" fesub0="${fesub}" fesup0="${fesup}" cc0="0" ` +
    `pp0="${len}">${escapeXml(text)}</leaf>`
  );
}

function makePlainLineRuns(
  text: string,
  fontSize: number
): { runsXml: string; previewRuns: PreviewRun[] } {
  const segs = tokenizePlainTextWithNativeScripts(text);
  if (segs.length === 0) {
    return {
      runsXml: makeStyledWordLeaf(" ", "normal", fontSize),
      previewRuns: [{ kind: "text", text: "" }],
    };
  }
  const runsXml = segs.map((s) => makeStyledWordLeaf(s.text, s.script, fontSize)).join("");
  const previewRuns: PreviewRun[] = segs.map((s) => ({
    kind: s.script === "normal" ? "text" : s.script,
    text: s.text,
  }));
  return { runsXml, previewRuns };
}

function makeKeywordLeaf(text: string): string {
  return `<leaf name="1keyword" tc0="129">${escapeXml(normalizeTiUnicode(text))}</leaf>`;
}

function makeMathBoxNode(expr: string, fontSize: number): string {
  const upgraded = upgradeSimpleFractionsInEquation(expr);
  const inner = convertExprToTiNodes(upgraded, fontSize);
  if (!inner) return makeStyledWordLeaf(expr, "normal", fontSize);
  return `<node name="0el">${MBOX_ATTR}${mathSlot(inner)}</node>`;
}

function parseLineWithInlineMath(
  line: string,
  fontSize: number,
  mathMode: MathMode
): { runsXml: string; previewRuns: PreviewRun[] } {
  if (mathMode === "plain") {
    return makePlainLineRuns(line, fontSize);
  }

  // Case 1: explicit $...$ inline delimiters (e.g. from Markdown or extracted OMML)
  if (/\$[^$]+\$/.test(line)) {
    let runsXml = "";
    const previewRuns: PreviewRun[] = [];
    let last = 0;
    const re = /\$\$([^$]+)\$\$|\$([^$]+)\$/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line)) !== null) {
      if (m.index > last) {
        const before = line.slice(last, m.index);
        const beforeRes = makePlainLineRuns(before, fontSize);
        runsXml += beforeRes.runsXml;
        previewRuns.push(...beforeRes.previewRuns);
      }
      const formula = (m[1] || m[2]).trim();
      runsXml += makeMathBoxNode(formula, fontSize);
      previewRuns.push({ kind: "math", text: normalizeMathPreviewText(formula) });
      last = m.index + m[0].length;
    }
    if (last < line.length) {
      const rest = line.slice(last);
      const restRes = makePlainLineRuns(rest, fontSize);
      runsXml += restRes.runsXml;
      previewRuns.push(...restRes.previewRuns);
    }
    return { runsXml, previewRuns };
  }

  // Case 2: inline LaTeX root or fraction inside prose (e.g. "Oblicz \sqrt[3]{27} lub \frac{1}{2}")
  if (/\\(?:frac\{[^{}]+\}\{[^{}]+\}|sqrt(?:\[\d+\])?\{[^{}]+\})/.test(line) && !looksLikeMathSegment(line)) {
    const numbered = /^(\s*\d+\.\s+)(.+)$/.exec(line);
    if (numbered && looksLikeMathSegment(numbered[2])) {
      const prefixRes = makePlainLineRuns(numbered[1], fontSize);
      const formula = numbered[2].trim();
      return {
        runsXml: prefixRes.runsXml + makeMathBoxNode(formula, fontSize),
        previewRuns: [
          ...prefixRes.previewRuns,
          { kind: "math", text: normalizeMathPreviewText(formula) },
        ],
      };
    }

    // Extract individual \frac{...}{...} and \sqrt[...]{...} tokens as math boxes inline
    let runsXml = "";
    const previewRuns: PreviewRun[] = [];
    const tokenRe = /\\frac\{[^{}]+\}\{[^{}]+\}|\\sqrt(?:\[\d+\])?\{[^{}]+\}/g;
    let last = 0;
    let tm: RegExpExecArray | null;
    while ((tm = tokenRe.exec(line)) !== null) {
      if (tm.index > last) {
        const plainPart = makePlainLineRuns(line.slice(last, tm.index), fontSize);
        runsXml += plainPart.runsXml;
        previewRuns.push(...plainPart.previewRuns);
      }
      runsXml += makeMathBoxNode(tm[0], fontSize);
      previewRuns.push({ kind: "math", text: normalizeMathPreviewText(tm[0]) });
      last = tm.index + tm[0].length;
    }
    if (last < line.length) {
      const tailPart = makePlainLineRuns(line.slice(last), fontSize);
      runsXml += tailPart.runsXml;
      previewRuns.push(...tailPart.previewRuns);
    }
    if (runsXml) return { runsXml, previewRuns };
  }

  // Case 3: numbered/labeled formula line like "1. L = \frac{...}{...}", "Moduł: M = |...|", or standalone equation
  const labeledOrNumbered = /^(\s*(?:\d+\.|[A-Za-zĄĆĘŁŃÓŚŹŻąćęłńóśźż0-9 ._()-]{1,32}:)\s+)(.+)$/.exec(line);
  if (labeledOrNumbered && looksLikeMathSegment(labeledOrNumbered[2])) {
    const prefixRes = makePlainLineRuns(labeledOrNumbered[1], fontSize);
    const formula = labeledOrNumbered[2].trim();
    return {
      runsXml: prefixRes.runsXml + makeMathBoxNode(formula, fontSize),
      previewRuns: [
        ...prefixRes.previewRuns,
        { kind: "math", text: normalizeMathPreviewText(formula) },
      ],
    };
  }

  if (looksLikeMathSegment(line)) {
    const formula = line.trim();
    return {
      runsXml: makeMathBoxNode(formula, fontSize),
      previewRuns: [{ kind: "math", text: normalizeMathPreviewText(formula) }],
    };
  }

  return makePlainLineRuns(line, fontSize);
}

export interface BuiltProblemXml {
  xml: string;
  previewLines: PreviewRun[][];
}

/**
 * Renders one text chunk into a complete TI-Nspire Problem XML (TI.Notepad widget) plus preview lines.
 */
export function buildProblemXml(
  text: string,
  problemName: string,
  options: NotepadRenderOptions = {}
): BuiltProblemXml {
  const fontSize = options.fontSize ?? 11;
  const wrapWidth = options.wrapWidth ?? DEFAULT_WRAP_WIDTH;
  const styleHeadings = options.styleHeadings ?? true;
  const mathMode = options.mathMode ?? "smart";

  const cleanText = normalizeTiUnicode(sanitizeForXml(text));
  const rawLines = cleanText.split("\n");
  const parasXml: string[] = [];
  const previewLines: PreviewRun[][] = [];

  for (const rawLine of rawLines) {
    if (rawLine.trim().length === 0) {
      parasXml.push('<node name="1para"><node name="1rtline"><leaf name="1word"> </leaf></node></node>');
      previewLines.push([{ kind: "text", text: "" }]);
      continue;
    }

    const headingInfo = styleHeadings ? isHeadingLine(rawLine) : { isHeading: false, clean: rawLine };
    if (headingInfo.isHeading) {
      const wrappedHeadings = wrapLine(headingInfo.clean, wrapWidth);
      for (const hLine of wrappedHeadings) {
        parasXml.push(
          `<node name="1para"><node name="1rtline">${makeKeywordLeaf(hLine)}</node></node>`
        );
        previewLines.push([{ kind: "heading", text: hLine }]);
      }
      continue;
    }

    const isMathLine =
      mathMode === "smart" &&
      (/\$\$?[^$]+\$\$?/.test(rawLine) ||
        /\\(?:frac|sqrt)/.test(rawLine) ||
        looksLikeMathSegment(rawLine.replace(/^\s*\d+\.\s+/, "")));

    const linesToRender = isMathLine ? [rawLine] : wrapLine(rawLine, wrapWidth);
    for (const line of linesToRender) {
      const { runsXml, previewRuns } = parseLineWithInlineMath(line, fontSize, mathMode);
      parasXml.push(`<node name="1para"><node name="1rtline">${runsXml}</node></node>`);
      previewLines.push(previewRuns);
    }
  }

  // Declare normal (0), subscript fesub=-1 (1), and superscript fesup=-1 (2) format entries
  const r2d =
    '<r2dtotree version="1"><formatManager tableSize="3" capacity="10">' +
    `<formatEntry entryIndex="0" entryID="0" entryRefCnt="2" tc="1" fc="268435199" fs="${fontSize}" ` +
    'fst="0" cc="0" fest="0" feun="0" fesub="0" fesup="0" fn0="TI-Nspire Sans"/>' +
    `<formatEntry entryIndex="1" entryID="1" entryRefCnt="2" tc="1" fc="268435199" fs="${fontSize}" ` +
    'fst="0" cc="0" fest="0" feun="0" fesub="-1" fesup="0" fn0="TI-Nspire Sans"/>' +
    `<formatEntry entryIndex="2" entryID="2" entryRefCnt="2" tc="1" fc="268435199" fs="${fontSize}" ` +
    'fst="0" cc="0" fest="0" feun="0" fesub="0" fesup="-1" fn0="TI-Nspire Sans"/>' +
    "</formatManager>" +
    `<node name="1doc">${parasXml.join("")}</node></r2dtotree>`;

  const safeProblemName = escapeXml(problemName.slice(0, 24) || "notatki");
  const xml =
    '<?xml version="1.0" encoding="UTF-8" ?>' +
    `<prob xmlns="urn:TI.Problem" ver="1.0" pbname="${safeProblemName}">` +
    "<sym></sym>" +
    '<card clay="0" h1="10000" h2="10000" w1="10000" w2="10000">' +
    "<isDummyCard>0</isDummyCard><flag>0</flag>" +
    '<wdgt xmlns:np="urn:TI.Notepad" type="TI.Notepad" ver="2.0">' +
    "<np:mFlags>1024</np:mFlags>" +
    `<np:value>${cpLength(cleanText)}</np:value>` +
    `<np:fmtxt>${escapeXml(r2d)}</np:fmtxt>` +
    "</wdgt></card></prob>";

  return { xml, previewLines };
}

function asciiToScriptDisplay(text: string, kind: "sub" | "sup"): string {
  const map = kind === "sub" ? ASCII_TO_SUBSCRIPT : ASCII_TO_SUPERSCRIPT;
  let allMapped = "";
  for (const ch of text) {
    if (!map[ch]) {
      return kind === "sub" ? `_{${text}}` : `^{${text}}`;
    }
    allMapped += map[ch];
  }
  return allMapped;
}

function reconstructTiMathNode(node: XmlNode): string {
  const name = node.attrs["name"] || "";
  const els = childElements(node).filter((c) => c.localName !== "mbox" && c.localName !== "out");

  if (node.localName === "leaf") {
    return collectText(node);
  }

  switch (name) {
    case "0el":
      return els.map(reconstructTiMathNode).join("");
    case "0fraction": {
      const top = els[0] ? reconstructTiMathNode(els[0]) : "";
      const bot = els[1] ? reconstructTiMathNode(els[1]) : "";
      return `\\frac{${top}}{${bot}}`;
    }
    case "0sqrt": {
      const body = els[0] ? reconstructTiMathNode(els[0]) : "";
      return `\\sqrt{${body}}`;
    }
    case "0nroot": {
      const body = els[0] ? reconstructTiMathNode(els[0]) : "";
      const deg = els[1] ? reconstructTiMathNode(els[1]) : "2";
      return `\\sqrt[${deg}]{${body}}`;
    }
    case "0abs": {
      const body = els[0] ? reconstructTiMathNode(els[0]) : "";
      return `|${body}|`;
    }
    case "0power": {
      const exp = els[0] ? reconstructTiMathNode(els[0]) : "";
      return asciiToScriptDisplay(exp, "sup");
    }
    case "0mathSubscript": {
      const sub = els[0] ? reconstructTiMathNode(els[0]) : "";
      return asciiToScriptDisplay(sub, "sub");
    }
    default:
      return els.map(reconstructTiMathNode).join("");
  }
}

/**
 * Extracts readable text lines from a TI-Nspire Problem XML (preserving math boxes, headings, and sub/superscripts).
 */
export function extractTextFromProblemXml(problemXml: string): string {
  const fmtxtMatch = /<np:fmtxt>([\s\S]*?)<\/np:fmtxt>/.exec(problemXml);
  if (!fmtxtMatch) {
    return decodeXmlEntities(
      problemXml
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim()
    );
  }

  const r2dXml = decodeXmlEntities(fmtxtMatch[1]);
  const tree = parseXmlTree(r2dXml);

  const formatEntries = new Map<string, { fesub: boolean; fesup: boolean }>();
  const collectFormats = (node: XmlNode) => {
    if (node.localName === "formatEntry") {
      const id = node.attrs["entryID"] ?? node.attrs["entryIndex"];
      if (id !== undefined) {
        formatEntries.set(id, {
          fesub: Number(node.attrs["fesub"] || 0) !== 0,
          fesup: Number(node.attrs["fesup"] || 0) !== 0,
        });
      }
    }
    for (const c of childElements(node)) collectFormats(c);
  };
  collectFormats(tree);

  const paras: XmlNode[] = [];
  const findParas = (node: XmlNode) => {
    if (node.localName === "node" && node.attrs["name"] === "1para") {
      paras.push(node);
      return;
    }
    for (const c of childElements(node)) findParas(c);
  };
  findParas(tree);

  if (paras.length === 0) {
    return r2dXml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  }

  return paras
    .map((para) => {
      const parts: string[] = [];
      let isHeadingPara = false;

      for (const rtline of childElements(para)) {
        for (const item of childElements(rtline)) {
          const itemName = item.attrs["name"] || "";
          if (item.localName === "leaf" && itemName === "1keyword") {
            isHeadingPara = true;
            parts.push(collectText(item));
          } else if (item.localName === "leaf" && itemName === "1word") {
            const raw = collectText(item);
            const id0 = item.attrs["id0"];
            const fmt = id0 !== undefined ? formatEntries.get(id0) : undefined;
            const isSub =
              item.attrs["fesub0"] === "-1" || (item.attrs["fesub0"] === undefined && fmt?.fesub);
            const isSup =
              item.attrs["fesup0"] === "-1" || (item.attrs["fesup0"] === undefined && fmt?.fesup);
            if (isSub && raw) {
              parts.push(asciiToScriptDisplay(raw, "sub"));
            } else if (isSup && raw) {
              parts.push(asciiToScriptDisplay(raw, "sup"));
            } else {
              parts.push(raw);
            }
          } else if (item.localName === "node" && itemName === "0el") {
            parts.push(reconstructTiMathNode(item));
          } else {
            parts.push(collectText(item));
          }
        }
      }

      const line = parts.join("").trimEnd();
      return isHeadingPara && line && !line.startsWith("#") ? `# ${line}` : line;
    })
    .join("\n");
}
