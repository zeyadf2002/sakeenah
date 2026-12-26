import { useEffect, useState } from 'react';
import { IconBack, IconMinus, IconPlus } from '../components/icons';
import { AlertSettingsSection } from '../components/AlertSettings';
import { LocationSetup } from '../components/LocationSetup';
import { PRIVACY_URL, SUPPORT_URL } from '../lib/links';
import { isNative } from '../lib/native';
import { arNum } from '../lib/format';
import { defaultMadhabFor, defaultMethodFor, MADHABS, METHODS, PRAYER_KEYS, PRAYER_NAMES, type MadhabKey, type MethodKey } from '../lib/prayer';
import { go } from '../lib/router';
import { useSettings } from '../lib/settings';

type InstallEvent = Event & { prompt: () => Promise<void> };

export function SettingsScreen() {
  const { settings, update } = useSettings();
  const country = settings.location?.country ?? null;
  const autoMethod = METHODS.find((m) => m.key === defaultMethodFor(country))!.label;
  const autoMadhab = MADHABS.find((m) => m.key === defaultMadhabFor(country))!.label;
  const [changingPlace, setChangingPlace] = useState(!settings.location);

  const install = useInstallPrompt();

  return (
    <div className="screen">
      <header className="page-head page-head--with-back">
        <button className="icon-btn" onClick={() => history.length > 1 ? history.back() : go('/')} aria-label="رجوع">
          <IconBack />
        </button>
        <h1>الإعدادات</h1>
      </header>

      <section className="settings-group">
        <h2>الموقع</h2>
        {settings.location && !changingPlace ? (
          <div className="setting-row">
            <div>
              <p className="setting-row__value">{settings.location.name}</p>
              <p className="setting-row__hint">{settings.location.source === 'gps' ? 'محدد من موقع الجوال' : 'مختار من القائمة'}</p>
            </div>
            <button className="btn btn--small" onClick={() => setChangingPlace(true)}>
              تغيير
            </button>
          </div>
        ) : (
          <LocationSetup onDone={() => setChangingPlace(false)} />
        )}
      </section>

      <AlertSettingsSection />

      <section className="settings-group">
        <h2>طريقة حساب المواقيت</h2>
        <label className="field">
          <span>الجهة المعتمدة</span>
          <select value={settings.method ?? ''} onChange={(e) => update({ method: (e.target.value || null) as MethodKey | null })}>
            <option value="">تلقائي: {autoMethod}</option>
            {METHODS.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>وقت العصر</span>
          <select value={settings.madhab ?? ''} onChange={(e) => update({ madhab: (e.target.value || null) as MadhabKey | null })}>
            <option value="">تلقائي: {autoMadhab}</option>
            {MADHABS.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
      </section>

      <section className="settings-group">
        <h2>تعديل الأوقات بالدقائق</h2>
        <p className="setting-row__hint">إذا كان مسجدك يؤذّن قبل الوقت المحسوب أو بعده بدقائق، عدّل هنا.</p>
        <ul className="adjust-list">
          {PRAYER_KEYS.map((k) => {
            const v = settings.adjust[k];
            const set = (n: number) => update({ adjust: { ...settings.adjust, [k]: Math.max(-30, Math.min(30, n)) } });
            return (
              <li key={k} className="adjust">
                <span className="adjust__name">{PRAYER_NAMES[k]}</span>
                <div className="stepper">
                  <button className="icon-btn" onClick={() => set(v - 1)} aria-label={`تقديم ${PRAYER_NAMES[k]} دقيقة`}>
                    <IconMinus />
                  </button>
                  <output aria-live="polite">{v === 0 ? '٠' : `${v > 0 ? '+' : '−'}${arNum(Math.abs(v))}`}</output>
                  <button className="icon-btn" onClick={() => set(v + 1)} aria-label={`تأخير ${PRAYER_NAMES[k]} دقيقة`}>
                    <IconPlus />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="settings-group">
        <h2>حجم خط القراءة</h2>
        <div className="stepper stepper--wide">
          <button className="icon-btn" onClick={() => update({ textScale: Math.max(0.8, Math.round((settings.textScale - 0.1) * 10) / 10) })} aria-label="تصغير">
            <IconMinus />
          </button>
          <p className="scale-sample" style={{ fontSize: `${22 * settings.textScale}px` }}>
            هكذا يظهر النص
          </p>
          <button className="icon-btn" onClick={() => update({ textScale: Math.min(1.8, Math.round((settings.textScale + 0.1) * 10) / 10) })} aria-label="تكبير">
            <IconPlus />
          </button>
        </div>
      </section>

      {!isNative && <section className="settings-group">
        <h2>تثبيت التطبيق على الجوال</h2>
        {install ? (
          <button className="btn btn--primary" onClick={install}>
            ثبّت التطبيق
          </button>
        ) : (
          <p className="setting-row__hint">
            في آيفون: افتح الموقع في سفاري، اضغط زر المشاركة، ثم «إضافة إلى الشاشة الرئيسية». في أندرويد: من قائمة المتصفح اختر «تثبيت التطبيق». بعد التثبيت يعمل بدون إنترنت.
          </p>
        )}
      </section>}

      <section className="settings-group about">
        <h2>الخصوصية</h2>
        <ul>
          <li>لا يجمع التطبيق أي بيانات عنك، ولا يرسلها لأي جهة، ولا يعرض إعلانات، ولا يحتاج حساباً.</li>
          <li>موقعك يُستخدم على جهازك فقط لحساب المواقيت والقبلة، ولا نرسله لأي جهة.</li>
          <li>تنبيهات الأذان والإقامة تُجدول على جهازك نفسه.</li>
          <li>إعداداتك وآخر موضع قراءتك وعدّاد الأذكار محفوظة على جهازك، وتُحذف بحذف التطبيق.</li>
          <li>
            النص الكامل في{' '}
            <a href={PRIVACY_URL} target="_blank" rel="noopener">
              سياسة الخصوصية
            </a>
            ، وللأسئلة والملاحظات{' '}
            <a href={SUPPORT_URL} target="_blank" rel="noopener">
              صفحة الدعم والتواصل
            </a>
            .
          </li>
        </ul>
      </section>

      <section className="settings-group about">
        <h2>المصادر</h2>
        <ul>
          <li>نص القرآن الكريم: بالرسم العثماني برواية حفص، من مشروع تنزيل (tanzil.net)، مع تصحيح خمسة مواضع في الرسم على نص مجمع الملك فهد (البقرة ١٨١، الأنفال ٦، يوسف ٣٩ و٤١، الرعد ٣٧).</li>
          <li>أذكار الصباح والمساء والنوم: من كتاب حصن المسلم للشيخ سعيد بن علي بن وهف القحطاني (hisnmuslim.com)، ما صحّحه منها أو حسّنه الشيخ الألباني فقط.</li>
          <li>الأدعية: كتاب الدعوات من صحيح الإمام البخاري، الأحاديث ٦٣٠٤ إلى ٦٤١١.</li>
          <li>المواقيت والقبلة: تُحسب على جهازك بمكتبة Adhan الفلكية، والعصر بحساب فلكي خاص بالتطبيق، ولا يُرسل موقعك لأي جهة.</li>
          <li>صوت تنبيه الأذان: التكبيرتان الأوليان من أذان المغرب في المسجد الحرام، تسجيل 3omar Faruq، برخصة <a href="https://creativecommons.org/licenses/by/3.0/deed.ar" target="_blank" rel="noopener">CC BY 3.0</a>، مقتطع من <a href="https://commons.wikimedia.org/wiki/File:Maghrib_Adhan_at_the_Masjid_al_Haram,_Mecca_-_25_Feb,_2012.webm" target="_blank" rel="noopener">التسجيل الأصلي في ويكيميديا</a>.</li>
        </ul>
      </section>
    </div>
  );
}

function useInstallPrompt() {
  const [evt, setEvt] = useState<InstallEvent | null>(null);
  useEffect(() => {
    const on = (e: Event) => {
      e.preventDefault();
      setEvt(e as InstallEvent);
    };
    window.addEventListener('beforeinstallprompt', on);
    return () => window.removeEventListener('beforeinstallprompt', on);
  }, []);
  return evt
    ? async () => {
        await evt.prompt();
        setEvt(null);
      }
    : null;
}
