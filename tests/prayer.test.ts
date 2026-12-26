// القيم المرجعية من api.aladhan.com بتاريخ 26-11-2026 و 01-03-2026 (رمضان 1447)، ما عدا العصر:
// aladhan يخطئ فيه إلى دقيقتين (يأخذ ميل الشمس من لحظة أخرى)، فمرجعه مكتبة astronomy-engine الفلكية.
import { describe, expect, it } from 'vitest';
import { solarNoon, sunAltitude } from '../src/lib/asr';
import { deviceTimeZone } from '../src/lib/format';
import { adhkarDay, adhkarPeriod, isKahfTime, NO_ADJUST, schedule, timesForDay, type MethodKey, type PrayerConfig } from '../src/lib/prayer';
import { qiblaBearing, angleDiff } from '../src/lib/qibla';

const cfg = (lat: number, lng: number, tz: string, method: MethodKey): PrayerConfig => ({
  lat,
  lng,
  tz,
  method,
  madhab: 'shafi',
  adjust: NO_ADJUST,
});

const hhmm = (d: Date, tz: string) =>
  new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }).format(d);

const minutes = (s: string) => {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + m;
};

function expectTimes(c: PrayerConfig, day: { y: number; m: number; d: number }, expected: string) {
  const t = timesForDay(c, day);
  const got = [t.fajr, t.sunrise, t.dhuhr, t.asr, t.maghrib, t.isha].map((d) => hhmm(d, c.tz));
  const want = expected.split(' ');
  got.forEach((g, i) => {
    // فرق دقيقة واحدة مقبول بسبب التقريب
    // العصر بلا سماح: الدقيقة التالية للحظة الفلكية بالضبط
    expect(Math.abs(minutes(g) - minutes(want[i])), `${i}: ${g} vs ${want[i]}`).toBeLessThanOrEqual(i === 3 ? 0 : 1);
  });
}

