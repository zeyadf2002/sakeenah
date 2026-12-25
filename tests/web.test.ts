import { describe, expect, it } from 'vitest';
import { parseRange } from '../web/range';

describe('أجزاء ملفات الصوت (Range)', () => {
  it('يقرأ الصيغ التي يطلبها آيفون', () => {
    expect(parseRange('bytes=0-1', 1000)).toEqual({ start: 0, end: 1 });
    expect(parseRange('bytes=0-999', 1000)).toEqual({ start: 0, end: 999 });
    expect(parseRange('bytes=500-', 1000)).toEqual({ start: 500, end: 999 });
    expect(parseRange('bytes=-200', 1000)).toEqual({ start: 800, end: 999 });
  });

  it('لا يتجاوز نهاية الملف، ويرفض ما هو خارجه', () => {
    expect(parseRange('bytes=900-5000', 1000)).toEqual({ start: 900, end: 999 });
    expect(parseRange('bytes=-5000', 1000)).toEqual({ start: 0, end: 999 });
    expect(parseRange('bytes=1000-', 1000)).toBe('invalid');
    expect(parseRange('bytes=5-2', 1000)).toBe('invalid');
  });

  it('يرسل الملف كاملاً إن لم تكن الترويسة جزءاً واحداً واضحاً', () => {
    for (const h of [null, '', 'bytes=-', 'bytes=0-1,5-6', 'items=0-1']) expect(parseRange(h, 1000)).toBeNull();
  });
});
