// يبني تطبيق أندرويد باستخدام Java 21 وAndroid SDK المثبتين محلياً، دون تغيير إعدادات النظام.
//   npm run app:android  ← نسخة تجربة (APK) تُثبَّت مباشرة على الجوال
//   npm run play:key     ← ينشئ مفتاح الرفع لمتجر Google Play (مرة واحدة)
//   npm run app:play     ← نسخة المتجر موقّعة بمفتاح الرفع: AAB لجوجل بلاي وAPK للتثبيت المباشر
// كلمة مرور المفتاح لا تُحفظ في أي ملف: تُكتب في الطرفية عند الطلب ولا تظهر على الشاشة.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// الأدوات في C:\Users\<المستخدم>\sakeenah-tools (خارج AppData حتى تراها كل البرامج والطرفيات)
const TOOLS = path.join(os.homedir(), 'sakeenah-tools');
const javaHome = [process.env.SAKEENAH_JAVA_HOME, path.join(TOOLS, 'jdk-21'), process.env.JAVA_HOME].find(
  (p) => p && fs.existsSync(path.join(p, 'bin', 'java.exe')),
);
const sdk = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, path.join(TOOLS, 'android-sdk')].find((p) => p && fs.existsSync(path.join(p, 'platforms')));

if (!javaHome) throw new Error('لم أجد Java 21. ثبّته أو حدّد مساره في المتغير SAKEENAH_JAVA_HOME.');
if (!sdk) throw new Error('لم أجد Android SDK. ثبّته أو حدّد مساره في المتغير ANDROID_HOME.');

// مفتاح الرفع خارج مجلد المشروع (بمسار إنجليزي لأن أدوات Java لا تقرأ المسارات العربية)
const KEY_DIR = path.join(os.homedir(), 'sakeenah-keys');
const KEY_FILE = path.join(KEY_DIR, 'sakeenah-upload.jks');
const KEY_ALIAS = 'upload';
const PROPS = 'android/keystore.properties';
const keytool = path.join(javaHome, 'bin', 'keytool.exe');

const mode = process.argv[2] ?? 'debug';

if (mode === 'key') {
  await createUploadKey();
} else {
  await build(mode === 'release');
}

async function createUploadKey() {
  if (fs.existsSync(KEY_FILE)) {
    console.log(`مفتاح الرفع موجود مسبقاً: ${KEY_FILE}\nلن أنشئ مفتاحاً جديداً حتى لا يضيع القديم.`);
  } else {
    fs.mkdirSync(KEY_DIR, { recursive: true });
    console.log('\nاختر كلمة مرور جديدة لمفتاح الرفع (6 أحرف على الأقل).');
    console.log('احفظها في مكان آمن: ستحتاجها مع كل تحديث للتطبيق في المتجر.\n');
    let password = '';
    for (;;) {
      const [first, second] = await askNewPassword();
      if (first.length < 6) {
        console.log('قصيرة: يلزم 6 أحرف على الأقل. حاول مرة ثانية.\n');
        continue;
      }
      if (first !== second) {
        console.log('الكلمتان مختلفتان. حاول مرة ثانية.\n');
        continue;
      }
      password = first;
      break;
    }
    console.log('✓ تم. جارٍ إنشاء المفتاح…');
    // كلمة المرور تصل للأداة عبر متغير بيئة مؤقت، فلا تظهر في الأوامر ولا تُحفظ في ملف
    const res = spawnSync(
      keytool,
      [
        '-genkeypair', '-keystore', KEY_FILE, '-storetype', 'PKCS12', '-alias', KEY_ALIAS,
        '-keyalg', 'RSA', '-keysize', '4096', '-validity', '10000', '-dname', 'CN=Sakeenah',
        '-storepass:env', 'SAKEENAH_KEY_PASSWORD', '-keypass:env', 'SAKEENAH_KEY_PASSWORD',
      ],
      { stdio: 'inherit', env: { ...process.env, SAKEENAH_KEY_PASSWORD: password } },
    );
    if (res.status !== 0 || !fs.existsSync(KEY_FILE)) {
      console.error('\nلم يُنشأ المفتاح.');
      process.exit(1);
    }
  }
  fs.writeFileSync(PROPS, `storeFile=${KEY_FILE.replace(/\\/g, '/')}\nkeyAlias=${KEY_ALIAS}\n`);
  console.log(`\n✓ مفتاح الرفع: ${KEY_FILE}`);
  console.log('انسخ هذا الملف مع كلمة مروره إلى مكان آمن (ذاكرة USB أو تخزين سحابي خاص).');
}

