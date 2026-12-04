import { useMemo } from 'react';
import { IconPin, IconSettings } from '../components/icons';
import { LocationSetup } from '../components/LocationSetup';
import { fmtCountdown, fmtHijri, fmtTime, fmtWeekdayDate } from '../lib/format';
import { useNow } from '../lib/hooks';
import { METHODS, PRAYER_KEYS, prayerLabel, schedule, type Schedule } from '../lib/prayer';
import { go } from '../lib/router';
import { useSettings } from '../lib/settings';

export function PrayerScreen() {
  const { settings, prayerConfig, effectiveMethod } = useSettings();
  const now = useNow(1000);
  const s = useMemo(() => (prayerConfig ? schedule(prayerConfig, now) : null), [prayerConfig, now]);

  if (!prayerConfig || !s || !settings.location) {
    return (
      <div className="screen">
        <section className="sky sky--dawn sky--intro">
          <h1 className="intro-title">مواقيت الصلاة حسب مكانك</h1>
          <p className="intro-text">
            تُحسب المواقيت على جهازك ولا يُرسَل موقعك لأي جهة. يكفي تحديده مرة واحدة، وتعمل المواقيت بعدها بدون إنترنت.
          </p>
        </section>
        <div className="pad">
          <LocationSetup />
        </div>
      </div>
    );
  }

  const tz = prayerConfig.tz;
  const methodLabel = METHODS.find((m) => m.key === effectiveMethod)?.label;

  return (
    <div className="screen">
      <section className={`sky sky--${s.period}`} aria-label="الصلاة القادمة">
        <div className="sky__top">
          <button className="place" onClick={() => go('/settings')}>
            <IconPin width={18} height={18} />
            {settings.location.name}
          </button>
          <button className="icon-btn" onClick={() => go('/settings')} aria-label="الإعدادات">
            <IconSettings />
          </button>
        </div>
        <p className="sky__dates">
          <span>{fmtWeekdayDate(now, tz)}</span>
          <span>{fmtHijri(now, tz)}</span>
        </p>

        <SunPath s={s} tz={tz} />

        <div className="next">
          <p className="next__label">
            {s.next.tomorrow ? 'صلاة الفجر غداً بعد' : `صلاة ${prayerLabel(s.next.key, s.isFriday)} بعد`}
          </p>
          <p className="next__count" aria-live="off">
            {fmtCountdown(s.next.at.getTime() - now.getTime())}
          </p>
          <p className="next__at">عند {fmtTime(s.next.at, tz)}</p>
        </div>
      </section>

      <ol className="times" aria-label="مواقيت اليوم">
        {PRAYER_KEYS.map((k) => {
          const isNext = !s.next.tomorrow && s.next.key === k;
          const passed = s.today[k].getTime() <= now.getTime();
          return (
            <li key={k} className="times__row" data-next={isNext || undefined} data-passed={(!isNext && passed) || undefined} data-minor={k === 'sunrise' || undefined}>
              <span className="times__name">{prayerLabel(k, s.isFriday)}</span>
              <span className="times__at">{fmtTime(s.today[k], tz)}</span>
            </li>
          );
        })}
      </ol>
      <p className="method-note">
        طريقة الحساب: {methodLabel}.{' '}
        <button className="link" onClick={() => go('/settings')}>
          تغييرها
        </button>
      </p>
      <p className="method-note">
        {settings.alerts.enabled ? 'تنبيه الأذان يعمل.' : 'تنبيه الأذان مقفل.'}{' '}
        <button className="link" onClick={() => go('/settings')}>
          {settings.alerts.enabled ? 'إعدادات التنبيه' : 'تشغيله'}
        </button>
      </p>
    </div>
  );
}

/** مسار الشمس من الشروق (يمين) إلى المغرب (يسار) مع موضعها الآن. */
function SunPath({ s, tz }: { s: Schedule; tz: string }) {
  const W = 320;
  const H = 128;
  const cx = W / 2;
  const cy = 104;
  const rx = 136;
  const ry = 84;
  const pt = (t: number) => ({ x: cx + rx * Math.cos(Math.PI * t), y: cy - ry * Math.sin(Math.PI * t) });
  const path = Array.from({ length: 49 }, (_, i) => pt(i / 48))
    .map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const rise = s.today.sunrise.getTime();
  const span = s.today.maghrib.getTime() - rise;
  const at = (d: Date) => (d.getTime() - rise) / span;
  const marks = [
    { key: 'dhuhr' as const, t: at(s.today.dhuhr) },
    { key: 'asr' as const, t: at(s.today.asr) },
  ];
  const sun = s.sunProgress != null ? pt(s.sunProgress) : null;
  const done = s.sunProgress != null ? Array.from({ length: 33 }, (_, i) => pt((s.sunProgress! * i) / 32)) : [];

  return (
    <svg className="sunpath" viewBox={`0 0 ${W} ${H + 22}`} role="img" aria-label={sun ? 'موضع الشمس الآن بين الشروق والمغرب' : 'الشمس تحت الأفق'}>
      <path d={path} className="sunpath__arc" />
      {done.length > 1 && (
        <path d={done.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')} className="sunpath__done" />
      )}
      <line x1={8} x2={W - 8} y1={cy} y2={cy} className="sunpath__horizon" />
      {marks.map((m) => {
        const p = pt(m.t);
        return (
          <g key={m.key}>
            <circle cx={p.x} cy={p.y} r={3.5} className="sunpath__mark" />
            <text x={p.x} y={p.y - 10} className="sunpath__label" textAnchor="middle">
              {prayerLabel(m.key, s.isFriday)}
            </text>
          </g>
        );
      })}
      {sun && (
        <g>
          <circle cx={sun.x} cy={sun.y} r={15} className="sunpath__glow" />
          <circle cx={sun.x} cy={sun.y} r={8.5} className="sunpath__sun" />
        </g>
      )}
      <text x={W - 10} y={cy + 20} className="sunpath__end" textAnchor="end">
        الشروق {fmtTime(s.today.sunrise, tz)}
      </text>
      <text x={10} y={cy + 20} className="sunpath__end" textAnchor="start">
        المغرب {fmtTime(s.today.maghrib, tz)}
      </text>
    </svg>
  );
}
