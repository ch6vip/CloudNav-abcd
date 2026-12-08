const PREFIX = 'v1:';
const ITERATIONS = 100_000;
const enc = new TextEncoder();

const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const fromHex = (hex: string) => {
  if (hex.length % 2 || !/^[0-9a-fA-F]+$/.test(hex)) return null;
  return Uint8Array.from({ length: hex.length / 2 }, (_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16));
};
const eqBytes = (a: Uint8Array, b: Uint8Array) => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
};

const derivePbkdf2 = async (password: string, salt: Uint8Array, bits: number) => {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' }, key, bits)
  );
};

export const isHashedCategoryPassword = (v?: string): boolean =>
  typeof v === 'string' && v.startsWith(PREFIX);

export const hashCategoryPassword = async (password: string): Promise<string> => {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const derived = await derivePbkdf2(password, salt, 256);
  return `${PREFIX}${toHex(salt)}:${toHex(derived)}`;
};

export const verifyCategoryPassword = async (input: string, stored: string): Promise<boolean> => {
  if (!input || !stored) return false;
  if (stored.startsWith(PREFIX)) {
    if (!crypto?.subtle) return false;
    const [saltHex, hashHex] = stored.slice(PREFIX.length).split(':');
    const salt = saltHex ? fromHex(saltHex) : null;
    const expected = hashHex ? fromHex(hashHex) : null;
    if (!salt || !expected) return false;
    return eqBytes(await derivePbkdf2(input, salt, expected.length * 8), expected);
  }
  if (crypto?.subtle) {
    const [a, b] = await Promise.all([
      crypto.subtle.digest('SHA-256', enc.encode(input)),
      crypto.subtle.digest('SHA-256', enc.encode(stored)),
    ]);
    return eqBytes(new Uint8Array(a), new Uint8Array(b));
  }
  return input === stored;
};