async function build(release) {
  // مسار الـSDK للمشروع (هذا الملف خاص بالجهاز ولا يُرفع للمستودع)
  fs.writeFileSync('android/local.properties', `sdk.dir=${sdk.replace(/\\/g, '\\\\').replace(':', '\\:')}\n`);

  const env = { ...process.env, JAVA_HOME: javaHome, ANDROID_HOME: sdk };
  if (release) {
    if (!fs.existsSync(PROPS)) {
      console.error('لا يوجد مفتاح رفع بعد. شغّل أولاً: npm run play:key');
      process.exit(1);
    }
    if (!env.SAKEENAH_KEY_PASSWORD) env.SAKEENAH_KEY_PASSWORD = await askPassword('كلمة مرور مفتاح الرفع لتوقيع نسخة المتجر', 'كلمة مرور مفتاح الرفع: ');
  }

  // أدوات Java على ويندوز لا تقرأ المسارات غير الإنجليزية (مثل «تطبيقات»)، فنبني عبر اختصار
  // (junction) باسم إنجليزي يشير إلى مجلد المشروع نفسه. لا يُنقل أو يُنسخ أي ملف.
  let root = process.cwd();
  if (/[^\x20-\x7E]/.test(root)) {
    const link = path.join(TOOLS, 'project');
    const pointsHere = fs.existsSync(link) && fs.realpathSync(link) === fs.realpathSync(root);
    if (!pointsHere) {
      // rmdir يحذف الاختصار نفسه فقط، ويرفض الحذف إذا كان مجلداً حقيقياً فيه ملفات
      if (fs.existsSync(link)) fs.rmdirSync(link);
      fs.mkdirSync(path.dirname(link), { recursive: true });
      fs.symlinkSync(root, link, 'junction');
    }
    root = link;
  }
  const androidDir = path.join(root, 'android');
  // نسخة المتجر تبني ملفين بالتوقيع نفسه: AAB يُرفع إلى Google Play، وAPK يُثبَّت مباشرة (مثل صفحة GitHub)
  const tasks = release ? 'bundleRelease assembleRelease' : 'assembleDebug';
  const res = spawnSync(`"${path.join(androidDir, 'gradlew.bat')}" ${tasks} --no-daemon --console=plain`, {
    cwd: androidDir,
    stdio: 'inherit',
    shell: true,
    env,
  });
  if (res.status !== 0) {
    if (release) console.error('\nفشل البناء. إذا ظهر خطأ في كلمة المرور فأعد المحاولة وتأكد منها.');
    process.exit(res.status ?? 1);
  }

  if (!release) {
    console.log('✓ android/app/build/outputs/apk/debug/app-debug.apk');
    return;
  }

  // التأكد من أن الملفين موقّعان فعلاً بمفتاح الرفع نفسه (لا يحتاج كلمة المرور)
  const aab = 'android/app/build/outputs/bundle/release/app-release.aab';
  const apk = 'android/app/build/outputs/apk/release/app-release.apk';
  const check = spawnSync(keytool, ['-printcert', '-jarfile', path.join(root, aab)], { encoding: 'utf8' });
  const aabSha = check.status === 0 ? check.stdout.match(/SHA256:\s*([0-9A-F:]+)/i)?.[1] : undefined;
  if (!aabSha) {
    console.error('\nملف AAB غير موقّع، ولن يقبله المتجر.');
    process.exit(1);
  }
  const apkSha = apkSignature(path.join(root, apk));
  if (!apkSha) {
    console.error('\nملف APK غير موقّع.');
    process.exit(1);
  }
  if (apkSha !== aabSha.replace(/:/g, '').toLowerCase()) {
    console.error('\nملف APK موقّع بمفتاح غير مفتاح الرفع.');
    process.exit(1);
  }
  console.log(`\n✓ الملفان موقّعان بمفتاح الرفع (SHA-256 ${aabSha.slice(0, 23)}…)`);
  console.log(`✓ ${aab}  ← لمتجر Google Play`);
  console.log(`✓ ${apk}  ← للتثبيت المباشر على الجوال`);
}

