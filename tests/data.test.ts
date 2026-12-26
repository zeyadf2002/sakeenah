// يتحقق من أن ملفات البيانات المبنية سليمة ومطابقة لمصادرها حرفاً بحرف.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { normalizeArabic } from '../src/lib/arabic';
import type { AdhkarData, DuasData, JuzStart, SearchRow, Surah, SurahMeta } from '../src/lib/data';

const read = <T>(p: string): T => {
  const s = fs.readFileSync(path.resolve(p), 'utf8');
  return JSON.parse(s.charCodeAt(0) === 0xfeff ? s.slice(1) : s) as T;
};

const index = read<SurahMeta[]>('public/data/quran/index.json');
const surahs = index.map((s) => read<Surah>(`public/data/quran/${s.n}.json`));
const raw = read<{ data: { surahs: { number: number; ayahs: { text: string }[] }[] } }>('data-raw/quran-uthmani.json').data.surahs;
const dropBom = (t: string) => (t.charCodeAt(0) === 0xfeff ? t.slice(1) : t);

describe('القرآن الكريم', () => {
  it('114 سورة و6236 آية', () => {
    expect(surahs).toHaveLength(114);
    expect(surahs.reduce((n, s) => n + s.ayahs.length, 0)).toBe(6236);
  });

  it('كل آية مطابقة للمصدر حرفاً بحرف (بعد فصل البسملة فقط)', () => {
    for (const s of surahs) {
      const src = raw[s.n - 1].ayahs;
      expect(s.ayahs.length).toBe(src.length);
      s.ayahs.forEach((a, i) => {
        const original = dropBom(src[i].text);
        let rebuilt = i === 0 && s.basmala ? `${s.basmala} ${a.t}` : a.t;
        // التصحيحات الخمسة (مشروحة في build-data.mjs) نعكسها لنقارن بالمصدر
        if (['2:181', '8:6', '13:37'].includes(`${s.n}:${a.n}`)) rebuilt = rebuilt.replace('\u062F\u064E \u0645\u064E\u0627', '\u062F\u064E\u0645\u064E\u0627');
        if (s.n === 12 && (a.n === 39 || a.n === 41)) rebuilt = rebuilt.replace('\u0635\u064E\u0670', '\u0635\u064E\u0649\u0670');
        expect(rebuilt, `${s.n}:${a.n}`).toBe(original);
      });
    }
  });

  it('الفاتحة: البسملة هي الآية الأولى، والتوبة بلا بسملة', () => {
    expect(surahs[0].basmala).toBeNull();
    expect(surahs[0].ayahs).toHaveLength(7);
    expect(surahs[8].basmala).toBeNull();
    expect(surahs.filter((s) => s.basmala).length).toBe(112);
  });

  it('أول البقرة «الٓمٓ» وآية الكرسي رقم 255', () => {
    expect(surahs[1].ayahs[0].t).toBe('الٓمٓ');
    // نقارن بعد حذف التشكيل حتى لا يتأثر الاختبار بترتيب الحركات في الكتابة
    expect(normalizeArabic(surahs[1].ayahs[254].t).startsWith('الله لا اله الا هو الحي القيوم')).toBe(true);
  });

  it('604 صفحات و30 جزءاً و15 سجدة', () => {
    const pages = new Set(surahs.flatMap((s) => s.ayahs.map((a) => a.p)));
    expect(pages.size).toBe(604);
    const juz = read<JuzStart[]>('public/data/quran/juz.json');
    expect(juz.map((j) => j.j)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    expect(surahs.flatMap((s) => s.ayahs.filter((a) => a.s)).length).toBe(15);
  });

  it('ملف البحث يغطي كل الآيات', () => {
    const search = read<SearchRow[]>('public/data/quran/search.json');
    expect(search).toHaveLength(6236);
    expect(search.find((r) => r[0] === 112 && r[1] === 1)?.[2]).toBe('قل هو الله احد');
  });
});

describe('الأذكار والأحاديث', () => {
  describe('أذكار الصباح والمساء من حصن المسلم', () => {
    const a = read<AdhkarData>('public/data/adhkar.json');
    const plain = (x: { text: string }) => normalizeArabic(x.text);
    const ids = (list: { id: number }[]) => list.map((x) => x.id);
    const weak = [80, 81, 83, 89, 98]; // ضعّفها الألباني
    const all = Array.from({ length: 24 }, (_, i) => 75 + i).filter((id) => !weak.includes(id));

    it('الصحيح والحسن فقط: الأذكار التي ضعّفها الألباني ليست في التطبيق', () => {
      const texts = [...a.morning, ...a.evening].map(plain).join(' | ');
      for (const phrase of ['اصبحت اشهدك', 'امسيت اشهدك', 'بي من نعمه', 'حسبي الله لا اله الا هو', 'فتحه ونصره', 'فتحها ونصرها', 'صل وسلم علي نبينا']) {
        expect(texts).not.toContain(phrase);
      }
      expect(a.source).toContain('الألباني');
    });

    it('«رضيت بالله رباً» مرة واحدة في الصباح فقط، كما صحّ عند الألباني', () => {
      const m = a.morning.find((x) => x.id === 87)!;
      expect(plain(m)).toContain('رضيت بالله ربا وبالاسلام دينا وبمحمد');
      expect(plain(m)).not.toContain('ثلاث مرات');
      expect(m.repeat).toBe(1);
      expect(a.evening.find((x) => x.id === 87)).toBeUndefined();
    });

    it('لكل وقت قائمته: ما خصّه الكتاب بالصباح لا يظهر في المساء، والعكس', () => {
      expect(ids(a.morning)).toEqual(all.filter((id) => id !== 97)); // أعوذ بكلمات الله التامات (إذا أمسى)
      expect(ids(a.evening)).toEqual(all.filter((id) => ![87, 93, 94, 95].includes(id))); // (إذا أصبح)
      expect(a.morning).toHaveLength(18);
      expect(a.evening).toHaveLength(15);
      for (const x of [...a.morning, ...a.evening]) {
        expect(x.text.length).toBeGreaterThan(10);
        expect(x.text, `${x.id}`).not.toContain('['); // ملاحظات الكتاب صارت لفظاً في وقتها
      }
    });

    it('أذكار المساء بلفظ المساء', () => {
      for (const x of a.evening) {
        if (x.id === 78) expect(plain(x)).toContain('اللهم بك امسينا وبك اصبحنا وبك نحيا وبك نموت واليك المصير');
        else expect(plain(x), `${x.id}`).not.toMatch(/اصبح|هذا اليوم/);
      }
      const e = (id: number) => plain(a.evening.find((x) => x.id === id)!);
      expect(e(77)).toMatch(/^امسينا وامسي الملك لله .* خير ما في هذه الليله وخير ما بعدها واعوذ بك من شر ما في هذه الليله وشر ما بعدها /);
      expect(e(90)).toMatch(/^امسينا علي فطره الاسلام/);
    });

    it('أذكار الصباح بلفظ الصباح', () => {
      for (const x of a.morning) {
        if (x.id === 78) expect(plain(x)).toContain('اللهم بك اصبحنا وبك امسينا وبك نحيا وبك نموت واليك النشور');
        else expect(plain(x), `${x.id}`).not.toMatch(/امسي|هذه الليله/);
      }
    });

    it('الذكر الواحد بنصه نفسه في الوقتين إلا ما يتغيّر لفظه', () => {
      const changes = new Set([77, 78, 90]);
      for (const m of a.morning) {
        const e = a.evening.find((x) => x.id === m.id);
        if (!e) continue;
        expect(e.repeat).toBe(m.repeat);
        if (changes.has(m.id)) expect(e.text).not.toBe(m.text);
        else expect(e.text, `${m.id}`).toBe(m.text);
      }
    });

    it('عدد التكرار مطابق لما في نص الذكر', () => {
      const counts: [string, number][] = [['ثلاث مرات', 3], ['اربع مرات', 4], ['سبع مرات', 7], ['عشر مرات', 10], ['مايه مره', 100]];
      for (const x of [...a.morning, ...a.evening]) {
        const stated = counts.find(([w]) => plain(x).includes(w))?.[1] ?? 1;
        expect(x.repeat, `${x.id}`).toBe(stated);
      }
      expect(a.morning.find((x) => x.id === 76)!.repeat).toBe(3); // المعوذات ثلاث مرات
      expect(a.morning.find((x) => x.id === 91)!.repeat).toBe(100); // سبحان الله وبحمده مائة مرة
    });
  });

  describe('أذكار النوم من حصن المسلم', () => {
    const { sleep } = read<AdhkarData>('public/data/adhkar.json');
    const plain = (id: number) => normalizeArabic(sleep.find((x) => x.id === id)!.text);
    const ayah = (s: number, a: number) => normalizeArabic(surahs[s - 1].ayahs[a - 1].t);

    it('كل أذكار الباب بترتيبها، والتسبيح ثلاثة عدّادات', () => {
      expect(sleep.map((x) => x.id)).toEqual([99, 100, 101, 102, 103, 104, 105, 1061, 1062, 1063, 107, 108, 109, 110, 111]);
      expect(sleep.filter((x) => x.repeat > 1).map((x) => [x.id, x.repeat])).toEqual([[99, 3], [1061, 33], [1062, 33], [1063, 34]]);
    });

    it('بلا علامات زائدة من المصدر', () => {
      for (const x of sleep) {
        expect(x.text, `${x.id}`).not.toMatch(/\(\(|\)\)|ـ|\s[،.ً-ْ]|\s{2}/);
        expect(x.text).toBe(x.text.trim());
      }
      expect(sleep.filter((x) => x.text.includes('[')).map((x) => x.id)).toEqual([99]); // صفة النفث والمسح
    });

    it('الآيات مطابقة للمصحف', () => {
      // حصن المسلم بالرسم الإملائي والمصحف بالعثماني (السموات/السموت)، فنقارن الحروف دون حروف المد والهمزة
      const squash = (t: string) => t.replace(/[^ء-ي]|[اويىءئؤ]/g, '');
      expect(squash(plain(100))).toBe(squash(ayah(2, 255)));
      expect(squash(plain(101))).toBe(squash(ayah(2, 285) + ayah(2, 286)));
      for (const s of [112, 113, 114]) expect(squash(plain(99))).toContain(squash(surahs[s - 1].ayahs.map((a) => normalizeArabic(a.t)).join('')));
    });

    it('ما رواه البخاري في كتاب الدعوات بلفظه', () => {
      const duas = read<DuasData>('public/data/bukhari-duas.json').items;
      const squash = (t: string) => normalizeArabic(t).replace(/[^ء-ي]/g, '');
      for (const [id, n] of [[105, 6324], [111, 6313]]) {
        expect(squash(duas.find((h) => h.n === n)!.text), `${id}`).toContain(squash(sleep.find((x) => x.id === id)!.text));
      }
    });
  });

  it('كتاب الدعوات من صحيح البخاري بأرقامه', () => {
    const d = read<DuasData>('public/data/bukhari-duas.json');
    expect(d.items).toHaveLength(106);
    expect(d.items[0].n).toBe(6304);
    expect(d.items.at(-1)!.n).toBe(6411);
    const src = read<{ hadiths: { hadithnumber: number; text: string }[] }>('data-raw/bukhari-80.json').hadiths;
    d.items.forEach((h, i) => expect(h.text).toBe(src[i].text.trim()));
  });

  it('كل رقم من 6304 إلى 6411 يظهر مرة واحدة (والمداخل المدمجة برقميها)', () => {
    const d = read<DuasData>('public/data/bukhari-duas.json');
    const covered: number[] = [];
    for (const h of d.items) for (let n = h.from ?? h.n; n <= h.n; n++) covered.push(n);
    expect(covered).toEqual(Array.from({ length: 108 }, (_, i) => 6304 + i));
    expect(d.items.filter((h) => h.two).map((h) => h.n)).toEqual([6379]); // 6381 حديث واحد برقمين
    expect(d.items.filter((h) => h.from).map((h) => [h.from, h.n])).toEqual([
      [6378, 6379],
      [6380, 6381],
    ]);
  });
});
