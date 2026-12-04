const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder("utf-8", { fatal: false });

const XML_DECL_RE = /^<\?xml\s+version=["']([^"']+)["']\s+encoding=["']UTF-8["']\s*\?>/;
const TAG_NAME_TERMINATORS = new Set([0x0e, 0x0f, 0x20, 0x2f, 0x3e]);
const ETA_TABLE = " etaionsrhAlcduFmfpgybwvkxqjz,.'";
const DIGIT_TABLE = "0123456789AN,.EFx; (){}[]^+-/*PB";

const CDATA_OPEN = textEncoder.encode("<![CDATA[");
const CDATA_CLOSE = textEncoder.encode("]]>");

function encodeUnicodeCodePoint(cp: number, out: number[]): void {
  if (cp < 0x80) {
    out.push(cp);
  } else if (cp < 0x800) {
    out.push((cp >> 8) & 0xff, cp & 0xff);
  } else if (cp < 0x10000) {
    out.push(0x80, (cp >> 8) & 0xff, cp & 0xff);
  } else {
    out.push(0x08, (cp >> 16) & 0xff, (cp >> 8) & 0xff, cp & 0xff);
  }
}

function encodeTixcTextSegment(bytes: Uint8Array): Uint8Array {
  const str = textDecoder.decode(bytes);
  const out: number[] = [];
  for (const ch of str) {
    const cp = ch.codePointAt(0)!;
    if (cp === 0x09 || cp === 0x0a || cp === 0x0d || (cp >= 0x20 && cp <= 0x7e)) {
      out.push(cp);
    } else if (cp < 0x20) {
      // Strip invalid XML 1.0 control characters if any slipped through
      continue;
    } else {
      encodeUnicodeCodePoint(cp, out);
    }
  }
  return Uint8Array.from(out);
}

function isSpace(b: number): boolean {
  return b === 0x20 || b === 0x09 || b === 0x0a || b === 0x0d;
}

function isNameTerminator(b: number): boolean {
  return isSpace(b) || b === 0x2f || b === 0x3d || b === 0x3e; // / = >
}

function findBytes(haystack: Uint8Array, needle: Uint8Array, from: number): number {
  outer: for (let i = from; i <= haystack.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) continue outer;
    }
    return i;
  }
  return -1;
}

function findByte(haystack: Uint8Array, byte: number, from: number): number {
  for (let i = from; i < haystack.length; i++) {
    if (haystack[i] === byte) return i;
  }
  return -1;
}