/** بصمة SHA-256 لشهادة توقيع ملف APK، بأداة apksigner من أحدث build-tools في Android SDK. */
function apkSignature(file) {
  const dir = path.join(sdk, 'build-tools');
  const versions = fs.existsSync(dir)
    ? fs.readdirSync(dir).filter((v) => fs.existsSync(path.join(dir, v, 'lib', 'apksigner.jar')))
    : [];
  versions.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const latest = versions.at(-1);
  if (!latest) return undefined;
  const res = spawnSync(
    path.join(javaHome, 'bin', 'java.exe'),
    ['-jar', path.join(dir, latest, 'lib', 'apksigner.jar'), 'verify', '--print-certs', file],
    { encoding: 'utf8' },
  );
  if (res.status !== 0) return undefined;
  return res.stdout.match(/SHA-256 digest:\s*([0-9a-f]+)/i)?.[1]?.toLowerCase();
}

/**
 * نافذة ويندوز عربية لكلمة المرور (أسهل من الطرفية): خانة واحدة، أو خانتان للتأكيد عند الإنشاء،
 * مع خيار «إظهار كلمة المرور» حتى يرى الكاتب ما كتبه، وتنبيه فوري إذا اختلفت الخانتان.
 * تصل كلمة المرور إلى هذا البرنامج عبر قناة داخلية، ولا تُعرض في الطرفية ولا تُحفظ في ملف.
 * يعيد null إذا تعذّر فتح النافذة، ويُنهي البرنامج إذا ضغط المستخدم «إلغاء».
 */
