export const DEFAULT_MAX_CHARS_PER_PAGE = 11000;
export const DEFAULT_WRAP_WIDTH = 48;

/**
 * Wraps a single line into chunks of at most `width` characters while respecting word boundaries.
 * Returns `[line]` untouched if `width <= 0`.
 */
export function wrapLine(line: string, width = DEFAULT_WRAP_WIDTH): string[] {
  if (width <= 0 || line.length <= width) {
    return [line];
  }
  const trimmedEnd = line.replace(/\s+$/, "");
  if (trimmedEnd.length === 0) {
    return [""];
  }

  // Preserve leading indentation
  const indentMatch = /^(\s+)/.exec(trimmedEnd);
  const indent = indentMatch && indentMatch[1].length < Math.floor(width / 2) ? indentMatch[1] : "";
  const content = trimmedEnd.slice(indent.length);
  const tokens = content.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [""];

  const lines: string[] = [];
  let current = indent;

  for (const word of tokens) {
    if (word.length > width - indent.length) {
      if (current.trim().length > 0) {
        lines.push(current);
        current = indent;
      }
      for (let i = 0; i < word.length; i += Math.max(1, width - indent.length)) {
        const piece = indent + word.slice(i, i + Math.max(1, width - indent.length));
        if (i + Math.max(1, width - indent.length) < word.length) {
          lines.push(piece);
        } else {
          current = piece;
        }
      }
      continue;
    }

    const sep = current.length > indent.length ? " " : "";
    if (current.length + sep.length + word.length <= width) {
      current += sep + word;
    } else {
      lines.push(current);
      current = indent + word;
    }
  }

  if (current.length > 0) {
    lines.push(current);
  }
  return lines.length > 0 ? lines : [line];
}

/**
 * Splits normalized document text into chunks that fit safely inside a single TI-Nspire Problem.
 * Respects paragraph and line boundaries whenever possible.
 */
export function splitTextIntoProblems(
  text: string,
  maxChars = DEFAULT_MAX_CHARS_PER_PAGE
): string[] {
  const limit = Math.max(2000, Math.min(11500, maxChars));
  const clean = text.trimEnd();
  if (clean.length === 0) {
    return ["(Pusty dokument)"];
  }
  if (clean.length <= limit) {
    return [clean];
  }

  const paragraphs = clean.split(/\n{2,}/);
  const chunks: string[] = [];
  let current = "";

  const pushCurrent = () => {
    if (current.length > 0) {
      chunks.push(current);
      current = "";
    }
  };

  for (const para of paragraphs) {
    const needed = (current.length > 0 ? 2 : 0) + para.length;
    if (current.length + needed <= limit) {
      current += (current.length > 0 ? "\n\n" : "") + para;
      continue;
    }

    pushCurrent();
    if (para.length <= limit) {
      current = para;
      continue;
    }

    // Large paragraph: split by single lines first
    const lines = para.split("\n");
    let lineAcc = "";
    for (const line of lines) {
      const lineNeeded = (lineAcc.length > 0 ? 1 : 0) + line.length;
      if (lineAcc.length + lineNeeded <= limit) {
        lineAcc += (lineAcc.length > 0 ? "\n" : "") + line;
        continue;
      }
      if (lineAcc.length > 0) {
        chunks.push(lineAcc);
        lineAcc = "";
      }
      if (line.length <= limit) {
        lineAcc = line;
      } else {
        // Hard wrap giant single line by words/chars
        const wrapped = wrapLine(line, Math.min(limit, 800));
        for (const w of wrapped) {
          if (lineAcc.length + (lineAcc ? 1 : 0) + w.length <= limit) {
            lineAcc += (lineAcc ? "\n" : "") + w;
          } else {
            if (lineAcc) chunks.push(lineAcc);
            if (w.length <= limit) {
              lineAcc = w;
            } else {
              for (let off = 0; off < w.length; off += limit) {
                chunks.push(w.slice(off, off + limit));
              }
              lineAcc = "";
            }
          }
        }
      }
    }
    if (lineAcc.length > 0) {
      current = lineAcc;
    }
  }

  pushCurrent();
  return chunks.length > 0 ? chunks : ["(Pusty dokument)"];
}