function concatArrays(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

/**
 * Encodes UTF-8 XML bytes into a TI-Nspire TIXC0100 token stream.
 * Compatible with TI-Nspire OS 3.x–6.x, Luna, and tixc_decode.py.
 */
export function encodeTixc(xml: Uint8Array | string): Uint8Array {
  const xmlBytes = typeof xml === "string" ? textEncoder.encode(xml) : xml;
  // Strip UTF-8 BOM if present
  const startOffset =
    xmlBytes.length >= 3 &&
    xmlBytes[0] === 0xef &&
    xmlBytes[1] === 0xbb &&
    xmlBytes[2] === 0xbf
      ? 3
      : 0;
  const cleanBytes = startOffset > 0 ? xmlBytes.subarray(startOffset) : xmlBytes;

  const headPreview = textDecoder.decode(cleanBytes.subarray(0, Math.min(128, cleanBytes.length)));
  const declMatch = XML_DECL_RE.exec(headPreview);
  if (!declMatch) {
    throw new Error('XML must start with <?xml version="..." encoding="UTF-8" ?>');
  }
  const declByteLen = textEncoder.encode(declMatch[0]).length;
  const version = declMatch[1];
  const body = cleanBytes.subarray(declByteLen);

  const chunks: Uint8Array[] = [textEncoder.encode(`TIXC0100-${version}?>`)];
  const tagDict: string[] = [];
  const tagIndex = new Map<string, number>();

  let i = 0;
  while (i < body.length) {
    if (
      i + CDATA_OPEN.length <= body.length &&
      body.subarray(i, i + CDATA_OPEN.length).every((v, idx) => v === CDATA_OPEN[idx])
    ) {
      const end = findBytes(body, CDATA_CLOSE, i + CDATA_OPEN.length);
      if (end < 0) {
        throw new Error("Unterminated CDATA section in XML");
      }
      chunks.push(body.subarray(i, end + CDATA_CLOSE.length));
      i = end + CDATA_CLOSE.length;
      continue;
    }

    if (body[i] !== 0x3c) {
      // Text content up to next '<'
      const nextTag = findByte(body, 0x3c, i);
      const end = nextTag < 0 ? body.length : nextTag;
      chunks.push(encodeTixcTextSegment(body.subarray(i, end)));
      i = end;
      continue;
    }

    // Closing tag </name>
    if (i + 1 < body.length && body[i + 1] === 0x2f) {
      const end = findByte(body, 0x3e, i + 2);
      if (end < 0) {
        throw new Error("Unterminated closing XML tag");
      }
      const name = textDecoder.decode(body.subarray(i + 2, end)).trim();
      const idx = tagIndex.get(name);
      if (idx !== undefined) {
        chunks.push(Uint8Array.of(0x0e, idx));
      } else {
        chunks.push(body.subarray(i, end + 1));
      }
      i = end + 1;
      continue;
    }

    if (i + 1 < body.length && (body[i + 1] === 0x3f || body[i + 1] === 0x21)) {
      throw new Error("Unsupported XML processing instruction or comment in TIXC");
    }

    // Opening tag <name ...>
    let pos = i + 1;
    let nameEnd = pos;
    while (nameEnd < body.length && !isNameTerminator(body[nameEnd])) {
      nameEnd++;
    }
    if (nameEnd === pos) {
      throw new Error(`Empty tag name at byte ${i}`);
    }
    const nameBytes = body.subarray(pos, nameEnd);
    const name = textDecoder.decode(nameBytes);

    // Peek ahead to determine if this tag has attributes and what follows '>'
    let scanPos = nameEnd;
    let hasAttrs = false;
    let selfClosing = false;
    let tagCloseEnd = -1;
    while (scanPos < body.length) {
      while (scanPos < body.length && isSpace(body[scanPos])) scanPos++;
      if (scanPos + 1 < body.length && body[scanPos] === 0x2f && body[scanPos + 1] === 0x3e) {
        selfClosing = true;
        tagCloseEnd = scanPos + 2;
        break;
      }
      if (body[scanPos] === 0x3e) {
        tagCloseEnd = scanPos + 1;
        break;
      }
      hasAttrs = true;
      while (scanPos < body.length && !isNameTerminator(body[scanPos])) scanPos++;
      while (scanPos < body.length && isSpace(body[scanPos])) scanPos++;
      if (body[scanPos] !== 0x3d) {
        throw new Error(`Expected '=' after attribute in <${name}>`);
      }
      scanPos++;
      while (scanPos < body.length && isSpace(body[scanPos])) scanPos++;
      if (body[scanPos] !== 0x22 && body[scanPos] !== 0x27) {
        throw new Error(`Expected quote for attribute value in <${name}>`);
      }
      const quoteByte = body[scanPos];
      const valEnd = findByte(body, quoteByte, scanPos + 1);
      if (valEnd < 0) {
        throw new Error(`Unterminated attribute value in <${name}>`);
      }
      scanPos = valEnd + 1;
    }
    if (tagCloseEnd < 0) {
      throw new Error(`Unterminated start tag <${name}>`);
    }

    // Only emit 0x0C tag ref if there are attributes OR the byte immediately following '>'
    // won't be misread by TIXC state 14 (' ', '/', 0x0f).
    const nextContentByte = tagCloseEnd < body.length ? body[tagCloseEnd] : 0;
    const canUseRef =
      tagIndex.has(name) &&
      (hasAttrs ||
        selfClosing ||
        (nextContentByte !== 0x20 && nextContentByte !== 0x2f && nextContentByte !== 0x0f));

    let usedTagRef = false;
    if (canUseRef) {
      chunks.push(Uint8Array.of(0x0c, tagIndex.get(name)!));
      usedTagRef = true;
    } else {
      if (tagDict.length < 256) {
        const idx = tagDict.length;
        tagDict.push(name);
        if (!tagIndex.has(name)) {
          tagIndex.set(name, idx);
        }
      }
      chunks.push(Uint8Array.of(0x3c), nameBytes);
    }

    pos = nameEnd;
    while (pos < body.length) {
      while (pos < body.length && isSpace(body[pos])) pos++;
      if (pos >= body.length) {
        throw new Error(`Unterminated start tag <${name}>`);
      }
      if (pos + 1 < body.length && body[pos] === 0x2f && body[pos + 1] === 0x3e) {
        chunks.push(textEncoder.encode("/>"));
        i = pos + 2;
        break;
      }
      if (body[pos] === 0x3e) {
        if (!usedTagRef || hasAttrs) {
          chunks.push(Uint8Array.of(0x3e));
        }
        i = pos + 1;
        break;
      }

      const attrStart = pos;
      let attrEnd = pos;
      while (attrEnd < body.length && !isNameTerminator(body[attrEnd])) attrEnd++;
      const attrBytes = body.subarray(attrStart, attrEnd);

      pos = attrEnd;
      while (pos < body.length && isSpace(body[pos])) pos++;
      pos++; // '='
      while (pos < body.length && isSpace(body[pos])) pos++;
      const attrQuote = body[pos];
      const valStart = pos + 1;
      const valEnd = findByte(body, attrQuote, valStart);
      const valBytes = body.subarray(valStart, valEnd);

      chunks.push(
        Uint8Array.of(0x20),
        attrBytes,
        textEncoder.encode('="'),
        encodeTixcTextSegment(valBytes),
        Uint8Array.of(0x22)
      );
      pos = valEnd + 1;
    }
  }

  return concatArrays(chunks);
}

class TixcTextDecoder {
  private state = 0;
  private count = 0;
  private tmp = 0;

  reset(): void {
    this.state = 0;
    this.count = 0;
    this.tmp = 0;
  }

  isIdle(): boolean {
    return this.state === 0;
  }

  private specialDigit(ch: string): Uint8Array {
    if (ch === "N") return Uint8Array.of(0xe2, 0x88, 0x92);
    if (ch === "E") return Uint8Array.of(0xef, 0x80, 0x80);
    if (ch === "P") return Uint8Array.of(0x29, 0x29);
    if (ch === "B") return Uint8Array.of(0x5d, 0x5b);
    return Uint8Array.of(ch.charCodeAt(0));
  }

  decodeByte(byte: number): Uint8Array {
    switch (this.state) {
      case 0: {
        if (byte < 0xa0) {
          const needsUtf =
            (byte <= 0x1f && (((-9729 >>> 0) >> byte) & 1) === 1) || byte >= 0x7f;
          if (needsUtf) {
            if ((byte & 0xf0) === 0x80) {
              this.count = (byte & 0x0f) + 1;
              this.state = 28;
              return new Uint8Array(0);
            }
            if (byte >= 8) {
              if (byte === 8) {
                this.state = 30;
                return new Uint8Array(0);
              }
              if (byte === 11) {
                this.state = 33;
                return new Uint8Array(0);
              }
              throw new Error(`Unsupported TIXC text control byte 0x${byte.toString(16)}`);
            }
            this.tmp = (((byte & 7) | 0xf0) << 2) & 0xff;
            this.count = 1;
            this.state = 27;
            return new Uint8Array(0);
          }
          return Uint8Array.of(byte);
        }

        if ((byte & 0xf0) === 0xa0) {
          const ch = ETA_TABLE[byte & 0x0f];
          if (ch === "F") {
            this.state = 24;
            return new Uint8Array(0);
          }
          if (ch === "A") {
            this.state = 0;
            return new Uint8Array(0);
          }
          this.state = 23;
          return Uint8Array.of(ch.charCodeAt(0));
        }

        if ((byte & 0xf0) === 0xf0) {
          const ch = DIGIT_TABLE[byte & 0x0f];
          if (ch === "A") {
            this.state = 26;
            return new Uint8Array(0);
          }
          if (ch === "F") {
            this.state = 0;
            return new Uint8Array(0);
          }
          this.state = 25;
          return this.specialDigit(ch);
        }
        return new Uint8Array(0);
      }

      case 23: {
        const out: number[] = [];
        const ch1 = ETA_TABLE[byte >> 4];
        if (ch1 === "F") {
          return Uint8Array.of(ETA_TABLE[(byte & 0x0f) + 16].charCodeAt(0));
        }
        if (ch1 === "A") {
          this.state = 0;
          return new Uint8Array(0);
        }
        out.push(ch1.charCodeAt(0));
        const ch2 = ETA_TABLE[byte & 0x0f];
        if (ch2 === "F") {
          this.state = 24;
          return Uint8Array.from(out);
        }
        if (ch2 === "A") {
          this.state = 0;
          return Uint8Array.from(out);
        }
        out.push(ch2.charCodeAt(0));
        return Uint8Array.from(out);
      }

      case 24: {
        const out: number[] = [ETA_TABLE[(byte >> 4) + 16].charCodeAt(0)];
        const ch2 = ETA_TABLE[byte & 0x0f];
        if (ch2 === "F") {
          return Uint8Array.from(out);
        }
        if (ch2 === "A") {
          this.state = 0;
          return Uint8Array.from(out);
        }
        out.push(ch2.charCodeAt(0));
        this.state = 23;
        return Uint8Array.from(out);
      }

      case 25: {
        const ch1 = DIGIT_TABLE[byte >> 4];
        if (ch1 === "A") {
          const ch2 = DIGIT_TABLE[(byte & 0x0f) + 16];
          return this.specialDigit(ch2);
        }
        if (ch1 === "F") {
          this.state = 0;
          return new Uint8Array(0);
        }
        const first = this.specialDigit(ch1);
        const ch2 = DIGIT_TABLE[byte & 0x0f];
        if (ch2 === "A") {
          this.state = 26;
          return first;
        }
        if (ch2 === "F") {
          this.state = 0;
          return first;
        }
        return concatArrays([first, this.specialDigit(ch2)]);
      }

      case 26: {
        const ch1 = DIGIT_TABLE[(byte >> 4) + 16];
        const first = this.specialDigit(ch1);
        const ch2 = DIGIT_TABLE[byte & 0x0f];
        if (ch2 === "A") {
          return first;
        }
        if (ch2 === "F") {
          this.state = 0;
          return first;
        }
        this.state = 25;
        return concatArrays([first, this.specialDigit(ch2)]);
      }

      case 27: {
        this.state = 0;
        this.count = 0;
        return Uint8Array.of((this.tmp | (byte >> 6)) & 0xff, (byte & 0x3f) | 0x80);
      }

      case 28: {
        this.state = 29;
        this.tmp = byte;
        return Uint8Array.of((byte >> 4) | 0xe0);
      }

      case 29: {
        this.count -= 1;
        this.state = this.count <= 0 ? 0 : 28;
        return Uint8Array.of(
          ((byte >> 6) | (((this.tmp & 0x0f) | 0xe0) << 2)) & 0xff,
          (byte & 0x3f) | 0x80
        );
      }

      case 30: {
        this.tmp = byte;
        this.state = 31;
        if (byte >= 0x20) {
          this.count = 2;
          return Uint8Array.of(0xf8, (byte >> 2) | 0x80);
        }
        this.count = 1;
        return Uint8Array.of(((byte >> 2) & 7) | 0xf0);
      }

      case 31:
      case 35: {
        this.count = 1;
        this.state = 32;
        const out = Uint8Array.of(((byte >> 4) | (((this.tmp & 3) | 0xf8) << 4)) & 0xff);
        this.tmp = byte;
        return out;
      }

      case 32:
      case 36: {
        this.state = 0;
        this.count = 0;
        return Uint8Array.of(
          ((byte >> 6) | (((this.tmp & 0x0f) | 0xe0) << 2)) & 0xff,
          (byte & 0x3f) | 0x80
        );
      }

      case 33: {
        this.state = 34;
        if (byte >= 4) {
          return Uint8Array.of(
            ((byte & 0x40 ? 1 : 0) | 0xfc) & 0xff,
            (byte & 0x3f) | 0x80
          );
        }
        return Uint8Array.of((byte & 3) | 0xf8);
      }

      case 34: {
        this.state = 35;
        this.tmp = byte;
        this.count = 1;
        return Uint8Array.of((byte >> 2) | 0x80);
      }

      default:
        throw new Error(`Unsupported TIXC text decoder state ${this.state}`);
    }
  }
}

/**
 * Decodes a TI-Nspire TIXC0100 stream back to UTF-8 XML bytes.
 */
export function decodeTixc(data: Uint8Array): Uint8Array {
  if (data.length < 4 || textDecoder.decode(data.subarray(0, 4)) !== "TIXC") {
    throw new Error("Stream does not start with TIXC");
  }
  const dash = findByte(data, 0x2d, 4);
  const qmark = dash >= 0 ? findByte(data, 0x3f, dash + 1) : -1;
  if (dash < 0 || qmark < 0 || qmark + 1 >= data.length || data[qmark + 1] !== 0x3e) {
    throw new Error("Invalid TIXC header");
  }
  const version = textDecoder.decode(data.subarray(dash + 1, qmark));
  const out: number[] = Array.from(
    textEncoder.encode(`<?xml version="${version}" encoding="UTF-8" ?>`)
  );

  let pos = qmark + 2;
  const tagDict: Uint8Array[] = [];
  const attrDict: Uint8Array[] = [];
  let token: number[] = [];
  const text = new TixcTextDecoder();
  let state = 1;
  let cdataMatch = 0;

  while (pos < data.length) {
    const b = data[pos];

    if (state === 1) {
      if (b !== 0x3c) throw new Error("Expected root '<' after TIXC header");
      out.push(b);
      pos++;
      state = 2;
    } else if (state === 2) {
      if (TAG_NAME_TERMINATORS.has(b)) {
        if (b === 0x0e) {
          out.push(0x3e, 0x3c, 0x2f);
          state = 12;
        } else if (b === 0x0f) {
          out.push(0x20);
          state = 13;
        } else if (b === 0x20) {
          if (token.length === 0) throw new Error("Empty tag before attribute separator");
          out.push(0x20);
          state = 4;
        } else if (b === 0x2f) {
          out.push(0x2f);
          state = 9;
        } else if (b === 0x3e) {
          if (token.length === 0) throw new Error("Empty tag before '>'");
          out.push(0x3e);
          state = 3;
        }
        if (token.length > 0) {
          if (tagDict.length < 256) tagDict.push(Uint8Array.from(token));
          token = [];
        }
        pos++;
      } else {
        if (token.length >= 64) throw new Error("Tag token exceeds 64 bytes");
        token.push(b);
        out.push(b);
        pos++;
      }
    } else if (state === 3) {
      text.reset();
      if (b === 0x3c) {
        out.push(b);
        pos++;
        token = [];
        state = 17;
      } else if (b === 0x0c) {
        out.push(0x3c);
        pos++;
        token = [];
        state = 11;
      } else if (b === 0x0e) {
        out.push(0x3c, 0x2f);
        pos++;
        token = [];
        state = 12;
      } else {
        token = [];
        state = 8;
      }
    } else if (state === 4) {
      if (b === 0x3d) {
        if (attrDict.length < 256) attrDict.push(Uint8Array.from(token));
        token = [];
        out.push(b);
        pos++;
        state = 5;
      } else {
        token.push(b);
        out.push(b);
        pos++;
      }
    } else if (state === 5) {
      pos++;
      if (b === 0x22) {
        out.push(b);
        state = 6;
      } else if (b !== 0x20) {
        throw new Error("Expected quote or space after '='");
      }
    } else if (state === 6) {
      if (b === 0x22 && text.isIdle()) {
        out.push(b);
        pos++;
        token = [];
        state = 7;
      } else {
        const decoded = text.decodeByte(b);
        for (const v of decoded) out.push(v);
        pos++;
      }
    } else if (state === 7) {
      if (b === 0x3e) {
        out.push(b);
        pos++;
        state = 3;
      } else if (b === 0x2f) {
        out.push(b);
        pos++;
        state = 10;
      } else if (b === 0x20) {
        out.push(b);
        pos++;
        state = 4;
      } else if (b === 0x0f) {
        out.push(0x20);
        pos++;
        state = 13;
      } else {
        throw new Error(`Unexpected byte 0x${b.toString(16)} after attribute value`);
      }
    } else if (state === 8) {
      if (b === 0x3c && text.isIdle()) {
        out.push(b);
        pos++;
        token = [];
        state = 2;
      } else if (b === 0x0c && text.isIdle()) {
        out.push(0x3c);
        pos++;
        token = [];
        state = 11;
      } else if (b === 0x0e && text.isIdle()) {
        out.push(0x3c, 0x2f);
        pos++;
        token = [];
        state = 12;
      } else {
        const decoded = text.decodeByte(b);
        for (const v of decoded) out.push(v);
        pos++;
      }
    } else if (state === 9) {
      out.push(b);
      pos++;
      if (b === 0x3e) state = 3;
    } else if (state === 10) {
      if (b !== 0x3e) throw new Error("Expected '>' after '/'");
      out.push(b);
      pos++;
      state = 3;
    } else if (state === 11) {
      if (b >= tagDict.length) throw new Error(`Tag dict index ${b} out of range`);
      for (const v of tagDict[b]) out.push(v);
      pos++;
      state = 14;
    } else if (state === 12) {
      if (b >= tagDict.length) throw new Error(`Tag dict index ${b} out of range`);
      for (const v of tagDict[b]) out.push(v);
      out.push(0x3e);
      pos++;
      state = 3;
    } else if (state === 13) {
      if (b >= attrDict.length) throw new Error(`Attr dict index ${b} out of range`);
      for (const v of attrDict[b]) out.push(v);
      out.push(0x3d, 0x22);
      pos++;
      text.reset();
      state = 6;
    } else if (state === 14) {
      if (b === 0x20) {
        out.push(0x20);
        pos++;
        state = 4;
      } else if (b === 0x2f) {
        pos++;
        state = 15;
      } else if (b === 0x0f) {
        out.push(0x20);
        pos++;
        state = 13;
      } else {
        out.push(0x3e);
        state = 3;
      }
    } else if (state === 15) {
      if (b === 0x3e) {
        out.push(0x2f);
        state = 10;
      } else {
        out.push(0x3e);
        state = 3;
      }
    } else if (state === 17) {
      if (b === 0x21) {
        out.push(b);
        pos++;
        cdataMatch = 2;
        state = 18;
      } else {
        state = 2;
      }
    } else if (state === 18) {
      if (cdataMatch >= CDATA_OPEN.length) {
        state = 19;
        token = [];
        continue;
      }
      if (b !== CDATA_OPEN[cdataMatch]) throw new Error("Invalid CDATA opener");
      out.push(b);
      pos++;
      cdataMatch++;
    } else if (state === 19) {
      out.push(b);
      pos++;
      if (b === 0x5d) {
        cdataMatch = 1;
        state = 20;
      }
    } else if (state === 20) {
      out.push(b);
      pos++;
      if (cdataMatch < CDATA_CLOSE.length && b === CDATA_CLOSE[cdataMatch]) {
        cdataMatch++;
      } else {
        state = 19;
        cdataMatch = 0;
      }
      if (cdataMatch === CDATA_CLOSE.length) {
        state = 3;
        cdataMatch = 0;
      }
    } else {
      throw new Error(`Unsupported TIXC state ${state}`);
    }
  }

  if ((state !== 3 && state !== 8) || !text.isIdle()) {
    throw new Error(`TIXC stream ended in incomplete state ${state}`);
  }
  return Uint8Array.from(out);
}
