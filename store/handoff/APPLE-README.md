# سكينة: حزمة App Store (آيفون)

## بالعربي

هذه الحزمة فيها كل ما يلزم لرفع «سكينة» إلى App Store:

| المجلد | ما فيه |
|---|---|
| `project/` | المشروع كاملاً. مشروع آيفون في `project/ios/App/App.xcodeproj` ويُفتح في Xcode مباشرة. |
| `store/listing.md` | نصوص صفحة المتجر (قسم App Store) وإجابات أسئلة المراجعة |
| `store/screenshots/iphone-6.9/` | 6 لقطات بمقاس آيفون 6.9 إنش (1290×2796) |
| `store/privacy.html` و`store/support.html` | سياسة الخصوصية وصفحة الدعم (تُرفع على أي موقع ليكون لها رابط) |

**يلزم للرفع:** جهاز ماك فيه Xcode حديث، وحساب في Apple Developer Program. ومن غير ماك يمكن البناء والرفع إلى TestFlight عن طريق GitHub (آخر فقرة بالإنجليزي).

**النسخة 1.0 (بناء 2), 6 ديسمبر 2026:** أُضيف نص إذن الموقع الناقص `NSLocationAlwaysAndWhenInUseUsageDescription` (رسالة ITMS-90683 من آبل)، وصار نص الإذن بالعربي والإنجليزي، ورقم البناء 2. التطبيق لا يطلب الموقع «دائماً»، فقط أثناء الاستخدام.

**قبل الإرسال للمراجعة:**
1. **أضف بريد تواصل** في قسم «التواصل» من `store/privacy.html` و`store/support.html` مكان الإحالة المؤقتة إلى صفحة Google Play، ثم أعد نشر الصفحتين. آبل تطلب طريقة واضحة للتواصل في رابط الدعم.
2. الصفحتان منشورتان على `https://luminous-gaufre-7719d1.netlify.app/privacy.html` و`https://luminous-gaufre-7719d1.netlify.app/support.html`، وضع رابطيهما في App Store Connect.
3. صوت الأذان تسجيل 3omar Faruq برخصة CC BY 3.0، واسمه ورابط التسجيل مذكوران في التطبيق (الإعدادات ← المصادر) ويجب أن يبقيا. **لم يراجع رخصته إنسان:** صفحة ويكيميديا تقول إن برنامجاً آلياً فحصها وإنها تحتاج مراجعة بشرية، والمسجِّل زائر صوّر أذان الحرم وليس صاحب الصوت. تأكد من الحق قبل النشر.

---

## English (for the developer submitting the app)

### What this is
Sakeenah is an Arabic Islamic app (prayer times with adhan/iqama alerts, full Quran, Qibla, adhkar, hadith supplications). It is a Capacitor 8 app: a React web UI bundled inside a native iOS shell. **Everything needed to build is in this folder — no `npm install` is required.**

- Bundle ID: `com.sakeenah.app` · Version 1.0 (build 2) · iPhone only · iOS 15+
- Display name: سكينة
- Plugins (Swift Package Manager, resolved from `project/node_modules/@capacitor/*` and GitHub): Local Notifications, Geolocation, Share
- Already configured: app icon, launch screen, adhan and iqama notification sounds (`takbeer.wav`, `iqama.wav` in the app bundle), location-permission texts in Arabic + English (`NSLocationWhenInUseUsageDescription` and `NSLocationAlwaysAndWhenInUseUsageDescription`; the second is required by Apple because the Capacitor geolocation library contains background-location code, but the app only ever asks for *When In Use*, so that prompt never appears), `PrivacyInfo.xcprivacy` (no tracking, no data collected), `ITSAppUsesNonExemptEncryption = NO`.

### Build and upload
1. Open `project/ios/App/App.xcodeproj` in Xcode (16 or newer). Let Xcode resolve the Swift packages (needs internet the first time).
2. Target **App** → *Signing & Capabilities*: choose your Team. If `com.sakeenah.app` is already taken on App Store Connect, change the Bundle Identifier (and `appId` in `project/capacitor.config.ts` to match).
3. Run on a real iPhone once and check: location, prayer times, Settings → enable «تنبيه الأذان والإقامة» (allow notifications), Qibla compass («تشغيل البوصلة»).
4. *Product → Archive → Distribute App → App Store Connect → Upload.*
5. In App Store Connect create the app (primary language **Arabic**) and fill it from `store/listing.md` (App Store section): name, subtitle, description, keywords, categories, review notes, App Privacy = **Data Not Collected**, Age Rating = **4+**. Upload the screenshots from `store/screenshots/iphone-6.9/`.
6. Privacy Policy URL `https://luminous-gaufre-7719d1.netlify.app/privacy.html` and Support URL `https://luminous-gaufre-7719d1.netlify.app/support.html`. Before submitting, the owner must put a contact email in the Contact section of both pages (Apple requires an easy way to reach the developer from the Support URL); they currently point to the developer email on Google Play.

No push notification capability or background modes are needed (alerts are local notifications).

### Rebuilding from source (only if the web code changes)
Requires Node.js 22+:
```
cd project
npm ci
npm run build
npx cap sync ios
```
No Mac? The same project is public at https://github.com/zeyadf2002/sakeenah with a GitHub Actions workflow (`.github/workflows/iphone.yml`) that builds the app and uploads it to TestFlight. Put it in a GitHub repository of your own (a fork or a copy), add the secrets `APPLE_TEAM_ID`, `ASC_KEY_ID`, `ASC_ISSUER_ID` and `ASC_KEY_P8` (an App Store Connect API key with App Manager access) as described in its README, then run «iPhone» from the Actions tab.
