// حساب مواقيت الصلاة محلياً على الجهاز (بدون إنترنت) باستخدام مكتبة adhan.
import { CalculationMethod, Coordinates, HighLatitudeRule, Madhab, PrayerTimes } from 'adhan';
import { asrMoment } from './asr';
import { addDays, hijriMonth, weekdayIn, ymdIn } from './format';

export type MethodKey = Exclude<keyof typeof CalculationMethod, 'Other'>;
export type MadhabKey = 'shafi' | 'hanafi';

export const METHODS: { key: MethodKey; label: string }[] = [
  { key: 'UmmAlQura', label: 'تقويم أم القرى (السعودية)' },
  { key: 'MuslimWorldLeague', label: 'رابطة العالم الإسلامي' },
  { key: 'Egyptian', label: 'الهيئة المصرية العامة للمساحة' },
  { key: 'Kuwait', label: 'الكويت' },
  { key: 'Qatar', label: 'قطر' },
  { key: 'Dubai', label: 'الإمارات' },
  { key: 'Karachi', label: 'جامعة العلوم الإسلامية بكراتشي' },
  { key: 'Turkey', label: 'رئاسة الشؤون الدينية التركية' },
  { key: 'Singapore', label: 'سنغافورة وماليزيا وإندونيسيا' },
  { key: 'NorthAmerica', label: 'الجمعية الإسلامية لأمريكا الشمالية' },
  { key: 'MoonsightingCommittee', label: 'لجنة رؤية الهلال' },
  { key: 'Tehran', label: 'معهد الجيوفيزياء بطهران' },
];

export const MADHABS: { key: MadhabKey; label: string }[] = [
  { key: 'shafi', label: 'الجمهور (الشافعي والمالكي والحنبلي)' },
  { key: 'hanafi', label: 'الحنفي' },
];

/** الطريقة المعتمدة غالباً في كل بلد. يستطيع المستخدم تغييرها من الإعدادات. */
export function defaultMethodFor(country: string | null | undefined): MethodKey {
  switch (country) {
    case 'SA':
    case 'BH':
    case 'YE':
      return 'UmmAlQura';
    case 'KW':
      return 'Kuwait';
    case 'QA':
      return 'Qatar';
    case 'AE':
      return 'Dubai';
    case 'EG':
    case 'SD':
    case 'LY':
    case 'SY':
    case 'LB':
    case 'IQ':
    case 'JO':
    case 'PS':
      return 'Egyptian';
    case 'PK':
    case 'IN':
    case 'BD':
    case 'AF':
      return 'Karachi';
    case 'TR':
      return 'Turkey';
    case 'MY':
    case 'ID':
    case 'SG':
      return 'Singapore';
    case 'US':
    case 'CA':
      return 'NorthAmerica';
    case 'IR':
      return 'Tehran';
    default:
      return 'MuslimWorldLeague';
  }
}

export function defaultMadhabFor(country: string | null | undefined): MadhabKey {
  return country && ['PK', 'IN', 'BD', 'AF', 'UZ'].includes(country) ? 'hanafi' : 'shafi';
}

