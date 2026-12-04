# سكينة: حزمة Google Play (أندرويد)

## بالعربي

هذه الحزمة فيها كل ما يلزم لرفع «سكينة» إلى Google Play:

| الملف | ما فيه |
|---|---|
| `sakeenah-google-play.aab` | **التطبيق جاهزاً للرفع**، موقّعاً بمفتاح الرفع الخاص بصاحب التطبيق |
| `store/listing.md` | نصوص صفحة المتجر (قسم Google Play) وإجابات أسئلة المراجعة |
| `store/screenshots/android/` | 6 لقطات (1080×1920) |
| `store/graphics/` | أيقونة المتجر (512×512) وصورة الواجهة (1024×500) |
| `store/privacy.html` و`store/support.html` | سياسة الخصوصية وصفحة الدعم (تُرفع على أي موقع ليكون لها رابط) |
| `project/` | مشروع أندرويد كاملاً للتعديل أو البناء لاحقاً (يُفتح `project/android` في Android Studio) |

**مفتاح التوقيع ليس في هذه الحزمة.** يبقى عند صاحب التطبيق، وكل تحديث مستقبلي يجب أن يُوقَّع به.

**قبل الإرسال للمراجعة:**
1. سياسة الخصوصية وصفحة الدعم منشورتان على `https://luminous-gaufre-7719d1.netlify.app/privacy.html` و`https://luminous-gaufre-7719d1.netlify.app/support.html` (نفس الروابط في `store/listing.md`). ضع رابط سياسة الخصوصية في Play Console.
2. الصفحتان تحيلان مؤقتاً إلى «بريد المطوّر المذكور في صفحة التطبيق على Google Play»، فاكتب بريد تواصل في Play Console (حقل إلزامي). وعند تخصيص بريد للتطبيق أضفه في قسم «التواصل» من الصفحتين وأعد نشرهما.
3. صوت الأذان تسجيل 3omar Faruq برخصة CC BY 3.0، واسمه ورابط التسجيل مذكوران في التطبيق (الإعدادات ← المصادر) ويجب أن يبقيا. **لم يراجع رخصته إنسان:** صفحة ويكيميديا تقول إن برنامجاً آلياً فحصها وإنها تحتاج مراجعة بشرية، والمسجِّل زائر صوّر أذان الحرم وليس صاحب الصوت. تأكد من الحق قبل النشر.

---

## English (for the developer submitting the app)

### What this is
Sakeenah is an Arabic Islamic app (prayer times with adhan/iqama alerts, full Quran, Qibla, adhkar, hadith supplications), built with Capacitor 8.

- Package name: `com.sakeenah.app` · versionName 1.0 · versionCode 1 · minSdk 24 · targetSdk 36
- `sakeenah-google-play.aab` is **already signed with the owner's upload key** and ready to upload. You do not need to build anything to publish version 1.0.
- Permissions: location (while in use only, no background location), notifications, exact alarms (`SCHEDULE_EXACT_ALARM`, granted by the user; no Play declaration needed), boot completed (to restore scheduled alerts).

### Publish
1. Play Console → *Create app*: default language **Arabic**, App, Free.
2. Keep **Play App Signing** enabled (default). The uploaded AAB's key becomes the upload key.
3. Upload `sakeenah-google-play.aab`, preferably to *Internal testing* first, then *Production*.
4. *Main store listing*: texts from `store/listing.md` (Google Play section), icon `store/graphics/play-icon-512.png`, feature graphic `store/graphics/play-feature-1024x500.png`, phone screenshots from `store/screenshots/android/`.
5. *App content*: answers are in `store/listing.md` → Privacy policy URL `https://luminous-gaufre-7719d1.netlify.app/privacy.html`, Ads: none, App access: no login, Content rating: Everyone, Target audience: 13+, **Data safety: no data collected or shared** (location is processed on-device only).
6. If Play reports that `com.sakeenah.app` is taken, the package name must be changed in `project/android/app/build.gradle` and `project/capacitor.config.ts`, and the AAB rebuilt and signed by the owner.

### Building (only for testing or future updates)
Open `project/android` in Android Studio (JDK 21) and *Run* on a device — everything needed is included, no `npm install` required.
Release builds must be signed with the owner's upload key: create `project/android/keystore.properties` with `storeFile=<path to .jks>` and `keyAlias=upload`, set the environment variable `SAKEENAH_KEY_PASSWORD`, then run `./gradlew bundleRelease` in `project/android`. To rebuild after web code changes (Node.js 22+): `cd project && npm ci && npm run build && npx cap sync android`.
