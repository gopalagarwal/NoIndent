/**
 * Base64 helpers used by the "Encode/Decode Base64" commands.
 *
 * Note: Base64 is an *encoding*, not encryption — it provides no secrecy.
 * These helpers accept standard and URL-safe Base64 and ignore whitespace.
 */

function normalizeBase64(text: string): string {
  let normalized = text
    .replace(/\s+/g, '')
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const remainder = normalized.length % 4;
  if (remainder === 1) {
    return '';
  }
  if (remainder > 0) {
    normalized += '='.repeat(4 - remainder);
  }
  return normalized;
}

export function encodeBase64(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64');
}

export function isValidBase64(text: string): boolean {
  const normalized = normalizeBase64(text);
  return normalized.length > 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(normalized);
}

export function decodeBase64(text: string): string {
  const normalized = normalizeBase64(text);
  if (!normalized || !/^[A-Za-z0-9+/]+={0,2}$/.test(normalized)) {
    throw new Error('Input is not valid Base64.');
  }
  return Buffer.from(normalized, 'base64').toString('utf8');
}
