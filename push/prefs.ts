// التحقق مما يرسله التطبيق، وحساب التنبيه القادم لكل مشترك. منطق خالص يُختبر في tests/push.test.ts.
import { planAlerts, type AlertSettings, type PlannedAlert } from '../src/lib/alerts';
import { coarse, METHODS, type PrayerConfig } from '../src/lib/prayer';
import { fromB64u, type PushSubscriptionJSON } from './webpush';

export interface Prefs {
  prayer: PrayerConfig;
  alerts: AlertSettings;
  place: string;
}

export function nextAlert(prefs: Prefs, from: Date): PlannedAlert | null {
  return planAlerts(prefs.prayer, prefs.alerts, prefs.place, from, 1)[0] ?? null;
}

export function payloadFor(a: PlannedAlert) {
  return { title: a.title, body: a.body, tag: String(a.id), kind: a.kind };
}

export interface AlertPayload {
  title: string;
  body: string;
  tag: string;
  kind?: PlannedAlert['kind'];
}

/** الصفحة التي تُفتح عند الضغط على الإشعار */
const APP_URL = 'https://sakeenahapp.net/';

/**
 * الرسالة كما تُرسل للجهاز، بصيغتين معاً:
 * - `web_push: 8030` (Declarative Web Push، iOS 18.4 فأحدث): يعرض النظام الإشعار بنفسه دون تشغيل عامل الخدمة،
 *   فلا يضيع إن حذفه الآيفون أو لم يشغّله.
 * - title/body/tag/kind في الأعلى: لما لا يعرف الصيغة الأولى، ويعرضها public/push-sw.js كالسابق.
 */
export function pushMessage(p: AlertPayload) {
  return {
    ...p,
    web_push: 8030,
    notification: { title: p.title, body: p.body, tag: p.tag, lang: 'ar', dir: 'rtl', silent: false, navigate: APP_URL },
  };
}

// ——— التحقق من المدخلات ———

export const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const FARD = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const;
const KEYS = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'] as const;

/**
 * خدمات الإشعارات التي تعطيها المتصفحات فعلاً: آبل، وجوجل (كروم وأندرويد)، وموزيلا، ومايكروسوفت.
 * أي عنوان آخر يُرفض، وإلا استطاع أي شخص أن يجعل خادمنا يرسل طلبات إلى موقع يختاره هو.
 */
const PUSH_HOSTS = [/^([a-z0-9-]+\.)*push\.apple\.com$/, /^(fcm|android)\.googleapis\.com$/, /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)+notify\.windows\.com$/];

export function isPushEndpoint(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.port && !u.username && !u.password && PUSH_HOSTS.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
}

export function parseSubscription(v: unknown): PushSubscriptionJSON | null {
  if (!isObj(v) || typeof v.endpoint !== 'string' || v.endpoint.length > 1024 || !isObj(v.keys)) return null;
  const { p256dh, auth } = v.keys;
  if (typeof p256dh !== 'string' || typeof auth !== 'string' || p256dh.length > 200 || auth.length > 100) return null;
  try {
    if (!isPushEndpoint(v.endpoint)) return null;
    // مفتاح الجهاز نقطة على المنحنى P-256 (65 بايت) وسرّه 16 بايت
    if (fromB64u(p256dh).length !== 65 || fromB64u(auth).length !== 16) return null;
  } catch {
    return null;
  }
  return { endpoint: v.endpoint, keys: { p256dh, auth } };
}

export function parsePrefs(v: unknown): Prefs | null {
  if (!isObj(v) || !isObj(v.prayer) || !isObj(v.alerts)) return null;
  const p = v.prayer;
  const a = v.alerts;
  if (!isNum(p.lat, -90, 90) || !isNum(p.lng, -180, 180) || typeof p.tz !== 'string' || p.tz.length > 64) return null;
  try {
    new Intl.DateTimeFormat('en', { timeZone: p.tz });
  } catch {
    return null;
  }
  if (!METHODS.some((m) => m.key === p.method) || (p.madhab !== 'shafi' && p.madhab !== 'hanafi') || !isObj(p.adjust)) return null;
  const adjust = {} as PrayerConfig['adjust'];
  for (const k of KEYS) {
    const n = p.adjust[k] ?? 0;
    if (!isNum(n, -60, 60)) return null;
    adjust[k] = n;
  }
  if (!isObj(a.atAdhan) || !isObj(a.iqama) || !isObj(a.iqamaMinutes)) return null;
  const alerts: AlertSettings = { enabled: a.enabled === true, atAdhan: {} as AlertSettings['atAdhan'], iqama: {} as AlertSettings['iqama'], iqamaMinutes: {} as AlertSettings['iqamaMinutes'] };
  for (const k of FARD) {
    alerts.atAdhan[k] = a.atAdhan[k] === true;
    alerts.iqama[k] = a.iqama[k] === true;
    const m = a.iqamaMinutes[k];
    alerts.iqamaMinutes[k] = isNum(m, 1, 60) ? Math.round(m) : 20;
  }
  const place = typeof v.place === 'string' ? v.place.slice(0, 80) : '';
  return {
    prayer: { lat: coarse(p.lat), lng: coarse(p.lng), tz: p.tz, method: p.method as PrayerConfig['method'], madhab: p.madhab, adjust },
    alerts,
    place,
  };
}

