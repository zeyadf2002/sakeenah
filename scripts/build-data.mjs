// يحوّل النصوص الخام في data-raw/ إلى ملفات خفيفة في public/data/ يقرأها التطبيق.
// نص القرآن كما في المصدر، ما عدا: فصل البسملة عن الآية الأولى لعرضها كعنوان، وخمسة تصحيحات اتفق عليها
// نص مجمع الملك فهد وquran.com: ألف مقصورة زائدة في «صاحبي» (يوسف 39 و41)، و«بعد ما» منفصلة
// (البقرة 181 والأنفال 6 والرعد 37).
// الأذكار: يبقي ما صحّحه الشيخ الألباني أو حسّنه فقط، ويفصل الصباح عن المساء، ويصحح أخطاء طباعية
// معدودة، وكلها مكتوبة صراحة في قسمها.
// npm run data:build
import fs from 'node:fs';
import path from 'node:path';
import { normalizeArabic } from './normalize.mjs';

const RAW = path.resolve('data-raw');
const OUT = path.resolve('public/data');
const readJson = (f) => {
  const s = fs.readFileSync(path.join(RAW, f), 'utf8');
  return JSON.parse(s.charCodeAt(0) === 0xfeff ? s.slice(1) : s); // بعض الملفات تبدأ بعلامة BOM
};
const write = (f, obj) => {
  const p = path.join(OUT, f);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(obj));
};
const fail = (msg) => { throw new Error('فشل التحقق: ' + msg); };

// ---------- القرآن ----------
const quran = readJson('quran-uthmani.json').data.surahs;
if (quran.length !== 114) fail('عدد السور ' + quran.length);
const totalAyahs = quran.reduce((n, s) => n + s.ayahs.length, 0);
if (totalAyahs !== 6236) fail('عدد الآيات ' + totalAyahs);

// البسملة في بداية الآية الأولى (تأتي أحياناً بشدة على الباء في هذا النص)
// مكتوبة برموز يونيكود صريحة لأن ترتيب الحركات (الشدة قبل الفتحة) يجب أن يطابق النص حرفاً بحرف:
// "بسم الله الرحمن الرحيم " مع مسافة بعدها
const BASMALA_PREFIX =
  /^\uFEFF?\u0628\u0651?\u0650\u0633\u0652\u0645\u0650 \u0671\u0644\u0644\u0651\u064E\u0647\u0650 \u0671\u0644\u0631\u0651\u064E\u062D\u0652\u0645\u064E\u0670\u0646\u0650 \u0671\u0644\u0631\u0651\u064E\u062D\u0650\u064A\u0645\u0650 /;
let stripped = 0;
const index = [];
const search = [];
const juzStarts = [];
// صاد فتحة ألف-مقصورة ألف-خنجرية ← صاد فتحة ألف-خنجرية
const EXTRA_YA = ['\u0635\u064E\u0649\u0670', '\u0635\u064E\u0670'];
// بعدَما ← بعدَ ما
const BADA_MA = ['\u0628\u064E\u0639\u0652\u062F\u064E\u0645\u064E\u0627', '\u0628\u064E\u0639\u0652\u062F\u064E \u0645\u064E\u0627'];
const QURAN_FIXES = { '12:39': EXTRA_YA, '12:41': EXTRA_YA, '2:181': BADA_MA, '8:6': BADA_MA, '13:37': BADA_MA };
let fixed = 0;
const dropBom = (t) => (t.charCodeAt(0) === 0xfeff ? t.slice(1) : t);

