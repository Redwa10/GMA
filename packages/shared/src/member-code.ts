/**
 * 31-character unambiguous alphabet (omits I, L, O, 0, 1).
 */
export const MEMBER_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789" as const;
export const MEMBER_CODE_LENGTH = 7 as const;
export const MEMBER_CODE_PREFIX = "M-" as const;
export const MEMBER_CODE_REGEX = /^M-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{7}$/;

const ALPHABET_LEN = MEMBER_CODE_ALPHABET.length; // 31
// Largest multiple of 31 strictly <= 256 (31 * 8 = 248) for unbiased rejection sampling.
const REJECTION_LIMIT = Math.floor(256 / ALPHABET_LEN) * ALPHABET_LEN;

export type RandomBytesFn = (length: number) => Uint8Array;

function defaultRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  const webCrypto = (
    globalThis as unknown as {
      crypto?: { getRandomValues(array: Uint8Array): Uint8Array };
    }
  ).crypto;
  if (!webCrypto || typeof webCrypto.getRandomValues !== "function") {
    throw new Error("Web Crypto getRandomValues is required to generate member codes");
  }
  webCrypto.getRandomValues(bytes);
  return bytes;
}

/**
 * Generate a member code in the format M-XXXXXXX using unbiased random sampling.
 */
export function generateMemberCode(randomBytes: RandomBytesFn = defaultRandomBytes): string {
  let suffix = "";
  while (suffix.length < MEMBER_CODE_LENGTH) {
    const batch = randomBytes(MEMBER_CODE_LENGTH * 2);
    for (const byte of batch) {
      if (byte >= REJECTION_LIMIT) {
        continue;
      }
      const ch = MEMBER_CODE_ALPHABET[byte % ALPHABET_LEN];
      if (ch !== undefined) {
        suffix += ch;
        if (suffix.length === MEMBER_CODE_LENGTH) {
          break;
        }
      }
    }
  }
  return `${MEMBER_CODE_PREFIX}${suffix}`;
}

/**
 * Validate a member code string against M-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{7}.
 */
export function isValidMemberCode(code: string): boolean {
  return MEMBER_CODE_REGEX.test(code);
}
