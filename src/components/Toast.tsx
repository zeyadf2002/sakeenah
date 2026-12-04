import { useEffect, useState } from 'react';
import { isNative } from '../lib/native';

const EVENT = 'sakeenah-toast';

export function toast(message: string) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: message }));
}

export function Toaster() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let timer = 0;
    const on = (e: Event) => {
      setMsg((e as CustomEvent<string>).detail);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setMsg(null), 2200);
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return (
    <div className="toast" role="status" aria-live="polite" data-show={msg ? '' : undefined}>
      {msg}
    </div>
  );
}

/** مشاركة نص عبر قائمة المشاركة في الجوال، أو نسخه إذا لم تتوفر. */
export async function shareOrCopy(text: string) {
  if (isNative) {
    const { Share } = await import('@capacitor/share');
    try {
      await Share.share({ text });
    } catch {
      /* أغلق المستخدم قائمة المشاركة */
    }
    return;
  }
  if (navigator.share) {
    try {
      await navigator.share({ text });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  await copyText(text);
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast('تم النسخ');
  } catch {
    toast('تعذّر النسخ على هذا الجهاز');
  }
}