for (const s of quran) {
  let basmala = null;
  const ayahs = s.ayahs.map((a, i) => {
    let t = dropBom(a.text);
    if (juzStarts.length < a.juz) juzStarts.push({ j: a.juz, s: s.number, a: a.numberInSurah, page: a.page });
    if (i === 0 && s.number !== 1 && s.number !== 9) {
      const m = t.match(BASMALA_PREFIX);
      if (!m) fail('لم أجد البسملة في أول سورة ' + s.number);
      basmala = m[0].trim(); // نص البسملة كما ورد في المصدر نفسه
      t = t.slice(m[0].length);
      stripped++;
    }
    if (a.numberInSurah !== i + 1) fail(`ترقيم الآيات في سورة ${s.number}`);
    const fix = QURAN_FIXES[`${s.number}:${a.numberInSurah}`];
    if (fix) {
      if (t.split(fix[0]).length !== 2) fail(`تصحيح ${s.number}:${a.numberInSurah}: تغيّر نص المصدر، راجعه`);
      t = t.replace(fix[0], fix[1]);
      fixed++;
    }
    const out = { n: a.numberInSurah, t, j: a.juz, p: a.page };
    if (a.sajda) out.s = 1;
    search.push([s.number, a.numberInSurah, normalizeArabic(t)]);
    return out;
  });
  const name = s.name.replace(/^سُورَةُ\s+/, '');
  write(`quran/${s.number}.json`, {
    n: s.number,
    name,
    basmala, // null للفاتحة (البسملة فيها هي الآية الأولى) وللتوبة
    ayahs,
  });
  index.push({
    n: s.number,
    name,
    key: normalizeArabic(name),
    en: s.englishName,
    type: s.revelationType === 'Meccan' ? 'مكية' : 'مدنية',
    count: ayahs.length,
    page: ayahs[0].p,
    juz: ayahs[0].j,
  });
}
if (fixed !== 5) fail('تصحيحات القرآن ' + fixed);
if (stripped !== 112) fail('عدد البسملات المفصولة ' + stripped);
if (juzStarts.length !== 30 || juzStarts.some((x, i) => x.j !== i + 1)) fail('بدايات الأجزاء');
write('quran/index.json', index);
write('quran/juz.json', juzStarts);
write('quran/search.json', search);
console.log(`✓ القرآن: ${index.length} سورة، ${totalAyahs} آية`);

// ---------- أذكار الصباح والمساء (حصن المسلم) ----------
// الكتاب يسرد كل ذكر بلفظ الصباح، ويذكر لفظ المساء بين معقوفين: [وإذا أمسى قال: ...].
// نبني منه قائمتين: الصباح بلفظ الصباح، والمساء بلفظ المساء الذي نصّ عليه الكتاب.
// وما خصّه الكتاب بوقت واحد («إذا أصبح» أو «إذا أمسى») يظهر في وقته فقط.
// كل تعديل هنا مكتوب صراحة ويُتحقق أنه وقع في موضعه مرة واحدة بالضبط.
const hisn = readJson('hisn-27.json');
const hisnItems = hisn['أذكار الصباح والمساء'];
if (!Array.isArray(hisnItems) || hisnItems.length !== 24) fail('أذكار الصباح والمساء');

const MORNING_ONLY = new Set([93, 94, 95]); // (إذا أصبح)
const EVENING_ONLY = new Set([97]); // (إذا أمسى)

// الأحاديث الصحيحة فقط: ما صحّحه الشيخ الألباني أو حسّنه. هذه الخمسة ضعّفها فلا تدخل التطبيق
// (وإن حسّن بعضها غيره كابن باز). يُتحقق أن كل رقم ما زال يحمل الذكر نفسه في المصدر قبل حذفه.
const WEAK = {
  80: ['اللهم اني اصبحت اشهدك', 'ضعيف أبي داود 5069، السلسلة الضعيفة 1041'],
  81: ['اللهم ما اصبح بي من نعمه', 'هداية الرواة 2343: إسناده ضعيف'],
  83: ['حسبي الله لا اله الا هو', 'ضعيف أبي داود 5081، السلسلة الضعيفة 5286، ضعيف الترغيب 382'],
  89: ['اسالك خير هذا اليوم', 'ضعيف أبي داود 5084، السلسلة الضعيفة 5606'],
  98: ['صل وسلم علي نبينا محمد', 'السلسلة الضعيفة 5788، ضعيف الترغيب 396'],
};
// «رضيت بالله رباً...» ثلاثاً في الصباح والمساء ضعيف (السلسلة الضعيفة 5020، ضعيف الجامع 5734)،
// والثابت قولها مرة إذا أصبح (حديث المنيذر، السلسلة الصحيحة 2686): تبقى للصباح فقط بلا عدد.
const ONCE_IN_MORNING = { 87: ' (ثلاثَ مرَّاتٍ)' };

// أخطاء طباعية في نص المصدر: حركة في غير موضعها، أو مسافة داخل كلمة
const FIXES = {
  76: [['وَ النَّاسِ', 'وَالنَّاسِ']],
  77: [['وَخَيرَ', 'وَخَيْرَ']],
};

