// الربط مع الجوال (آيفون وأندرويد) عبر Capacitor. في المتصفح تعود هذه الدوال بقيم بديلة.
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { PlannedAlert } from './alerts';

export const platform = Capacitor.getPlatform() as 'ios' | 'android' | 'web';
export const isNative = platform !== 'web';

/** آيفون يقبل 64 تنبيهاً مجدولاً كحد أقصى؛ أندرويد يتحمل أكثر. */
export const MAX_SCHEDULED = platform === 'ios' ? 60 : 140;

// صوت القناة في أندرويد لا يتغير بعد إنشائها، فكل صوت أذان جديد يحتاج معرّف قناة جديداً
const CHANNEL_ADHAN = 'adhan-haram-cc';
const CHANNEL_IQAMA = 'iqama';
/** قنوات من نسخ سابقة تُحذف حتى لا تظهر مكررة في إعدادات الجوال */
const OLD_CHANNELS = ['adhan-takbeer', 'adhan-reminder', 'adhan-makkah', 'adhan-makkah-2'];

export type AlertPermission = 'granted' | 'denied' | 'prompt' | 'unsupported';

export async function checkAlertPermission(): Promise<AlertPermission> {
  if (!isNative) return 'unsupported';
  const p = await LocalNotifications.checkPermissions();
  return p.display === 'granted' ? 'granted' : p.display === 'denied' ? 'denied' : 'prompt';
}

/** يطلب إذن الإشعارات، وفي أندرويد إذن «المنبهات الدقيقة» حتى يأتي التنبيه في دقيقته. */
export async function requestAlertPermission(): Promise<AlertPermission> {
  if (!isNative) return 'unsupported';
  const p = await LocalNotifications.requestPermissions();
  if (p.display !== 'granted') return 'denied';
  if (platform === 'android') {
    const exact = await LocalNotifications.checkExactNotificationSetting();
    if (exact.exact_alarm !== 'granted') await LocalNotifications.changeExactNotificationSetting();
  }
  return 'granted';
}

/** هل تأتي تنبيهات أندرويد في وقتها بالضبط؟ (إذا لا، قد تتأخر دقائق عند توفير الطاقة) */
export async function exactAlarmsAllowed(): Promise<boolean> {
  if (platform !== 'android') return true;
  return (await LocalNotifications.checkExactNotificationSetting()).exact_alarm === 'granted';
}

export async function openExactAlarmSettings() {
  if (platform === 'android') await LocalNotifications.changeExactNotificationSetting();
}

let channelsReady = false;
async function ensureChannels() {
  if (platform !== 'android' || channelsReady) return;
  const { channels } = await LocalNotifications.listChannels();
  for (const c of channels) {
    if (OLD_CHANNELS.includes(c.id)) await LocalNotifications.deleteChannel({ id: c.id });
  }
  await LocalNotifications.createChannel({
    id: CHANNEL_ADHAN,
    name: 'الأذان',
    description: 'تنبيه بصوت «الله أكبر» من أذان المسجد الحرام عند دخول وقت الصلاة',
    importance: 5,
    visibility: 1,
    sound: 'takbeer.wav',
    vibration: true,
    lights: true,
    lightColor: '#34407A',
  });
  await LocalNotifications.createChannel({
    id: CHANNEL_IQAMA,
    name: 'الإقامة',
    description: 'تنبيه عند إقامة الصلاة بعد الأذان',
    importance: 5,
    visibility: 1,
    sound: 'iqama.wav',
    vibration: true,
  });
  channelsReady = true;
}

let queue: Promise<void> = Promise.resolve();

/** يلغي التنبيهات المجدولة سابقاً ويجدول القائمة الجديدة. */
export function syncAlerts(plan: PlannedAlert[]): Promise<void> {
  // ننفذ عمليات المزامنة واحدة تلو الأخرى حتى لا تتداخل
  queue = queue.then(() => doSync(plan)).catch((e) => console.error('alerts sync failed', e));
  return queue;
}

async function doSync(plan: PlannedAlert[]) {
  if (!isNative) return;
  if ((await checkAlertPermission()) !== 'granted') return;
  await ensureChannels();
  const pending = await LocalNotifications.getPending();
  if (pending.notifications.length) {
    await LocalNotifications.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
  }
  if (!plan.length) return;
  await LocalNotifications.schedule({
    notifications: plan.map((a) => ({
      id: a.id,
      title: a.title,
      body: a.body,
      schedule: { at: a.at, allowWhileIdle: true },
      channelId: a.kind === 'adhan' ? CHANNEL_ADHAN : CHANNEL_IQAMA,
      // آيفون يأخذ الصوت من هنا، وأندرويد من القناة
      sound: a.kind === 'adhan' ? 'takbeer.wav' : 'iqama.wav',
      smallIcon: 'ic_stat_sakeenah',
      iconColor: '#34407A',
    })),
  });
}

export async function pendingCount(): Promise<number> {
  if (!isNative) return 0;
  return (await LocalNotifications.getPending()).notifications.length;
}
