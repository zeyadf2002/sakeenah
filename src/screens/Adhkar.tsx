import { useMemo, useState, type CSSProperties } from 'react';
import { IconCheck, IconShare } from '../components/icons';
import { shareOrCopy } from '../components/Toast';
import { useData, type AdhkarData } from '../lib/data';
import { arNum, deviceTimeZone, ymdKey } from '../lib/format';
import { useNow } from '../lib/hooks';
import { ADHKAR_TITLES, adhkarDay, adhkarPeriod, schedule, type AdhkarPeriod } from '../lib/prayer';
import { useDisplayConfig, useSettings } from '../lib/settings';
import { useStored } from '../lib/storage';

const TABS: [AdhkarPeriod, string][] = [
  ['morning', 'الصباح'],
  ['evening', 'المساء'],
  ['sleep', 'النوم'],
];
const HOLD_MS = 10 * 60_000;

export function AdhkarScreen() {
  const { data, error } = useData<AdhkarData>('adhkar.json');
  const { settings } = useSettings();
  const { config } = useDisplayConfig();
  const now = useNow(60_000);
  const sched = useMemo(() => (config ? schedule(config, now) : null), [config, now]);
  const auto = adhkarPeriod(sched, now);
  const [chosen, setChosen] = useState<AdhkarPeriod | null>(null);
  // لا يتبدّل القسم على القارئ وسط أذكاره إذا دخل وقت القسم التالي: يثبت عند فتح الصفحة ومع كل ضغطة، ثم يتبع الوقت بعد عشر دقائق
  const [held, setHeld] = useState(() => ({ period: auto, until: now.getTime() + HOLD_MS }));
  const period = chosen ?? (now.getTime() < held.until ? held.period : auto);

  // العدّاد يبدأ من جديد كل يوم، ولكل من الصباح والمساء والنوم عدّاده (والمساء والنوم يمتدان إلى الفجر)
  const day = ymdKey(adhkarDay(period, sched, config?.tz ?? deviceTimeZone(), now));
  const [counts, setCounts] = useStored<Record<number, number>>(`adhkar:${day}:${period}`, {});

  const items = data?.[period] ?? [];
  const doneCount = items.filter((it) => (counts[it.id] ?? 0) >= it.repeat).length;

  const tap = (id: number, repeat: number) => {
    setHeld({ period, until: Date.now() + HOLD_MS });
    setCounts((c) => {
      const cur = c[id] ?? 0;
      if (cur >= repeat) return c;
      navigator.vibrate?.(cur + 1 === repeat ? [20, 40, 20] : 12);
      return { ...c, [id]: cur + 1 };
    });
  };

  return (
    <div className="screen" style={{ '--scale': settings.textScale } as CSSProperties}>
      <header className="page-head">
        <h1>{ADHKAR_TITLES[period]}</h1>
        <div className="segmented" role="tablist" aria-label="الوقت">
          {TABS.map(([p, label]) => (
            <button key={p} role="tab" aria-selected={period === p} onClick={() => setChosen(p)}>
              {label}
            </button>
          ))}
        </div>
      </header>

      {error && <p className="pad note note--error">{error}</p>}

      {data && (
        <>
          <div className="progress pad" aria-live="polite">
            <div className="progress__bar">
              <span style={{ width: `${(doneCount / items.length) * 100}%` }} />
            </div>
            <span className="progress__text">
              {doneCount === items.length
                ? 'أتممت الأذكار، تقبّل الله منك'
                : doneCount === 0
                  ? `${arNum(items.length)} ذكراً. اضغط الزر تحت كل ذكر بعد قراءته.`
                  : `أتممت ${arNum(doneCount)} من ${arNum(items.length)}`}
            </span>
            {doneCount > 0 && (
              <button className="link" onClick={() => setCounts({})}>
                ابدأ من جديد
              </button>
            )}
          </div>

          <ol className="dhikr-list">
            {items.map((it) => {
              const c = counts[it.id] ?? 0;
              const done = c >= it.repeat;
              return (
                <li key={it.id} className="dhikr" data-done={done || undefined}>
                  <DhikrText text={it.text} />
                  <div className="dhikr__foot">
                    <button className="icon-btn" onClick={() => shareOrCopy(`${it.text}\n\n(حصن المسلم)`)} aria-label="مشاركة الذكر">
                      <IconShare width={20} height={20} />
                    </button>
                    <button
                      className="counter"
                      onClick={() => tap(it.id, it.repeat)}
                      disabled={done}
                      aria-label={done ? 'تم' : `اضغط للعدّ، بقي ${it.repeat - c} من ${it.repeat}`}
                    >
                      {done ? (
                        <>
                          <IconCheck width={20} height={20} /> تم
                        </>
                      ) : it.repeat > 1 ? (
                        <>
                          <span className="counter__left">{arNum(it.repeat - c)}</span>
                          <span className="counter__of">من {arNum(it.repeat)}، اضغط للعدّ</span>
                        </>
                      ) : (
                        'قرأته'
                      )}
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
          <p className="source-note">المصدر: {data.source}.</p>
        </>
      )}
    </div>
  );
}

/** نص الذكر كما في الكتاب؛ ما بين المعقوفين [ ] (إن وُجد) ملاحظة من الكتاب فيظهر بخط أصغر. */
function DhikrText({ text }: { text: string }) {
  const parts = text.split(/(\[[^\]]*\])/g).filter(Boolean);
  return (
    <p className="dhikr__text">
      {parts.map((p, i) =>
        p.startsWith('[') ? (
          <span key={i} className="dhikr__note">
            {p}
          </span>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </p>
  );
}