// لفظ المساء كما نصّ عليه الكتاب في ملاحظته على كل ذكر
const EVENING = {
  77: [
    ['أَصْبَحْنَا وَأَصْبَحَ الْمُلْكُ', 'أَمْسَيْنَا وَأَمْسَى الْمُلْكُ'],
    ['خَيْرَ مَا فِي هَذَا الْيَوْمِ وَخَيْرَ مَا بَعْدَهُ', 'خَيْرَ مَا فِي هَذِهِ اللَّيْلَةِ وَخَيْرَ مَا بَعْدَهَا'],
    ['شَرِّ مَا فِي هَذَا الْيَوْمِ وَشَرِّ مَا بَعْدَهُ', 'شَرِّ مَا فِي هَذِهِ اللَّيْلَةِ وَشَرِّ مَا بَعْدَهَا'],
  ],
  78: [
    ['بِكَ أَصْبَحْنَا، وَبِكَ أَمْسَيْنَا', 'بِكَ أَمْسَيْنَا، وَبِكَ أَصْبَحْنَا'],
    ['النُّشُورُ', 'الْمَصِيرُ'],
  ],
  90: [['أَصْبَحْنا', 'أَمْسَيْنَا']],
};

// الشدة قبل الحركة دائماً (هكذا يكتبها المصدر)، حتى تتطابق النصوص مهما كان ترتيب الحركات في الكتابة
const shaddaFirst = (s) => s.replace(/([ً-ِْ])ّ/g, 'ّ$1');
const NOTE = /\s*\[([^\]]*)\]/g; // ملاحظات الكتاب بين معقوفين
const tidy = (t) => shaddaFirst(t).replace(/\s+،/g, '،').replace(/\s+/g, ' ').trim();
const replaceOnce = (text, [from, to], what) => {
  const f = shaddaFirst(from);
  const at = text.indexOf(f);
  if (at < 0 || text.indexOf(f, at + 1) >= 0) fail(`${what}: لم أجد «${from}» مرة واحدة بالضبط`);
  return text.slice(0, at) + shaddaFirst(to) + text.slice(at + f.length);
};
// العدد المذكور في نص الذكر نفسه، مثل (ثلاثَ مرَّاتٍ)
const COUNTS = [['ثلاث مرات', 3], ['اربع مرات', 4], ['سبع مرات', 7], ['عشر مرات', 10], ['مايه مره', 100]];
const statedCount = (t) => COUNTS.find(([w]) => normalizeArabic(t).includes(w))?.[1] ?? 1;

const morning = [];
const evening = [];
const dropped = new Set();
for (const it of hisnItems) {
  const id = it.ID;
  const notes = [...it.ARABIC_TEXT.matchAll(NOTE)].map((m) => m[1]);
  let text = tidy(it.ARABIC_TEXT.replace(NOTE, ''));
  if (id in WEAK) {
    if (!normalizeArabic(text).includes(WEAK[id][0])) fail(`الذكر ${id} ليس «${WEAK[id][0]}» الذي ضعّفه الألباني`);
    dropped.add(id);
    continue;
  }
  for (const f of FIXES[id] ?? []) text = replaceOnce(text, f, `تصحيح الذكر ${id}`);
  let repeat = Number(it.REPEAT) || 1;
  const onceInMorning = id in ONCE_IN_MORNING;
  if (onceInMorning) {
    text = replaceOnce(text, [ONCE_IN_MORNING[id], ''], `عدد الذكر ${id}`);
    repeat = 1;
  }
  if (statedCount(text) !== repeat) fail(`عدد تكرار الذكر ${id}: ${repeat} والنص يقول ${statedCount(text)}`);

  // الذكر المخصوص بوقت يقول ذلك في نصه
  const plain = normalizeArabic(text);
  if (plain.includes('اذا اصبح') !== MORNING_ONLY.has(id)) fail(`الذكر ${id}: هل هو للصباح فقط؟`);
  if (plain.includes('اذا امسي') !== EVENING_ONLY.has(id)) fail(`الذكر ${id}: هل هو للمساء فقط؟`);

  let eveningText = text;
  for (const r of EVENING[id] ?? []) eveningText = replaceOnce(eveningText, r, `لفظ المساء في الذكر ${id}`);
  if (notes.length > 0 !== id in EVENING) fail(`الذكر ${id}: لفظ المساء غير مطابق لملاحظات الكتاب`);
  const eveningPlain = normalizeArabic(eveningText);
  for (const note of notes) {
    const want = normalizeArabic(note).replace(/^واذا امسي قال /, '');
    if (!eveningPlain.includes(want)) fail(`الذكر ${id}: لفظ المساء لا يطابق قول الكتاب «${note}»`);
  }
  if (!MORNING_ONLY.has(id) && id !== 78 && /اصبح|هذا اليوم/.test(eveningPlain)) fail(`الذكر ${id}: بقي لفظ الصباح في المساء`);

  if (!EVENING_ONLY.has(id)) morning.push({ id, text, repeat });
  if (!MORNING_ONLY.has(id) && !onceInMorning) evening.push({ id, text: eveningText, repeat });
}
if (dropped.size !== Object.keys(WEAK).length) fail('لم أجد كل الأذكار الضعيفة في المصدر');

