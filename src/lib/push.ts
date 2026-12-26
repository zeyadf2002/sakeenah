// إشعارات الأذان في نسخة المتصفح (وأهمها آيفون من الشاشة الرئيسية) عبر Web Push.
// المتصفح لا يجدول إشعاراً بنفسه، فيسجّل التطبيق اشتراكه مع الموقع وإعدادات التنبيه في خادم سكينة
// (push/worker.ts على Cloudflare)، ويرسل الخادم الإشعار عند دخول الوقت ولو كان التطبيق مغلقاً.
import type { AlertSettings } from './alerts';
import { isNative } from './native';
import { coarse, type PrayerConfig } from './prayer';

/** عنوان خادم الإشعارات. يُضبط في ملف .env.production (VITE_PUSH_URL) بعد نشر الخادم. */
export const PUSH_URL = ((import.meta.env.VITE_PUSH_URL as string | undefined) ?? '').replace(/\/+$/, '');

export interface PushPrefs {
  prayer: PrayerConfig;
  alerts: AlertSettings;
  place: string;
}

/** ما يُرسل للخادم: الموقع مقرّب إلى نحو كيلومتر، ولا يغادر الجهازَ الموقعُ الدقيق */
export const outgoing = (p: PushPrefs): PushPrefs => ({ ...p, prayer: { ...p.prayer, lat: coarse(p.prayer.lat), lng: coarse(p.prayer.lng) } });

const nav = typeof navigator !== 'undefined' ? navigator : undefined;

export const isIOS = !!nav && (/iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1));

/** مفتوح من أيقونة الشاشة الرئيسية (آيفون لا يسمح بالإشعارات إلا هكذا) */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(display-mode: standalone)').matches || (nav as Navigator & { standalone?: boolean })?.standalone === true;
}

/** هل يستطيع هذا المتصفح استقبال إشعارات والتطبيق مغلق؟ */
export function pushAvailable(): boolean {
  return !isNative && !!PUSH_URL && !!nav && 'serviceWorker' in nav && typeof window !== 'undefined' && 'PushManager' in window && 'Notification' in window;
}

export type PushState =
  | 'off' // لم يُفعّل بعد على هذا الجهاز
  | 'on' // مفعّل: تصل الإشعارات والتطبيق مغلق
  | 'denied' // المستخدم منع الإشعارات
  | 'needs-home-screen' // آيفون في سفاري: يجب فتحه من الشاشة الرئيسية
  | 'unsupported';

/** سبب فشل التفعيل، لتظهر للمستخدم رسالة تصف المشكلة الحقيقية بدل «الإنترنت» دائماً */
export class PushError extends Error {
  constructor(public reason: 'not-ready' | 'push-service' | 'server') {
    super(reason);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * عامل الخدمة جاهز. بعد إضافة التطبيق للشاشة الرئيسية يحفظ عامل الخدمة ملفات التطبيق كلها (القرآن والخطوط
 * والأصوات، عدة ميغابايت) قبل أن يصبح فعّالاً، وقد يأخذ ذلك دقيقة على شبكة الجوال؛ والاشتراك لا يُقبل قبلها.
 */
async function registration(timeoutMs = 8000): Promise<ServiceWorkerRegistration | null> {
  if (!nav?.serviceWorker) return null;
  return Promise.race([nav.serviceWorker.ready, sleep(timeoutMs).then(() => null)]);
}

async function fetchWithTimeout(url: string, init: RequestInit = {}, ms = 10_000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctl.signal });
  } finally {
    clearTimeout(t);
  }
}

/** طلب للخادم مع إعادة المحاولة: الشبكة على الجوال تتقطع، وأول طلب للخادم بعد خموله قد يتأخر */
async function post(path: string, body: unknown, tries = 3) {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetchWithTimeout(PUSH_URL + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (res.ok) return (await res.json()) as Record<string, unknown>;
      last = new Error(`push ${path}: ${res.status}`);
      if (res.status >= 400 && res.status < 500) break; // خطأ في الطلب نفسه: لا فائدة من التكرار
    } catch (e) {
      last = e;
    }
    if (i < tries - 1) await sleep(1000 * (i + 1));
  }
  throw last;
}

const KEY_STORE = 'sakeenah:vapid';
let publicKey: string | null = null;

/** مفتاح الخادم العام. يُحفظ على الجهاز حتى لا يحتاج زر التفعيل أي طلب شبكة قبل الاشتراك. */
async function vapidKey(): Promise<string> {
  if (publicKey) return publicKey;
  try {
    const stored = localStorage.getItem(KEY_STORE);
    if (stored) return (publicKey = stored);
  } catch {
    /* لا تخزين */
  }
  let last: unknown;
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetchWithTimeout(PUSH_URL + '/vapid');
      if (res.ok) {
        publicKey = ((await res.json()) as { publicKey: string }).publicKey;
        try {
          localStorage.setItem(KEY_STORE, publicKey);
        } catch {
          /* لا تخزين */
        }
        return publicKey;
      }
      last = new Error(`vapid ${res.status}`);
    } catch (e) {
      last = e;
    }
    await sleep(1000 * (i + 1));
  }
  throw last;
}