function passwordWindow({ title, intro, confirm }) {
  if (process.platform !== 'win32') return null;
  const q = (s) => `'${s.replace(/'/g, "''")}'`;
  const ps = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
$confirm = $${confirm ? 'true' : 'false'}
$f = New-Object System.Windows.Forms.Form
$f.Text = ${q(title)}
$f.RightToLeft = 'Yes'; $f.RightToLeftLayout = $true
$f.StartPosition = 'CenterScreen'; $f.FormBorderStyle = 'FixedDialog'
$f.MaximizeBox = $false; $f.MinimizeBox = $false; $f.TopMost = $true
$f.Font = New-Object System.Drawing.Font('Segoe UI', 11)
$f.ClientSize = New-Object System.Drawing.Size(460, $(if ($confirm) { 330 } else { 240 }))
function Add-Label($text, $y, $h) { $l = New-Object System.Windows.Forms.Label; $l.Text = $text; $l.Location = New-Object System.Drawing.Point(20, $y); $l.Size = New-Object System.Drawing.Size(420, $h); $f.Controls.Add($l); $l }
function Add-Box($y) { $t = New-Object System.Windows.Forms.TextBox; $t.UseSystemPasswordChar = $true; $t.Location = New-Object System.Drawing.Point(20, $y); $t.Size = New-Object System.Drawing.Size(420, 30); $t.RightToLeft = 'No'; $f.Controls.Add($t); $t }
$null = Add-Label ${q(intro)} 14 56
$null = Add-Label 'كلمة المرور' 76 26
$t1 = Add-Box 104
$y = 146
if ($confirm) { $null = Add-Label 'اكتبها مرة ثانية للتأكيد' 146 26; $t2 = Add-Box 174; $y = 216 }
$show = New-Object System.Windows.Forms.CheckBox; $show.Text = 'إظهار كلمة المرور'; $show.Location = New-Object System.Drawing.Point(20, $y); $show.Size = New-Object System.Drawing.Size(420, 28); $f.Controls.Add($show)
$show.Add_CheckedChanged({ $t1.UseSystemPasswordChar = -not $show.Checked; if ($confirm) { $t2.UseSystemPasswordChar = -not $show.Checked } })
$err = Add-Label '' ($y + 30) 26; $err.ForeColor = [System.Drawing.Color]::Firebrick
$ok = New-Object System.Windows.Forms.Button; $ok.Text = 'حفظ'; $ok.Size = New-Object System.Drawing.Size(110, 36); $ok.Location = New-Object System.Drawing.Point(20, ($y + 62)); $f.Controls.Add($ok)
$cancel = New-Object System.Windows.Forms.Button; $cancel.Text = 'إلغاء'; $cancel.Size = New-Object System.Drawing.Size(110, 36); $cancel.Location = New-Object System.Drawing.Point(140, ($y + 62)); $cancel.DialogResult = 'Cancel'; $f.Controls.Add($cancel)
$ok.Add_Click({
  if ($t1.Text.Length -lt 6) { $err.Text = 'قصيرة: اكتب 6 أحرف على الأقل.' }
  elseif ($confirm -and $t1.Text -cne $t2.Text) { $err.Text = 'الخانتان مختلفتان. اضغط «إظهار كلمة المرور» وقارن بينهما.' }
  else { $f.DialogResult = 'OK'; $f.Close() }
})
$f.AcceptButton = $ok; $f.CancelButton = $cancel
$f.Add_Shown({ $f.Activate(); $t1.Focus() })
if ($f.ShowDialog() -eq 'OK') { [Console]::Out.Write('OK:' + $t1.Text) } else { [Console]::Out.Write('CANCEL') }
`;
  console.log(`\n← ظهرت نافذة «${title}» على الشاشة. اكتب كلمة المرور فيها ثم اضغط «حفظ».`);
  const res = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const out = res.stdout ?? '';
  if (out.startsWith('OK:')) {
    console.log('✓ وصلت كلمة المرور.');
    return out.slice(3);
  }
  if (out.startsWith('CANCEL')) {
    console.log('أُغلقت النافذة دون كلمة مرور. لم يتغير شيء.');
    process.exit(1);
  }
  console.log('تعذّر فتح النافذة، فلنكمل هنا في الطرفية.');
  return null;
}

/** كلمة مرور جديدة مع تأكيدها: [الأولى، الثانية]. */
async function askNewPassword() {
  const pw = passwordWindow({
    title: 'سكينة: مفتاح Google Play',
    intro: 'اختر كلمة مرور جديدة لمفتاح الرفع (6 أحرف على الأقل). لا تستخدم كلمة مرور قديمة، واكتبها على ورقة قبل الحفظ.',
    confirm: true,
  });
  if (pw != null) return [pw, pw]; // النافذة نفسها تتحقق من تطابق الخانتين
  const first = await askHidden('اكتب كلمة المرور ثم اضغط Enter: ');
  const second = await askHidden('اكتبها مرة ثانية للتأكيد ثم اضغط Enter: ');
  return [first, second];
}

/** كلمة المرور الحالية لتوقيع نسخة المتجر. */
async function askPassword(message, terminalQuestion) {
  const pw = passwordWindow({ title: 'سكينة: توقيع نسخة المتجر', intro: message, confirm: false });
  return pw ?? askHidden(terminalQuestion);
}

/** يقرأ كلمة مرور من الطرفية دون إظهارها. */
function askHidden(question) {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    if (!stdin.isTTY) {
      console.error('كلمة المرور مطلوبة: شغّل الأمر من الطرفية حتى تكتبها.');
      process.exit(1);
    }
    process.stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let value = '';
    const onData = (ch) => {
      for (const c of ch) {
        if (c === '\r' || c === '\n') {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off('data', onData);
          process.stdout.write('\n');
          resolve(value);
          return;
        }
        if (c === '\u0003') process.exit(130); // Ctrl+C
        if (c === '\u007f' || c === '\b') {
          if (value) process.stdout.write('\b \b');
          value = value.slice(0, -1);
        } else if (c >= ' ') {
          value += c;
          process.stdout.write('•'); // نقطة لكل حرف حتى يعرف الكاتب أن الكتابة تصل
        }
      }
    };
    stdin.on('data', onData);
  });
}
