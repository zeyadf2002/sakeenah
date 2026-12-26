import { useEffect, type ComponentType, type SVGProps } from 'react';
import { IconAdhkar, IconDuas, IconPrayer, IconQibla, IconQuran } from './components/icons';
import { AlertsSync } from './components/AlertsSync';
import { Toaster } from './components/Toast';
import { useRoute, type Route } from './lib/router';
import { SettingsProvider } from './lib/settings';
import { AdhkarScreen } from './screens/Adhkar';
import { DuasScreen } from './screens/Duas';
import { PrayerScreen } from './screens/Prayer';
import { QiblaScreen } from './screens/Qibla';
import { QuranScreen } from './screens/Quran';
import { SettingsScreen } from './screens/Settings';

const TABS: { tab: Route['tab']; href: string; label: string; Icon: ComponentType<SVGProps<SVGSVGElement>> }[] = [
  { tab: 'prayer', href: '#/', label: 'الصلاة', Icon: IconPrayer },
  { tab: 'quran', href: '#/quran', label: 'القرآن', Icon: IconQuran },
  { tab: 'qibla', href: '#/qibla', label: 'القبلة', Icon: IconQibla },
  { tab: 'adhkar', href: '#/adhkar', label: 'الأذكار', Icon: IconAdhkar },
  { tab: 'duas', href: '#/duas', label: 'الأدعية', Icon: IconDuas },
];

const TITLES: Record<Route['tab'], string> = {
  prayer: 'مواقيت الصلاة',
  quran: 'القرآن الكريم',
  qibla: 'اتجاه القبلة',
  adhkar: 'أذكار الصباح والمساء والنوم',
  duas: 'أدعية من صحيح البخاري',
  settings: 'الإعدادات',
};

export function App() {
  const route = useRoute();

  useEffect(() => {
    document.title = `${TITLES[route.tab]} | سكينة`;
    if (route.tab !== 'quran' || !route.surah) window.scrollTo(0, 0);
  }, [route.tab, route.tab === 'quran' ? route.surah : 0]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <SettingsProvider>
      <main className="app" data-tab={route.tab}>
        {route.tab === 'prayer' && <PrayerScreen />}
        {route.tab === 'quran' && <QuranScreen surah={route.surah} ayah={route.ayah} />}
        {route.tab === 'qibla' && <QiblaScreen />}
        {route.tab === 'adhkar' && <AdhkarScreen />}
        {route.tab === 'duas' && <DuasScreen />}
        {route.tab === 'settings' && <SettingsScreen />}
      </main>
      <nav className="tabbar" aria-label="الأقسام">
        {TABS.map(({ tab, href, label, Icon }) => (
          <a key={tab} href={href} className="tabbar__item" aria-current={route.tab === tab ? 'page' : undefined}>
            <Icon />
            <span>{label}</span>
          </a>
        ))}
      </nav>
      <Toaster />
      <AlertsSync />
    </SettingsProvider>
  );
}
