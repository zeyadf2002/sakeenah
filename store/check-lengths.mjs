// يتحقق أن نصوص المتجر في listing.md ضمن حدود الأحرف: node store/check-lengths.mjs
import fs from 'node:fs';

const md = fs.readFileSync(new URL('./listing.md', import.meta.url), 'utf8');
// كل كتلة نص تأتي بعد سطر عنوان فيه الحد بين قوسين، مثل: **الاسم** (30 حرفاً كحد أقصى):
const re = /\*\*([^*\n]+)\*\*[^\n(]*\((\d+)[^)\n]*\):?[ \t]*\n```\n([\s\S]*?)\n```/g;
let bad = 0;
for (const m of md.matchAll(re)) {
  const [, label, limitStr, text] = m;
  const limit = Number(limitStr);
  const len = [...text].length; // المتاجر تعدّ الأحرف لا البايتات
  const ok = len <= limit;
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗'} ${label.trim()}: ${len}/${limit}`);
}
for (const m of md.matchAll(/\*\*([^*]+)\*\* \((\d+)\): `([^`]+)`/g)) {
  const len = [...m[3]].length;
  const ok = len <= Number(m[2]);
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗'} ${m[1].trim()}: ${len}/${m[2]}`);
}
const kw = [...md.matchAll(/(?:الكلمات المفتاحية|Keywords)\*\* \(100[^)]*\):\s*\n```\n([^\n]+)/g)];
for (const k of kw) if (/, /.test(k[1])) { bad++; console.log('✗ الكلمات المفتاحية فيها مسافة بعد الفاصلة'); }
process.exit(bad ? 1 : 0);
