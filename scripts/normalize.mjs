// تطبيع النص العربي للبحث فقط (لا يُعرض للمستخدم): حذف التشكيل وتوحيد أشكال الألف والياء.
export function normalizeArabic(s) {
  return s
    .replace(/[ؐ-ًؚ-ٰٟۖ-ۭـ‏‎﻿]/g, '')
    .replace(/[ٱأإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^ء-ي\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