describe('مواقيت الصلاة', () => {
  it('مكة - أم القرى', () => {
    expectTimes(cfg(21.4225, 39.8262, 'Asia/Riyadh', 'UmmAlQura'), { y: 2026, m: 11, d: 26 }, '05:19 06:38 12:09 15:17 17:38 19:08');
  });

  it('أم القرى: دقيقة احتياط للصلوات الخمس، والشروق بلا احتياط', () => {
    const day = { y: 2026, m: 12, d: 18 };
    const uq = timesForDay(cfg(18.3, 42.7333, 'Asia/Riyadh', 'UmmAlQura'), day);
    const mwl = timesForDay(cfg(18.3, 42.7333, 'Asia/Riyadh', 'MuslimWorldLeague'), day);
    expect(uq.sunrise.getTime()).toBe(mwl.sunrise.getTime());
    expect((uq.maghrib.getTime() - mwl.maghrib.getTime()) / 60000).toBe(1);
    expect((uq.asr.getTime() - mwl.asr.getTime()) / 60000).toBe(1);
  });

  it('مكة - أم القرى في رمضان (العشاء بعد المغرب بساعتين)', () => {
    const c = cfg(21.4225, 39.8262, 'Asia/Riyadh', 'UmmAlQura');
    expectTimes(c, { y: 2026, m: 3, d: 1 }, '05:26 06:41 12:34 15:56 18:26 20:26');
    const t = timesForDay(c, { y: 2026, m: 3, d: 1 });
    expect((t.isha.getTime() - t.maghrib.getTime()) / 60000).toBe(120);
  });

  it('لندن - رابطة العالم الإسلامي', () => {
    expectTimes(cfg(51.5074, -0.1278, 'Europe/London', 'MuslimWorldLeague'), { y: 2026, m: 11, d: 26 }, '05:36 07:36 11:48 13:40 15:59 17:52');
  });

  it('القاهرة - الهيئة المصرية', () => {
    expectTimes(cfg(30.0444, 31.2357, 'Africa/Cairo', 'Egyptian'), { y: 2026, m: 11, d: 26 }, '04:58 06:29 11:42 14:36 16:55 18:17');
  });

  it('نيويورك - أمريكا الشمالية', () => {
    expectTimes(cfg(40.7128, -74.006, 'America/New_York', 'NorthAmerica'), { y: 2026, m: 11, d: 26 }, '05:35 06:55 11:43 14:12 16:31 17:51');
  });

  it.each([
    ['مكة', 21.4225, 39.8262, 'Asia/Riyadh'],
    ['إسطنبول', 41.0082, 28.9784, 'Europe/Istanbul'],
    ['لندن', 51.5074, -0.1278, 'Europe/London'],
    ['جاكرتا', -6.2088, 106.8456, 'Asia/Jakarta'],
    ['سيدني', -33.8688, 151.2093, 'Australia/Sydney'],
  ])('العصر لا يسبق وقته في أي يوم من السنة: %s', (_n, lat, lng, tz) => {
    for (const madhab of ['shafi', 'hanafi'] as const) {
      const c = { ...cfg(lat, lng, tz, 'MuslimWorldLeague'), madhab };
      for (let i = 0; i < 365; i++) {
        const d = new Date(Date.UTC(2026, 0, 1 + i));
        const t = timesForDay(c, { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() });
        // طول الظل لحظة الأذان ناقص ظل الزوال: لا يقل عن المثل (أو المثلين)
        const cot = (ms: number) => 1 / Math.tan(sunAltitude(ms, lat, lng));
        const noon = solarNoon(t.dhuhr.getTime(), lng);
        const k = madhab === 'hanafi' ? 2 : 1;
        expect(cot(t.asr.getTime()) - cot(noon)).toBeGreaterThanOrEqual(k);
        expect(cot(t.asr.getTime() - 70_000) - cot(noon)).toBeLessThan(k); // ولا يتأخر أكثر من دقيقة وثوانٍ
      }
    }
  });

  it('تعديل المستخدم لدقائق العصر يُطبَّق', () => {
    const c = cfg(21.4225, 39.8262, 'Asia/Riyadh', 'UmmAlQura');
    const day = { y: 2026, m: 11, d: 26 };
    const moved = timesForDay({ ...c, adjust: { ...NO_ADJUST, asr: 3 } }, day).asr.getTime() - timesForDay(c, day).asr.getTime();
    expect(moved).toBe(3 * 60_000);
  });

  it('يحسب يوم الموقع لا يوم الجهاز', () => {
    // الساعة 23:30 بتوقيت غرينتش = 02:30 فجراً في الرياض من اليوم التالي
    const now = new Date(Date.UTC(2026, 10, 25, 23, 30));
    const s = schedule(cfg(24.7136, 46.6753, 'Asia/Riyadh', 'UmmAlQura'), now);
    expect(s.next.key).toBe('fajr');
    expect(s.next.tomorrow).toBe(false);
    expect(s.period).toBe('night');
    expect(hhmm(s.today.fajr, 'Asia/Riyadh') < '06:00').toBe(true);
  });

  it('بعد العشاء تكون الصلاة التالية فجر الغد', () => {
    const now = new Date(Date.UTC(2026, 10, 26, 19, 0)); // 22:00 في الرياض
    const s = schedule(cfg(24.7136, 46.6753, 'Asia/Riyadh', 'UmmAlQura'), now);
    expect(s.next).toMatchObject({ key: 'fajr', tomorrow: true });
    expect(s.current).toBe('isha');
    expect(s.isFriday).toBe(false);
  });

  it('يتعرف على يوم الجمعة', () => {
    const now = new Date(Date.UTC(2026, 10, 27, 6, 0)); // الجمعة 27-11-2026، 9 صباحاً في الرياض
    const s = schedule(cfg(24.7136, 46.6753, 'Asia/Riyadh', 'UmmAlQura'), now);
    expect(s.isFriday).toBe(true);
    expect(s.period).toBe('morning');
    expect(s.sunProgress).toBeGreaterThan(0);
  });
});

