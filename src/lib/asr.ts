// وقت العصر محسوباً بميل الشمس في لحظة العصر نفسها.
//
// مكتبة adhan (4.4.6) تحسب زاوية ظل العصر بميل الشمس عند منتصف الليل بتوقيت غرينتش (SolarTime.afternoon).
// الميل يتغير خلال اليوم، فيخرج العصر أبكر من وقته في النصف الذي تنخفض فيه الشمس من السنة، ويزيد الخطأ
// كلما ارتفع خط العرض. هنا نحسب طول ظل الزوال وارتفاع الشمس من موضعها الفعلي، ثم نقرّب للأعلى حتى لا يسبق
// الأذان وقته.

const RAD = Math.PI / 180;

/** ميل الشمس وزاوية ساعتها في لحظة معيّنة (Astronomical Almanac، دقة نحو 0.01 درجة). */
function sunAt(ms: number, lng: number) {
  const n = ms / 86_400_000 + 2440587.5 - 2451545;
  const L = 280.46 + 0.9856474 * n;
  const g = (357.528 + 0.9856003 * n) * RAD;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const eps = (23.439 - 4e-7 * n) * RAD;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const gmst = (18.697374558 + 24.06570982441908 * n) * 15 * RAD;
  const hour = Math.atan2(Math.sin(gmst + lng * RAD - ra), Math.cos(gmst + lng * RAD - ra));
  return { dec, hour };
}

/** ارتفاع مركز الشمس فوق الأفق بالراديان. */
export function sunAltitude(ms: number, lat: number, lng: number): number {
  const { dec, hour } = sunAt(ms, lng);
  return Math.asin(Math.sin(lat * RAD) * Math.sin(dec) + Math.cos(lat * RAD) * Math.cos(dec) * Math.cos(hour));
}

/** لحظة الزوال الأقرب إلى تقدير معيّن. */
export function solarNoon(guess: number, lng: number): number {
  let t = guess;
  for (let i = 0; i < 4; i++) t -= (sunAt(t, lng).hour / (2 * Math.PI)) * 86_400_000;
  return t;
}

/**
 * لحظة دخول العصر بالملّي ثانية، أو null إذا لم تبلغ الشمس هذا الارتفاع (مناطق قطبية).
 * shadow: ‏1 للجمهور (ظل كل شيء مثله بعد ظل الزوال)، و2 للحنفية.
 */
export function asrMoment(noonGuess: number, lat: number, lng: number, shadow: 1 | 2): number | null {
  const noon = solarNoon(noonGuess, lng);
  const top = sunAltitude(noon, lat, lng);
  if (top <= 0) return null;
  const target = Math.atan(1 / (shadow + 1 / Math.tan(top)));
  let lo = noon;
  let hi = noon + 12 * 3_600_000;
  if (sunAltitude(hi, lat, lng) > target) return null;
  // الارتفاع ينقص من الزوال إلى منتصف الليل، فالتنصيف يصل إلى اللحظة
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (sunAltitude(mid, lat, lng) > target) lo = mid;
    else hi = mid;
  }
  return hi;
}
