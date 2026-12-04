import { useCallback, useState } from 'react';

const PREFIX = 'sakeenah:';

export function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw == null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function writeStored<T>(key: string, value: T) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* التخزين ممتلئ أو غير متاح: نكمل بدون حفظ */
  }
}

/**
 * حالة تُحفظ على الجهاز وتبقى بعد إغلاق التطبيق.
 * إذا تغيّر المفتاح (مثل الانتقال من أذكار الصباح إلى المساء) تُقرأ قيمته الجديدة في الرسم نفسه،
 * فلا تظهر قيمة المفتاح السابق لحظة، ولا تُكتب عليه.
 */
export function useStored<T>(key: string, fallback: T) {
  const [state, setState] = useState(() => ({ key, value: readStored(key, fallback) }));
  let current = state;
  if (state.key !== key) {
    current = { key, value: readStored(key, fallback) };
    setState(current);
  }
  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      setState((prev) => {
        const base = prev.key === key ? prev.value : readStored(key, fallback);
        const v = typeof next === 'function' ? (next as (p: T) => T)(base) : next;
        writeStored(key, v);
        return { key, value: v };
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
  return [current.value, set] as const;
}
