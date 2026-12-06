import {
  ASCII_TO_SUBSCRIPT,
  ASCII_TO_SUPERSCRIPT,
  SUBSCRIPT_CHAR_MAP,
  SUPERSCRIPT_CHAR_MAP,
} from "./symbols";

export type MathNode =
  | { kind: "text"; text: string }
  | { kind: "frac"; num: MathNode[]; den: MathNode[] }
  | { kind: "root"; deg?: MathNode[]; body: MathNode[] }
  | { kind: "abs"; body: MathNode[] }
  | { kind: "script"; script: "sub" | "sup"; body: MathNode[]; preferUnicode?: boolean };

export interface ParseMathOptions {
  parseUnicodeScripts?: boolean;
  parsePipeAbs?: boolean;
}

export function readBracedGroup(src: string, start: number): { content: string; end: number } | null {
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

export function readBracketGroup(src: string, start: number): { content: string; end: number } | null {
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

export function readParenGroup(src: string, start: number): { content: string; end: number } | null {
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

function pushText(out: MathNode[], chunk: string): void {
  if (!chunk) return;
  const last = out[out.length - 1];
  if (last && last.kind === "text") {
    last.text += chunk;
  } else {
    out.push({ kind: "text", text: chunk });
  }
}

export function ensureSlotNodes(nodes: MathNode[]): MathNode[] {
  return nodes.length > 0 ? nodes : [{ kind: "text", text: "" }];
}

/**
 * Parses a single line or math expression into a structured AST of text and 2D math widgets.
 */
export function parseMathExpression(src: string, options: ParseMathOptions = {}): MathNode[] {
  const out: MathNode[] = [];
  let i = 0;

  while (i < src.length) {
    // \frac{num}{den}
    if (src.startsWith("\\frac", i)) {
      const g1 = readBracedGroup(src, i + 5);
      const g2 = g1 ? readBracedGroup(src, g1.end) : null;
      if (g1 && g2) {
        out.push({
          kind: "frac",
          num: ensureSlotNodes(parseMathExpression(g1.content, options)),
          den: ensureSlotNodes(parseMathExpression(g2.content, options)),
        });
        i = g2.end;
        continue;
      }
    }

    // \sqrt[deg]{body} or \sqrt{body}
    if (src.startsWith("\\sqrt", i)) {
      let cursor = i + 5;
      const degGrp = src[cursor] === "[" ? readBracketGroup(src, cursor) : null;
      if (degGrp) cursor = degGrp.end;
      const bodyGrp = readBracedGroup(src, cursor);
      if (bodyGrp) {
        out.push({
          kind: "root",
          deg: degGrp ? ensureSlotNodes(parseMathExpression(degGrp.content, options)) : undefined,
          body: ensureSlotNodes(parseMathExpression(bodyGrp.content, options)),
        });
        i = bodyGrp.end;
        continue;
      }
    }

    // √(...), ∛(...), ∜(...)
    if (src[i] === "√" || src[i] === "∛" || src[i] === "∜") {
      const degree = src[i] === "∛" ? "3" : src[i] === "∜" ? "4" : undefined;
      const grp = readParenGroup(src, i + 1) ?? readBracedGroup(src, i + 1);
      if (grp) {
        out.push({
          kind: "root",
          deg: degree ? [{ kind: "text", text: degree }] : undefined,
          body: ensureSlotNodes(parseMathExpression(grp.content, options)),
        });
        i = grp.end;
        continue;
      }
    }

    // \left|...\right|
    if (src.startsWith("\\left|", i)) {
      const close = src.indexOf("\\right|", i + 6);
      if (close > i + 6) {
        out.push({
          kind: "abs",
          body: ensureSlotNodes(parseMathExpression(src.slice(i + 6, close), options)),
        });
        i = close + 7;
        continue;
      }
    }

    // |...| when enabled (single-level balanced pair on the same line, not empty)
    if (options.parsePipeAbs && src[i] === "|") {
      const close = src.indexOf("|", i + 1);
      if (close > i + 1 && !src.slice(i + 1, close).includes("|")) {
        out.push({
          kind: "abs",
          body: ensureSlotNodes(parseMathExpression(src.slice(i + 1, close), options)),
        });
        i = close + 1;
        continue;
      }
    }

    // Explicit superscript ^{...}
    if (src[i] === "^" && src[i + 1] === "{") {
      const grp = readBracedGroup(src, i + 1);
      if (grp) {
        out.push({
          kind: "script",
          script: "sup",
          body: ensureSlotNodes(parseMathExpression(grp.content, options)),
          preferUnicode: false,
        });
        i = grp.end;
        continue;
      }
    }

    // Explicit subscript _{...}
    if (src[i] === "_" && src[i + 1] === "{") {
      const grp = readBracedGroup(src, i + 1);
      if (grp) {
        out.push({
          kind: "script",
          script: "sub",
          body: ensureSlotNodes(parseMathExpression(grp.content, options)),
          preferUnicode: false,
        });
        i = grp.end;
        continue;
      }
    }

    if (options.parseUnicodeScripts) {
      if (SUPERSCRIPT_CHAR_MAP[src[i]]) {
        let asc = "";
        while (i < src.length && SUPERSCRIPT_CHAR_MAP[src[i]]) {
          asc += SUPERSCRIPT_CHAR_MAP[src[i]];
          i++;
        }
        out.push({
          kind: "script",
          script: "sup",
          body: [{ kind: "text", text: asc }],
          preferUnicode: true,
        });
        continue;
      }

      if (SUBSCRIPT_CHAR_MAP[src[i]]) {
        let asc = "";
        while (i < src.length && SUBSCRIPT_CHAR_MAP[src[i]]) {
          asc += SUBSCRIPT_CHAR_MAP[src[i]];
          i++;
        }
        out.push({
          kind: "script",
          script: "sub",
          body: [{ kind: "text", text: asc }],
          preferUnicode: true,
        });
        continue;
      }
    }

    pushText(out, src[i]);
    i++;
  }

  return out;
}

function toUnicodeScript(text: string, map: Record<string, string>): string | null {
  if (!text) return null;
  let out = "";
  for (const ch of text) {
    if (!map[ch]) return null;
    out += map[ch];
  }
  return out;
}

/**
 * Serializes a MathNode tree back to canonical markup compatible with TI-Nspire conversion.
 */
export function serializeMathExpression(nodes: MathNode[]): string {
  let out = "";
  for (const node of nodes) {
    switch (node.kind) {
      case "text":
        out += node.text;
        break;
      case "frac":
        out += `\\frac{${serializeMathExpression(node.num)}}{${serializeMathExpression(node.den)}}`;
        break;
      case "root": {
        const body = serializeMathExpression(node.body);
        const deg = node.deg ? serializeMathExpression(node.deg).trim() : "";
        out += deg ? `\\sqrt[${deg}]{${body}}` : `\\sqrt{${body}}`;
        break;
      }
      case "abs":
        out += `|${serializeMathExpression(node.body)}|`;
        break;
      case "script": {
        const raw = serializeMathExpression(node.body);
        // Empty script boxes are transient editor affordances, not document content.
        if (!raw.trim()) break;
        const onlyPlainText = node.body.every((n) => n.kind === "text");
        if (onlyPlainText && node.preferUnicode) {
          const uni = toUnicodeScript(
            raw,
            node.script === "sup" ? ASCII_TO_SUPERSCRIPT : ASCII_TO_SUBSCRIPT
          );
          if (uni !== null) {
            out += uni;
            break;
          }
        }
        out += node.script === "sup" ? `^{${raw}}` : `_{${raw}}`;
        break;
      }
    }
  }
  return out;
}

/**
 * Finds balanced top-level LaTeX math spans (\frac{...}{...}, \sqrt[...]{...}, \sqrt{...}) in a line.
 */
export function findBalancedLatexTokens(line: string): Array<{ start: number; end: number; raw: string }> {
  const hits: Array<{ start: number; end: number; raw: string }> = [];
  let i = 0;
  while (i < line.length) {
    if (line.startsWith("\\frac", i)) {
      const g1 = readBracedGroup(line, i + 5);
      const g2 = g1 ? readBracedGroup(line, g1.end) : null;
      if (g1 && g2) {
        hits.push({ start: i, end: g2.end, raw: line.slice(i, g2.end) });
        i = g2.end;
        continue;
      }
    }
    if (line.startsWith("\\sqrt", i)) {
      let cursor = i + 5;
      const degGrp = line[cursor] === "[" ? readBracketGroup(line, cursor) : null;
      if (degGrp) cursor = degGrp.end;
      const bodyGrp = readBracedGroup(line, cursor);
      if (bodyGrp) {
        hits.push({ start: i, end: bodyGrp.end, raw: line.slice(i, bodyGrp.end) });
        i = bodyGrp.end;
        continue;
      }
    }
    i++;
  }
  return hits;
}