describe('وقت سورة الكهف', () => {
  const riyadh = cfg(24.7136, 46.6753, 'Asia/Riyadh', 'UmmAlQura');
  const kahf = (now: Date) => isKahfTime(schedule(riyadh, now), riyadh.tz, now);
  // الساعة بتوقيت الرياض، نوفمبر 2026: الأربعاء 25، الخميس 26، الجمعة 27، السبت 28
  const at = (d: number, h: number, m = 0) => new Date(Date.UTC(2026, 10, d, h - 3, m));

  it('من مغرب الخميس إلى مغرب الجمعة فقط', () => {
    expect([at(25, 20), at(26, 9), at(26, 16, 45)].map(kahf)).toEqual([false, false, false]);
    expect([at(26, 17, 30), at(26, 23, 59), at(27, 0, 1), at(27, 9), at(27, 16, 45)].map(kahf)).toEqual([true, true, true, true, true]);
    expect([at(27, 17, 30), at(27, 23), at(28, 9)].map(kahf)).toEqual([false, false, false]);
  });

  it('يتبدّل عند المغرب بالضبط', () => {
    const thu = timesForDay(riyadh, { y: 2026, m: 11, d: 26 }).maghrib.getTime();
    const fri = timesForDay(riyadh, { y: 2026, m: 11, d: 27 }).maghrib.getTime();
    expect([thu - 1000, thu, fri - 1000, fri].map((t) => kahf(new Date(t)))).toEqual([false, true, true, false]);
  });
});

describe('وقت الأذكار', () => {
  const riyadh = cfg(24.7136, 46.6753, 'Asia/Riyadh', 'UmmAlQura');
  const at = (utcH: number, d = 27) => new Date(Date.UTC(2026, 10, d, utcH, 0));
  const check = (now: Date) => {
    const s = schedule(riyadh, now);
    const p = adhkarPeriod(s, now);
    return [p, adhkarDay(p, s, riyadh.tz, now)];
  };

  it('الصباح من الفجر إلى العصر، والمساء من العصر إلى العشاء، والنوم من العشاء إلى الفجر', () => {
    expect(check(at(3))).toEqual(['morning', { y: 2026, m: 11, d: 27 }]); // 6 صباحاً في الرياض
    expect(check(at(13))).toEqual(['evening', { y: 2026, m: 11, d: 27 }]); // 4 عصراً
    expect(check(at(19))).toEqual(['sleep', { y: 2026, m: 11, d: 27 }]); // 10 ليلاً
  });

  it('يتبدّل عند دخول وقت الصلاة بالضبط', () => {
    const { fajr, asr, isha } = timesForDay(riyadh, { y: 2026, m: 11, d: 27 });
    const around = [fajr, asr, isha].flatMap((d) => [d.getTime() - 1000, d.getTime()]);
    expect(around.map((t) => check(new Date(t))[0])).toEqual(['sleep', 'morning', 'morning', 'evening', 'evening', 'sleep']);
  });

  it('بعد منتصف الليل وقبل الفجر تبقى أذكار النوم، والعدّاد يكمل ليلة الأمس', () => {
    expect(check(at(22, 26))).toEqual(['sleep', { y: 2026, m: 11, d: 26 }]); // 1 بعد منتصف الليل في الرياض
    expect(adhkarDay('evening', schedule(riyadh, at(22, 26)), riyadh.tz, at(22, 26))).toEqual({ y: 2026, m: 11, d: 26 });
    expect(adhkarDay('morning', schedule(riyadh, at(22, 26)), riyadh.tz, at(22, 26))).toEqual({ y: 2026, m: 11, d: 27 });
  });

  it('بدون موقع: الفجر الساعة 4 والعصر 3 والعشاء 8 بتوقيت الجهاز', () => {
    const tz = deviceTimeZone();
    const local = (h: number, m = 0) => new Date(2026, 10, 27, h, m);
    const periods = [local(1), local(4), local(14, 59), local(15), local(19, 59), local(20)].map((d) => adhkarPeriod(null, d));
    expect(periods).toEqual(['sleep', 'morning', 'morning', 'evening', 'evening', 'sleep']);
    expect(adhkarDay('sleep', null, tz, local(1))).toEqual({ y: 2026, m: 11, d: 26 });
    expect(adhkarDay('sleep', null, tz, local(20))).toEqual({ y: 2026, m: 11, d: 27 });
  });
});

describe('اتجاه القبلة', () => {
  it.each([
    ['الرياض', 24.7136, 46.6753, 243.798],
    ['لندن', 51.5074, -0.1278, 118.987],
    ['نيويورك', 40.7128, -74.006, 58.482],
  ])('%s', (_name, lat, lng, want) => {
    expect(Math.abs(angleDiff(qiblaBearing(lat, lng), want))).toBeLessThan(0.1);
  });

  it('فرق الزوايا يلتف حول الشمال', () => {
    expect(angleDiff(5, 355)).toBe(10);
    expect(angleDiff(355, 5)).toBe(-10);
  });
});
