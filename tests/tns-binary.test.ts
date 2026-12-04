import { describe, expect, it } from "vitest";
import {
  Des3Ecb,
  TI_HEADER_KEY,
  decryptMethod13ToTixc,
  encryptTixcToMethod13,
  unpackBodyKey24,
} from "../src/core/des3";
import { decodeTixc, encodeTixc } from "../src/core/tixc";
import { buildProblemXml } from "../src/core/notepad-xml";
import { buildTnsArchive, crc32, parseTnsArchive } from "../src/core/zip-tns";

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/\s+/g, "");
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

describe("TNS Binary Crypto & TIXC", () => {
  it("decrypts Luna TIEN0100 header and derives exact 3DES body keys", () => {
    const lunaHeader = hexToBytes(
      "0FCED8D28106865B99DDA23DD9E94BD431BB50B6" +
      "4DB32924706049381C30F899004B9264E458E6BC"
    );
    const cipher = new Des3Ecb(TI_HEADER_KEY);
    const plain = cipher.decryptBuffer(lunaHeader);

    expect(new TextDecoder().decode(plain.subarray(0, 8))).toBe("TIEN0100");
    const view = new DataView(plain.buffer);
    expect(view.getUint32(8, true)).toBe(0x400);
    expect(view.getUint32(12, true)).toBe(0x6fe21307);

    const bodyKey = unpackBodyKey24(plain.subarray(16, 37));
    expect(Buffer.from(bodyKey).toString("hex")).toBe(
      "16a7a73268a7ba73d9a886a4344594103d808cb5dfb3806b"
    );
  });

  it("roundtrips TIXC encoding with Polish diacritics, non-BMP math symbols, and >256 elements", () => {
    const { xml } = buildProblemXml(
      "Zażółć gęślą jaźń\nZAŻÓŁĆ GĘŚLĄ JAŹŃ\nSymbole: π Δ Φ μ ≤ ≥ · — & < > \" ' 𝑓\nWzór: L = \\frac{\\mu_0 \\cdot N^2}{l}",
      "polski_test",
      { mathMode: "smart" }
    );
    const encoded = encodeTixc(xml);
    expect(new TextDecoder().decode(encoded.subarray(0, 8))).toBe("TIXC0100");

    const decoded = new TextDecoder().decode(decodeTixc(encoded));
    expect(decoded).toBe(xml);
    expect(decoded).not.toContain("\\mu");
    expect(decoded).toContain("μ");
    expect(decoded).toContain("𝑓");
  });

  it("roundtrips full *TIMLP0500 .tns archive with method-13 encryption and CRC32 check", () => {
    const p1 = buildProblemXml("Linia pierwsza: ąęćłńóśźż\nLinia druga: α + β = γ", "strona1");
    const p2 = buildProblemXml("Druga strona dokumentu testowego", "strona2");

    const tnsBytes = buildTnsArchive([
      { name: "Problem1.xml", xml: p1.xml },
      { name: "Problem2.xml", xml: p2.xml },
    ]);

    // Must start with *TIMLP0500 and end with TIPD EOCD
    expect(new TextDecoder().decode(tnsBytes.subarray(0, 10))).toBe("*TIMLP0500");
    expect(new TextDecoder().decode(tnsBytes.subarray(tnsBytes.length - 22, tnsBytes.length - 18))).toBe("TIPD");

    const parsed = parseTnsArchive(tnsBytes);
    expect(parsed.map((e) => e.name)).toEqual(["Document.xml", "Problem1.xml", "Problem2.xml"]);
    expect(parsed[1].xmlText).toBe(p1.xml);
    expect(parsed[2].xmlText).toBe(p2.xml);
    expect(parsed[1].crc32).toBe(crc32(new TextEncoder().encode(p1.xml)));
    expect(parsed[1].uncompressedSize).toBe(new TextEncoder().encode(p1.xml).length);
  });

  it("roundtrips encryptTixcToMethod13 and decryptMethod13ToTixc directly", () => {
    const sampleXml = '<?xml version="1.0" encoding="UTF-8" ?><prob ver="1.0"><sym>ąćę</sym></prob>';
    const tixc = encodeTixc(sampleXml);
    const enc = encryptTixcToMethod13(tixc);
    const dec = decryptMethod13ToTixc(enc);
    expect(Buffer.from(dec)).toEqual(Buffer.from(tixc));
  });
});
