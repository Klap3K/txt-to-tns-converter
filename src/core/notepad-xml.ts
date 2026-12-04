import { wrapLine, DEFAULT_WRAP_WIDTH } from "./chunker";
import { sanitizeForXml } from "./encoding";

export type MathMode = "smart" | "plain";

export interface NotepadRenderOptions {
  fontSize?: 9 | 10 | 11;
  wrapWidth?: number;
  styleHeadings?: boolean;
  mathMode?: MathMode;
}

export interface PreviewRun {
  kind: "text" | "heading" | "math";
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

const SUBSCRIPT_UNICODE_TO_ASCII: Record<string, string> = {
  "₀": "0", "₁": "1", "₂": "2", "₃": "3", "₄": "4",
  "₅": "5", "₆": "6", "₇": "7", "₈": "8", "₉": "9",
  "₊": "+", "₋": "-", "₌": "=", "₍": "(", "₎": ")",
  "ₐ": "a", "ₑ": "e", "ₕ": "h", "ᵢ": "i", "ⱼ": "j",
  "ₖ": "k", "ₗ": "l", "ₘ": "m", "ₙ": "n", "ₒ": "o",
  "ₚ": "p", "ᵣ": "r", "ₛ": "s", "ₜ": "t", "ᵤ": "u",
  "ᵥ": "v", "ₓ": "x",
};

const SUPERSCRIPT_UNICODE_TO_ASCII: Record<string, string> = {
  "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4",
  "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9",
  "⁺": "+", "⁻": "-", "⁼": "=", "⁽": "(", "⁾": ")",
  "ⁿ": "n", "ⁱ": "i",
};

const LATEX_SYMBOLS: Array<[RegExp, string]> = [
  [/\\cdot\b/g, " · "],
  [/\\times\b/g, "×"],
  [/\\div\b/g, "÷"],
  [/\\pm\b/g, "±"],
  [/\\leq\b|\\le\b/g, "≤"],
  [/\\geq\b|\\ge\b/g, "≥"],
  [/\\neq\b|\\ne\b/g, "≠"],
  [/\\approx\b/g, "≈"],
  [/\\infty\b/g, "∞"],
  [/\\to\b|\\rightarrow\b/g, "→"],
  [/\\alpha\b/g, "α"],
  [/\\beta\b/g, "β"],
  [/\\gamma\b/g, "γ"],
  [/\\delta\b/g, "δ"],
  [/\\Delta\b/g, "Δ"],
  [/\\varepsilon\b|\\epsilon\b/g, "ε"],
  [/\\theta\b/g, "θ"],
  [/\\lambda\b/g, "λ"],
  [/\\mu\b/g, "μ"],
  [/\\pi\b/g, "π"],
  [/\\rho\b/g, "ρ"],
  [/\\sigma\b/g, "σ"],
  [/\\Sigma\b/g, "Σ"],
  [/\\phi\b|\\varphi\b/g, "φ"],
  [/\\Phi\b/g, "Φ"],
  [/\\omega\b/g, "ω"],
  [/\\Omega\b/g, "Ω"],
];

export function escapeXml(text: string): string {
  return sanitizeForXml(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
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

function replaceLatexSymbols(input: string): string {
  let out = input;
  for (const [re, sym] of LATEX_SYMBOLS) {
    out = out.replace(re, sym);
  }
  return out;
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
    if (SUBSCRIPT_UNICODE_TO_ASCII[s[i]]) {
      let ascii = "";
      while (i < s.length && SUBSCRIPT_UNICODE_TO_ASCII[s[i]]) {
        ascii += SUBSCRIPT_UNICODE_TO_ASCII[s[i]];
        i++;
      }
      flushBuf();
      xml += `<node name="0mathSubscript">${mathSlot(mathLeaf(ascii, fontSize))}</node>`;
      continue;
    }

    // Unicode superscripts (e.g. N² -> N + 0power(2))
    if (SUPERSCRIPT_UNICODE_TO_ASCII[s[i]]) {
      let ascii = "";
      while (i < s.length && SUPERSCRIPT_UNICODE_TO_ASCII[s[i]]) {
        ascii += SUPERSCRIPT_UNICODE_TO_ASCII[s[i]];
        i++;
      }
      flushBuf();
      xml += `<node name="0power">${mathSlot(mathLeaf(ascii, fontSize))}</node>`;
      continue;
    }

    if (s[i] === "*") {
      buf += " · ";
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
  // Formula with '=' and structural math operators/scripts (no long Polish prose)
  if (/^[A-Za-zΑ-Ωα-ωΔΦΣΠ][A-Za-z0-9Α-Ωα-ω₀-₉⁰-⁹ᵣ_^{}().,+\-*/·×÷|\s\\]{1,80}=/.test(t)) {
    const hasMathNotation =
      /[₀-₉⁰-⁹ᵣ^_]/.test(t) ||
      /\\(?:frac|sqrt|cdot|times)/.test(t) ||
      (/[A-Za-z0-9)]\s*\/\s*[A-Za-z0-9(]/.test(t) && !/https?:\/\//.test(t));
    if (hasMathNotation && t.split(/\s+/).length <= 12) {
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
  // Match top-level (a)/(b) or token/token if whole RHS is a single fraction
  const singleParenFrac = /^\(([^()]+)\)\s*\/\s*\(([^()]+)\)$/.exec(rhs);
  if (singleParenFrac) {
    rhs = `\\frac{${singleParenFrac[1]}}{${singleParenFrac[2]}}`;
    return `${lhs} ${rhs}`;
  }
  const simpleTokenFrac = /^([A-Za-z0-9Α-Ωα-ωΔΦμ·*²³₀-₉_^{}()]+)\s*\/\s*([A-Za-z0-9Α-Ωα-ωΔΦμ·*²³₀-₉_^{}()]+)$/.exec(rhs);
  if (simpleTokenFrac) {
    rhs = `\\frac{${simpleTokenFrac[1]}}{${simpleTokenFrac[2]}}`;
    return `${lhs} ${rhs}`;
  }
  return expr;
}

function normalizeMathPreviewText(expr: string): string {
  return replaceLatexSymbols(expr)
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "($1)/($2)")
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

function makeWordLeaf(text: string): string {
  return `<leaf name="1word" np="1" id0="0" pp0="${text.length}">${escapeXml(text)}</leaf>`;
}

function makeKeywordLeaf(text: string): string {
  return `<leaf name="1keyword" tc0="129">${escapeXml(text)}</leaf>`;
}

function makeMathBoxNode(expr: string, fontSize: number): string {
  const upgraded = upgradeSimpleFractionsInEquation(expr);
  const inner = convertExprToTiNodes(upgraded, fontSize);
  if (!inner) return makeWordLeaf(expr);
  return `<node name="0el">${MBOX_ATTR}${mathSlot(inner)}</node>`;
}

function parseLineWithInlineMath(
  line: string,
  fontSize: number,
  mathMode: MathMode
): { runsXml: string; previewRuns: PreviewRun[] } {
  if (mathMode === "plain") {
    return {
      runsXml: makeWordLeaf(line),
      previewRuns: [{ kind: "text", text: line }],
    };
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
        runsXml += makeWordLeaf(before);
        previewRuns.push({ kind: "text", text: before });
      }
      const formula = (m[1] || m[2]).trim();
      runsXml += makeMathBoxNode(formula, fontSize);
      previewRuns.push({ kind: "math", text: normalizeMathPreviewText(formula) });
      last = m.index + m[0].length;
    }
    if (last < line.length) {
      const rest = line.slice(last);
      runsXml += makeWordLeaf(rest);
      previewRuns.push({ kind: "text", text: rest });
    }
    return { runsXml, previewRuns };
  }

  // Case 2: numbered formula line like "1. L = \frac{...}{...}" or standalone equation
  const numbered = /^(\s*\d+\.\s+)(.+)$/.exec(line);
  if (numbered && looksLikeMathSegment(numbered[2])) {
    const prefix = numbered[1];
    const formula = numbered[2].trim();
    return {
      runsXml: makeWordLeaf(prefix) + makeMathBoxNode(formula, fontSize),
      previewRuns: [
        { kind: "text", text: prefix },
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

  return {
    runsXml: makeWordLeaf(line),
    previewRuns: [{ kind: "text", text: line }],
  };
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

  const cleanText = sanitizeForXml(text);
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

    // Do not hard-wrap explicit math-box lines so formulas aren't torn in half
    const isMathLine =
      mathMode === "smart" &&
      (/\$\$?[^$]+\$\$?/.test(rawLine) ||
        looksLikeMathSegment(rawLine.replace(/^\s*\d+\.\s+/, "")));

    const linesToRender = isMathLine ? [rawLine] : wrapLine(rawLine, wrapWidth);
    for (const line of linesToRender) {
      const { runsXml, previewRuns } = parseLineWithInlineMath(line, fontSize, mathMode);
      parasXml.push(`<node name="1para"><node name="1rtline">${runsXml}</node></node>`);
      previewLines.push(previewRuns);
    }
  }

  const r2d =
    '<r2dtotree version="1"><formatManager tableSize="1" capacity="10">' +
    `<formatEntry entryIndex="0" entryID="0" entryRefCnt="2" tc="1" fc="268435199" fs="${fontSize}" ` +
    'fst="0" cc="0" fest="0" feun="0" fesub="0" fesup="0" fn0="TI-Nspire Sans"/>' +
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
    `<np:value>${cleanText.length}</np:value>` +
    `<np:fmtxt>${escapeXml(r2d)}</np:fmtxt>` +
    "</wdgt></card></prob>";

  return { xml, previewLines };
}

/**
 * Extracts readable text lines from a TI-Nspire Problem XML (for inspecting existing .tns files).
 */
export function extractTextFromProblemXml(problemXml: string): string {
  const fmtxtMatch = /<np:fmtxt>([\s\S]*?)<\/np:fmtxt>/.exec(problemXml);
  if (!fmtxtMatch) {
    // Fallback for non-Notepad widgets (Python, ScriptApp, Calculator)
    const stripped = problemXml
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return stripped;
  }
  const unescaped = fmtxtMatch[1]
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");

  const paraMatches = unescaped.match(/<node name="1para">[\s\S]*?<\/node>(?=<node name="1para">|<\/node><\/r2dtotree>|$)/g);
  if (!paraMatches) {
    return unescaped.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  }

  return paraMatches
    .map((para) => {
      const textParts: string[] = [];
      const leafRe = /<leaf [^>]*>([\s\S]*?)<\/leaf>/g;
      let m: RegExpExecArray | null;
      while ((m = leafRe.exec(para)) !== null) {
        textParts.push(
          m[1]
            .replace(/&lt;/g, "<")
            .replace(/&gt;/g, ">")
            .replace(/&quot;/g, '"')
            .replace(/&apos;/g, "'")
            .replace(/&amp;/g, "&")
        );
      }
      return textParts.join("").trimEnd();
    })
    .join("\n");
}
