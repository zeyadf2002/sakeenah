// إشعارات الأذان في نسخة المتصفح (وأهمها آيفون من الشاشة الرئيسية) عبر Web Push.
// المتصفح لا يجدول إشعاراً بنفسه، فيسجّل التطبيق اشتراكه مع الموقع وإعدادات التنبيه في خادم سكينة
// (push/worker.ts على Cloudflare)، ويرسل الخادم الإشعار عند دخول الوقت ولو كان التطبيق مغلقاً.
import type { AlertSettings } from './alerts';
import { isNative } from './native';
import type { PrayerConfig } from './prayer';

/** عنوان خادم الإشعارات. يُضبط في ملف .env.production (VITE_PUSH_URL) بعد نشر الخادم. */
export const PUSH_URL = ((import.meta.env.VITE_PUSH_URL as string | undefined) ?? '').replace(/\/+$/, '');

export interface PushPrefs {
  prayer: PrayerConfig;
  alerts: AlertSettings;
  place: string;
}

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

async function registration(timeoutMs = 8000): Promise<ServiceWorkerRegistration | null> {
  if (!nav?.serviceWorker) return null;
  return Promise.race([nav.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), timeoutMs))]);
}

async function post(path: string, body: unknown) {
  const res = await fetch(PUSH_URL + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`push ${path}: ${res.status}`);
  return res.json() as Promise<Record<string, unknown>>;
}

let publicKey: string | null = null;
async function vapidKey(): Promise<string> {
  if (publicKey) return publicKey;
  const res = await fetch(PUSH_URL + '/vapid');
  if (!res.ok) throw new Error('vapid');
  publicKey = ((await res.json()) as { publicKey: string }).publicKey;
  return publicKey;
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
 */
export async function enablePush(prefs: PushPrefs): Promise<{ state: PushState; next?: string | null }> {
  if (!pushAvailable()) return { state: await pushState() };
  const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (perm !== 'granted') return { state: perm === 'denied' ? 'denied' : 'off' };
  const reg = await registration();
  if (!reg) throw new Error('no service worker');
  const key = b64uToBytes(await vapidKey());
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub, key)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const r = await post('/subscribe', { subscription: sub.toJSON(), ...prefs });
  active = true;
  return { state: 'on', next: (r.next as string | null) ?? null };
}

/** يرسل الإعدادات الجديدة للخادم إن كان الجهاز مسجلاً (بلا طلب إذن). */
export async function syncPush(prefs: PushPrefs): Promise<void> {
  if (!pushAvailable() || Notification.permission !== 'granted') return;
  const sub = await (await registration(3000))?.pushManager.getSubscription();
  active = !!sub;
  if (!sub) return;
  if (prefs.alerts.enabled) await post('/subscribe', { subscription: sub.toJSON(), ...prefs });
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

/** إشعار تجريبي فوري من الخادم */
export async function testPush(): Promise<boolean> {
  const sub = await (await registration(3000))?.pushManager.getSubscription();
  if (!sub) return false;
  const r = await post('/test', { subscription: sub.toJSON() });
  return typeof r.status === 'number' && r.status < 300;
}
