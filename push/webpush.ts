// إرسال إشعارات الويب (Web Push) بلا مكتبات: توقيع VAPID (RFC 8292) وتشفير المحتوى aes128gcm (RFC 8291).
// يعمل في Cloudflare Workers وفي Node 22 لأنه يعتمد على WebCrypto فقط.

const enc = new TextEncoder();

export function b64u(data: ArrayBuffer | Uint8Array): string {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64u(s: string): Uint8Array<ArrayBuffer> {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

export function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export interface VapidKeys {
  /** المفتاح العام بصيغة raw (65 بايت) مرمّزاً base64url، وهو ما يمرّره التطبيق إلى pushManager.subscribe */
  publicKey: string;
  privateJwk: JsonWebKey;
}

export interface PushSubscriptionJSON {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export async function generateVapidKeys(): Promise<VapidKeys> {
  const kp = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const raw = (await crypto.subtle.exportKey('raw', kp.publicKey)) as ArrayBuffer;
  const jwk = (await crypto.subtle.exportKey('jwk', kp.privateKey)) as JsonWebKey;
  return { publicKey: b64u(raw), privateJwk: jwk };
}

/** ترويسة Authorization لخدمة الإشعارات (آبل وجوجل وموزيلا). */
export async function vapidAuthorization(endpoint: string, keys: VapidKeys, subject: string, now = Date.now()): Promise<string> {
  const header = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  // آبل ترفض صلاحية أطول من يوم
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject };
  const body = b64u(enc.encode(JSON.stringify(claims)));
  const key = await crypto.subtle.importKey('jwk', keys.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  // WebCrypto يعيد التوقيع بصيغة r||s (64 بايت)، وهي الصيغة التي يطلبها JWT
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${header}.${body}`));
  return `vapid t=${header}.${body}.${b64u(sig)}, k=${keys.publicKey}`;
}

/** مفتاح الجهاز نقطة حقيقية على المنحنى P-256؟ غير ذلك يُرفض عند التسجيل بدل أن يفشل كل إرسال إليه. */
export async function validDeviceKey(p256dh: string): Promise<boolean> {
  try {
    await crypto.subtle.importKey('raw', fromB64u(p256dh), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    return true;
  } catch {
    return false;
  }
}

async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

/** تشفير المحتوى لجهاز واحد بمفتاحيه p256dh و auth (سجل واحد، aes128gcm). */
export async function encryptPayload(sub: PushSubscriptionJSON, plaintext: Uint8Array, opts: { salt?: Uint8Array<ArrayBuffer>; local?: CryptoKeyPair } = {}) {
  const uaPublic = fromB64u(sub.keys.p256dh);
  const authSecret = fromB64u(sub.keys.auth);
  const local = opts.local ?? ((await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair);
  const localPublic = new Uint8Array((await crypto.subtle.exportKey('raw', local.publicKey)) as ArrayBuffer);
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey } as unknown as Parameters<SubtleCrypto['deriveBits']>[0], local.privateKey, 256));

  const ikm = await hkdf(authSecret, shared, concat(enc.encode('WebPush: info\0'), uaPublic, localPublic), 32);
  const salt = opts.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);

  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  // 0x02 = فاصل السجل الأخير
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(plaintext, new Uint8Array([2]))));

  const header = new Uint8Array(16 + 4 + 1 + localPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = localPublic.length;
  header.set(localPublic, 21);
  return concat(header, cipher);
}

/** يرسل إشعاراً ويعيد رمز الاستجابة. 404 و410 يعنيان أن الاشتراك انتهى ويجب حذفه. */
export async function sendPush(sub: PushSubscriptionJSON, payload: unknown, keys: VapidKeys, subject: string, ttlSeconds = 3600): Promise<number> {
  return (await sendPushDetailed(sub, payload, keys, subject, ttlSeconds)).status;
}

/** مثل sendPush، ويعيد معه سبب الرفض كما كتبته خدمة الإشعارات (مثل BadJwtToken من آبل) للسجلات. */
export async function sendPushDetailed(sub: PushSubscriptionJSON, payload: unknown, keys: VapidKeys, subject: string, ttlSeconds = 3600): Promise<{ status: number; reason: string }> {
  const body = await encryptPayload(sub, enc.encode(JSON.stringify(payload)));
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidAuthorization(sub.endpoint, keys, subject),
      TTL: String(ttlSeconds),
      Urgency: 'high',
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
    },
    body,
    // خدمات الإشعارات لا تحوّل الطلب؛ ولا ننتظر خدمة معلّقة حتى لا يتأخر الأذان عن بقية الأجهزة
    redirect: 'manual',
    signal: AbortSignal.timeout(10_000),
  });
  const reason = res.ok ? '' : (await res.text().catch(() => '')).slice(0, 200);
  return { status: res.status, reason };
}