// ---------- أذكار النوم (حصن المسلم) ----------
// الباب كله ثابت: ما في الصحيحين، وما صحّحه الشيخ الألباني. كل رقم مربوط بعبارته وتخريجه،
// فيتوقف البناء إذا تغيّر المصدر أو دخل ذكر لم تُراجع درجته.
const SLEEP_GRADES = {
  99: ['يجمع كفيه ثم ينفث فيهما', 'البخاري 5017'],
  100: ['الله لا اله الا هو الحي القيوم', 'آية الكرسي: البخاري 5010، صحيح الترغيب 610'],
  101: ['امن الرسول بما انزل اليه', 'آخر البقرة: البخاري 5009، مسلم 807'],
  102: ['وضعت جنبي وبك ارفعه', 'البخاري 6320 بلفظ قريب، وبلفظ الكتاب: صحيح الترمذي 3401 (حسن)'],
  103: ['خلقت نفسي وانت توفاها', 'مسلم 2712، صحيح الجامع 1270 (و«إنك» من رواية المسند 5502)'],
  104: ['قني عذابك يوم تبعث عبادك', 'صحيح أبي داود 5045 (صحيح دون «ثلاث مرار»)، السلسلة الصحيحة 2754'],
  105: ['باسمك اللهم اموت واحيا', 'البخاري 6324'],
  106: ['سبحان الله', 'البخاري 5361 و3705: التكبير أربع وثلاثون، صحيح أبي داود 5062'],
  107: ['فالق الحب والنوي', 'مسلم 2713'],
  108: ['اطعمنا وسقانا وكفانا واوانا', 'مسلم 2715'],
  109: ['عالم الغيب والشهاده', 'الكلم الطيب 22: حسن صحيح (وفيه: وإذا أخذت مضجعك)'],
  110: ['تنزيل السجده', 'صحيح الترمذي 3404، السلسلة الصحيحة 585'],
  111: ['اسلمت نفسي اليك', 'البخاري 6313'],
};
// تصحيحات طباعية، ووضع صفة الفعل بين معقوفين لتظهر بخط أصغر من الذكر نفسه
const SLEEP_FIXES = {
  99: [
    ['يَجْمَعُ كَفَّيْهِ ثُمَّ يَنْفُثُ فِيهِمَا فَيَقْرَأُ فِيهِمَا:', '[يَجْمَعُ كَفَّيْهِ ثُمَّ يَنْفُثُ فِيهِمَا فَيَقْرَأُ فِيهِمَا:] '],
    ['وَ النَّاسِ', 'وَالنَّاسِ'],
    ['ثُمَّ يَمْسَحُ', '[ثُمَّ يَمْسَحُ'],
    ['أَقبَلَ', 'أَقْبَلَ'],
    ['مِنْ جَسَدِهِ (يفعلُ ذلك ثلاثَ مرَّاتٍ).', 'مِنْ جَسَدِهِ (يفعلُ ذلك ثلاثَ مرَّاتٍ).]'],
  ],
  // لفظ صحيح مسلم 2713 «ربَّ السموات وربَّ الأرض»، و«السبع» من رواية أخرى ليس فيها «ورب الأرض»
  107: [['السَّمَوَاتِ السَّبْعِ وَرَبَّ الأَرْضِ', 'السَّمَوَاتِ وَرَبَّ الأَرْضِ']],
  110: [['السَّجْدَة ِ', 'السَّجْدَةِ'], ['الَّذي', 'الَّذِي']],
};
// التسبيح والتحميد والتكبير: عدّاد لكل واحد بعدده الذي نصّ عليه الكتاب
const TASBIH = 'سُبْحَانَ اللَّهِ (ثلاثاً وثلاثين) وَالْحَمْدُ لِلَّهِ (ثلاثاً وثلاثين) وَاللَّهُ أَكْبَرُ (أربعاً وثلاثينَ).';
const TASBIH_PARTS = [
  { id: 1061, text: 'سُبْحَانَ اللَّهِ (ثلاثاً وثلاثين).', repeat: 33 },
  { id: 1062, text: 'الْحَمْدُ لِلَّهِ (ثلاثاً وثلاثين).', repeat: 33 },
  { id: 1063, text: 'اللَّهُ أَكْبَرُ (أربعاً وثلاثينَ).', repeat: 34 },
];

