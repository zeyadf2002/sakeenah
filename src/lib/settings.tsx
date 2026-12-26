import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { DEFAULT_ALERTS, type AlertSettings } from './alerts';
import { provisionalCity } from './defaultCity';
import { isNative } from './native';
import { useStored } from './storage';
import {
  defaultMadhabFor,
  defaultMethodFor,
  NO_ADJUST,
  type Adjustments,
  type MadhabKey,
  type MethodKey,
  type PrayerConfig,
} from './prayer';

export interface SavedLocation {
  lat: number;
  lng: number;
  tz: string;
  name: string;
  country: string | null;
  source: 'gps' | 'city';
}

export interface Settings {
  location: SavedLocation | null;
  /** null = تلقائي حسب البلد */
  method: MethodKey | null;
  madhab: MadhabKey | null;
  adjust: Adjustments;
  /** مقياس خط القراءة (القرآن والأذكار والأحاديث) */
  textScale: number;
  alerts: AlertSettings;
}

const DEFAULTS: Settings = { location: null, method: null, madhab: null, adjust: NO_ADJUST, textScale: 1, alerts: DEFAULT_ALERTS };

interface Ctx {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  /** إعدادات الحساب الفعلية بعد تطبيق القيم التلقائية، أو null إذا لم يُحدَّد الموقع */
  prayerConfig: PrayerConfig | null;
  effectiveMethod: MethodKey;
  effectiveMadhab: MadhabKey;
}

const SettingsContext = createContext<Ctx | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [stored, setStored] = useStored<Settings>('settings', DEFAULTS);
  const storedAlerts: Partial<AlertSettings> = stored.alerts ?? {};
  const settings: Settings = {
    ...DEFAULTS,
    ...stored,
    adjust: { ...NO_ADJUST, ...stored.adjust },
    // نأخذ الحقول المعروفة فقط، فتُهمل حقول قديمة مثل «التذكير قبل الأذان»
    alerts: {
      enabled: storedAlerts.enabled ?? DEFAULT_ALERTS.enabled,
      atAdhan: { ...DEFAULT_ALERTS.atAdhan, ...storedAlerts.atAdhan },
      iqama: { ...DEFAULT_ALERTS.iqama, ...storedAlerts.iqama },
      iqamaMinutes: { ...DEFAULT_ALERTS.iqamaMinutes, ...storedAlerts.iqamaMinutes },
    },
  };

  const value = useMemo<Ctx>(() => {
    const country = settings.location?.country ?? null;
    const effectiveMethod = settings.method ?? defaultMethodFor(country);
    const effectiveMadhab = settings.madhab ?? defaultMadhabFor(country);
    const loc = settings.location;
    return {
      settings,
      update: (patch) => setStored((prev) => ({ ...DEFAULTS, ...prev, ...patch })),
      effectiveMethod,
      effectiveMadhab,
      prayerConfig: loc
        ? { lat: loc.lat, lng: loc.lng, tz: loc.tz, method: effectiveMethod, madhab: effectiveMadhab, adjust: settings.adjust }
        : null,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stored, setStored]);

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings خارج SettingsProvider');
  return ctx;
}

/**
 * إعدادات الحساب للعرض: المحفوظة، أو لمدينة مؤقتة حتى يرى زائر الموقع الجديد المواقيت فوراً.
 * تطبيق الجوال بلا مدينة مؤقتة لأن التنبيهات تعتمد على الموقع.
 */
export function useDisplayConfig() {
  const { settings, prayerConfig } = useSettings();
  const provisional = useMemo(() => (settings.location || isNative ? null : provisionalCity()), [settings.location]);
  const config = useMemo<PrayerConfig | null>(() => {
    if (prayerConfig || !provisional) return prayerConfig;
    const { lat, lng, tz, country } = provisional.city;
    return { lat, lng, tz, method: settings.method ?? defaultMethodFor(country), madhab: settings.madhab ?? defaultMadhabFor(country), adjust: settings.adjust };
  }, [prayerConfig, provisional, settings.method, settings.madhab, settings.adjust]);
  return { config, provisional };
}
