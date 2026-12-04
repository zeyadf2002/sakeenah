import { useEffect, useRef } from 'react';
import { LocationSetup } from '../components/LocationSetup';
import { arNum } from '../lib/format';
import { angleDiff, distanceToKaabaKm, qiblaBearing, useCompass } from '../lib/qibla';
import { useSettings } from '../lib/settings';

const ALIGNED_DEG = 5;

export function QiblaScreen() {
  const { settings } = useSettings();
  const loc = settings.location;
  const { heading, status, requestPermission } = useCompass();

  const bearing = loc ? qiblaBearing(loc.lat, loc.lng) : 0;
  const live = status === 'active' && heading != null;
  const diff = live ? angleDiff(bearing, heading!) : null;
  const aligned = diff != null && Math.abs(diff) <= ALIGNED_DEG;

  // اهتزاز خفيف عند الوصول لاتجاه القبلة
  const wasAligned = useRef(false);
  useEffect(() => {
    if (aligned && !wasAligned.current) navigator.vibrate?.(40);
    wasAligned.current = aligned;
  }, [aligned]);

  if (!loc) {
    return (
      <div className="screen">
        <header className="page-head">
          <h1>اتجاه القبلة</h1>
          <p>نحتاج موقعك لنحسب اتجاه الكعبة المشرفة منه.</p>
        </header>
        <div className="pad">
          <LocationSetup />
        </div>
      </div>
    );
  }

  const km = Math.round(distanceToKaabaKm(loc.lat, loc.lng));
  const dialRotation = live ? -heading! : 0;

  return (
    <div className="screen">
      <header className="page-head">
        <h1>اتجاه القبلة</h1>
        <p>من {loc.name}</p>
      </header>

      <div className="qibla" data-aligned={aligned || undefined}>
        <svg viewBox="0 0 300 300" className="qibla__svg" role="img" aria-label={`القبلة على زاوية ${arNum(Math.round(bearing))} درجة من الشمال`}>
          {/* مؤشر أعلى الجوال: ثابت لا يدور */}
          <path d="M150 6 l9 14 h-18 z" className="qibla__phone" />
          <g style={{ transform: `rotate(${dialRotation}deg)`, transformOrigin: '150px 150px' }} className="qibla__dial">
            <circle cx="150" cy="150" r="120" className="qibla__ring" />
            {Array.from({ length: 72 }, (_, i) => {
              const a = (i * 5 * Math.PI) / 180;
              const long = i % 6 === 0;
              const r1 = long ? 106 : 112;
              return (
                <line
                  key={i}
                  x1={150 + r1 * Math.sin(a)}
                  y1={150 - r1 * Math.cos(a)}
                  x2={150 + 118 * Math.sin(a)}
                  y2={150 - 118 * Math.cos(a)}
                  className={long ? 'qibla__tick qibla__tick--long' : 'qibla__tick'}
                />
              );
            })}
            {[
              ['شمال', 0],
              ['شرق', 90],
              ['جنوب', 180],
              ['غرب', 270],
            ].map(([label, deg]) => {
              const a = ((deg as number) * Math.PI) / 180;
              return (
                <text key={label} x={150 + 88 * Math.sin(a)} y={150 - 88 * Math.cos(a) + 5} textAnchor="middle" className={deg === 0 ? 'qibla__cardinal qibla__cardinal--n' : 'qibla__cardinal'}>
                  {label}
                </text>
              );
            })}
            <g style={{ transform: `rotate(${bearing}deg)`, transformOrigin: '150px 150px' }}>
              <line x1="150" y1="150" x2="150" y2="52" className="qibla__needle" />
              {/* الكعبة */}
              <g transform="translate(150 34)">
                <rect x="-13" y="-13" width="26" height="26" rx="2" className="qibla__kaaba" />
                <rect x="-13" y="-7" width="26" height="4" className="qibla__kiswa-band" />
              </g>
            </g>
            <circle cx="150" cy="150" r="5" className="qibla__hub" />
          </g>
        </svg>

        <div className="qibla__readout">
          <p className="qibla__deg">{arNum(Math.round(bearing))}°</p>
          <p className="qibla__sub">من الشمال باتجاه عقارب الساعة. المسافة إلى مكة المكرمة {arNum(km)} كم.</p>
        </div>

        <div className="qibla__status" aria-live="polite">
          {status === 'needs-permission' && (
            <>
              <p>لاستخدام البوصلة، اسمح للتطبيق بقراءة اتجاه الجوال.</p>
              <button className="btn btn--primary" onClick={requestPermission}>
                تشغيل البوصلة
              </button>
            </>
          )}
          {status === 'denied' && <p>لم يُسمح بقراءة اتجاه الجوال. استخدم الزاوية أعلاه مع أي بوصلة.</p>}
          {status === 'unsupported' && (
            <p>هذا الجهاز لا يحتوي على بوصلة. وجّه وجهك إلى الزاوية أعلاه مستعيناً ببوصلة أو بخريطة.</p>
          )}
          {status === 'idle' && <p>جارٍ تشغيل البوصلة…</p>}
          {live && (
            <>
              <p className="qibla__hint">
                {aligned ? 'أنت الآن باتجاه القبلة' : diff! > 0 ? 'استدر قليلاً نحو اليمين' : 'استدر قليلاً نحو اليسار'}
              </p>
              <p className="note">امسك الجوال مسطحاً. إذا بدا الاتجاه غير دقيق، حرّك الجوال في الهواء على شكل الرقم ٨ وابتعد عن الأجهزة والمعادن.</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
