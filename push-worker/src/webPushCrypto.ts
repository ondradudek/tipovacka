/**
 * Standardizované Web Push šifrování (RFC 8291 aes128gcm přes ECDH P-256 + HKDF + AES-128-GCM)
 * a podepisování VAPID hlaviček (JWT ES256) pomocí nativního Web Crypto API (Cloudflare Workers / Web).
 */

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlDecode(str: string): Uint8Array {
  const padding = '='.repeat((4 - (str.length % 4)) % 4);
  const base64 = (str + padding).replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((acc, a) => acc + a.length, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const arr of arrays) {
    result.set(arr, offset);
    offset += arr.length;
  }
  return result;
}

async function hmacSha256(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    key.buffer as ArrayBuffer,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, data.buffer as ArrayBuffer);
  return new Uint8Array(sig);
}

async function hkdfExtractAndExpand(
  salt: Uint8Array,
  ikm: Uint8Array,
  info: Uint8Array,
  length: number
): Promise<Uint8Array> {
  const prk = await hmacSha256(salt, ikm);
  const okm = await hmacSha256(prk, concatBytes(info, new Uint8Array([1])));
  return okm.slice(0, length);
}

/**
 * Vytvoří VAPID Authorization hlavičku (`vapid t=<jwt>, k=<publicKey>`).
 * Přijímá surový 32bajtový privátní klíč (base64url) a 65bajtový nekomprimovaný veřejný klíč (base64url).
 */
export async function buildVapidAuthHeader(params: {
  endpoint: string;
  subject: string;
  vapidPublicKey: string;
  vapidPrivateKey: string;
  expirationSeconds?: number;
}): Promise<string> {
  const audience = new URL(params.endpoint).origin;
  const exp = Math.floor(Date.now() / 1000) + (params.expirationSeconds ?? 12 * 3600);

  const headerB64 = base64UrlEncode(
    new TextEncoder().encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))
  );
  const payloadB64 = base64UrlEncode(
    new TextEncoder().encode(
      JSON.stringify({ aud: audience, exp, sub: params.subject })
    )
  );
  const unsignedToken = `${headerB64}.${payloadB64}`;

  const pubBytes = base64UrlDecode(params.vapidPublicKey);
  if (pubBytes.length !== 65 || pubBytes[0] !== 4) {
    throw new Error('VAPID public key musí být 65bajtový nekomprimovaný P-256 bod.');
  }

  const x = base64UrlEncode(pubBytes.slice(1, 33));
  const y = base64UrlEncode(pubBytes.slice(33, 65));
  const jwk: JsonWebKey = {
    kty: 'EC',
    crv: 'P-256',
    x,
    y,
    d: params.vapidPrivateKey,
  };

  const privateKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );

  const signatureBuf = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    privateKey,
    new TextEncoder().encode(unsignedToken)
  );

  const sigB64 = base64UrlEncode(new Uint8Array(signatureBuf));
  return `vapid t=${unsignedToken}.${sigB64}, k=${params.vapidPublicKey}`;
}

/**
 * Zašifruje payload podle RFC 8291 (Content-Encoding: aes128gcm) pro prohlížečové Push Endpointy.
 */
export async function encryptWebPushPayload(params: {
  payload: string;
  clientPublicKeyB64: string;
  clientAuthSecretB64: string;
}): Promise<Uint8Array> {
  const uaPublicBytes = base64UrlDecode(params.clientPublicKeyB64);
  const authSecret = base64UrlDecode(params.clientAuthSecretB64);

  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    uaPublicBytes.buffer as ArrayBuffer,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const serverKeyPair = (await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  )) as CryptoKeyPair;

  const serverPublicRaw = new Uint8Array(
    await crypto.subtle.exportKey('raw', serverKeyPair.publicKey)
  );

  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'ECDH', public: uaPublicKey },
      serverKeyPair.privateKey,
      256
    )
  );

  const keyInfo = concatBytes(
    new TextEncoder().encode('WebPush: info\0'),
    uaPublicBytes,
    serverPublicRaw
  );
  const ikm = await hkdfExtractAndExpand(authSecret, ecdhSecret, keyInfo, 32);

  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);

  const cek = await hkdfExtractAndExpand(
    salt,
    ikm,
    new TextEncoder().encode('Content-Encoding: aes128gcm\0'),
    16
  );
  const nonce = await hkdfExtractAndExpand(
    salt,
    ikm,
    new TextEncoder().encode('Content-Encoding: nonce\0'),
    12
  );

  const aesKey = await crypto.subtle.importKey(
    'raw',
    cek.buffer as ArrayBuffer,
    { name: 'AES-GCM' },
    false,
    ['encrypt']
  );

  const plaintext = concatBytes(
    new TextEncoder().encode(params.payload),
    new Uint8Array([0x02])
  );
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce.buffer as ArrayBuffer },
      aesKey,
      plaintext.buffer as ArrayBuffer
    )
  );

  // Hlavička RFC 8291: salt(16) || rs(4, 4096) || idlen(1, 65) || keyid(65)
  const header = new Uint8Array(21 + serverPublicRaw.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096, false);
  header[20] = serverPublicRaw.length;
  header.set(serverPublicRaw, 21);

  return concatBytes(header, ciphertext);
}
