import { useMemo, useState } from 'react';
import { IconAdhkar, IconChevron, IconPin, IconPrayer, IconQuran, IconSettings } from '../components/icons';
import { CityPicker, LocationSetup } from '../components/LocationSetup';
import type { City } from '../lib/cities';
import { useData, type SurahMeta } from '../lib/data';
import { provisionalCity } from '../lib/defaultCity';
import { arNum, fmtCountdown, fmtHijri, fmtTime, fmtWeekdayDate } from '../lib/format';
import { cityToLocation, locateMe, useNow } from '../lib/hooks';
import { PLAY_URL } from '../lib/links';
import { isNative } from '../lib/native';
import { adhkarPeriod, defaultMadhabFor, defaultMethodFor, isKahfTime, METHODS, PRAYER_KEYS, prayerLabel, schedule, type PrayerConfig, type Schedule } from '../lib/prayer';
import { go } from '../lib/router';
import { useSettings } from '../lib/settings';
import { readStored } from '../lib/storage';

export function PrayerScreen() {
  const { settings, prayerConfig: savedConfig } = useSettings();
  // زائر الموقع الجديد يرى المواقيت فوراً لمدينة مؤقتة. تطبيق الجوال يبقى كما هو لأن التنبيهات تعتمد على الموقع.
  const provisional = useMemo(() => (settings.location || isNative ? null : provisionalCity()), [settings.location]);
  const prayerConfig = useMemo<PrayerConfig | null>(() => {
    if (savedConfig || !provisional) return savedConfig;
    const { lat, lng, tz, country } = provisional.city;
    return { lat, lng, tz, method: settings.method ?? defaultMethodFor(country), madhab: settings.madhab ?? defaultMadhabFor(country), adjust: settings.adjust };
  }, [savedConfig, provisional, settings.method, settings.madhab, settings.adjust]);
  const place = settings.location?.name ?? provisional?.city.name;
  const now = useNow(1000);
  const s = useMemo(() => (prayerConfig ? schedule(prayerConfig, now) : null), [prayerConfig, now]);

  if (!prayerConfig || !s || !place) {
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
  const methodLabel = METHODS.find((m) => m.key === prayerConfig.method)?.label;

  return (
    <div className="screen">
      <section className={`sky sky--${s.period}`} aria-label="الصلاة القادمة">
        <div className="sky__top">
          <button className="place" onClick={() => go('/settings')}>
            <IconPin width={18} height={18} />
            {place}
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

      {provisional && <CityPrompt place={place} suggestions={provisional.suggestions} />}

      <ol className="day" aria-label="مواقيت اليوم">
        {PRAYER_KEYS.map((k) => {
          const isNext = !s.next.tomorrow && s.next.key === k;
          const passed = s.today[k].getTime() <= now.getTime();
          const [clock, half] = fmtTime(s.today[k], tz).split(/\s+/);
          return (
            <li key={k} className="day__item" data-next={isNext || undefined} data-passed={(!isNext && passed) || undefined}>
              <span className="day__name">{prayerLabel(k, s.isFriday)}</span>
              <span className="day__at">{clock}</span>
              <span className="day__half">{half}</span>
            </li>
          );
        })}
      </ol>

      <NextSteps s={s} now={now} tz={tz} />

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

/** تنبيه واضح أن المواقيت لمدينة مؤقتة، مع اختيار سريع. */
function CityPrompt({ place, suggestions }: { place: string; suggestions: City[] }) {
  const { update } = useSettings();
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const useGps = async () => {
    setBusy(true);
    setError(false);
    try {
      update({ location: await locateMe() });
    } catch {
      setError(true);
      setBusy(false);
    }
  };
  return (
    <section className="city-prompt" aria-label="اختيار المدينة">
      <p className="city-prompt__title">هذه مواقيت {place}. ما مدينتك؟</p>
      <div className="chips">
        {suggestions.map((c) => (
          <button key={c.name} className="chip" onClick={() => update({ location: cityToLocation(c) })}>
            {c.name}
          </button>
        ))}
        <button className="chip chip--alt" onClick={useGps} disabled={busy}>
          <IconPin width={16} height={16} />
          {busy ? 'جارٍ التحديد…' : 'موقعي'}
        </button>
        <button className="chip chip--alt" onClick={() => setPicking(true)}>
          مدينة أخرى
        </button>
      </div>
      {error && (
        <p className="note note--error" role="alert">
          تعذّر تحديد موقعك. اختر مدينتك من القائمة.
        </p>
      )}
      {picking && <CityPicker onClose={() => setPicking(false)} onPick={(c) => update({ location: cityToLocation(c) })} />}
    </section>
  );
}

// التطبيق على Google Play فقط، فلا نعرض الزر لمن يفتح الموقع من آيفون أو آيباد
const isApple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const showPlayLink = !isNative && !isApple;

/** يسجّل الضغط في Google Analytics إن كان موجوداً في الصفحة. */
const trackAppClick = () => {
  (window as { gtag?: (...args: unknown[]) => void }).gtag?.('event', 'app_download_click', { store: 'google_play' });
};

/** خطوة واحدة واضحة بعد المواقيت: القراءة، ثم أذكار الوقت. */
function NextSteps({ s, now, tz }: { s: Schedule; now: Date; tz: string }) {
  const { data: index } = useData<SurahMeta[]>('quran/index.json');
  const [last] = useState(() => readStored<{ s: number; a: number } | null>('quran:last', null));
  const lastMeta = last && index?.[last.s - 1];
  const period = adhkarPeriod(s, now);
  const read = lastMeta
    ? { title: 'كمّل قراءتك', sub: `سورة ${lastMeta.name}، الآية ${arNum(last.a)}`, to: `/quran/${last.s}/${last.a}` }
    : isKahfTime(s, tz, now)
      ? { title: 'اقرأ سورة الكهف', sub: s.isFriday ? 'سورة يوم الجمعة' : 'سورة ليلة الجمعة', to: '/quran/18' }
      : { title: 'اقرأ ورد اليوم', sub: 'ابدأ من أول المصحف', to: '/quran/1' };
  return (
    <div className="steps">
      <button className="step step--main" onClick={() => go(read.to)}>
        <IconQuran />
        <span className="step__text">
          <span className="step__title">{read.title}</span>
          <span className="step__sub">{read.sub}</span>
        </span>
        <IconChevron />
      </button>
      <button className="step" onClick={() => go('/adhkar')}>
        <IconAdhkar />
        <span className="step__text">
          <span className="step__title">{period === 'morning' ? 'أذكار الصباح' : 'أذكار المساء'}</span>
          <span className="step__sub">مع عدّاد لكل ذكر</span>
        </span>
        <IconChevron />
      </button>
      {showPlayLink && (
        <a className="step step--app" href={PLAY_URL} onClick={trackAppClick}>
          <IconPrayer />
          <span className="step__text">
            <span className="step__title">حمّل التطبيق</span>
            <span className="step__sub">يصلك تنبيه الأذان والجوال مقفل</span>
          </span>
          <IconChevron />
        </a>
      )}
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
