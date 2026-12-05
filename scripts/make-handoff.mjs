// يجهّز حزمتين منفصلتين لتسليمهما لمن سيرفع التطبيق إلى المتاجر:
//   سكينة-أبل.zip   ← مشروع آيفون كامل يُفتح في Xcode مباشرة + صفحة App Store ولقطاتها
//   سكينة-جوجل.zip  ← ملف AAB موقّع جاهز للرفع + مشروع أندرويد كامل + صفحة Google Play ولقطاتها
// لا تحتوي أي منهما مفتاح التوقيع أو كلمة مروره.
// شغّله بعد: npm run app:play   (حتى يكون الكود والملف الموقّع بآخر نسخة)
// node scripts/make-handoff.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SRC = process.cwd();
const STAGE = path.join(os.homedir(), 'sakeenah-tools', 'handoff');
const OUT_DIR = path.resolve('..');

const COMMON = [
  'src', 'public', 'scripts', 'tests', 'data-raw', 'index.html', 'package.json', 'package-lock.json',
  'tsconfig.json', 'vite.config.ts', 'capacitor.config.ts', '.gitignore',
  'store/listing.md', 'store/check-lengths.mjs',
];

// ما لا يُرسل أبداً: نواتج بناء، وإعدادات جهازي، ومفاتيح التوقيع، وملفات صوت خام كبيرة أو غير معروفة الحقوق
const EXCLUDE = [
  /(^|\/)(build|\.gradle|\.kotlin|\.idea|DerivedData|xcuserdata|\.DS_Store)(\/|$)/,
  /(^|\/)(local\.properties|keystore\.properties)$/,
  /\.(jks|keystore|p8|log)$/,
  /^data-raw\/audio\/(user|makkah|takbeer-user\.wav)(\/|$)/,
];
const keep = (rel) => !EXCLUDE.some((re) => re.test(rel));

function copy(rel, destRoot, filter = () => true) {
  const from = path.join(SRC, rel);
  if (!fs.existsSync(from)) throw new Error('ملف ناقص: ' + rel);
  fs.cpSync(from, path.join(destRoot, rel), {
    recursive: true,
    filter: (p) => {
      const r = path.relative(SRC, p).split(path.sep).join('/');
      return keep(r) && filter(r);
    },
  });
}

function zip(folder, name) {
  // tar المدمج في ويندوز ينشئ zip بمسارات تعمل على ماك ولينكس أيضاً
  const tmp = path.join(STAGE, `${folder}.zip`);
  fs.rmSync(tmp, { force: true });
  // نستخدم tar الخاص بويندوز تحديداً (نسخة Git Bash تفهم «C:» كاسم خادم)
  const tar = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
  execFileSync(tar, ['-a', '-c', '-f', tmp, '-C', STAGE, folder]);
  const out = path.join(OUT_DIR, name);
  fs.rmSync(out, { force: true });
  fs.copyFileSync(tmp, out);
  fs.rmSync(tmp, { force: true });
  return out;
}

function sizeOf(dir) {
  let n = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    n += e.isDirectory() ? sizeOf(p) : fs.statSync(p).size;
  }
  return n;
}

fs.rmSync(STAGE, { recursive: true, force: true });
fs.mkdirSync(STAGE, { recursive: true });

// ---------- حزمة أبل ----------
const APPLE = path.join(STAGE, 'sakeenah-apple');
const appleProject = path.join(APPLE, 'project');
for (const rel of COMMON) copy(rel, appleProject);
copy('ios', appleProject);
// لا ننسخ .github: نسخة سير العمل الصحيحة في المستودع العام على GitHub، والحزمة تشير إليه
for (const p of ['geolocation', 'local-notifications', 'share']) {
  // إضافات Capacitor التي يشير إليها مشروع آيفون بمسار نسبي (ios/App/CapApp-SPM/Package.swift)
  copy(`node_modules/@capacitor/${p}`, appleProject, (r) => !/^node_modules\/@capacitor\/[^/]+\/(android|node_modules)(\/|$)/.test(r));
}
copy('store/screenshots/iphone-6.9', APPLE);
for (const f of ['privacy.html', 'support.html']) fs.copyFileSync(path.join(SRC, 'public', f), path.join(APPLE, 'store', f));
fs.copyFileSync(path.join(SRC, 'store', 'listing.md'), path.join(APPLE, 'store', 'listing.md'));
fs.copyFileSync(path.join(SRC, 'store', 'handoff', 'APPLE-README.md'), path.join(APPLE, 'README.md'));

