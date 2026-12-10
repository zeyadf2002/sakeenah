// خادم إشعارات سكينة على Cloudflare Workers (الخطة المجانية).
//
// لماذا؟ نسخة الآيفون تُفتح من سفاري (أُضيفت للشاشة الرئيسية)، والمتصفح لا يستطيع جدولة إشعار بنفسه
// والتطبيق مغلق. الحل: يسجّل التطبيق اشتراك Web Push هنا مع موقعه وإعدادات التنبيه، ويحسب الخادم
// مواقيت الصلاة بالشيفرة نفسها التي في التطبيق (src/lib/alerts.ts)، ثم يرسل الإشعار عند دخول الوقت.
//
// كائن Durable Object واحد يحفظ الاشتراكات في SQLite، ويضبط «منبّهه» (alarm) على أقرب تنبيه قادم.
// مفاتيح VAPID تُنشأ تلقائياً عند أول طلب وتُحفظ فيه، فلا يحتاج النشر أي أسرار أو إعدادات.

import { DurableObject } from 'cloudflare:workers';
import { isObj, nextAlert, parsePrefs, parseSubscription, payloadFor, type Prefs } from './prefs';
import { generateVapidKeys, sendPush, type PushSubscriptionJSON, type VapidKeys } from './webpush';

interface Env {
  HUB: DurableObjectNamespace<Hub>;
}

/** جهة الاتصال في توقيع VAPID: صفحة الدعم في موقع سكينة */
const SUBJECT = 'https://luminous-gaufre-7719d1.netlify.app/support.html';
/** تنبيه تأخر إرساله أكثر من هذا لا يُرسل (مثلاً بعد توقف الخادم) */
const STALE_MS = 15 * 60_000;

type Row = {
  endpoint: string;
  sub: string;
  prefs: string;
  next_at: number | null;
  next: string | null;
};

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS } });

// ——— الكائن الذي يحفظ الاشتراكات ويرسل في الوقت ———

