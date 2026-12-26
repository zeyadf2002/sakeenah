// يحمّل النصوص الخام من مصادرها إلى data-raw/ (يُشغَّل مرة واحدة، أو عند التحديث)
// npm run data:fetch
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('data-raw');
const SOURCES = [
  // نص المصحف العثماني (مشروع تنزيل) عبر واجهة alquran.cloud
  ['quran-uthmani.json', 'https://api.alquran.cloud/v1/quran/quran-uthmani'],
  // حصن المسلم - الموقع الرسمي: باب أذكار الصباح والمساء
  ['hisn-27.json', 'http://www.hisnmuslim.com/api/ar/27.json'],
  // حصن المسلم: باب أذكار النوم
  ['hisn-28.json', 'http://www.hisnmuslim.com/api/ar/28.json'],
  // صحيح البخاري - كتاب الدعوات (الكتاب 80، الأحاديث 6304-6411)
  ['bukhari-80.json', 'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/ara-bukhari/sections/80.json'],
];

fs.mkdirSync(OUT, { recursive: true });
for (const [file, url] of SOURCES) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  fs.writeFileSync(path.join(OUT, file), Buffer.from(await res.arrayBuffer()));
  console.log('✓', file);
}
