const HASH_PREFIX = 'v1:';
const PBKDF2_ITERATIONS = 100_000;

const bytesToHex = (bytes: Uint8Array): string =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

const hexToBytes = (hex: string): Uint8Array | null => {
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
};

const constantTimeEqualBytes = (a: Uint8Array, b: Uint8Array): boolean => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
};

export const isHashedCategoryPassword = (value: string | undefined): boolean =>
  typeof value === 'string' && value.startsWith(HASH_PREFIX);

/**
 * 使用 PBKDF2-HMAC-SHA256 对目录密码进行加盐哈希（浏览器与 Cloudflare Workers 均可用）
 */
export const hashCategoryPassword = async (password: string): Promise<string> => {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Web Crypto API is unavailable in this environment');
  }
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return `${HASH_PREFIX}${bytesToHex(salt)}:${bytesToHex(new Uint8Array(derived))}`;
};

/**
 * 校验目录密码，兼容新的 PBKDF2 哈希（v1:<salt>:<hash>）及历史遗留明文
 */
export const verifyCategoryPassword = async (
  inputPassword: string,
  storedHashOrPlaintext: string
): Promise<boolean> => {
  if (!inputPassword || !storedHashOrPlaintext) return false;

  if (storedHashOrPlaintext.startsWith(HASH_PREFIX)) {
    if (typeof crypto === 'undefined' || !crypto.subtle) return false;
    const parts = storedHashOrPlaintext.slice(HASH_PREFIX.length).split(':');
    if (parts.length !== 2) return false;
    const salt = hexToBytes(parts[0]);
    const expected = hexToBytes(parts[1]);
    if (!salt || !expected) return false;

    const encoder = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      encoder.encode(inputPassword),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const derived = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt,
        iterations: PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      keyMaterial,
      expected.length * 8
    );
    return constantTimeEqualBytes(new Uint8Array(derived), expected);
  }

  // 兼容旧版明文存储，同样采用恒定时间 SHA-256 比对
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoder = new TextEncoder();
    const [a, b] = await Promise.all([
      crypto.subtle.digest('SHA-256', encoder.encode(inputPassword)),
      crypto.subtle.digest('SHA-256', encoder.encode(storedHashOrPlaintext)),
    ]);
    return constantTimeEqualBytes(new Uint8Array(a), new Uint8Array(b));
  }

  return inputPassword === storedHashOrPlaintext;
};