export const PRAYER_KEYS = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'] as const;
export type PrayerKey = (typeof PRAYER_KEYS)[number];
/** الصلوات الخمس (الشروق ليس صلاة لكنه يُعرض لأنه نهاية وقت الفجر). */
export const FARD: PrayerKey[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

export const PRAYER_NAMES: Record<PrayerKey, string> = {
  fajr: 'الفجر',
  sunrise: 'الشروق',
  dhuhr: 'الظهر',
  asr: 'العصر',
  maghrib: 'المغرب',
  isha: 'العشاء',
};

export type Adjustments = Record<PrayerKey, number>;
export const NO_ADJUST: Adjustments = { fajr: 0, sunrise: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 };

export interface PrayerConfig {
  lat: number;
  lng: number;
  tz: string;
  method: MethodKey;
  madhab: MadhabKey;
  adjust: Adjustments;
}

export type DayTimes = Record<PrayerKey, Date>;

/** مواقيت يوم محدد (حسب تقويم المنطقة الزمنية للموقع). */
export function timesForDay(cfg: PrayerConfig, day: { y: number; m: number; d: number }): DayTimes {
  const coords = new Coordinates(cfg.lat, cfg.lng);
  const params = CalculationMethod[cfg.method]();
  params.madhab = cfg.madhab === 'hanafi' ? Madhab.Hanafi : Madhab.Shafi;
  params.highLatitudeRule = HighLatitudeRule.recommended(coords);
  // أم القرى: دقيقة احتياط (تمكين) للصلوات الخمس كما في التطبيقات السعودية المعتمدة، حتى لا يسبق الأذان وقته.
  // الشروق بلا احتياط لأنه نهاية وقت الفجر.
  const safety = cfg.method === 'UmmAlQura' ? 1 : 0;
  for (const k of PRAYER_KEYS) params.adjustments[k] = (cfg.adjust[k] ?? 0) + (k === 'sunrise' ? 0 : safety);

  // adhan تقرأ اليوم من مكوّنات التاريخ المحلية، لذلك نبني التاريخ من يوم الموقع نفسه
  const pt = new PrayerTimes(coords, new Date(day.y, day.m - 1, day.d), params);
  let isha = pt.isha;
  // أم القرى: العشاء بعد المغرب بـ90 دقيقة، وفي رمضان بـ120 دقيقة
  if (cfg.method === 'UmmAlQura' && hijriMonth(pt.dhuhr, cfg.tz) === 9) {
    isha = new Date(isha.getTime() + 30 * 60_000);
  }
  // العصر من حسابنا لا من المكتبة (السبب في asr.ts). نقرّب للأعلى بهامش 5 ثوانٍ حتى لا يسبق الأذان وقته
  const exact = asrMoment(pt.dhuhr.getTime(), cfg.lat, cfg.lng, cfg.madhab === 'hanafi' ? 2 : 1);
  const asr = exact == null ? pt.asr : new Date(Math.ceil((exact + 5000) / 60_000) * 60_000 + ((cfg.adjust.asr ?? 0) + safety) * 60_000);
  return { fajr: pt.fajr, sunrise: pt.sunrise, dhuhr: pt.dhuhr, asr, maghrib: pt.maghrib, isha };
}

/** أجزاء اليوم كما تُرى في السماء؛ تُستخدم لتلوين الواجهة. */
export type SkyPeriod = 'night' | 'dawn' | 'morning' | 'noon' | 'afternoon' | 'sunset';

export interface Schedule {
  today: DayTimes;
  tomorrow: DayTimes;
  next: { key: PrayerKey; at: Date; tomorrow: boolean };
  /** آخر صلاة دخل وقتها (أو null قبل الفجر). */
  current: PrayerKey | null;
  period: SkyPeriod;
  isFriday: boolean;
  /** موضع الشمس بين الشروق (0) والمغرب (1)، أو null ليلاً. */
  sunProgress: number | null;
}

export function schedule(cfg: PrayerConfig, now: Date = new Date()): Schedule {
  const day = ymdIn(cfg.tz, now);
  const today = timesForDay(cfg, day);
  const tomorrow = timesForDay(cfg, addDays(day, 1));
  const t = now.getTime();

  const nextKey = FARD.find((k) => today[k].getTime() > t);
  const next = nextKey
    ? { key: nextKey, at: today[nextKey], tomorrow: false }
    : { key: 'fajr' as PrayerKey, at: tomorrow.fajr, tomorrow: true };

  let current: PrayerKey | null = null;
  for (const k of FARD) if (today[k].getTime() <= t) current = k;

  let period: SkyPeriod = 'night';
  if (t >= today.isha.getTime()) period = 'night';
  else if (t >= today.maghrib.getTime()) period = 'sunset';
  else if (t >= today.asr.getTime()) period = 'afternoon';
  else if (t >= today.dhuhr.getTime()) period = 'noon';
  else if (t >= today.sunrise.getTime()) period = 'morning';
  else if (t >= today.fajr.getTime()) period = 'dawn';

  const rise = today.sunrise.getTime();
  const set = today.maghrib.getTime();
  const sunProgress = t >= rise && t <= set ? (t - rise) / (set - rise) : null;

  return { today, tomorrow, next, current, period, isFriday: weekdayIn(now, cfg.tz) === 5, sunProgress };
}

export type AdhkarPeriod = 'morning' | 'evening' | 'sleep';
export const ADHKAR_TITLES: Record<AdhkarPeriod, string> = { morning: 'أذكار الصباح', evening: 'أذكار المساء', sleep: 'أذكار النوم' };

/**
 * وقت الأذكار: الصباح من الفجر إلى العصر، والمساء من العصر إلى العشاء، والنوم من العشاء إلى الفجر.
 * انتهاء المساء بالعشاء من شرح رياض الصالحين لابن عثيمين (باب الذكر عند الصباح والمساء).
 * بدون موقع نعدّ الفجر الساعة 4 والعصر 3 والعشاء 8.
 */
export function adhkarPeriod(s: Schedule | null, now: Date = new Date()): AdhkarPeriod {
  if (!s) {
    const h = now.getHours();
    return h < 4 || h >= 20 ? 'sleep' : h < 15 ? 'morning' : 'evening';
  }
  const t = now.getTime();
  if (t < s.today.fajr.getTime() || t >= s.today.isha.getTime()) return 'sleep';
  return t < s.today.asr.getTime() ? 'morning' : 'evening';
}

/**
 * يوم عدّاد الأذكار: المساء والنوم يمتدان إلى الفجر، فما بعد منتصف الليل وقبل الفجر يُحسب من ليلة الأمس.
 * بدون موقع نعدّ الفجر الساعة 4 كما في adhkarPeriod.
 */
export function adhkarDay(period: AdhkarPeriod, s: Schedule | null, tz: string, now: Date = new Date()) {
  const today = ymdIn(tz, now);
  const beforeFajr = s ? now.getTime() < s.today.fajr.getTime() : now.getHours() < 4;
  return period !== 'morning' && beforeFajr ? addDays(today, -1) : today;
}

/** وقت سورة الكهف: من مغرب الخميس (ليلة الجمعة) إلى مغرب الجمعة. */
export function isKahfTime(s: Schedule, tz: string, now: Date = new Date()): boolean {
  const afterMaghrib = now.getTime() >= s.today.maghrib.getTime();
  return weekdayIn(now, tz) === (afterMaghrib ? 4 : 5);
}

export const prayerLabel = (k: PrayerKey, isFriday: boolean) => (k === 'dhuhr' && isFriday ? 'الجمعة' : PRAYER_NAMES[k]);

/**
 * إحداثية مقرّبة إلى نحو كيلومتر، وهي كل ما يُرسل إلى خادم الإشعارات: تكفي لحساب المواقيت (الفرق نحو ثانية)
 * ولا تكشف بيت المستخدم. الحساب على الجهاز نفسه يبقى بالموقع الدقيق.
 */
export const coarse = (deg: number) => Math.round(deg * 100) / 100;
