// تنسيق الأرقام والأوقات والتواريخ بالعربية.

const numFmt = new Intl.NumberFormat('ar-u-nu-arab', { useGrouping: false });
export const arNum = (n: number) => numFmt.format(n);

const timeFmts = new Map<string, Intl.DateTimeFormat>();
export function fmtTime(d: Date, tz: string): string {
  let f = timeFmts.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('ar-u-nu-arab', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: tz });
    timeFmts.set(tz, f);
  }
  return f.format(d);
}

export function fmtWeekdayDate(d: Date, tz: string): string {
  return new Intl.DateTimeFormat('ar-u-nu-arab', { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz }).format(d);
}

export function fmtHijri(d: Date, tz: string): string {
  return new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-arab', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: tz,
  }).format(d);
}

/** رقم الشهر الهجري (تقويم أم القرى) لتاريخ معيّن في منطقة زمنية معيّنة. */
export function hijriMonth(d: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { month: 'numeric', timeZone: tz }).formatToParts(d);
  return Number(parts.find((p) => p.type === 'month')?.value);
}

/** يوم الأسبوع (0 = الأحد) في المنطقة الزمنية. */
export function weekdayIn(d: Date, tz: string): number {
  const w = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: tz }).format(d);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(w);
}

/** السنة والشهر واليوم كما تظهر على التقويم في منطقة زمنية معيّنة. */
export function ymdIn(tz: string, d: Date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  return { y: get('year'), m: get('month'), d: get('day') };
}

export const ymdKey = (v: { y: number; m: number; d: number }) =>
  `${v.y}-${String(v.m).padStart(2, '0')}-${String(v.d).padStart(2, '0')}`;

export function addDays(v: { y: number; m: number; d: number }, days: number) {
  const t = new Date(Date.UTC(v.y, v.m - 1, v.d + days));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

/** مدة متبقية بصيغة ساعات:دقائق:ثوانٍ بالأرقام العربية. */
export function fmtCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const two = (n: number) => arNum(n).padStart(2, '٠');
  return `${arNum(h)}:${two(m)}:${two(s)}`;
}

export const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
