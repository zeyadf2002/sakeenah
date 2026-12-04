import { useEffect, useState } from 'react';

// توجيه بسيط عبر # حتى يعمل التطبيق من أي استضافة بدون إعدادات خادم.
export type Route =
  | { tab: 'prayer' }
  | { tab: 'quran'; surah?: number; ayah?: number }
  | { tab: 'qibla' }
  | { tab: 'adhkar' }
  | { tab: 'duas' }
  | { tab: 'settings' };

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  switch (parts[0]) {
    case 'quran': {
      const surah = Number(parts[1]);
      const ayah = Number(parts[2]);
      return {
        tab: 'quran',
        surah: surah >= 1 && surah <= 114 ? surah : undefined,
        ayah: ayah >= 1 ? ayah : undefined,
      };
    }
    case 'qibla':
    case 'adhkar':
    case 'duas':
    case 'settings':
      return { tab: parts[0] };
    default:
      return { tab: 'prayer' };
  }
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(location.hash));
  useEffect(() => {
    const on = () => setRoute(parseHash(location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export const go = (path: string) => {
  location.hash = path;
};
