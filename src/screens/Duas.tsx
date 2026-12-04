import { useMemo, useState, type CSSProperties } from 'react';
import { IconCopy, IconSearch, IconShare } from '../components/icons';
import { copyText, shareOrCopy } from '../components/Toast';
import { normalizeArabic } from '../lib/arabic';
import { useData, type DuasData } from '../lib/data';
import { arNum } from '../lib/format';
import { useSettings } from '../lib/settings';

export function DuasScreen() {
  const { data, error } = useData<DuasData>('bukhari-duas.json');
  const { settings } = useSettings();
  const [q, setQ] = useState('');
  const key = normalizeArabic(q);
  // البحث بالرقم يقبل الأرقام العربية (٦٣٠٤) والإنجليزية (6304)
  const num = q.trim().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const items = useMemo(() => {
    if (!data) return [];
    if (!key && !/^\d+$/.test(num)) return data.items;
    return data.items.filter((h) => (key && h.key.includes(key)) || num === String(h.n) || num === String(h.from));
  }, [data, key, num]);

  return (
    <div className="screen" style={{ '--scale': settings.textScale } as CSSProperties}>
      <header className="page-head">
        <h1>أدعية من صحيح البخاري</h1>
        <p>أحاديث «كتاب الدعوات» كاملة بأرقامها. ما بين علامتي التنصيص يظهر بخط أوضح من السند.</p>
      </header>
      <div className="pad">
        <label className="search">
          <IconSearch />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بكلمة أو برقم الحديث" />
        </label>
      </div>

      {error && <p className="pad note note--error">{error}</p>}
      {data && (key || /^\d+$/.test(num)) && <p className="pad section-title">{items.length ? `${arNum(items.length)} حديث` : 'لا توجد أحاديث بهذه الكلمات'}</p>}

      <ol className="hadith-list">
        {items.map((h) => {
          // مدخل له رقمان يظهران معاً، سواء كان حديثين أو حديثاً واحداً برقمين
          const numbers = h.from ? `${arNum(h.from)} و${arNum(h.n)}` : arNum(h.n);
          const cite = `صحيح البخاري، ${h.two ? 'رقما' : 'رقم'} ${numbers}`;
          return (
            <li key={h.n} className="hadith">
              <p className="hadith__num">{h.two ? 'الحديثان رقم' : 'حديث رقم'} {numbers}</p>
              <HadithText text={h.text} />
              <div className="hadith__foot">
                <button className="btn btn--small" onClick={() => copyText(`${h.text}\n\n(${cite})`)}>
                  <IconCopy width={18} height={18} />
                  نسخ
                </button>
                <button className="btn btn--small" onClick={() => shareOrCopy(`${h.text}\n\n(${cite})`)}>
                  <IconShare width={18} height={18} />
                  مشاركة
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      {data && <p className="source-note">المصدر: {data.source}.</p>}
    </div>
  );
}

/** يميّز الكلام المنقول بين علامتي التنصيص (متن الحديث) عن السند، دون تغيير أي حرف. */
function HadithText({ text }: { text: string }) {
  const parts = text.split('"');
  if (parts.length < 3 || parts.length % 2 === 0) return <p className="hadith__text">{text}</p>;
  return (
    <p className="hadith__text">
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <span key={i} className="hadith__matn">
            "{p}"
          </span>
        ) : (
          <span key={i} className="hadith__isnad">
            {p}
          </span>
        ),
      )}
    </p>
  );
}