const sleepItems = readJson('hisn-28.json')['أذكار النوم'];
if (!Array.isArray(sleepItems) || sleepItems.map((x) => x.ID).join() !== Object.keys(SLEEP_GRADES).join()) fail('أذكار النوم');
const sleep = [];
for (const it of sleepItems) {
  const id = it.ID;
  // (( )) علامة الحديث في الكتاب، وـ تطويل للزينة
  let text = tidy(it.ARABIC_TEXT.replace(/ـ/g, '').replace(/\(\(/g, '').replace(/\)\)(?!\))/g, ''));
  if (!normalizeArabic(text).includes(SLEEP_GRADES[id][0])) fail(`ذكر النوم ${id} ليس «${SLEEP_GRADES[id][0]}»`);
  if (id === 106) {
    if (text !== shaddaFirst(TASBIH)) fail('نص التسبيح عند النوم تغيّر: ' + text);
    sleep.push(...TASBIH_PARTS.map((p) => ({ ...p, text: shaddaFirst(p.text) })));
    continue;
  }
  for (const f of SLEEP_FIXES[id] ?? []) text = replaceOnce(text, f, `تصحيح ذكر النوم ${id}`);
  text = tidy(text);
  const repeat = Number(it.REPEAT) || 1;
  if (statedCount(text) !== repeat) fail(`عدد تكرار ذكر النوم ${id}`);
  sleep.push({ id, text, repeat });
}

write('adhkar.json', {
  title: 'أذكار الصباح والمساء والنوم',
  source: 'حصن المسلم من أذكار الكتاب والسنة - سعيد بن علي بن وهف القحطاني، ما صحّحه منها أو حسّنه الشيخ الألباني فقط',
  sourceUrl: 'https://www.hisnmuslim.com',
  morning,
  evening,
  sleep,
});
console.log(`✓ الأذكار: ${morning.length} للصباح، ${evening.length} للمساء، ${sleep.length} للنوم`);

// ---------- أدعية من صحيح البخاري (كتاب الدعوات) ----------
const bukhari = readJson('bukhari-80.json');
const hadiths = bukhari.hadiths;
if (hadiths.length < 100) fail('أحاديث كتاب الدعوات');
for (const h of hadiths) if (h.hadithnumber < 6304 || h.hadithnumber > 6411) fail('رقم حديث خارج كتاب الدعوات ' + h.hadithnumber);
// مدخلان في المصدر يحملان رقمين: 6379 فيه حديثان (6378 ثم «وعن هشام بن زيد... مثله»)،
// و6381 حديث واحد برقمين. نحفظ أول رقم (from)، وtwo للمدخل الذي فيه حديثان
const DOUBLE = { 6379: 2, 6381: 1 };
let prev = 6303;
const duaItems = hadiths.map((h) => {
  const item = { n: h.hadithnumber, text: h.text.trim(), key: normalizeArabic(h.text) };
  if (h.hadithnumber - prev > 1) {
    if (!DOUBLE[h.hadithnumber]) fail('مدخل برقمين لم يُراجع: ' + h.hadithnumber);
    item.from = prev + 1;
    if (DOUBLE[h.hadithnumber] === 2) item.two = 1;
  }
  if (h.hadithnumber <= prev) fail('ترتيب أرقام الأحاديث ' + h.hadithnumber);
  prev = h.hadithnumber;
  return item;
});
if (prev !== 6411) fail('آخر حديث في كتاب الدعوات ' + prev);
write('bukhari-duas.json', {
  title: 'كتاب الدعوات - صحيح البخاري',
  source: 'صحيح البخاري، كتاب الدعوات (الأحاديث 6304 - 6411)',
  items: duaItems,
});
console.log(`✓ البخاري: ${hadiths.length} حديث`);
