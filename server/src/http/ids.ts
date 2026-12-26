/**
 * Prefixed ULID identifiers (specs/01-architecture.md section 5).
 * 48-bit millisecond timestamp + 80 bits of randomness, Crockford base32,
 * 26 characters, monotonic within the same millisecond.
 */
import { randomBytes } from "node:crypto";

const ENCODING = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const TIME_LEN = 10;
const RANDOM_LEN = 16;

function encodeBase32(value: bigint, length: number): string {
  let out = "";
  let v = value;
  for (let i = 0; i < length; i += 1) {
    out = ENCODING[Number(v % 32n)] + out;
    v = v / 32n;
  }
  return out;
}

let lastTime = -1;
let lastRandom = 0n;

function randomBits(): bigint {
  const bytes = randomBytes(10);
  let value = 0n;
  for (const byte of bytes) value = (value << 8n) | BigInt(byte);
  return value;
}

/** Pure-ish ULID generator; `now` is injectable for tests. */
export function ulid(now: number = Date.now()): string {
  let rand: bigint;
  if (now === lastTime) {
    lastRandom += 1n;
    rand = lastRandom;
  } else {
    lastTime = now;
    rand = randomBits();
    lastRandom = rand;
  }
  return encodeBase32(BigInt(Math.max(0, Math.floor(now))), TIME_LEN) + encodeBase32(rand, RANDOM_LEN);
}

export type LocalIdPrefix = "job" | "root" | "img" | "ses" | "srv" | "skl" | "tle" | "req";

export function newId(prefix: LocalIdPrefix, now?: number): string {
  return `${prefix}_${ulid(now)}`;
}

export function isPrefixedId(value: unknown, prefix: LocalIdPrefix): boolean {
  return typeof value === "string" && new RegExp(`^${prefix}_[0-9A-HJKMNP-TV-Z]{26}$`).test(value);
}