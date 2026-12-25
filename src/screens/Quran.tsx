import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { IconBack, IconChevron, IconCopy, IconSearch, IconShare } from '../components/icons';
import { copyText, shareOrCopy } from '../components/Toast';
import { normalizeArabic } from '../lib/arabic';
import { loadData, useData, type JuzStart, type SearchRow, type Surah, type SurahMeta } from '../lib/data';
import { arNum } from '../lib/format';
import { go } from '../lib/router';
import { useSettings } from '../lib/settings';
import { useStored } from '../lib/storage';

interface LastRead {
  s: number;
  a: number;
}

export function QuranScreen({ surah, ayah }: { surah?: number; ayah?: number }) {
  return surah ? <Reader key={surah} surah={surah} ayah={ayah} /> : <QuranIndex />;
}

// ---------------- الفهرس ----------------

const toLatinDigits = (s: string) => s.replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 0xf));

function QuranIndex() {
  const { data: index, error } = useData<SurahMeta[]>('quran/index.json');
  const { data: juz } = useData<JuzStart[]>('quran/juz.json');
  const [last] = useStored<LastRead | null>('quran:last', null);
  const [view, setView] = useState<'surahs' | 'juz'>('surahs');
  const [q, setQ] = useState('');

  const key = normalizeArabic(q);
  // رقم السورة: «18» أو «١٨»
  const digits = toLatinDigits(q.trim());
  const num = /^\d{1,3}$/.test(digits) ? Number(digits) : null;
  const searching = key.length > 0 || num != null;
  const surahHits = useMemo(
    () => (index && searching ? index.filter((s) => (key && s.key.includes(key)) || s.n === num) : index),
    [index, key, num, searching],
  );
  const ayahHits = useAyahSearch(key.length >= 3 ? key : '');

  const lastMeta = last && index?.[last.s - 1];

  return (
    <div className="screen">
      <header className="page-head">
        <h1>القرآن الكريم</h1>
      </header>
      <div className="pad stack">
        <label className="search">
          <IconSearch />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث باسم السورة أو رقمها أو بكلمات من الآية" />
        </label>

        {!searching && lastMeta && (
          <button className="resume" onClick={() => go(`/quran/${last!.s}/${last!.a}`)}>
            <span className="resume__label">تابع القراءة</span>
            <span className="resume__where">
              سورة {lastMeta.name}، الآية {arNum(last!.a)}
            </span>
          </button>
        )}

        {!searching && (
          <div className="segmented" role="tablist">
            <button role="tab" aria-selected={view === 'surahs'} onClick={() => setView('surahs')}>
              السور
            </button>
            <button role="tab" aria-selected={view === 'juz'} onClick={() => setView('juz')}>
              الأجزاء
            </button>
          </div>
        )}
      </div>

      {error && <p className="pad note note--error">{error}</p>}

      {(searching || view === 'surahs') && surahHits && (
        <ul className="list" aria-label="السور">
          {surahHits.map((s) => (
            <li key={s.n}>
              <button className="row surah-row" onClick={() => go(`/quran/${s.n}`)}>
                <span className="surah-row__num">{arNum(s.n)}</span>
                <span className="row__main quran-font">{s.name}</span>
                <span className="row__side">
                  {s.type}، {arNum(s.count)} آية
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {!searching && view === 'juz' && juz && index && (
        <ul className="list" aria-label="الأجزاء">
          {juz.map((j) => (
            <li key={j.j}>
              <button className="row" onClick={() => go(`/quran/${j.s}/${j.a}`)}>
                <span className="surah-row__num">{arNum(j.j)}</span>
                <span className="row__main">الجزء {arNum(j.j)}</span>
                <span className="row__side">
                  {index[j.s - 1].name}، الآية {arNum(j.a)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {key.length >= 3 && (
        <section className="ayah-results" aria-label="نتائج البحث في الآيات">
          <h2 className="section-title pad">
            {ayahHits == null ? 'جارٍ البحث في الآيات…' : ayahHits.total ? `آيات فيها «${q.trim()}»: ${arNum(ayahHits.total)}` : 'لا توجد آيات بهذه الكلمات'}
          </h2>
          {ayahHits && ayahHits.total > 0 && index && (
            <ul className="list">
              {ayahHits.rows.map(([s, a, t]) => (
                <li key={`${s}:${a}`}>
                  <button className="row row--stack" onClick={() => go(`/quran/${s}/${a}`)}>
                    <span className="row__side">
                      {index[s - 1].name}، الآية {arNum(a)}
                    </span>
                    <AyahSnippet s={s} a={a} fallback={t} />
                  </button>
                </li>
              ))}
              {ayahHits.total > ayahHits.rows.length && <li className="empty">تظهر أول {arNum(ayahHits.rows.length)} نتيجة. أضف كلمة أخرى لتضييق البحث.</li>}
            </ul>
          )}
        </section>
      )}
      {key.length > 0 && key.length < 3 && surahHits?.length === 0 && <p className="pad empty">اكتب ثلاثة أحرف على الأقل للبحث في الآيات.</p>}
      {num != null && surahHits?.length === 0 && <p className="pad empty">لا توجد سورة بهذا الرقم. السور من ١ إلى ١١٤.</p>}
    </div>
  );
}

/** نص الآية بالرسم العثماني في نتائج البحث (نص البحث نفسه بلا تشكيل ويُعرض فقط ريثما يُحمَّل). */
function AyahSnippet({ s, a, fallback }: { s: number; a: number; fallback: string }) {
  const { data } = useData<Surah>(`quran/${s}.json`);
  const text = data?.ayahs[a - 1]?.t;
  return <span className={text ? 'row__snippet quran-font' : 'row__snippet'}>{text ?? fallback}</span>;
}

function useAyahSearch(key: string) {
  const [res, setRes] = useState<{ key: string; total: number; rows: SearchRow[] } | null>(null);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    loadData<SearchRow[]>('quran/search.json').then((all) => {
      if (!alive) return;
      const rows: SearchRow[] = [];
      let total = 0;
      for (const r of all) {
        if (r[2].includes(key)) {
          total++;
          if (rows.length < 60) rows.push(r);
        }
      }
      setRes({ key, total, rows });
    });
    return () => {
      alive = false;
    };
  }, [key]);
  return res && res.key === key ? res : null;
}

// ---------------- القارئ ----------------

function Reader({ surah, ayah }: { surah: number; ayah?: number }) {
  const { settings, update } = useSettings();
  const { data, error } = useData<Surah>(`quran/${surah}.json`);
  const { data: index } = useData<SurahMeta[]>('quran/index.json');
  const [, setLast] = useStored<LastRead | null>('quran:last', null);
  const [selected, setSelected] = useState<number | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const meta = index?.[surah - 1];

  // الانتقال إلى الآية المطلوبة
  useEffect(() => {
    if (!data) return;
    if (ayah && ayah > 1) {
      const el = document.getElementById(`a-${ayah}`);
      el?.scrollIntoView({ block: 'center' });
      el?.classList.add('ayah--flash');
      window.setTimeout(() => el?.classList.remove('ayah--flash'), 2200);
    } else {
      window.scrollTo(0, 0);
    }
  }, [data, ayah]);

  // حفظ آخر آية وصل إليها القارئ
  useEffect(() => {
    if (!data || !bodyRef.current) return;
    let timer = 0;
    // إذا فُتحت السورة على آية محددة نحفظها هي، ولا نغيّرها حتى يمرّر القارئ فعلاً (وإلا رجع الموضع آية أو آيتين كل مرة)
    const openedAt = window.scrollY;
    let moved = !ayah;
    const visible = new Set<number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const n = Number((e.target as HTMLElement).dataset.n);
          if (e.isIntersecting) visible.add(n);
          else visible.delete(n);
        }
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          moved ||= Math.abs(window.scrollY - openedAt) > 40;
          if (moved && visible.size) setLast({ s: surah, a: Math.min(...visible) });
        }, 600);
      },
      { rootMargin: '-25% 0px -50% 0px' },
    );
    bodyRef.current.querySelectorAll<HTMLElement>('.ayah').forEach((el) => io.observe(el));
    setLast({ s: surah, a: ayah ?? 1 });
    return () => {
      io.disconnect();
      window.clearTimeout(timer);
    };
  }, [data, surah, ayah, setLast]);

  // تجميع الآيات حسب صفحات مصحف المدينة
  const pages = useMemo(() => {
    if (!data) return [];
    const out: { page: number; juz: number; ayahs: Surah['ayahs'] }[] = [];
    for (const a of data.ayahs) {
      const lastPage = out[out.length - 1];
      if (lastPage && lastPage.page === a.p) lastPage.ayahs.push(a);
      else out.push({ page: a.p, juz: a.j, ayahs: [a] });
    }
    return out;
  }, [data]);

  const scale = settings.textScale;
  const setScale = (v: number) => update({ textScale: Math.min(1.8, Math.max(0.8, Math.round(v * 10) / 10)) });
  const sel = selected != null && data ? data.ayahs[selected - 1] : null;
  const citation = (n: number) => `[${data?.name}: ${arNum(n)}]`;

  return (
    <div className="screen reader" style={{ '--scale': scale } as CSSProperties}>
      <header className="reader__bar">
        <button className="icon-btn" onClick={() => go('/quran')} aria-label="فهرس السور">
          <IconBack />
        </button>
        <span className="reader__title quran-font">{data?.name ?? meta?.name}</span>
        <div className="reader__size" role="group" aria-label="حجم الخط">
          <button className="icon-btn size-btn size-btn--small" onClick={() => setScale(scale - 0.1)} aria-label="تصغير الخط">
            أ
          </button>
          <button className="icon-btn size-btn size-btn--big" onClick={() => setScale(scale + 0.1)} aria-label="تكبير الخط">
            أ
          </button>
        </div>
      </header>

      {error && <p className="pad note note--error">{error}</p>}

      {data && (
        <article className="mushaf" ref={bodyRef}>
          <div className="mushaf__head">
            <h1 className="mushaf__name quran-font">سورة {data.name}</h1>
            {meta && (
              <p className="mushaf__meta">
                {meta.type}، {arNum(meta.count)} آية
              </p>
            )}
          </div>
          {data.basmala && <p className="mushaf__basmala quran-font">{data.basmala}</p>}

          {pages.map((pg, i) => (
            <section key={pg.page} className="mushaf__page">
              {(i > 0 || pg.ayahs[0].n > 1) && (
                <p className="mushaf__pageno" aria-label={`صفحة ${pg.page}`}>
                  صفحة {arNum(pg.page)}، الجزء {arNum(pg.juz)}
                </p>
              )}
              <p className="mushaf__text quran-font">
                {pg.ayahs.map((a) => (
                  <span
                    key={a.n}
                    id={`a-${a.n}`}
                    data-n={a.n}
                    className={selected === a.n ? 'ayah ayah--selected' : 'ayah'}
                    onClick={() => setSelected(selected === a.n ? null : a.n)}
                  >
                    {a.t}
                    <span className="ayah__num" aria-label={`الآية ${a.n}`}>
                      {'۝' + arNum(a.n)}
                    </span>{' '}
                  </span>
                ))}
              </p>
            </section>
          ))}

          <nav className="mushaf__nav">
            {surah > 1 && (
              <button className="btn" onClick={() => go(`/quran/${surah - 1}`)}>
                <IconBack />
                السورة السابقة
              </button>
            )}
            {surah < 114 && (
              <button className="btn" onClick={() => go(`/quran/${surah + 1}`)}>
                السورة التالية
                <IconChevron />
              </button>
            )}
          </nav>
          <p className="source-note">نص المصحف بالرسم العثماني من مشروع تنزيل (tanzil.net).</p>
        </article>
      )}

      {sel && (
        <div className="action-bar" role="toolbar" aria-label={`الآية ${sel.n}`}>
          <span className="action-bar__what">الآية {arNum(sel.n)}</span>
          <button className="btn btn--small" onClick={() => copyText(`﴿${sel.t}﴾ ${citation(sel.n)}`)}>
            <IconCopy width={18} height={18} />
            نسخ
          </button>
          <button className="btn btn--small" onClick={() => shareOrCopy(`﴿${sel.t}﴾ ${citation(sel.n)}`)}>
            <IconShare width={18} height={18} />
            مشاركة
          </button>
        </div>
      )}
    </div>
  );
}