// ---------- حزمة جوجل ----------
const GOOGLE = path.join(STAGE, 'sakeenah-google');
const googleProject = path.join(GOOGLE, 'project');
for (const rel of COMMON) copy(rel, googleProject);
copy('android', googleProject);
for (const p of ['android', 'geolocation', 'local-notifications', 'share']) {
  // ما يشير إليه android/capacitor.settings.gradle بمسار نسبي
  copy(`node_modules/@capacitor/${p}`, googleProject, (r) => !/^node_modules\/@capacitor\/[^/]+\/(ios|node_modules)(\/|$)/.test(r));
}
const aab = path.join(SRC, 'android/app/build/outputs/bundle/release/app-release.aab');
if (!fs.existsSync(aab)) throw new Error('لا يوجد ملف AAB موقّع. شغّل أولاً: npm run app:play');
fs.copyFileSync(aab, path.join(GOOGLE, 'sakeenah-google-play.aab'));
copy('store/screenshots/android', GOOGLE);
copy('store/graphics', GOOGLE);
for (const f of ['privacy.html', 'support.html']) fs.copyFileSync(path.join(SRC, 'public', f), path.join(GOOGLE, 'store', f));
fs.copyFileSync(path.join(SRC, 'store', 'listing.md'), path.join(GOOGLE, 'store', 'listing.md'));
fs.copyFileSync(path.join(SRC, 'store', 'handoff', 'GOOGLE-README.md'), path.join(GOOGLE, 'README.md'));

// ---------- التحقق: لا مفاتيح، وكل ما يحتاجه كل مشروع موجود ----------
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
for (const root of [APPLE, GOOGLE]) {
  const secret = walk(root).find((f) => /keystore\.properties$|\.(jks|keystore|p8)$/.test(f));
  if (secret) throw new Error('ملف سري تسلّل إلى الحزمة: ' + secret);
}
const must = [
  [appleProject, 'ios/App/App.xcodeproj/project.pbxproj'],
  [appleProject, 'ios/App/App/public/index.html'],
  [appleProject, 'ios/App/App/capacitor.config.json'],
  [appleProject, 'ios/App/App/takbeer.wav'],
  [appleProject, 'ios/App/App/PrivacyInfo.xcprivacy'],
  [appleProject, 'node_modules/@capacitor/local-notifications/Package.swift'],
  [appleProject, 'node_modules/@capacitor/geolocation/Package.swift'],
  [appleProject, 'node_modules/@capacitor/share/Package.swift'],
  [googleProject, 'android/gradlew'],
  [googleProject, 'android/gradle/wrapper/gradle-wrapper.jar'],
  [googleProject, 'android/app/src/main/assets/public/index.html'],
  [googleProject, 'android/app/src/main/res/raw/takbeer.wav'],
  [googleProject, 'node_modules/@capacitor/android/capacitor/build.gradle'],
  [googleProject, 'node_modules/@capacitor/local-notifications/android/build.gradle'],
];
for (const [root, rel] of must) if (!fs.existsSync(path.join(root, rel))) throw new Error('ناقص في الحزمة: ' + rel);

for (const [folder, name] of [['sakeenah-apple', 'سكينة-أبل.zip'], ['sakeenah-google', 'سكينة-جوجل.zip']]) {
  const out = zip(folder, name);
  console.log(`✓ ${name}: ${(fs.statSync(out).size / 1048576).toFixed(1)} MB (${(sizeOf(path.join(STAGE, folder)) / 1048576).toFixed(1)} MB قبل الضغط)`);
}
