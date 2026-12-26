import { describe, expect, it } from 'vitest';
import { DEFAULT_ALERTS } from '../src/lib/alerts';
import { isPushEndpoint, nextAlert, parsePrefs, parseSubscription, payloadFor, pushMessage } from '../push/prefs';
import { b64u, concat, encryptPayload, fromB64u, generateVapidKeys, validDeviceKey, vapidAuthorization } from '../push/webpush';

const enc = new TextEncoder();

async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, len: number) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
}

/** جهة الاستقبال (المتصفح) كما في RFC 8291، لنتأكد أن التشفير يُفك */
async function decrypt(body: Uint8Array<ArrayBuffer>, ua: CryptoKeyPair, auth: Uint8Array<ArrayBuffer>) {
  const salt = body.slice(0, 16);
  const rs = new DataView(body.buffer).getUint32(16);
  const idlen = body[20];
  const asPublic = body.slice(21, 21 + idlen);
  const cipher = body.slice(21 + idlen);
  const uaPublic = new Uint8Array((await crypto.subtle.exportKey('raw', ua.publicKey)) as ArrayBuffer);
  const asKey = await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, ua.privateKey, 256));
  const ikm = await hkdf(auth, shared, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, cipher));
  return { rs, idlen, plain };
}

describe('Web Push', () => {
  it('يشفّر المحتوى بحيث يفكه المتصفح (RFC 8291)', async () => {
    const ua = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
    const auth = crypto.getRandomValues(new Uint8Array(16));
    const p256dh = b64u((await crypto.subtle.exportKey('raw', ua.publicKey)) as ArrayBuffer);
    const msg = JSON.stringify({ title: 'حان وقت صلاة الفجر', body: 'الله أكبر، الله أكبر' });
    const body = await encryptPayload({ endpoint: 'https://web.push.apple.com/x', keys: { p256dh, auth: b64u(auth) } }, enc.encode(msg));
    const { rs, idlen, plain } = await decrypt(body, ua, auth);
    expect(rs).toBe(4096);
    expect(idlen).toBe(65);
    expect(plain[plain.length - 1]).toBe(2);
    expect(new TextDecoder().decode(plain.slice(0, -1))).toBe(msg);
  });

  it('يوقّع VAPID بمفتاح يتحقق منه الخادم', async () => {
    const keys = await generateVapidKeys();
    expect(fromB64u(keys.publicKey)).toHaveLength(65);
    const now = Date.UTC(2026, 11, 10);
    const h = await vapidAuthorization('https://web.push.apple.com/QW1h/abc', keys, 'https://example.org/support', now);
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(h)!;
    expect(m[4]).toBe(keys.publicKey);
    const claims = JSON.parse(new TextDecoder().decode(fromB64u(m[2])));
    expect(claims).toEqual({ aud: 'https://web.push.apple.com', exp: now / 1000 + 12 * 3600, sub: 'https://example.org/support' });
    const pub = await crypto.subtle.importKey('raw', fromB64u(keys.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, fromB64u(m[3]), enc.encode(`${m[1]}.${m[2]}`));
    expect(ok).toBe(true);
  });
});

describe('ما يرسله التطبيق لخادم الإشعارات', () => {
  const prayer = { lat: 18.2164, lng: 42.5053, tz: 'Asia/Riyadh', method: 'UmmAlQura', madhab: 'shafi', adjust: { fajr: 0, sunrise: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 } };
  const body = { prayer, alerts: { ...DEFAULT_ALERTS, enabled: true }, place: 'أبها' };

  it('يقبل إعدادات صحيحة ويرفض الغريبة', () => {
    expect(parsePrefs(body)?.place).toBe('أبها');
    expect(parsePrefs({ ...body, prayer: { ...prayer, tz: 'Not/AZone' } })).toBeNull();
    expect(parsePrefs({ ...body, prayer: { ...prayer, method: 'Evil' } })).toBeNull();
    expect(parsePrefs({ ...body, prayer: { ...prayer, lat: 200 } })).toBeNull();
    expect(parseSubscription({ endpoint: 'http://x', keys: { p256dh: 'a', auth: 'b' } })).toBeNull();
    expect(parseSubscription({ endpoint: 'https://web.push.apple.com/x', keys: { p256dh: 'a', auth: 'b' } })).toBeNull();
    const p256dh = b64u(new Uint8Array(65).fill(4));
    const auth = b64u(new Uint8Array(16));
    expect(parseSubscription({ endpoint: 'https://web.push.apple.com/x', keys: { p256dh, auth } })).not.toBeNull();
  });

  it('لا يرسل إلا لخدمات الإشعارات المعروفة', () => {
    for (const ok of ['https://web.push.apple.com/QAbc', 'https://fcm.googleapis.com/fcm/send/abc:def', 'https://fcm.googleapis.com/wp/abc', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-by3p.notify.windows.com/w/?token=x'])
      expect(isPushEndpoint(ok), ok).toBe(true);
    for (const bad of ['http://web.push.apple.com/x', 'https://evil.com/x', 'https://127.0.0.1/x', 'https://web.push.apple.com.evil.com/x', 'https://evilpush.apple.com/x', 'https://web.push.apple.com@evil.com/x', 'https://web.push.apple.com:8443/x', 'https://storage.googleapis.com/x', 'not a url'])
      expect(isPushEndpoint(bad), bad).toBe(false);
  });

  it('لا يحفظ الموقع الدقيق: يقرّبه إلى نحو كيلومتر، ولا يتغير الأذان أكثر من دقيقة', () => {
    const exact = { ...prayer, lat: 18.216432, lng: 42.505361 };
    const p = parsePrefs({ ...body, prayer: exact })!;
    expect([p.prayer.lat, p.prayer.lng]).toEqual([18.22, 42.51]);
    const from = new Date('2026-12-10T17:00:00Z');
    const a = nextAlert(p, from)!.at.getTime();
    const b = nextAlert({ ...p, prayer: { ...p.prayer, lat: exact.lat, lng: exact.lng } }, from)!.at.getTime();
    expect(Math.abs(a - b)).toBeLessThanOrEqual(60_000);
  });

  it('يرفض مفتاح جهاز ليس على المنحنى', async () => {
    const kp = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
    expect(await validDeviceKey(b64u((await crypto.subtle.exportKey('raw', kp.publicKey)) as ArrayBuffer))).toBe(true);
    expect(await validDeviceKey(b64u(new Uint8Array(65).fill(4)))).toBe(false);
  });

  it('يحسب التنبيه القادم: بعد عشاء أبها يأتي فجر اليوم التالي', () => {
    const prefs = parsePrefs(body)!;
    const a = nextAlert(prefs, new Date('2026-12-10T17:00:00Z'))!; // الثامنة مساءً بتوقيت الرياض
    expect(a.prayer).toBe('fajr');
    expect(a.title).toBe('حان وقت صلاة الفجر');
    expect(a.at.toISOString().slice(0, 10)).toBe('2026-12-11');
    const b = nextAlert(prefs, new Date(a.at.getTime() + 1000))!;
    expect(b.prayer).toBe('dhuhr');
    expect(nextAlert({ ...prefs, alerts: { ...prefs.alerts, enabled: false } }, new Date())).toBeNull();
  });

  it('رسالة الأذان يعرضها الآيفون بنفسه، وتبقى مفهومة لعامل الخدمة الحالي', () => {
    const p = payloadFor(nextAlert(parsePrefs(body)!, new Date('2026-12-10T17:00:00Z'))!);
    const m = pushMessage(p);
    expect(m).toMatchObject(p);
    // الشروط التي يعتبر بها المتصفح الرسالة تصريحية (Push API §3.3)
    expect(m.web_push).toBe(8030);
    expect(m.notification.title).toBe('حان وقت صلاة الفجر');
    expect(m.notification.body).toBe(p.body);
    expect(new URL(m.notification.navigate).origin).toBe('https://sakeenahapp.net');
  });
});
