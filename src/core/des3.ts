import { deflateSync, inflateSync } from "fflate";

/**
 * Fixed 24-byte 3DES-ECB key encrypting the 40-byte TIEN0100 method-13 header.
 */
export const TI_HEADER_KEY = new Uint8Array([
  0x79, 0xc4, 0xe0, 0xf4, 0x5e, 0xef, 0x7a, 0x5b,
  0x70, 0x13, 0x7a, 0x57, 0xc2, 0xfd, 0x3d, 0x2c,
  0xc2, 0x70, 0x7c, 0xc1, 0xad, 0x2f, 0x15, 0x75,
]);

/**
 * Default Luna-compatible 21-byte packed body key material (unpacks to three 8-byte DES keys)
 * and counter seed used for TI method-13 counter-mode XOR.
 */
export const DEFAULT_BODY_KEY_MATERIAL = new Uint8Array([
  0x17, 0x4e, 0x99, 0x96, 0x94, 0xee, 0xb9,
  0xd9, 0x52, 0x1d, 0x23, 0x48, 0xa5, 0x08,
  0x3d, 0x02, 0x35, 0xad, 0xf6, 0x60, 0x35,
]);
export const DEFAULT_COUNTER_SEED = 0x6fe21307;

// FIPS 46-3 DES tables (1-indexed bit positions)
const IP = [
  58, 50, 42, 34, 26, 18, 10, 2,
  60, 52, 44, 36, 28, 20, 12, 4,
  62, 54, 46, 38, 30, 22, 14, 6,
  64, 56, 48, 40, 32, 24, 16, 8,
  57, 49, 41, 33, 25, 17, 9, 1,
  59, 51, 43, 35, 27, 19, 11, 3,
  61, 53, 45, 37, 29, 21, 13, 5,
  63, 55, 47, 39, 31, 23, 15, 7,
];

const FP = [
  40, 8, 48, 16, 56, 24, 64, 32,
  39, 7, 47, 15, 55, 23, 63, 31,
  38, 6, 46, 14, 54, 22, 62, 30,
  37, 5, 45, 13, 53, 21, 61, 29,
  36, 4, 44, 12, 52, 20, 60, 28,
  35, 3, 43, 11, 51, 19, 59, 27,
  34, 2, 42, 10, 50, 18, 58, 26,
  33, 1, 41, 9, 49, 17, 57, 25,
];

const E_TABLE = [
  32, 1, 2, 3, 4, 5,
  4, 5, 6, 7, 8, 9,
  8, 9, 10, 11, 12, 13,
  12, 13, 14, 15, 16, 17,
  16, 17, 18, 19, 20, 21,
  20, 21, 22, 23, 24, 25,
  24, 25, 26, 27, 28, 29,
  28, 29, 30, 31, 32, 1,
];

const P_TABLE = [
  16, 7, 20, 21, 29, 12, 28, 17,
  1, 15, 23, 26, 5, 18, 31, 10,
  2, 8, 24, 14, 32, 27, 3, 9,
  19, 13, 30, 6, 22, 11, 4, 25,
];

const PC1 = [
  57, 49, 41, 33, 25, 17, 9,
  1, 58, 50, 42, 34, 26, 18,
  10, 2, 59, 51, 43, 35, 27,
  19, 11, 3, 60, 52, 44, 36,
  63, 55, 47, 39, 31, 23, 15,
  7, 62, 54, 46, 38, 30, 22,
  14, 6, 61, 53, 45, 37, 29,
  21, 13, 5, 28, 20, 12, 4,
];

const PC2 = [
  14, 17, 11, 24, 1, 5,
  3, 28, 15, 6, 21, 10,
  23, 19, 12, 4, 26, 8,
  16, 7, 27, 20, 13, 2,
  41, 52, 31, 37, 47, 55,
  30, 40, 51, 45, 33, 48,
  44, 49, 39, 56, 34, 53,
  46, 42, 50, 36, 29, 32,
];

const SHIFTS = [1, 1, 2, 2, 2, 2, 2, 2, 1, 2, 2, 2, 2, 2, 2, 1];

