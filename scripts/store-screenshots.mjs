// يلتقط صور المتجر من التطبيق الحقيقي (مجلد dist) بمتصفح Chrome المثبّت على الجهاز:
//   store/screenshots/iphone-6.9/  ← 1290×2796 (آيفون 6.9 إنش، مطلوب في App Store)
//   store/screenshots/android/     ← 1080×1920 (Google Play)
//   store/graphics/                ← أيقونة 512 وصورة الواجهة 1024×500 لـGoogle Play
// npm run build && node scripts/store-screenshots.mjs
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import sharp from 'sharp';

const ROOT = path.resolve('dist');
const OUT = path.resolve('store');
const CHROME = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].find((p) => fs.existsSync(p));
if (!CHROME) throw new Error('لم أجد Chrome أو Edge');
if (!fs.existsSync(path.join(ROOT, 'index.html'))) throw new Error('شغّل npm run build أولاً');

// ---------- خادم ملفات بسيط لمجلد dist ----------
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.mp3': 'audio/mpeg', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(ROOT, 'index.html');
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}`;

// ---------- حالة التطبيق في الصور ----------
const MAKKAH = { lat: 21.4225, lng: 39.8262, tz: 'Asia/Riyadh', name: 'مكة المكرمة', country: 'SA', source: 'city' };
const RIYADH = { lat: 24.7136, lng: 46.6753, tz: 'Asia/Riyadh', name: 'الرياض', country: 'SA', source: 'city' };
const ALERTS = {
  enabled: true,
  atAdhan: { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true },
  iqama: { fajr: true, dhuhr: false, asr: true, maghrib: true, isha: false },
  iqamaMinutes: { fajr: 25, dhuhr: 20, asr: 20, maghrib: 10, isha: 20 },
};
// الأربعاء 26 نوفمبر 2026، الساعة 4:05 عصراً بتوقيت مكة (بعد العصر وقبل المغرب)
const FAKE_NOW = Date.UTC(2026, 10, 26, 13, 5);

const SHOTS = [
  { name: '1-prayer', route: '#/', location: MAKKAH, wait: '.times' },
  { name: '2-quran', route: '#/quran/18', location: MAKKAH, wait: '.mushaf__text' },
  { name: '3-qibla', route: '#/qibla', location: RIYADH, wait: '.qibla__hint', compass: 244 },
  { name: '4-adhkar', route: '#/adhkar', location: MAKKAH, wait: '.dhikr-list' },
  { name: '5-duas', route: '#/duas', location: MAKKAH, wait: '.hadith-list' },
  { name: '6-alerts', route: '#/settings', location: MAKKAH, wait: '.alert-grid', scrollTo: '#alerts-title' },
];

const SIZES = [
  { dir: 'iphone-6.9', width: 430, height: 932 }, // ×3 = 1290×2796
  { dir: 'android', width: 360, height: 640 }, // ×3 = 1080×1920
];

function setup({ settings, now, compass, adhkarKey }) {
  // يعمل في الصفحة قبل أي كود للتطبيق
  localStorage.setItem('sakeenah:settings', JSON.stringify(settings));
  localStorage.setItem('sakeenah:quran:last', JSON.stringify({ s: 18, a: 10 }));
  localStorage.setItem(adhkarKey, JSON.stringify({ 75: 1, 76: 3, 77: 1, 78: 1 }));
  const RealDate = Date;
  const offset = now - RealDate.now();
  class FakeDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(RealDate.now() + offset);
      else super(...args);
    }
    static now() {
      return RealDate.now() + offset;
    }
  }
  window.Date = FakeDate;
  if (compass != null) {
    // بوصلة وهمية تشير إلى القبلة حتى تظهر الشاشة كما على الجوال بعد السماح بالبوصلة
    try {
      Object.defineProperty(DeviceOrientationEvent, 'requestPermission', { value: undefined, configurable: true });
    } catch {
      /* المتصفح لا يطلب إذناً أصلاً */
    }
    setInterval(() => {
      window.dispatchEvent(new DeviceOrientationEvent('deviceorientationabsolute', { alpha: (360 - compass) % 360, beta: 0, gamma: 0, absolute: true }));
    }, 60);
  }
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-first-run', '--hide-scrollbars', '--lang=ar'] });
try {
  for (const size of SIZES) {
    const dir = path.join(OUT, 'screenshots', size.dir);
    fs.mkdirSync(dir, { recursive: true });
    for (const shot of SHOTS) {
      const context = await browser.createBrowserContext();
      const page = await context.newPage();
      await page.setViewport({ width: size.width, height: size.height, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
      await page.evaluateOnNewDocument(setup, {
        settings: { location: shot.location, method: null, madhab: null, adjust: { fajr: 0, sunrise: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 }, textScale: 1, alerts: ALERTS },
        now: FAKE_NOW,
        compass: shot.compass ?? null,
        adhkarKey: 'sakeenah:adhkar:2026-11-26:evening',
      });
      await page.goto(`${BASE}/${shot.route}`, { waitUntil: 'networkidle0' });
      await page.waitForSelector(shot.wait, { timeout: 15000 });
      await page.evaluate(() => document.fonts.ready);
      // ما يخص المتصفح فقط ولا يظهر في تطبيق الجوال
      await page.evaluate(() => {
        for (const p of document.querySelectorAll('.setting-row__hint')) if (p.textContent?.includes('في المتصفح')) p.remove();
      });
      if (shot.scrollTo) {
        await page.evaluate((sel) => {
          const el = document.querySelector(sel);
          if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 24);
        }, shot.scrollTo);
      }
      await new Promise((r) => setTimeout(r, shot.compass != null ? 3200 : 800));
      const file = path.join(dir, `${shot.name}.png`);
      await page.screenshot({ path: file, type: 'png' });
      const meta = await sharp(file).metadata();
      console.log(`✓ ${size.dir}/${shot.name}.png ${meta.width}×${meta.height}`);
      await context.close();
    }
  }

  // ---------- صورة الواجهة لـGoogle Play (1024×500) ----------
  const graphics = path.join(OUT, 'graphics');
  fs.mkdirSync(graphics, { recursive: true });
  const fontUrl = (p) => `${BASE}/${p}`;
  const fonts = fs.readdirSync(path.join(ROOT, 'assets')).filter((f) => f.endsWith('.woff2'));
  const plex = fonts.find((f) => f.startsWith('ibm-plex-sans-arabic-arabic-600'));
  const amiri = fonts.find((f) => f.startsWith('amiri-arabic-700'));
  const page = await browser.newPage();
  await page.setViewport({ width: 1024, height: 500, deviceScaleFactor: 1 });
  await page.goto(`${BASE}/privacy.html`); // أي صفحة من نفس الخادم حتى تُحمَّل الخطوط
  await page.setContent(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>
    @font-face { font-family: Plex; src: url(${fontUrl('assets/' + plex)}); font-weight: 600; }
    @font-face { font-family: AmiriB; src: url(${fontUrl('assets/' + amiri)}); font-weight: 700; }
    html, body { margin: 0; width: 1024px; height: 500px; overflow: hidden; }
    body { background: linear-gradient(180deg, #27306a 0%, #5b4f8c 62%, #d79a93 100%); color: #fff; font-family: Plex, sans-serif; position: relative; }
    svg { position: absolute; left: 40px; bottom: 0; }
    .text { position: absolute; right: 70px; top: 120px; width: 520px; }
    h1 { font-family: AmiriB, serif; font-size: 112px; line-height: 1.1; margin: 0 0 18px; font-weight: 700; }
    p { font-size: 30px; line-height: 1.6; margin: 0; opacity: .92; font-weight: 600; }
  </style></head><body>
    <svg width="420" height="300" viewBox="0 0 420 300">
      <path d="M30 250 A180 170 0 0 1 390 250" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="5" stroke-linecap="round" stroke-dasharray="1 16"/>
      <line x1="10" y1="250" x2="410" y2="250" stroke="#fff" stroke-width="6" stroke-linecap="round"/>
      <circle cx="120" cy="120" r="56" fill="#f0b429" opacity=".28"/><circle cx="120" cy="120" r="36" fill="#f0b429"/>
    </svg>
    <div class="text"><h1>سكينة</h1><p>مواقيت الصلاة وتنبيه الأذان والإقامة<br>القرآن الكريم، القبلة، الأذكار والأدعية</p></div>
  </body></html>`, { waitUntil: 'networkidle0' });
  await page.evaluate(() => document.fonts.ready);
  const feature = path.join(graphics, 'play-feature-1024x500.png');
  const buf = await page.screenshot({ type: 'png' });
  await sharp(buf).flatten({ background: '#27306a' }).png().toFile(feature); // بلا شفافية كما يطلب المتجر
  console.log('✓ graphics/play-feature-1024x500.png');
  await page.close();
} finally {
  await browser.close();
  server.close();
}

// ---------- أيقونة Google Play (512، مربعة كاملة؛ المتجر يقص الزوايا بنفسه) ----------
const iosIcon = 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png';
await sharp(iosIcon).resize(512, 512).png().toFile(path.join(OUT, 'graphics', 'play-icon-512.png'));
console.log('✓ graphics/play-icon-512.png');