export class Hub extends DurableObject<Env> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS subs (
      endpoint TEXT PRIMARY KEY, sub TEXT NOT NULL, prefs TEXT NOT NULL,
      next_at INTEGER, next TEXT, updated INTEGER NOT NULL)`);
    this.sql.exec('CREATE INDEX IF NOT EXISTS subs_next ON subs(next_at)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
  }

  private async keys(): Promise<VapidKeys> {
    const row = this.sql.exec<{ v: string }>("SELECT v FROM meta WHERE k = 'vapid'").toArray()[0];
    if (row) return JSON.parse(row.v) as VapidKeys;
    const keys = await generateVapidKeys();
    this.sql.exec("INSERT OR IGNORE INTO meta (k, v) VALUES ('vapid', ?)", JSON.stringify(keys));
    return keys;
  }

  async publicKey(): Promise<string> {
    return (await this.keys()).publicKey;
  }

  async subscribe(sub: PushSubscriptionJSON, prefs: Prefs): Promise<{ next: string | null }> {
    const next = nextAlert(prefs, new Date());
    this.sql.exec(
      `INSERT INTO subs (endpoint, sub, prefs, next_at, next, updated) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET sub = excluded.sub, prefs = excluded.prefs, next_at = excluded.next_at, next = excluded.next, updated = excluded.updated`,
      sub.endpoint, JSON.stringify(sub), JSON.stringify(prefs), next ? next.at.getTime() : null, next ? JSON.stringify(payloadFor(next)) : null, Date.now(),
    );
    await this.reschedule();
    return { next: next ? next.at.toISOString() : null };
  }

  async unsubscribe(endpoint: string): Promise<void> {
    this.sql.exec('DELETE FROM subs WHERE endpoint = ?', endpoint);
    await this.reschedule();
  }

  /** إشعار تجريبي فوري لجهاز مسجّل */
  async test(endpoint: string): Promise<{ status: number }> {
    const row = this.sql.exec<Row>('SELECT * FROM subs WHERE endpoint = ?', endpoint).toArray()[0];
    if (!row) return { status: 404 };
    const status = await sendPush(JSON.parse(row.sub), { title: 'سكينة', body: 'الإشعارات تعمل. سيصلك تنبيه الأذان في وقته بإذن الله.', tag: 'test' }, await this.keys(), SUBJECT, 600);
    if (status === 404 || status === 410) this.sql.exec('DELETE FROM subs WHERE endpoint = ?', endpoint);
    return { status };
  }

  async stats(): Promise<{ subscribers: number; nextAt: string | null }> {
    const r = this.sql.exec<{ n: number; t: number | null }>('SELECT COUNT(*) AS n, MIN(next_at) AS t FROM subs').one();
    return { subscribers: r.n, nextAt: r.t ? new Date(r.t).toISOString() : null };
  }

  private async reschedule() {
    const t = this.sql.exec<{ t: number | null }>('SELECT MIN(next_at) AS t FROM subs').one().t;
    if (t == null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(t);
  }

  async alarm() {
    const now = Date.now();
    const due = this.sql.exec<Row>('SELECT * FROM subs WHERE next_at <= ?', now + 1000).toArray();
    const keys = due.length ? await this.keys() : null;
    await Promise.all(
      due.map(async (row) => {
        const at = row.next_at!;
        let gone = false;
        if (row.next && now - at < STALE_MS) {
          try {
            const status = await sendPush(JSON.parse(row.sub), JSON.parse(row.next), keys!, SUBJECT, 30 * 60);
            gone = status === 404 || status === 410;
            if (status >= 400 && !gone) console.log('push failed', status, new URL(row.endpoint).host);
          } catch (e) {
            console.log('push error', String(e));
          }
        }
        if (gone) {
          this.sql.exec('DELETE FROM subs WHERE endpoint = ?', row.endpoint);
          return;
        }
        // التنبيه التالي بعد هذا (أو بعد الآن إن كان الخادم متأخراً)
        const next = nextAlert(JSON.parse(row.prefs) as Prefs, new Date(Math.max(at, now - STALE_MS) + 1000));
        this.sql.exec(
          'UPDATE subs SET next_at = ?, next = ? WHERE endpoint = ?',
          next ? next.at.getTime() : null, next ? JSON.stringify(payloadFor(next)) : null, row.endpoint,
        );
      }),
    );
    await this.reschedule();
  }
}

// ——— الواجهة التي يكلّمها التطبيق ———

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const { pathname } = new URL(req.url);
    const hub = env.HUB.get(env.HUB.idFromName('main'));

    if (req.method === 'GET') {
      if (pathname === '/vapid') return json({ publicKey: await hub.publicKey() });
      if (pathname === '/' || pathname === '/status') return json({ ok: true, service: 'sakeenah-push', ...(await hub.stats()) });
      return json({ error: 'not found' }, 404);
    }
    if (req.method !== 'POST') return json({ error: 'method' }, 405);

    const text = await req.text();
    if (text.length > 8192) return json({ error: 'too large' }, 413);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return json({ error: 'bad json' }, 400);
    }
    const sub = parseSubscription(isObj(body) ? body.subscription : null);
    if (!sub) return json({ error: 'bad subscription' }, 400);

    switch (pathname) {
      case '/subscribe': {
        const prefs = parsePrefs(body);
        if (!prefs) return json({ error: 'bad prefs' }, 400);
        if (!prefs.alerts.enabled) {
          await hub.unsubscribe(sub.endpoint);
          return json({ ok: true, next: null });
        }
        return json({ ok: true, ...(await hub.subscribe(sub, prefs)) });
      }
      case '/unsubscribe':
        await hub.unsubscribe(sub.endpoint);
        return json({ ok: true });
      case '/test':
        return json(await hub.test(sub.endpoint));
      default:
        return json({ error: 'not found' }, 404);
    }
  },
} satisfies ExportedHandler<Env>;