const SBOX = [
  [
    14, 4, 13, 1, 2, 15, 11, 8, 3, 10, 6, 12, 5, 9, 0, 7,
    0, 15, 7, 4, 14, 2, 13, 1, 10, 6, 12, 11, 9, 5, 3, 8,
    4, 1, 14, 8, 13, 6, 2, 11, 15, 12, 9, 7, 3, 10, 5, 0,
    15, 12, 8, 2, 4, 9, 1, 7, 5, 11, 3, 14, 10, 0, 6, 13,
  ],
  [
    15, 1, 8, 14, 6, 11, 3, 4, 9, 7, 2, 13, 12, 0, 5, 10,
    3, 13, 4, 7, 15, 2, 8, 14, 12, 0, 1, 10, 6, 9, 11, 5,
    0, 14, 7, 11, 10, 4, 13, 1, 5, 8, 12, 6, 9, 3, 2, 15,
    13, 8, 10, 1, 3, 15, 4, 2, 11, 6, 7, 12, 0, 5, 14, 9,
  ],
  [
    10, 0, 9, 14, 6, 3, 15, 5, 1, 13, 12, 7, 11, 4, 2, 8,
    13, 7, 0, 9, 3, 4, 6, 10, 2, 8, 5, 14, 12, 11, 15, 1,
    13, 6, 4, 9, 8, 15, 3, 0, 11, 1, 2, 12, 5, 10, 14, 7,
    1, 10, 13, 0, 6, 9, 8, 7, 4, 15, 14, 3, 11, 5, 2, 12,
  ],
  [
    7, 13, 14, 3, 0, 6, 9, 10, 1, 2, 8, 5, 11, 12, 4, 15,
    13, 8, 11, 5, 6, 15, 0, 3, 4, 7, 2, 12, 1, 10, 14, 9,
    10, 6, 9, 0, 12, 11, 7, 13, 15, 1, 3, 14, 5, 2, 8, 4,
    3, 15, 0, 6, 10, 1, 13, 8, 9, 4, 5, 11, 12, 7, 2, 14,
  ],
  [
    2, 12, 4, 1, 7, 10, 11, 6, 8, 5, 3, 15, 13, 0, 14, 9,
    14, 11, 2, 12, 4, 7, 13, 1, 5, 0, 15, 10, 3, 9, 8, 6,
    4, 2, 1, 11, 10, 13, 7, 8, 15, 9, 12, 5, 6, 3, 0, 14,
    11, 8, 12, 7, 1, 14, 2, 13, 6, 15, 0, 9, 10, 4, 5, 3,
  ],
  [
    12, 1, 10, 15, 9, 2, 6, 8, 0, 13, 3, 4, 14, 7, 5, 11,
    10, 15, 4, 2, 7, 12, 9, 5, 6, 1, 13, 14, 0, 11, 3, 8,
    9, 14, 15, 5, 2, 8, 12, 3, 7, 0, 4, 10, 1, 13, 11, 6,
    4, 3, 2, 12, 9, 5, 15, 10, 11, 14, 1, 7, 6, 0, 8, 13,
  ],
  [
    4, 11, 2, 14, 15, 0, 8, 13, 3, 12, 9, 7, 5, 10, 6, 1,
    13, 0, 11, 7, 4, 9, 1, 10, 14, 3, 5, 12, 2, 15, 8, 6,
    1, 4, 11, 13, 12, 3, 7, 14, 10, 15, 6, 8, 0, 5, 9, 2,
    6, 11, 13, 8, 1, 4, 10, 7, 9, 5, 0, 15, 14, 2, 3, 12,
  ],
  [
    13, 2, 8, 4, 6, 15, 11, 1, 10, 9, 3, 14, 5, 0, 12, 7,
    1, 15, 13, 8, 10, 3, 7, 4, 12, 5, 6, 11, 0, 14, 9, 2,
    7, 11, 4, 1, 9, 12, 14, 2, 0, 6, 10, 13, 15, 3, 5, 8,
    2, 1, 14, 7, 4, 10, 8, 13, 15, 12, 9, 0, 3, 5, 6, 11,
  ],
];

