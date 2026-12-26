import { useEffect, useState } from 'react';

const cache = new Map<string, Promise<unknown>>();

export function loadData<T>(path: string): Promise<T> {
  let p = cache.get(path) as Promise<T> | undefined;
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}data/${path}`).then((r) => {
      if (!r.ok) throw new Error(`تعذّر تحميل ${path}`);
      return r.json() as Promise<T>;
    });
    p.catch(() => cache.delete(path));
    cache.set(path, p);
  }
  return p;
}

export function useData<T>(path: string | null) {
  const [state, setState] = useState<{ data: T | null; error: string | null; path: string | null }>({
    data: null,
    error: null,
    path: null,
  });
  useEffect(() => {
    if (!path) return;
    let alive = true;
    loadData<T>(path).then(
      (data) => alive && setState({ data, error: null, path }),
      () => alive && setState({ data: null, error: 'تعذّر تحميل البيانات. تأكد من الاتصال بالإنترنت أول مرة ثم أعد المحاولة.', path }),
    );
    return () => {
      alive = false;
    };
  }, [path]);
  // لا نعرض بيانات مسار سابق أثناء تحميل مسار جديد
  return state.path === path ? state : { data: null, error: null, path };
}

// ---------- أنواع البيانات ----------
export interface SurahMeta {
  n: number;
  name: string;
  key: string;
  en: string;
  type: 'مكية' | 'مدنية';
  count: number;
  page: number;
  juz: number;
}
export interface Ayah {
  n: number;
  t: string;
  j: number;
  p: number;
  s?: 1;
}
export interface Surah {
  n: number;
  name: string;
  /** نص البسملة كما ورد في المصدر، أو null للفاتحة والتوبة */
  basmala: string | null;
  ayahs: Ayah[];
}
export interface JuzStart {
  j: number;
  s: number;
  a: number;
  page: number;
}
export type SearchRow = [surah: number, ayah: number, text: string];

export interface Dhikr {
  id: number;
  text: string;
  repeat: number;
}
/** لكل وقت قائمته بلفظه: الذكر نفسه يحمل الرقم نفسه في القائمتين */
export interface AdhkarData {
  title: string;
  source: string;
  sourceUrl: string;
  morning: Dhikr[];
  evening: Dhikr[];
  sleep: Dhikr[];
}
export interface DuasData {
  title: string;
  source: string;
  /** from: أول رقم إذا كان للمدخل رقمان. two: فيه حديثان (6378 و6379)، وبدونها حديث واحد برقمين (6380 و6381) */
  items: { n: number; from?: number; two?: 1; text: string; key: string }[];
}
