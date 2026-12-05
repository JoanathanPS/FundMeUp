import { createHash } from "node:crypto";

/**
 * IPFS CIDv1 for raw bytes: multibase 'b' (base32 lower) + version 1 + codec raw (0x55)
 * + multihash sha2-256 (0x12, 32 bytes). Same CID `ipfs add --cid-version 1 --raw-leaves`
 * produces for a single-block file, so links stay valid if the file is pinned later.
 */
const ALPHABET = "abcdefghijklmnopqrstuvwxyz234567";

function base32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function cidV1Raw(bytes: Uint8Array): string {
  const digest = createHash("sha256").update(bytes).digest();
  const prefix = Uint8Array.from([0x01, 0x55, 0x12, 0x20]);
  const full = new Uint8Array(prefix.length + digest.length);
  full.set(prefix);
  full.set(digest, prefix.length);
  return "b" + base32(full);
}

export const toUri = (cid: string) => `ipfs://${cid}`;
export const fromUri = (uri: string | null | undefined): string | null =>
  uri?.startsWith("ipfs://") ? uri.slice(7) : null;
