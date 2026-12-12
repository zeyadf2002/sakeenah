import { useEffect, useMemo, useState } from 'react';
import { minutesLabel, planAlerts, type AlertSettings, type FardKey } from '../lib/alerts';
import { arNum, fmtTime, fmtWeekdayDate } from '../lib/format';
import {
  checkAlertPermission,
  exactAlarmsAllowed,
  isNative,
  MAX_SCHEDULED,
  openExactAlarmSettings,
  platform,
  requestAlertPermission,
  type AlertPermission,
} from '../lib/native';
import { FARD, PRAYER_NAMES } from '../lib/prayer';
import { disablePush, enablePush, isIOS, PUSH_URL, PushError, pushState, testPush, type PushState } from '../lib/push';
import { useSettings } from '../lib/settings';
import { playAlertSound } from './AlertsSync';
import { toast } from './Toast';
import { IconMinus, IconPlus } from './icons';

export function AlertSettingsSection() {
  const { settings, update, prayerConfig } = useSettings();
  const a = settings.alerts;
  const set = (patch: Partial<AlertSettings>) => update({ alerts: { ...a, ...patch } });

  const [perm, setPerm] = useState<AlertPermission>('unsupported');
  const [exact, setExact] = useState(true);
  const [busy, setBusy] = useState(false);
  const [push, setPush] = useState<PushState>('unsupported');

  const refresh = () => {
    void checkAlertPermission().then(setPerm);
    void exactAlarmsAllowed().then(setExact);
    if (!isNative) void pushState().then(setPush).catch(() => setPush('unsupported'));
  };

  const pushPrefs = () =>
    prayerConfig ? { prayer: prayerConfig, alerts: { ...a, enabled: true }, place: settings.location?.name ?? '' } : null;

  /** تفعيل إشعارات الخادم على هذا الجهاز. يُستدعى من ضغطة زر مباشرة (شرط سفاري لطلب الإذن). */
  const turnOnPush = async () => {
    const prefs = pushPrefs();
    if (!prefs) return;
    setBusy(true);
    try {
      const r = await enablePush(prefs, () => toast('لحظات، التطبيق يجهّز نفسه أول مرة…'));
      setPush(r.state);
      if (r.state === 'on') toast('تم. ستصلك الإشعارات ولو كان التطبيق مغلقاً');
    } catch (e) {
      const reason = e instanceof PushError ? e.reason : 'server';
      toast(
        reason === 'not-ready'
          ? 'التطبيق ما زال يحفظ ملفاته على الجوال. انتظر دقيقة واضغط مرة أخرى'
          : reason === 'push-service'
            ? 'خدمة الإشعارات في الجوال لم تستجب. اضغط مرة أخرى بعد قليل'
            : 'تعذّر الوصول لخادم الإشعارات. تأكد من الإنترنت واضغط مرة أخرى',
      );
      void pushState().then(setPush).catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };

  const sendTest = async (delaySeconds = 0) => {
    setBusy(true);
    try {
      const r = await testPush(delaySeconds);
      const next = r.next && prayerConfig ? ` التنبيه القادم ${fmtWeekdayDate(new Date(r.next), prayerConfig.tz)} الساعة ${fmtTime(new Date(r.next), prayerConfig.tz)}.` : '';
      toast(
        !r.ok
          ? 'لم يصل الإشعار التجريبي. اضغط «تفعيل الإشعارات» مرة أخرى'
          : delaySeconds
            ? 'اقفل التطبيق الآن واقفل الشاشة، يصلك إشعار بعد دقيقة كما يصل الأذان.' + next
            : 'أُرسل إشعار تجريبي، سيظهر خلال ثوانٍ.' + next + (r.lastAt && prayerConfig ? ` آخر إشعار أُرسل لجهازك ${fmtTime(new Date(r.lastAt), prayerConfig.tz)}.` : ''),
      );
    } catch {
      toast('تعذّر الاتصال بخادم الإشعارات');
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    refresh();
    // بعد الرجوع من إعدادات الجوال نعيد فحص الأذونات
    const on = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);

  const toggle = async (on: boolean) => {
    if (!on) {
      void disablePush().then(() => setPush((p) => (p === 'on' ? 'off' : p)));
      return set({ enabled: false });
    }
    // في المتصفح: نطلب الإذن ونسجّل الجهاز في الضغطة نفسها
    if (!isNative && push === 'off' && prayerConfig) {
      set({ enabled: true });
      return turnOnPush();
    }
    setBusy(true);
    try {
      if (isNative) {
        const p = await requestAlertPermission();
        setPerm(p);
        if (p !== 'granted') return;
        setExact(await exactAlarmsAllowed());
      } else if ('Notification' in window && Notification.permission === 'default') {
        await Notification.requestPermission();
      }
      set({ enabled: true });
    } finally {
      setBusy(false);
    }
  };

  // إلى متى تغطي التنبيهات المجدولة (آيفون يسمح بعدد محدود منها)
  const coveredUntil = useMemo(() => {
    if (!a.enabled || !prayerConfig) return null;
    const plan = planAlerts(prayerConfig, a, '', new Date(), MAX_SCHEDULED);
    return plan.length ? fmtWeekdayDate(plan[plan.length - 1].at, prayerConfig.tz) : null;
  }, [a, prayerConfig]);

  return (
    <section className="settings-group" aria-labelledby="alerts-title">
      <div className="setting-row">
        <div>
          <h2 id="alerts-title">تنبيه الأذان والإقامة</h2>
          <p className="setting-row__hint">صوت «الله أكبر، الله أكبر» عند دخول الوقت، وتنبيه عند الإقامة إن أردت.</p>
        </div>
        <Switch checked={a.enabled} disabled={busy} onChange={toggle} label="تشغيل تنبيه الأذان" />
      </div>

      {perm === 'denied' && (
        <p className="note note--error" role="alert">
          الإشعارات مقفلة لتطبيق سكينة. افتح إعدادات الجوال، ثم سكينة، ثم الإشعارات، وفعّلها.
        </p>
      )}

      {!isNative && <WebPushNote state={push} enabled={a.enabled} hasLocation={!!prayerConfig} busy={busy} onEnable={turnOnPush} onTest={() => sendTest()} onTestClosed={() => sendTest(60)} />}

      {a.enabled && (
        <>
          {!settings.location && <p className="note">حدّد موقعك أولاً حتى نعرف أوقات الأذان.</p>}

          <div className="alert-grid" role="group" aria-label="اختيار التنبيه لكل صلاة">
            <span />
            <span className="alert-grid__head">الأذان</span>
            <span className="alert-grid__head">الإقامة</span>
            {(FARD as FardKey[]).map((p) => (
              <AlertRow key={p} name={PRAYER_NAMES[p]} atAdhan={a.atAdhan[p]} iqama={a.iqama[p]}
                onAtAdhan={(v) => set({ atAdhan: { ...a.atAdhan, [p]: v } })}
                onIqama={(v) => set({ iqama: { ...a.iqama, [p]: v } })}
              />
            ))}
          </div>

          {(FARD as FardKey[]).some((p) => a.iqama[p]) && (
            <div className="iqama-times">
              <h3>الإقامة بعد الأذان بكم دقيقة؟</h3>
              <p className="setting-row__hint">عدّلها حسب مسجدك. إقامة الجمعة بعد الخطبة، فلا يصل لها تنبيه.</p>
              <ul className="adjust-list">
                {(FARD as FardKey[])
                  .filter((p) => a.iqama[p])
                  .map((p) => {
                    const v = a.iqamaMinutes[p];
                    const setMin = (n: number) => set({ iqamaMinutes: { ...a.iqamaMinutes, [p]: Math.max(1, Math.min(60, n)) } });
                    return (
                      <li key={p} className="adjust">
                        <span className="adjust__name">{PRAYER_NAMES[p]}</span>
                        <div className="stepper">
                          <button className="icon-btn" onClick={() => setMin(v - 1)} aria-label={`إقامة ${PRAYER_NAMES[p]} أبكر بدقيقة`}>
                            <IconMinus />
                          </button>
                          <output aria-live="polite" aria-label={`بعد ${minutesLabel(v)}`}>
                            {arNum(v)} د
                          </output>
                          <button className="icon-btn" onClick={() => setMin(v + 1)} aria-label={`إقامة ${PRAYER_NAMES[p]} أبعد بدقيقة`}>
                            <IconPlus />
                          </button>
                        </div>
                      </li>
                    );
                  })}
              </ul>
            </div>
          )}

          <div className="sound-row">
            <button className="btn btn--small" onClick={() => playAlertSound('adhan')}>
              استمع لصوت الأذان
            </button>
            <button className="btn btn--small" onClick={() => playAlertSound('iqama')}>
              استمع لصوت الإقامة
            </button>
          </div>

          {platform === 'android' && !exact && (
            <div className="note">
              <p>قد تتأخر التنبيهات دقائق لأن الجوال يوفّر الطاقة. اسمح لسكينة بالمنبهات الدقيقة لتصل في وقتها.</p>
              <button className="btn btn--small" onClick={() => openExactAlarmSettings()}>
                السماح بالتنبيه في وقته
              </button>
            </div>
          )}

          {isNative && perm === 'granted' && coveredUntil && (
            <p className="setting-row__hint">
              التنبيهات مجدولة حتى {coveredUntil}، وتتجدد تلقائياً كلما فتحت التطبيق.
            </p>
          )}
        </>
      )}
    </section>
  );
}

function WebPushNote(props: { state: PushState; enabled: boolean; hasLocation: boolean; busy: boolean; onEnable: () => void; onTest: () => void; onTestClosed: () => void }) {
  const { state, enabled } = props;
  if (!PUSH_URL || state === 'unsupported') {
    return <p className="setting-row__hint">في هذا المتصفح يصل التنبيه فقط والتطبيق مفتوح.</p>;
  }
  if (state === 'needs-home-screen') {
    return (
      <p className="note">
        لتصلك إشعارات الأذان على الآيفون والتطبيق مغلق: اضغط زر المشاركة في سفاري، ثم «إضافة إلى الشاشة الرئيسية»، وافتح سكينة من أيقونتها.
      </p>
    );
  }
  if (state === 'denied') {
    return (
      <p className="note note--error" role="alert">
        {isIOS ? 'الإشعارات مقفلة لسكينة. افتح الإعدادات ← الإشعارات ← سكينة، وفعّل «السماح بالإشعارات».' : 'الإشعارات مقفلة لهذا الموقع. اسمح بها من إعدادات المتصفح.'}
      </p>
    );
  }
  if (!enabled) return null;
  if (state === 'on') {
    return (
      <div className="note">
        <p>الإشعارات مفعّلة على هذا الجهاز، وتصلك ولو كان التطبيق مغلقاً.</p>
        <button className="btn btn--small" disabled={props.busy} onClick={props.onTest}>
          جرّب الإشعار الآن
        </button>{' '}
        <button className="btn btn--small" disabled={props.busy} onClick={props.onTestClosed}>
          جرّب والتطبيق مقفل
        </button>
      </div>
    );
  }
  return (
    <div className="note">
      <p>لتصلك إشعارات الأذان والتطبيق مغلق، فعّلها على هذا الجهاز.</p>
      <button className="btn btn--small" disabled={props.busy || !props.hasLocation} onClick={props.onEnable}>
        {props.busy ? 'جارٍ التفعيل…' : 'تفعيل الإشعارات'}
      </button>
    </div>
  );
}

function AlertRow(props: { name: string; atAdhan: boolean; iqama: boolean; onAtAdhan: (v: boolean) => void; onIqama: (v: boolean) => void }) {
  return (
    <>
      <span className="alert-grid__name">{props.name}</span>
      <Check checked={props.atAdhan} onChange={props.onAtAdhan} label={`تنبيه أذان ${props.name}`} />
      <Check checked={props.iqama} onChange={props.onIqama} label={`تنبيه إقامة ${props.name}`} />
    </>
  );
}

function Check({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
      <span aria-hidden="true" />
    </label>
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <label className="switch">
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
      <span aria-hidden="true" />
    </label>
  );
}
