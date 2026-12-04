// اتجاه القبلة: الزاوية من الشمال الجغرافي، وقراءة بوصلة الجوال.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Coordinates, Qibla } from 'adhan';
import { distanceKm } from './cities';

export const KAABA = { lat: 21.4225, lng: 39.8262 };

export const qiblaBearing = (lat: number, lng: number) => Qibla(new Coordinates(lat, lng));
export const distanceToKaabaKm = (lat: number, lng: number) => distanceKm({ lat, lng }, KAABA);

/** أصغر فرق بين زاويتين (بين -180 و180). */
export function angleDiff(a: number, b: number): number {
  return ((a - b + 540) % 360) - 180;
}

export type CompassStatus = 'idle' | 'needs-permission' | 'active' | 'unsupported' | 'denied';

type IOSOrientationEvent = DeviceOrientationEvent & { webkitCompassHeading?: number };
type IOSDeviceOrientation = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };

/**
 * قراءة اتجاه الجوال (0 = الشمال، مع عقارب الساعة).
 * آيفون يحتاج إذناً بضغطة زر، وأندرويد يعطي القراءة مباشرة.
 */
export function useCompass() {
  const [heading, setHeading] = useState<number | null>(null);
  const [status, setStatus] = useState<CompassStatus>('idle');
  const smooth = useRef<number | null>(null);
  const cleanup = useRef<(() => void) | null>(null);

  const listen = useCallback(() => {
    cleanup.current?.();
    let got = false;
    const onReading = (raw: number) => {
      const screenAngle = (screen.orientation?.angle ?? 0) as number;
      const h = (raw + screenAngle + 360) % 360;
      // تنعيم القراءة حتى لا يرتجف السهم
      const prev = smooth.current;
      const next = prev == null ? h : (prev + angleDiff(h, prev) * 0.25 + 360) % 360;
      smooth.current = next;
      got = true;
      setHeading(next);
      setStatus('active');
    };
    const onIOS = (e: Event) => {
      const ev = e as IOSOrientationEvent;
      if (typeof ev.webkitCompassHeading === 'number') onReading(ev.webkitCompassHeading);
      else if (ev.absolute && ev.alpha != null) onReading(360 - ev.alpha); // فايرفوكس على أندرويد
    };
    const onAbsolute = (e: Event) => {
      const ev = e as DeviceOrientationEvent;
      if (ev.alpha != null) onReading(360 - ev.alpha);
    };
    window.addEventListener('deviceorientation', onIOS);
    window.addEventListener('deviceorientationabsolute', onAbsolute);
    const timer = window.setTimeout(() => {
      if (!got) setStatus('unsupported');
    }, 2500);
    cleanup.current = () => {
      window.removeEventListener('deviceorientation', onIOS);
      window.removeEventListener('deviceorientationabsolute', onAbsolute);
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      setStatus('unsupported');
      return;
    }
    const DOE = window.DeviceOrientationEvent as IOSDeviceOrientation;
    if (typeof DOE.requestPermission === 'function') setStatus('needs-permission');
    else listen();
    return () => cleanup.current?.();
  }, [listen]);

  const requestPermission = useCallback(async () => {
    const DOE = window.DeviceOrientationEvent as IOSDeviceOrientation;
    try {
      const res = await DOE.requestPermission!();
      if (res === 'granted') listen();
      else setStatus('denied');
    } catch {
      setStatus('denied');
    }
  }, [listen]);

  return { heading, status, requestPermission };
}