/** يُستدعى عند فتح التطبيق: يجهّز المفتاح مسبقاً */
export function preloadPush() {
  if (pushAvailable()) vapidKey().catch(() => undefined);
}

function b64uToBytes(s: string): Uint8Array<ArrayBuffer> {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

function sameKey(sub: PushSubscription, key: Uint8Array): boolean {
  const k = sub.options?.applicationServerKey;
  if (!k) return true; // بعض المتصفحات لا تعيده؛ نفترض أنه نفسه
  const a = new Uint8Array(k);
  return a.length === key.length && a.every((v, i) => v === key[i]);
}

/** آخر حالة معروفة، حتى لا يكرر التطبيق إشعار المتصفح إن كان الخادم سيرسله */
let active = false;
export const pushActive = () => active;

export async function pushState(): Promise<PushState> {
  if (!pushAvailable()) return isIOS && !isNative && !!PUSH_URL && !isStandalone() ? 'needs-home-screen' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission !== 'granted') return 'off';
  const reg = await registration(3000);
  const sub = await reg?.pushManager.getSubscription();
  active = !!sub;
  return sub ? 'on' : 'off';
}

/**
 * يطلب الإذن ويسجّل الجهاز. يجب أن يُستدعى مباشرة من ضغطة زر: سفاري يرفض طلب الإذن بعد أي انتظار آخر.
 * `onWaiting` يُستدعى إن كان التطبيق ما زال يجهّز نفسه (حفظ ملفاته) قبل أن يقبل الاشتراك.
 */
export async function enablePush(prefs: PushPrefs, onWaiting?: () => void): Promise<{ state: PushState; next?: string | null }> {
  if (!pushAvailable()) return { state: await pushState() };
  const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (perm !== 'granted') return { state: perm === 'denied' ? 'denied' : 'off' };

  let reg = await registration(1500);
  if (!reg) {
    onWaiting?.();
    reg = await registration(90_000);
  }
  if (!reg) throw new PushError('not-ready');

  let key: Uint8Array<ArrayBuffer>;
  try {
    key = b64uToBytes(await vapidKey());
  } catch {
    throw new PushError('server');
  }

  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub, key)) {
    await sub.unsubscribe().catch(() => undefined);
    sub = null;
  }
  // خدمة آبل للإشعارات ترفض أحياناً أول طلب: نعيد مرتين
  for (let i = 0; !sub && i < 3; i++) {
    try {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    } catch (e) {
      if (i === 2) {
        console.warn('push subscribe', e);
        throw new PushError('push-service');
      }
      await sleep(1500 * (i + 1));
    }
  }
  active = true; // صار للجهاز اشتراك؛ إن فشل إبلاغ الخادم الآن يعاد عند فتح التطبيق القادم (syncPush)
  try {
    const r = await post('/subscribe', { subscription: sub!.toJSON(), ...outgoing(prefs) });
    return { state: 'on', next: (r.next as string | null) ?? null };
  } catch {
    throw new PushError('server');
  }
}

/** يرسل الإعدادات الجديدة للخادم إن كان الجهاز مسجلاً (بلا طلب إذن). */
export async function syncPush(prefs: PushPrefs): Promise<void> {
  if (!pushAvailable() || Notification.permission !== 'granted') return;
  const sub = await (await registration(3000))?.pushManager.getSubscription();
  active = !!sub;
  if (!sub) return;
  if (prefs.alerts.enabled) await post('/subscribe', { subscription: sub.toJSON(), ...outgoing(prefs) });
  else await post('/unsubscribe', { subscription: sub.toJSON() });
}

export async function disablePush(): Promise<void> {
  if (!pushAvailable()) return;
  const sub = await (await registration(3000))?.pushManager.getSubscription();
  active = false;
  if (!sub) return;
  await post('/unsubscribe', { subscription: sub.toJSON() }).catch(() => undefined);
  await sub.unsubscribe().catch(() => undefined);
}

/**
 * إشعار تجريبي من الخادم. بلا تأخير يصل فوراً والتطبيق مفتوح؛ مع `delaySeconds` يرسله الخادم من طريق الأذان
 * نفسه بعد المدة، ليقفل المستخدم التطبيق ويتأكد أن الإشعار يصل كما سيصل الأذان.
 */
export async function testPush(delaySeconds = 0): Promise<{ ok: boolean; next: string | null; lastAt: string | null }> {
  const sub = await (await registration(3000))?.pushManager.getSubscription();
  if (!sub) return { ok: false, next: null, lastAt: null };
  const r = await post('/test', { subscription: sub.toJSON(), delay: delaySeconds });
  const str = (v: unknown) => (typeof v === 'string' ? v : null);
  return { ok: typeof r.status === 'number' && r.status < 300, next: str(r.next), lastAt: str(r.lastAt) };
}
