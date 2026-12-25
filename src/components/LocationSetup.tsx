import { useMemo, useState } from 'react';
import { CITIES } from '../lib/cities';
import { normalizeArabic } from '../lib/arabic';
import { cityToLocation, locateMe, type LocateError } from '../lib/hooks';
import { isNative } from '../lib/native';
import { useSettings } from '../lib/settings';
import { IconClose, IconPin, IconSearch } from './icons';

const ERRORS: Record<LocateError, string> = {
  denied: `لم يُسمح للتطبيق بمعرفة موقعك. اختر مدينتك من القائمة، أو اسمح بالموقع من ${isNative ? 'إعدادات الجوال' : 'إعدادات المتصفح'}.`,
  unavailable: 'تعذّر تحديد موقعك الآن. تأكد من تشغيل خدمة الموقع، أو اختر مدينتك من القائمة.',
  unsupported: 'هذا الجهاز لا يدعم تحديد الموقع. اختر مدينتك من القائمة.',
};

/** زرّا تحديد الموقع: من الجوال أو من قائمة المدن. */
export function LocationSetup({ onDone }: { onDone?: () => void }) {
  const { update } = useSettings();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  const useGps = async () => {
    setBusy(true);
    setError(null);
    try {
      update({ location: await locateMe() });
      onDone?.();
    } catch (e) {
      setError(ERRORS[(e as LocateError) ?? 'unavailable'] ?? ERRORS.unavailable);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="location-setup">
      <button className="btn btn--primary" onClick={useGps} disabled={busy}>
        <IconPin />
        {busy ? 'جارٍ تحديد موقعك…' : 'استخدم موقعي الحالي'}
      </button>
      <button className="btn" onClick={() => setPicking(true)}>
        اختر مدينة من القائمة
      </button>
      {error && (
        <p className="note note--error" role="alert">
          {error}
        </p>
      )}
      {picking && (
        <CityPicker
          onClose={() => setPicking(false)}
          onPick={(c) => {
            update({ location: cityToLocation(c) });
            setPicking(false);
            onDone?.();
          }}
        />
      )}
    </div>
  );
}

export function CityPicker({ onClose, onPick }: { onClose: () => void; onPick: (c: (typeof CITIES)[number]) => void }) {
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const k = normalizeArabic(q);
    if (!k) return CITIES;
    return CITIES.filter((c) => normalizeArabic(c.name).includes(k) || normalizeArabic(c.countryName).includes(k));
  }, [q]);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="اختيار المدينة" onClick={(e) => e.stopPropagation()}>
        <div className="sheet__head">
          <h2>اختر مدينتك</h2>
          <button className="icon-btn" onClick={onClose} aria-label="إغلاق">
            <IconClose />
          </button>
        </div>
        <label className="search">
          <IconSearch />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="اسم المدينة أو البلد" />
        </label>
        <ul className="list">
          {list.map((c) => (
            <li key={c.name + c.country}>
              <button className="row" onClick={() => onPick(c)}>
                <span className="row__main">{c.name}</span>
                <span className="row__side">{c.countryName}</span>
              </button>
            </li>
          ))}
          {list.length === 0 && <li className="empty">لا توجد مدينة بهذا الاسم. جرّب «استخدم موقعي الحالي».</li>}
        </ul>
      </div>
    </div>
  );
}
