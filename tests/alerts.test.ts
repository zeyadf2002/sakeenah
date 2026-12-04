import { describe, expect, it } from 'vitest';
import { alertId, DEFAULT_ALERTS, minutesLabel, planAlerts, type AlertSettings } from '../src/lib/alerts';
import { NO_ADJUST, timesForDay, type PrayerConfig } from '../src/lib/prayer';

const riyadh: PrayerConfig = { lat: 24.7136, lng: 46.6753, tz: 'Asia/Riyadh', method: 'UmmAlQura', madhab: 'shafi', adjust: NO_ADJUST };
const on: AlertSettings = { ...DEFAULT_ALERTS, enabled: true };
const allIqama: AlertSettings = { ...on, iqama: { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true } };

describe('تخطيط تنبيهات الأذان والإقامة', () => {
  it('لا شيء إذا كانت التنبيهات مقفلة', () => {
    expect(planAlerts(riyadh, DEFAULT_ALERTS, 'الرياض', new Date(), 60)).toEqual([]);
  });

  it('خمس تنبيهات في اليوم بالضبط في أوقات الأذان', () => {
    const from = new Date(Date.UTC(2026, 10, 25, 21, 0)); // منتصف الليل في الرياض، بداية 26 نوفمبر
    const plan = planAlerts(riyadh, on, 'الرياض', from, 5);
    const t = timesForDay(riyadh, { y: 2026, m: 11, d: 26 });
    expect(plan.map((a) => a.prayer)).toEqual(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']);
    expect(plan.map((a) => a.at.getTime())).toEqual([t.fajr, t.dhuhr, t.asr, t.maghrib, t.isha].map((d) => d.getTime()));
    expect(plan.every((a) => a.kind === 'adhan')).toBe(true);
    expect(plan[2].title).toBe('حان وقت صلاة العصر');
    expect(plan[2].body.startsWith('الله أكبر، الله أكبر.')).toBe(true);
  });

  it('لا يجدول تنبيهاً فات وقته', () => {
    const from = new Date(Date.UTC(2026, 10, 26, 10, 0)); // 1 ظهراً في الرياض: فات الفجر والظهر
    const plan = planAlerts(riyadh, on, 'الرياض', from, 3);
    expect(plan.map((a) => a.prayer)).toEqual(['asr', 'maghrib', 'isha']);
    expect(plan.every((a) => a.at > from)).toBe(true);
  });

  it('الإقامة بعد الأذان بالمدة المختارة لكل صلاة', () => {
    const from = new Date(Date.UTC(2026, 10, 25, 21, 0));
    const t = timesForDay(riyadh, { y: 2026, m: 11, d: 26 });
    const plan = planAlerts(riyadh, allIqama, 'الرياض', from, 10);
    const iq = Object.fromEntries(plan.filter((a) => a.kind === 'iqama').map((a) => [a.prayer, a]));
    expect((iq.fajr.at.getTime() - t.fajr.getTime()) / 60_000).toBe(25);
    expect((iq.dhuhr.at.getTime() - t.dhuhr.getTime()) / 60_000).toBe(20);
    expect((iq.maghrib.at.getTime() - t.maghrib.getTime()) / 60_000).toBe(10);
    expect(iq.asr.title).toBe('حان وقت إقامة صلاة العصر');
    expect(iq.asr.body).toContain('بعد الأذان بـ٢٠ دقيقة');
    expect(iq.maghrib.body).toContain('بعد الأذان بـ١٠ دقائق');
  });

  it('مدة الإقامة قابلة للتعديل', () => {
    const s: AlertSettings = { ...on, atAdhan: { ...on.atAdhan, asr: false }, iqama: { ...on.iqama, asr: true }, iqamaMinutes: { ...on.iqamaMinutes, asr: 15 } };
    const from = new Date(Date.UTC(2026, 10, 26, 10, 0));
    const asr = timesForDay(riyadh, { y: 2026, m: 11, d: 26 }).asr;
    const plan = planAlerts(riyadh, s, 'الرياض', from, 3);
    expect(plan[0]).toMatchObject({ prayer: 'asr', kind: 'iqama' });
    expect(plan[0].at.getTime() - asr.getTime()).toBe(15 * 60_000);
  });

  it('بين الأذان والإقامة: يبقى تنبيه الإقامة مجدولاً', () => {
    const t = timesForDay(riyadh, { y: 2026, m: 11, d: 26 });
    const from = new Date(t.asr.getTime() + 5 * 60_000); // بعد أذان العصر بخمس دقائق
    const plan = planAlerts(riyadh, allIqama, 'الرياض', from, 1);
    expect(plan[0]).toMatchObject({ prayer: 'asr', kind: 'iqama' });
  });

  it('يوم الجمعة: أذان «الجمعة» بلا تنبيه إقامة (الإقامة بعد الخطبة)', () => {
    const from = new Date(Date.UTC(2026, 10, 26, 21, 0)); // بداية الجمعة 27 نوفمبر في الرياض
    const plan = planAlerts(riyadh, allIqama, 'الرياض', from, 10);
    const dhuhr = plan.filter((a) => a.prayer === 'dhuhr');
    expect(dhuhr).toHaveLength(1);
    expect(dhuhr[0]).toMatchObject({ kind: 'adhan', title: 'حان وقت صلاة الجمعة' });
  });

  it('لا يتجاوز الحد الأقصى (آيفون 64) ويغطي الأيام بالترتيب', () => {
    const plan = planAlerts(riyadh, allIqama, 'الرياض', new Date(Date.UTC(2026, 10, 25, 21, 0)), 60);
    expect(plan).toHaveLength(60);
    for (let i = 1; i < plan.length; i++) expect(plan[i].at >= plan[i - 1].at).toBe(true);
    expect(new Set(plan.map((a) => a.id)).size).toBe(60);
  });

  it('معرّفات ثابتة وصالحة لأندرويد (عدد صحيح 32 بت)', () => {
    const id = alertId({ y: 2026, m: 11, d: 26 }, 'isha', 'iqama');
    expect(id).toBe(alertId({ y: 2026, m: 11, d: 26 }, 'isha', 'iqama'));
    expect(id).not.toBe(alertId({ y: 2026, m: 11, d: 26 }, 'isha', 'adhan'));
    expect(id).not.toBe(alertId({ y: 2026, m: 11, d: 27 }, 'isha', 'iqama'));
    expect(alertId({ y: 2099, m: 12, d: 31 }, 'isha', 'iqama')).toBeLessThan(2 ** 31);
  });

  it('صيغة الدقائق بالعربية', () => {
    expect(minutesLabel(1)).toBe('دقيقة واحدة');
    expect(minutesLabel(2)).toBe('دقيقتين');
    expect(minutesLabel(5)).toBe('٥ دقائق');
    expect(minutesLabel(10)).toBe('١٠ دقائق');
    expect(minutesLabel(25)).toBe('٢٥ دقيقة');
  });
});
