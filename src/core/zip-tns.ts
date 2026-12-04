import { deflateSync, inflateSync } from "fflate";
import { decryptMethod13ToTixc, encryptTixcToMethod13 } from "./des3";
import { decodeTixc, encodeTixc } from "./tixc";

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder("utf-8", { fatal: false });

const TIMLP_HEADER_SIG = textEncoder.encode("*TIMLP0500"); // 10 bytes
const LOCAL_SIG = Uint8Array.of(0x50, 0x4b, 0x03, 0x04); // PK\x03\x04
const CD_SIG = Uint8Array.of(0x50, 0x4b, 0x01, 0x02); // PK\x01\x02
const TIPD_SIG = textEncoder.encode("TIPD");
const EOCD_SIG = Uint8Array.of(0x50, 0x4b, 0x05, 0x06);

/**
 * Standard Luna/TI Document.xml descriptor for Notes documents.
 */
export const DEFAULT_DOCUMENT_XML =
  '<?xml version="1.0" encoding="UTF-8" ?>' +
  '<doc ver="1.0"><settings>' +
  "<assessmentMode>0</assessmentMode><lastview>0</lastview><readOnlyMode>0</readOnlyMode>" +
  "<lang>en</lang><dfmt>0</dfmt><tfmt>0</tfmt><curr>0</curr><expf>1</expf>" +
  "<ddig>7</ddig><angf>1</angf><exapp>1</exapp><cplxf>1</cplxf><unit>1</unit>" +
  "<vectf>1</vectf><base>1</base><gg_ddig>4</gg_ddig><gg_graphang>1</gg_graphang>" +
  "<gg_geomang>2</gg_geomang><gg_axisendv>1</gg_axisendv><gg_tooltipfunman>0</gg_tooltipfunman>" +
  "<gg_autopoi>1</gg_autopoi><gg_calcmenu>0</gg_calcmenu><gg_hideplotlabels>0</gg_hideplotlabels>" +
  "</settings><rights></rights><nps>1</nps><imgsize>0</imgsize></doc>";

const CRC32_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC32_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date = new Date()): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear());
  const dosTime =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    ((date.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((year - 1980) & 0x7f) << 9) |
    (((date.getMonth() + 1) & 0x0f) << 5) |
    (date.getDate() & 0x1f);
  return { dosTime: dosTime & 0xffff, dosDate: dosDate & 0xffff };
}

export interface TnsXmlInput {
  name: string;
  xml: string;
}

interface BuiltEntry {
  name: string;
  nameBytes: Uint8Array;
  method: number;
  crc: number;
  compressedSize: number;
  uncompressedSize: number;
  payload: Uint8Array;
  localOffset: number;
}

/**
 * Packages Document.xml + Problem1..N.xml into a valid encrypted TI-Nspire .tns container.
 */
