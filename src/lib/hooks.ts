import { useEffect, useState } from 'react';
import { CITIES, countryFromTimeZone, nearestCity } from './cities';
import { deviceTimeZone } from './format';
import { isNative } from './native';
import type { SavedLocation } from './settings';

/** الوقت الحالي، يتحدّث كل فترة. */
export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs);
    const onVisible = () => document.visibilityState === 'visible' && setNow(new Date());
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [intervalMs]);
  return now;
}

export type LocateError = 'denied' | 'unavailable' | 'unsupported';

/** الموقع من GPS الجوال. نقرّب الإحداثيات لأربع خانات (حوالي 10 أمتار) ولا نرسلها لأي جهة. */
export async function locateMe(): Promise<SavedLocation> {
  const { lat, lng } = isNative ? await nativePosition() : await browserPosition();
  const tz = deviceTimeZone();
  const city = nearestCity({ lat, lng });
  return {
    lat: Math.round(lat * 1e4) / 1e4,
    lng: Math.round(lng * 1e4) / 1e4,
    tz,
    name: city?.name ?? 'موقعك الحالي',
    country: city?.country ?? countryFromTimeZone(tz),
    source: 'gps',
  };
}

const OPTIONS = { enableHighAccuracy: false, timeout: 15000, maximumAge: 10 * 60 * 1000 };

function browserPosition(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject('unsupported' satisfies LocateError);
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) => reject((err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable') satisfies LocateError),
      OPTIONS,
    );
  });
}

async function nativePosition(): Promise<{ lat: number; lng: number }> {
  const { Geolocation } = await import('@capacitor/geolocation');
  try {
    const perm = await Geolocation.requestPermissions({ permissions: ['coarseLocation'] });
    if (perm.coarseLocation === 'denied' && perm.location === 'denied') throw 'denied' satisfies LocateError;
    const pos = await Geolocation.getCurrentPosition(OPTIONS);
    return { lat: pos.coords.latitude, lng: pos.coords.longitude };
  } catch (e) {
    if (e === 'denied' || /denied|permission/i.test(String((e as Error)?.message ?? e))) throw 'denied' satisfies LocateError;
    throw 'unavailable' satisfies LocateError;
  }
}

export const cityToLocation = (c: (typeof CITIES)[number]): SavedLocation => ({
  lat: c.lat,
  lng: c.lng,
  tz: c.tz,
  name: c.name,
  country: c.country,
  source: 'city',
});
