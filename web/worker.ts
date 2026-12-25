// موقع سكينة على Cloudflare: كل الملفات تُرسل مباشرة، ولا يعمل هذا الكود إلا لملفات الصوت (run_worker_first في wrangler.web.jsonc).
// السبب: مشغّل الصوت في آيفون يطلب الملف على أجزاء (Range)، وملفات Cloudflare الثابتة ترد دائماً بالملف كاملاً فلا يعمل الصوت.
import { parseRange } from './range';

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const res = await env.ASSETS.fetch(request);
    if (res.status !== 200) return res;
    const headers = new Headers(res.headers);
    headers.set('Accept-Ranges', 'bytes');

    const ifRange = request.headers.get('If-Range');
    const fresh = !ifRange || ifRange === res.headers.get('ETag');
    if (request.method !== 'GET' || !fresh || !request.headers.has('Range')) return new Response(res.body, { status: 200, headers });

    const file = await res.arrayBuffer();
    const part = parseRange(request.headers.get('Range'), file.byteLength);
    if (part === null) return new Response(file, { status: 200, headers });
    if (part === 'invalid') {
      headers.set('Content-Range', `bytes */${file.byteLength}`);
      return new Response(null, { status: 416, headers });
    }
    headers.set('Content-Range', `bytes ${part.start}-${part.end}/${file.byteLength}`);
    headers.set('Content-Length', String(part.end - part.start + 1));
    return new Response(file.slice(part.start, part.end + 1), { status: 206, headers });
  },
};