export function buildTnsArchive(problems: TnsXmlInput[], documentXml = DEFAULT_DOCUMENT_XML): Uint8Array {
  if (problems.length === 0) {
    throw new Error("At least one Problem XML entry is required to build a .tns file");
  }

  const allEntries: TnsXmlInput[] = [
    { name: "Document.xml", xml: documentXml },
    ...problems,
  ];

  const built: BuiltEntry[] = allEntries.map((entry) => {
    const xmlBytes = textEncoder.encode(entry.xml);
    const tixc = encodeTixc(xmlBytes);
    const payload = encryptTixcToMethod13(tixc);
    return {
      name: entry.name,
      nameBytes: textEncoder.encode(entry.name),
      method: 13,
      crc: crc32(xmlBytes),
      compressedSize: payload.length,
      uncompressedSize: xmlBytes.length,
      payload,
      localOffset: 0,
    };
  });

  const { dosTime, dosDate } = dosDateTime();
  const localParts: Uint8Array[] = [];
  let offset = 0;

  for (let i = 0; i < built.length; i++) {
    const e = built[i];
    e.localOffset = offset;
    const sig = i === 0 ? TIMLP_HEADER_SIG : LOCAL_SIG;
    const hdrLen = sig.length + 26 + e.nameBytes.length;
    const hdr = new Uint8Array(hdrLen);
    hdr.set(sig, 0);
    const view = new DataView(hdr.buffer);
    const base = sig.length;
    view.setUint16(base + 0, 20, true); // version needed
    view.setUint16(base + 2, 0, true); // flags
    view.setUint16(base + 4, e.method, true);
    view.setUint16(base + 6, dosTime, true);
    view.setUint16(base + 8, dosDate, true);
    view.setUint32(base + 10, e.crc, true);
    view.setUint32(base + 14, e.compressedSize, true);
    view.setUint32(base + 18, e.uncompressedSize, true);
    view.setUint16(base + 22, e.nameBytes.length, true);
    view.setUint16(base + 24, 0, true); // extra len
    hdr.set(e.nameBytes, base + 26);

    localParts.push(hdr, e.payload);
    offset += hdr.length + e.payload.length;
  }

  const cdOffset = offset;
  const cdParts: Uint8Array[] = [];
  let cdSize = 0;

  for (const e of built) {
    const cd = new Uint8Array(46 + e.nameBytes.length);
    cd.set(CD_SIG, 0);
    const view = new DataView(cd.buffer);
    view.setUint16(4, 20, true); // version made by
    view.setUint16(6, 20, true); // version needed
    view.setUint16(8, 0, true); // flags
    view.setUint16(10, e.method, true);
    view.setUint16(12, dosTime, true);
    view.setUint16(14, dosDate, true);
    view.setUint32(16, e.crc, true);
    view.setUint32(20, e.compressedSize, true);
    view.setUint32(24, e.uncompressedSize, true);
    view.setUint16(28, e.nameBytes.length, true);
    view.setUint16(30, 0, true); // extra len
    view.setUint16(32, 0, true); // comment len
    view.setUint16(34, 0, true); // disk start
    view.setUint16(36, 1, true); // internal attrs
    view.setUint32(38, 0x20, true); // external attrs
    view.setUint32(42, e.localOffset, true);
    cd.set(e.nameBytes, 46);

    cdParts.push(cd);
    cdSize += cd.length;
  }

  const eocd = new Uint8Array(22);
  eocd.set(TIPD_SIG, 0);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint16(4, 0, true);
  eocdView.setUint16(6, 0, true);
  eocdView.setUint16(8, built.length, true);
  eocdView.setUint16(10, built.length, true);
  eocdView.setUint32(12, cdSize, true);
  eocdView.setUint32(16, cdOffset, true);
  eocdView.setUint16(20, 0, true);

  const totalLen = offset + cdSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let cursor = 0;
  for (const part of localParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  for (const part of cdParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  out.set(eocd, cursor);
  return out;
}

export interface ParsedTnsEntry {
  name: string;
  method: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  content: Uint8Array;
  xmlText?: string;
}

function matchSig(data: Uint8Array, off: number, sig: Uint8Array): boolean {
  if (off < 0 || off + sig.length > data.length) return false;
  for (let i = 0; i < sig.length; i++) {
    if (data[off + i] !== sig[i]) return false;
  }
  return true;
}

function findLastSig(data: Uint8Array, sig: Uint8Array): number {
  for (let i = data.length - 22; i >= 0; i--) {
    if (matchSig(data, i, sig)) return i;
  }
  return -1;
}

function decodePayload(data: Uint8Array, name: string, method: number, dataOff: number, compSize: number) {
  const rawPayload = data.subarray(dataOff, dataOff + compSize);
  let decoded: Uint8Array;
  if (method === 0) {
    decoded = rawPayload;
  } else if (method === 8) {
    decoded = inflateSync(rawPayload);
  } else if (method === 13) {
    const tixc = decryptMethod13ToTixc(rawPayload);
    const head = textDecoder.decode(tixc.subarray(0, 4));
    decoded = head === "TIXC" ? decodeTixc(tixc) : tixc;
  } else {
    throw new Error(`Nieobsługiwana metoda kompresji TNS: ${method}`);
  }
  const xmlText = name.toLowerCase().endsWith(".xml")
    ? textDecoder.decode(decoded)
    : undefined;
  return { decoded, xmlText };
}

function scanLocalEntries(data: Uint8Array, view: DataView): ParsedTnsEntry[] {
  const offsets: number[] = [];
  if (data.length >= 10 && textDecoder.decode(data.subarray(0, 6)) === "*TIMLP") {
    offsets.push(0);
  }
  for (let i = 0; i <= data.length - 30; i++) {
    if (matchSig(data, i, LOCAL_SIG)) offsets.push(i);
  }

  const entries: ParsedTnsEntry[] = [];
  for (const off of offsets) {
    const isTimlp = textDecoder.decode(data.subarray(off, off + 6)) === "*TIMLP";
    const base = off + (isTimlp ? 10 : 4);
    if (base + 26 > data.length) continue;
    const method = view.getUint16(base + 4, true);
    const entryCrc = view.getUint32(base + 10, true);
    const compSize = view.getUint32(base + 14, true);
    const uncompSize = view.getUint32(base + 18, true);
    const nlen = view.getUint16(base + 22, true);
    const xlen = view.getUint16(base + 24, true);
    const dataOff = base + 26 + nlen + xlen;
    if (nlen === 0 || dataOff + compSize > data.length) continue;
    const name = textDecoder.decode(data.subarray(base + 26, base + 26 + nlen));
    const { decoded, xmlText } = decodePayload(data, name, method, dataOff, compSize);
    entries.push({
      name,
      method,
      crc32: entryCrc,
      compressedSize: compSize,
      uncompressedSize: uncompSize,
      content: decoded,
      xmlText,
    });
  }
  return entries;
}

/**
 * Parses and decrypts entries from an existing .tns file (supports method 0, 8, and 13).
 */
export function parseTnsArchive(data: Uint8Array): ParsedTnsEntry[] {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const eocdTipd = findLastSig(data, TIPD_SIG);
  const eocdPk = findLastSig(data, EOCD_SIG);
  const eocdOff = Math.max(eocdTipd, eocdPk);

  if (eocdOff >= 0) {
    const totalEntries = view.getUint16(eocdOff + 10, true);
    const cdOffRaw = view.getUint32(eocdOff + 16, true);
    const cdCandidates = [cdOffRaw, cdOffRaw - 6, cdOffRaw + 6];
    const cdStart = cdCandidates.find((off) => matchSig(data, off, CD_SIG));

    if (cdStart !== undefined) {
      const entries: ParsedTnsEntry[] = [];
      let off = cdStart;

      for (let i = 0; i < totalEntries; i++) {
        if (!matchSig(data, off, CD_SIG)) break;
        const method = view.getUint16(off + 10, true);
        const entryCrc = view.getUint32(off + 16, true);
        const compSize = view.getUint32(off + 20, true);
        const uncompSize = view.getUint32(off + 24, true);
        const nlen = view.getUint16(off + 28, true);
        const xlen = view.getUint16(off + 30, true);
        const clen = view.getUint16(off + 32, true);
        const localOffRaw = view.getUint32(off + 42, true);
        const name = textDecoder.decode(data.subarray(off + 46, off + 46 + nlen));

        let dataOff = -1;
        for (const cand of [localOffRaw, localOffRaw + 6, localOffRaw - 6]) {
          if (cand < 0 || cand + 30 > data.length) continue;
          if (matchSig(data, cand, LOCAL_SIG)) {
            const lNlen = view.getUint16(cand + 26, true);
            const lXlen = view.getUint16(cand + 28, true);
            dataOff = cand + 30 + lNlen + lXlen;
            break;
          }
          if (
            cand + 36 <= data.length &&
            textDecoder.decode(data.subarray(cand, cand + 6)) === "*TIMLP"
          ) {
            const lNlen = view.getUint16(cand + 32, true);
            const lXlen = view.getUint16(cand + 34, true);
            dataOff = cand + 36 + lNlen + lXlen;
            break;
          }
        }
        if (dataOff < 0 || dataOff + compSize > data.length) {
          throw new Error(`Nieprawidłowy offset danych wpisu ${name}`);
        }

        const { decoded, xmlText } = decodePayload(data, name, method, dataOff, compSize);
        entries.push({
          name,
          method,
          crc32: entryCrc,
          compressedSize: compSize,
          uncompressedSize: uncompSize,
          content: decoded,
          xmlText,
        });

        off += 46 + nlen + xlen + clen;
      }

      if (entries.length > 0) return entries;
    }
  }

  const scanned = scanLocalEntries(data, view);
  if (scanned.length > 0) return scanned;
  throw new Error("Nie rozpoznano prawidłowej struktury archiwum .tns");
}

/**
 * Helper for creating uncompressed or raw-deflated ZIP entries (e.g. test fixtures).
 */
export function deflateRaw(data: Uint8Array): Uint8Array {
  return deflateSync(data, { level: 6 });
}
