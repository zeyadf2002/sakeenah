// تخطيط تنبيهات الأذان والإقامة: يحسب قائمة التنبيهات للأيام القادمة. منطق خالص بلا اعتماد على الجوال حتى يُختبر.
import { addDays, arNum, fmtTime, weekdayIn, ymdIn } from './format';
import { FARD, prayerLabel, timesForDay, type PrayerConfig, type PrayerKey } from './prayer';

export type FardKey = Exclude<PrayerKey, 'sunrise'>;

export interface AlertSettings {
  enabled: boolean;
  /** تنبيه بصوت «الله أكبر» عند دخول الوقت */
  atAdhan: Record<FardKey, boolean>;
  /** تنبيه عند الإقامة */
  iqama: Record<FardKey, boolean>;
  /** كم دقيقة بين الأذان والإقامة لكل صلاة */
  iqamaMinutes: Record<FardKey, number>;
}

/** مدد مبدئية تقريبية بلا مصدر رسمي؛ يعدّلها المستخدم حسب مسجده. */
export const DEFAULT_IQAMA_MINUTES: Record<FardKey, number> = { fajr: 25, dhuhr: 20, asr: 20, maghrib: 10, isha: 20 };

export const DEFAULT_ALERTS: AlertSettings = {
  enabled: false,
  atAdhan: { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true },
  iqama: { fajr: false, dhuhr: false, asr: false, maghrib: false, isha: false },
  iqamaMinutes: DEFAULT_IQAMA_MINUTES,
};

export interface PlannedAlert {
  id: number;
  at: Date;
  kind: 'adhan' | 'iqama';
  prayer: FardKey;
  title: string;
  body: string;
}

const EPOCH = Date.UTC(2024, 0, 1);

/** عدد الدقائق بعد حرف جر («بعد دقيقتين»، «بعد ٣ دقائق»، «بعد ١٥ دقيقة») حسب قواعد العدد. */
export function minutesLabel(n: number): string {
  if (n === 1) return 'دقيقة واحدة';
  if (n === 2) return 'دقيقتين';
  if (n >= 3 && n <= 10) return `${arNum(n)} دقائق`;
  return `${arNum(n)} دقيقة`;
}

/** معرّف ثابت لكل تنبيه (رقم صحيح 32 بت كما يتطلب أندرويد). */
export function alertId(day: { y: number; m: number; d: number }, prayer: FardKey, kind: PlannedAlert['kind']): number {
  const dayIndex = Math.round((Date.UTC(day.y, day.m - 1, day.d) - EPOCH) / 86_400_000);
  return dayIndex * 20 + (FARD as string[]).indexOf(prayer) * 2 + (kind === 'adhan' ? 0 : 1) + 1;
}

/**
 * التنبيهات القادمة بعد `from`، مرتبة زمنياً، بحد أقصى `max`.
 * آيفون لا يقبل أكثر من 64 تنبيهاً مجدولاً، فنكتفي بعدد يغطي أياماً قليلة ونجدد عند كل فتح للتطبيق.
 */
export function planAlerts(cfg: PrayerConfig, alerts: AlertSettings, placeName: string, from: Date, max: number, maxDays = 14): PlannedAlert[] {
  if (!alerts.enabled) return [];
  const out: PlannedAlert[] = [];
  const start = ymdIn(cfg.tz, from);
  for (let i = 0; i < maxDays && out.length < max; i++) {
    const day = addDays(start, i);
    const times = timesForDay(cfg, day);
    const isFriday = weekdayIn(times.dhuhr, cfg.tz) === 5;
    for (const p of FARD as FardKey[]) {
      const at = times[p];
      const name = prayerLabel(p, isFriday);
      if (alerts.atAdhan[p] && at > from) {
        out.push({
          id: alertId(day, p, 'adhan'),
          at,
          kind: 'adhan',
          prayer: p,
          title: `حان وقت صلاة ${name}`,
          body: `الله أكبر، الله أكبر. ${fmtTime(at, cfg.tz)} في ${placeName}`,
        });
      }
      // إقامة الجمعة بعد الخطبة ولا تُعرف مدتها، فلا نجدول لها تنبيهاً
      const isJumuah = isFriday && p === 'dhuhr';
      if (alerts.iqama[p] && !isJumuah) {
        const mins = alerts.iqamaMinutes[p];
        const iq = new Date(at.getTime() + mins * 60_000);
        if (iq > from) {
          out.push({
            id: alertId(day, p, 'iqama'),
            at: iq,
            kind: 'iqama',
            prayer: p,
            title: `حان وقت إقامة صلاة ${name}`,
            body: `بعد الأذان بـ${minutesLabel(mins)}، الساعة ${fmtTime(iq, cfg.tz)} في ${placeName}`,
          });
        }
      }
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, max);
}