type Subkeys = Array<[number, number]>; // 16 rounds of [top24bits, bot24bits]

function getBit(buf: Uint8Array, pos1: number): number {
  const idx = pos1 - 1;
  return (buf[idx >> 3] >> (7 - (idx & 7))) & 1;
}

function permuteToU32Pair(buf: Uint8Array, table: number[]): [number, number] {
  let hi = 0;
  let lo = 0;
  for (let i = 0; i < 32; i++) {
    hi = (hi << 1) | getBit(buf, table[i]);
  }
  for (let i = 32; i < table.length; i++) {
    lo = (lo << 1) | getBit(buf, table[i]);
  }
  return [hi >>> 0, lo >>> 0];
}

function makeSubkeys(key8: Uint8Array): Subkeys {
  let c = 0;
  let d = 0;
  for (let i = 0; i < 28; i++) {
    c = (c << 1) | getBit(key8, PC1[i]);
    d = (d << 1) | getBit(key8, PC1[i + 28]);
  }
  c >>>= 0;
  d >>>= 0;

  const subkeys: Subkeys = [];
  for (let r = 0; r < 16; r++) {
    const s = SHIFTS[r];
    c = ((c << s) | (c >>> (28 - s))) & 0x0fffffff;
    d = ((d << s) | (d >>> (28 - s))) & 0x0fffffff;

    let kHi = 0;
    let kLo = 0;
    for (let i = 0; i < 24; i++) {
      const bitPos = PC2[i];
      const bit = bitPos <= 28
        ? (c >>> (28 - bitPos)) & 1
        : (d >>> (56 - bitPos)) & 1;
      kHi = (kHi << 1) | bit;
    }
    for (let i = 24; i < 48; i++) {
      const bitPos = PC2[i];
      const bit = bitPos <= 28
        ? (c >>> (28 - bitPos)) & 1
        : (d >>> (56 - bitPos)) & 1;
      kLo = (kLo << 1) | bit;
    }
    subkeys.push([kHi >>> 0, kLo >>> 0]);
  }
  return subkeys;
}

function feistel(r: number, kHi: number, kLo: number): number {
  // Expand 32-bit R to 48 bits split into [eHi(24), eLo(24)]
  let eHi = 0;
  let eLo = 0;
  for (let i = 0; i < 24; i++) {
    eHi = (eHi << 1) | ((r >>> (32 - E_TABLE[i])) & 1);
  }
  for (let i = 24; i < 48; i++) {
    eLo = (eLo << 1) | ((r >>> (32 - E_TABLE[i])) & 1);
  }
  eHi = (eHi ^ kHi) >>> 0;
  eLo = (eLo ^ kLo) >>> 0;

  let sOut = 0;
  for (let box = 0; box < 8; box++) {
    const chunk = box < 4
      ? (eHi >>> ((3 - box) * 6)) & 0x3f
      : (eLo >>> ((7 - box) * 6)) & 0x3f;
    const row = ((chunk & 0x20) >>> 4) | (chunk & 1);
    const col = (chunk >>> 1) & 0x0f;
    sOut = (sOut << 4) | SBOX[box][row * 16 + col];
  }
  sOut >>>= 0;

  let pOut = 0;
  for (let i = 0; i < 32; i++) {
    pOut = (pOut << 1) | ((sOut >>> (32 - P_TABLE[i])) & 1);
  }
  return pOut >>> 0;
}

function desRounds(l: number, r: number, subkeys: Subkeys, decrypt: boolean): [number, number] {
  for (let i = 0; i < 16; i++) {
    const [kHi, kLo] = subkeys[decrypt ? 15 - i : i];
    const nextR = (l ^ feistel(r, kHi, kLo)) >>> 0;
    l = r;
    r = nextR;
  }
  return [r, l];
}

