/**
 * يقرأ ترويسة Range لملف بحجم معروف.
 * يعيد حدود الجزء المطلوب، أو 'invalid' إن كان خارج الملف (416)، أو null لإرسال الملف كاملاً.
 */
export function parseRange(header: string | null, size: number): { start: number; end: number } | 'invalid' | null {
  const m = header?.trim().match(/^bytes=(\d*)-(\d*)$/);
  if (!m || (!m[1] && !m[2])) return null; // بلا ترويسة، أو عدة أجزاء، أو صيغة غير معروفة
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start >= size || start > end ? 'invalid' : { start, end };
}
