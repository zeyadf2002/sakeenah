import { useEffect, useMemo, useState } from 'react';
import { minutesLabel, planAlerts, type AlertSettings, type FardKey } from '../lib/alerts';
import { arNum, fmtWeekdayDate } from '../lib/format';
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
import { useSettings } from '../lib/settings';
import { playAlertSound } from './AlertsSync';
import { IconMinus, IconPlus } from './icons';

export function AlertSettingsSection() {
  const { settings, update, prayerConfig } = useSettings();
  const a = settings.alerts;
  const set = (patch: Partial<AlertSettings>) => update({ alerts: { ...a, ...patch } });

  const [perm, setPerm] = useState<AlertPermission>('unsupported');
  const [exact, setExact] = useState(true);
  const [busy, setBusy] = useState(false);

  const refresh = () => {
    void checkAlertPermission().then(setPerm);
    void exactAlarmsAllowed().then(setExact);
  };
  useEffect(() => {
    refresh();
    // بعد الرجوع من إعدادات الجوال نعيد فحص الأذونات
    const on = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);

  const toggle = async (on: boolean) => {
    if (!on) return set({ enabled: false });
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

      {!isNative && (
        <p className="setting-row__hint">
          في المتصفح يصل التنبيه فقط والتطبيق مفتوح. لتصلك التنبيهات والجوال مقفل، استخدم تطبيق سكينة على الجوال.
        </p>
      )}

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