function writeU32PairsToBlock(hi: number, lo: number, out: Uint8Array, outOffset: number): void {
  out[outOffset] = (hi >>> 24) & 0xff;
  out[outOffset + 1] = (hi >>> 16) & 0xff;
  out[outOffset + 2] = (hi >>> 8) & 0xff;
  out[outOffset + 3] = hi & 0xff;
  out[outOffset + 4] = (lo >>> 24) & 0xff;
  out[outOffset + 5] = (lo >>> 16) & 0xff;
  out[outOffset + 6] = (lo >>> 8) & 0xff;
  out[outOffset + 7] = lo & 0xff;
}

function desCoreBlock(input: Uint8Array, inOffset: number, subkeys: Subkeys, decrypt: boolean, out: Uint8Array, outOffset: number): void {
  const block = input.subarray(inOffset, inOffset + 8);
  const [l0, r0] = permuteToU32Pair(block, IP);
  const [l16, r16] = desRounds(l0, r0, subkeys, decrypt);
  const tmp = new Uint8Array(8);
  writeU32PairsToBlock(l16, r16, tmp, 0);
  const [fHi, fLo] = permuteToU32Pair(tmp, FP);
  writeU32PairsToBlock(fHi, fLo, out, outOffset);
}

export class Des3Ecb {
  private readonly k1: Subkeys;
  private readonly k2: Subkeys;
  private readonly k3: Subkeys;

  constructor(key24: Uint8Array) {
    if (key24.length !== 24) {
      throw new Error(`3DES requires 24-byte key, got ${key24.length}`);
    }
    this.k1 = makeSubkeys(key24.subarray(0, 8));
    this.k2 = makeSubkeys(key24.subarray(8, 16));
    this.k3 = makeSubkeys(key24.subarray(16, 24));
  }

  encryptBlock(input: Uint8Array, inOffset = 0, out = new Uint8Array(8), outOffset = 0): Uint8Array {
    const t1 = new Uint8Array(8);
    const t2 = new Uint8Array(8);
    desCoreBlock(input, inOffset, this.k1, false, t1, 0);
    desCoreBlock(t1, 0, this.k2, true, t2, 0);
    desCoreBlock(t2, 0, this.k3, false, out, outOffset);
    return out;
  }

  decryptBlock(input: Uint8Array, inOffset = 0, out = new Uint8Array(8), outOffset = 0): Uint8Array {
    const t1 = new Uint8Array(8);
    const t2 = new Uint8Array(8);
    desCoreBlock(input, inOffset, this.k3, true, t1, 0);
    desCoreBlock(t1, 0, this.k2, false, t2, 0);
    desCoreBlock(t2, 0, this.k1, true, out, outOffset);
    return out;
  }

  encryptBuffer(data: Uint8Array): Uint8Array {
    if (data.length % 8 !== 0) {
      throw new Error(`3DES-ECB buffer must be multiple of 8 bytes, got ${data.length}`);
    }
    const out = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i += 8) {
      this.encryptBlock(data, i, out, i);
    }
    return out;
  }

  decryptBuffer(data: Uint8Array): Uint8Array {
    if (data.length % 8 !== 0) {
      throw new Error(`3DES-ECB buffer must be multiple of 8 bytes, got ${data.length}`);
    }
    const out = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i += 8) {
      this.decryptBlock(data, i, out, i);
    }
    return out;
  }
}

function oddParity(byte: number): number {
  let b = byte & 0xfe;
  let ones = 0;
  for (let i = 1; i < 8; i++) {
    if ((b >> i) & 1) ones++;
  }
  if (ones % 2 === 0) b |= 1;
  return b;
}

export function key7ToDesKey8(key7: Uint8Array): Uint8Array {
  if (key7.length !== 7) {
    throw new Error(`key7ToDesKey8 expects 7 bytes, got ${key7.length}`);
  }
  const b = key7;
  const raw = [
    b[0] & 0xfe,
    ((b[1] >> 1) & 0x7e) | ((b[0] << 7) & 0xff),
    ((b[2] >> 2) & 0x3e) | ((b[1] << 6) & 0xff),
    ((b[3] >> 3) & 0x1e) | ((b[2] << 5) & 0xff),
    ((b[4] >> 4) & 0x0e) | ((b[3] << 4) & 0xff),
    ((b[5] >> 5) & 0x06) | ((b[4] << 3) & 0xff),
    ((b[6] >> 6) & 0x02) | ((b[5] << 2) & 0xff),
    (b[6] << 1) & 0xff,
  ];
  return Uint8Array.from(raw, oddParity);
}

