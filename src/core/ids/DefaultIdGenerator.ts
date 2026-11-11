/**
 * Default ID generator.
 *
 * Produces prefixed, URL-safe unique identifiers backed by crypto.randomUUID.
 * The UUID bytes are re-encoded as base62 (alphanumeric only: [0-9A-Za-z]),
 * yielding a 22-character slug that is safe for URLs, filenames, and identifiers
 * without any special characters.
 */

import { randomUUID } from 'crypto';
import type { IdGenerator } from '../contracts/IdGenerator.js';

/**
 * Base62 alphabet: 0-9, A-Z, a-z (62 symbols).
 * No special characters, no padding, no ambiguity.
 */
const BASE62_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const BASE62_LENGTH = 22; // ceil(128 / log2(62)) = 22

/**
 * Convert a UUID string (36 chars with dashes) to a 16-byte Uint8Array.
 */
function uuidToBytes(uuid: string): Uint8Array {
  // Strip dashes: "550e8400-e29b-41d4-a716-446655440000" -> "550e8400e29b41d4a716446655440000"
  const hex = uuid.replace(/-/g, '');
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/**
 * Encode 16 raw bytes as a 22-character base62 string.
 *
 * This is a deterministic positional base conversion: treat the 128 bits
 * as a BigInt, repeatedly divide by 62, and collect the remainders as
 * alphabet indices. The result is guaranteed to contain only characters
 * from the base62 alphabet (0-9, A-Z, a-z) — no special characters are
 * possible, so no rejection sampling is needed.
 */
function toBase62(bytes: Uint8Array): string {
  // Build a bigint from the bytes (big-endian).
  let n = 0n;
  for (let i = 0; i < bytes.length; i++) {
    n = (n << 8n) | BigInt(bytes[i]);
  }

  // Handle zero explicitly (otherwise the loop skips it).
  if (n === 0n) {
    return '0'.padStart(BASE62_LENGTH, '0');
  }

  const digits: string[] = [];
  while (n > 0n) {
    const remainder = Number(n % 62n);
    digits.push(BASE62_ALPHABET[remainder]);
    n = n / 62n;
  }

  // Reverse to get most-significant digit first.
  digits.reverse();

  // Left-pad with '0' to fixed 22 characters.
  const result = digits.join('');
  if (result.length < BASE62_LENGTH) {
    return '0'.repeat(BASE62_LENGTH - result.length) + result;
  }
  return result;
}

/**
 * Default IdGenerator implementation using random UUIDs with semantic prefixes.
 *
 * IDs are formatted as `<prefix><base62-slug>` where the slug is a 22-character
 * alphanumeric string derived from the UUID's 128 bits. Example:
 *   `rec0AfHzK2L9mPnQ4x7YrT`
 */
export class DefaultIdGenerator implements IdGenerator {
  generate(prefix?: string): string {
    const uuid = randomUUID();
    const bytes = uuidToBytes(uuid);
    const slug = toBase62(bytes);
    return prefix ? `${prefix}${slug}` : slug;
  }

  generateLogicalId(): string {
    return this.generate('log_');
  }

  generateRecordId(): string {
    return this.generate('rec_');
  }

  generateRelationshipId(): string {
    return this.generate('rel_');
  }

  generateLogicalRelationshipId(): string {
    return this.generate('lrel_');
  }

  generateNamespaceId(): string {
    return this.generate('ns_');
  }
}