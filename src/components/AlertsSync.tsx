import { useEffect, useState } from 'react';
import { planAlerts, type PlannedAlert } from '../lib/alerts';
import { isNative, MAX_SCHEDULED, syncAlerts } from '../lib/native';
import { preloadPush, pushActive, syncPush } from '../lib/push';
import { useSettings } from '../lib/settings';
import { toast } from './Toast';

export function playAlertSound(kind: PlannedAlert['kind']) {
  const audio = new Audio(`${import.meta.env.BASE_URL}sounds/${kind === 'adhan' ? 'takbeer' : 'iqama'}.mp3`);
  return audio.play().catch(() => undefined);
}

/** إشعار المتصفح. أندرويد لا يسمح بإنشائه مباشرة، فنمرّره عبر عامل الخدمة إن وُجد. */
async function showWebNotification(a: PlannedAlert) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const options: NotificationOptions = { body: a.body, icon: `${import.meta.env.BASE_URL}pwa-192x192.png`, lang: 'ar', dir: 'rtl', tag: String(a.id) };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) return await reg.showNotification(a.title, options);
    new Notification(a.title, options);
  } catch {
    /* المتصفح رفض الإشعار: يكفي الصوت والرسالة داخل التطبيق */
  }
}

/**
 * يُبقي تنبيهات الأذان مجدولة على الجوال: عند تغيير الإعدادات أو الموقع، وكلما عاد المستخدم للتطبيق
 * (لأن الجدول يغطي أياماً محدودة). في المتصفح يُبلغ خادم الإشعارات بالإعدادات، ويشغّل الصوت والتطبيق مفتوح.
 */
export function AlertsSync() {
  const { settings, prayerConfig } = useSettings();
  const { alerts } = settings;
  const place = settings.location?.name ?? '';
  const [wake, setWake] = useState(0);

  useEffect(() => {
    if (!isNative) preloadPush();
    const on = () => document.visibilityState === 'visible' && setWake((n) => n + 1);
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);

  const key = JSON.stringify([alerts, prayerConfig, place]);

  // الجوال: جدولة التنبيهات على النظام
  useEffect(() => {
    if (!isNative) return;
    const t = window.setTimeout(() => {
      const plan = prayerConfig ? planAlerts(prayerConfig, alerts, place, new Date(), MAX_SCHEDULED) : [];
      void syncAlerts(plan);
    }, 400);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, wake]);

  // المتصفح: نُبلغ خادم الإشعارات بأي تغيير في الموقع أو الإعدادات حتى يرسل في الوقت الصحيح
  useEffect(() => {
    if (isNative || !prayerConfig) return;
    const t = window.setTimeout(() => {
      syncPush({ prayer: prayerConfig, alerts, place }).catch(() => undefined);
    }, 800);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, wake]);

  // المتصفح: تنبيه داخل الصفحة ما دامت مفتوحة
  useEffect(() => {
    if (isNative || !alerts.enabled || !prayerConfig) return;
    let plan = planAlerts(prayerConfig, alerts, place, new Date(), 20, 2);
    const id = window.setInterval(() => {
      const now = Date.now();
      const due = plan.filter((a) => a.at.getTime() <= now);
      if (!due.length) return;
      const last = due[due.length - 1];
      // نحدّث الجدول قبل التنبيه حتى لا يتكرر التنبيه نفسه كل ثانية إن تعثّر شيء بعده
      plan = planAlerts(prayerConfig, alerts, place, new Date(now + 1000), 20, 2);
      if (now - last.at.getTime() < 60_000) {
        void playAlertSound(last.kind);
        toast(last.title);
        // إن كان الخادم سيرسل الإشعار فلا نكرره من الصفحة
        if (!pushActive()) void showWebNotification(last);
      }
    }, 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return null;
}
