// يولّد أيقونات تطبيق الجوال (أندرويد وآيفون) وشاشة البداية وأيقونة الإشعار من رسم واحد.
// npm run icons:native
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ANDROID_RES = 'android/app/src/main/res';
const IOS_ASSETS = 'ios/App/App/Assets.xcassets';

const SKY = `<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="#27306a"/><stop offset="0.65" stop-color="#5b4f8c"/><stop offset="1" stop-color="#d79a93"/>
</linearGradient>`;

// الرسم نفسه في icon.svg: أفق وقوس منقط وشمس. scale يصغّره حول المركز لمنطقة الأمان.
const art = (scale = 1) => `<g transform="translate(256 256) scale(${scale}) translate(-256 -256)">
  <path d="M86 330 A170 150 0 0 1 426 330" fill="none" stroke="#fff" stroke-opacity="0.55" stroke-width="10" stroke-linecap="round" stroke-dasharray="2 26"/>
  <line x1="70" y1="330" x2="442" y2="330" stroke="#fff" stroke-width="12" stroke-linecap="round"/>
  <circle cx="352" cy="214" r="62" fill="#f0b429" opacity="0.28"/>
  <circle cx="352" cy="214" r="40" fill="#f0b429"/>
</g>`;

const svg = (body, defs = '') => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>${defs}</defs>${body}</svg>`);

const full = (shape) => svg(`${shape}${art(1)}`, SKY);
const square = full('<rect width="512" height="512" fill="url(#sky)"/>');
const rounded = full('<rect width="512" height="512" rx="112" fill="url(#sky)"/>');
const circle = full('<circle cx="256" cy="256" r="256" fill="url(#sky)"/>');
const background = svg('<rect width="512" height="512" fill="url(#sky)"/>', SKY);
// أندرويد يقص الأيقونة المتكيفة؛ نضع الرسم داخل الثلثين الأوسطين
const foreground = svg(art(0.62));
// أيقونة شريط الإشعارات: بيضاء بالكامل على خلفية شفافة
const statusIcon = svg(`<g fill="none" stroke="#fff" stroke-linecap="round">
  <line x1="40" y1="380" x2="472" y2="380" stroke-width="44"/>
  <path d="M110 380 a146 146 0 0 1 292 0" stroke-width="44"/>
  <path d="M256 120 V60 M120 176 l-42 -42 M392 176 l42 -42" stroke-width="44"/>
</g>`);

const png = (input, size, file, opts = {}) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let img = sharp(input, { density: 300 }).resize(size, size);
  if (opts.flatten) img = img.flatten({ background: '#27306a' });
  return img.png().toFile(file);
};

const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, k] of Object.entries(DENSITIES)) {
  await png(rounded, 48 * k, `${ANDROID_RES}/mipmap-${d}/ic_launcher.png`);
  await png(circle, 48 * k, `${ANDROID_RES}/mipmap-${d}/ic_launcher_round.png`);
  await png(foreground, 108 * k, `${ANDROID_RES}/mipmap-${d}/ic_launcher_foreground.png`);
  await png(background, 108 * k, `${ANDROID_RES}/mipmap-${d}/ic_launcher_background.png`);
  await png(statusIcon, 24 * k, `${ANDROID_RES}/drawable-${d}/ic_stat_sakeenah.png`);
}
for (const f of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
  fs.writeFileSync(
    `${ANDROID_RES}/mipmap-anydpi-v26/${f}`,
    `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
`,
  );
}

// آيفون: أيقونة واحدة 1024 بلا شفافية (يقص النظام الزوايا بنفسه)
await png(square, 1024, `${IOS_ASSETS}/AppIcon.appiconset/AppIcon-512@2x.png`, { flatten: true });

// شاشات البداية: خلفية الليل وفي وسطها الرسم، بنفس مقاسات الملفات الموجودة
const splashFiles = [
  ...fs.readdirSync(ANDROID_RES).filter((d) => d.startsWith('drawable')).map((d) => `${ANDROID_RES}/${d}/splash.png`),
  ...fs.readdirSync(`${IOS_ASSETS}/Splash.imageset`).filter((f) => f.endsWith('.png')).map((f) => `${IOS_ASSETS}/Splash.imageset/${f}`),
].filter((f) => fs.existsSync(f));
for (const f of splashFiles) {
  const { width, height } = await sharp(f).metadata();
  const side = Math.round(Math.min(width, height) * 0.32);
  const icon = await sharp(rounded, { density: 300 }).resize(side, side).png().toBuffer();
  const out = await sharp({ create: { width, height, channels: 3, background: '#1b2148' } })
    .composite([{ input: icon, gravity: 'center' }])
    .png()
    .toBuffer();
  fs.writeFileSync(f, out);
}

console.log(`✓ أيقونات أندرويد وآيفون، و${splashFiles.length} شاشة بداية`);
