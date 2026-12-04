// فحص سريع لشاشة الأدعية في نسخة البناء: البحث بالرقم العربي، وظهور الرقمين للمداخل المدمجة.
// npm run build && node scripts/check-duas-screen.mjs
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve('dist');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let f = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(ROOT, 'index.html');
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? '✓' : '✗'} ${label}`);
  if (!ok) failed++;
};
try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/#/duas`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('.hadith');
  check((await page.$$('.hadith')).length === 106, 'تظهر 106 مداخل');
  const nums = await page.$$eval('.hadith__num', (els) => els.map((e) => e.textContent));
  check(nums[0] === 'حديث رقم ٦٣٠٤', `أول رقم: ${nums[0]}`);
  check(nums.includes('الحديثان رقم ٦٣٧٨ و٦٣٧٩') && nums.includes('حديث رقم ٦٣٨٠ و٦٣٨١'), 'المدخلان المدمجان برقميهما');
  for (const [q, want] of [
    ['٦٣٧٨', 'الحديثان رقم ٦٣٧٨ و٦٣٧٩'],
    ['6379', 'الحديثان رقم ٦٣٧٨ و٦٣٧٩'],
    ['٦٣٠٦', 'حديث رقم ٦٣٠٦'],
  ]) {
    await page.focus('.search input');
    await page.keyboard.down('Control');
    await page.keyboard.press('KeyA');
    await page.keyboard.up('Control');
    await page.keyboard.press('Backspace');
    await page.type('.search input', q);
    await new Promise((r) => setTimeout(r, 300));
    const got = await page.$$eval('.hadith__num', (els) => els.map((e) => e.textContent));
    check(got.length === 1 && got[0] === want, `البحث «${q}»: ${got.join(' | ')}`);
  }
} finally {
  await browser.close();
  server.close();
}
process.exit(failed ? 1 : 0);