export function unpackBodyKey24(keyMaterial21: Uint8Array): Uint8Array {
  if (keyMaterial21.length !== 21) {
    throw new Error(`Expected 21-byte method-13 key material, got ${keyMaterial21.length}`);
  }
  const out = new Uint8Array(24);
  out.set(key7ToDesKey8(keyMaterial21.subarray(0, 7)), 0);
  out.set(key7ToDesKey8(keyMaterial21.subarray(7, 14)), 8);
  out.set(key7ToDesKey8(keyMaterial21.subarray(14, 21)), 16);
  return out;
}

function cryptMethod13Body(data: Uint8Array, seed: number, keyMaterial21: Uint8Array): Uint8Array {
  const cipher = new Des3Ecb(unpackBodyKey24(keyMaterial21));
  const out = new Uint8Array(data.length);
  const counter = new Uint8Array(8);
  const keystream = new Uint8Array(8);
  const view = new DataView(counter.buffer);

  for (let off = 0; off < data.length; off += 8) {
    const blockIdx = Math.floor(off / 8) % 0x400;
    counter.fill(0, 0, 4);
    view.setUint32(4, (seed + blockIdx) >>> 0, true);
    cipher.encryptBlock(counter, 0, keystream, 0);
    const limit = Math.min(8, data.length - off);
    for (let j = 0; j < limit; j++) {
      out[off + j] = data[off + j] ^ keystream[j];
    }
  }
  return out;
}

/**
 * Encrypts a TIXC0100 stream into a TI ZIP method-13 payload (40-byte TIEN0100 header + counter-mode 3DES deflated stream).
 */
export function encryptTixcToMethod13(
  tixc: Uint8Array,
  seed = DEFAULT_COUNTER_SEED,
  keyMaterial = DEFAULT_BODY_KEY_MATERIAL
): Uint8Array {
  const deflated = deflateSync(tixc, { level: 6 });

  const header = new Uint8Array(40);
  // "TIEN0100"
  header.set([0x54, 0x49, 0x45, 0x4e, 0x30, 0x31, 0x30, 0x30], 0);
  const view = new DataView(header.buffer);
  view.setUint32(8, 0x400, true);
  view.setUint32(12, seed >>> 0, true);
  header.set(keyMaterial, 16);
  // bytes 37..39 remain 0x00

  const headerCipher = new Des3Ecb(TI_HEADER_KEY);
  const encryptedHeader = headerCipher.encryptBuffer(header);
  const encryptedBody = cryptMethod13Body(deflated, seed, keyMaterial);

  const result = new Uint8Array(40 + encryptedBody.length);
  result.set(encryptedHeader, 0);
  result.set(encryptedBody, 40);
  return result;
}

/**
 * Decrypts a TI ZIP method-13 payload back to a TIXC0100 stream.
 */
export function decryptMethod13ToTixc(payload: Uint8Array): Uint8Array {
  if (payload.length < 40) {
    throw new Error("Method-13 payload shorter than 40-byte header");
  }
  const headerCipher = new Des3Ecb(TI_HEADER_KEY);
  const header = headerCipher.decryptBuffer(payload.subarray(0, 40));
  const magic = String.fromCharCode(...header.subarray(0, 8));
  if (magic !== "TIEN0100") {
    throw new Error(`Invalid method-13 header magic: ${magic}`);
  }
  const view = new DataView(header.buffer);
  const blockSize = view.getUint32(8, true);
  if (blockSize !== 0x400) {
    throw new Error(`Unsupported method-13 block size: 0x${blockSize.toString(16)}`);
  }
  const seed = view.getUint32(12, true);
  const keyMaterial = header.subarray(16, 37);
  const decrypted = cryptMethod13Body(payload.subarray(40), seed, keyMaterial);
  return inflateSync(decrypted);
}
