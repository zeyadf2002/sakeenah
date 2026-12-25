import { CITIES, type City } from './cities';
import { deviceTimeZone } from './format';

// مدينة العرض الأولى لكل بلد، والمدن المقترحة بجانبها. بقية البلدان: أول مدينة في منطقتها الزمنية.
const FIRST: Record<string, string> = { SA: 'الرياض' };
const SUGGEST: Record<string, string[]> = { SA: ['الرياض', 'جدة', 'مكة المكرمة', 'الدمام', 'أبها'] };

/**
 * مدينة مؤقتة يراها الزائر الجديد بدل صفحة تطلب موقعه. لا تُحفظ ولا تُستخدم للقبلة ولا للتنبيهات،
 * وتظهر معها رسالة واضحة حتى يختار مدينته.
 */
export function provisionalCity(tz = deviceTimeZone()): { city: City; suggestions: City[] } | null {
  const hit = CITIES.find((c) => c.tz === tz);
  if (!hit) return null;
  const same = CITIES.filter((c) => c.country === hit.country);
  const city = same.find((c) => c.name === FIRST[hit.country]) ?? hit;
  const names = SUGGEST[hit.country];
  const suggestions = names ? names.flatMap((n) => same.find((c) => c.name === n) ?? []) : same.slice(0, 5);
  return { city, suggestions };
}
