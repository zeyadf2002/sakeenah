// خادم إشعارات سكينة على Cloudflare Workers (الخطة المجانية).
//
// لماذا؟ نسخة الآيفون تُفتح من سفاري (أُضيفت للشاشة الرئيسية)، والمتصفح لا يستطيع جدولة إشعار بنفسه
// والتطبيق مغلق. الحل: يسجّل التطبيق اشتراك Web Push هنا مع موقعه وإعدادات التنبيه، ويحسب الخادم
// مواقيت الصلاة بالشيفرة نفسها التي في التطبيق (src/lib/alerts.ts)، ثم يرسل الإشعار عند دخول الوقت.
//
// كائن Durable Object واحد يحفظ الاشتراكات في SQLite، ويضبط «منبّهه» (alarm) على أقرب تنبيه قادم.
// مفاتيح VAPID تُنشأ تلقائياً عند أول طلب وتُحفظ فيه، فلا يحتاج النشر أي أسرار أو إعدادات.

import { DurableObject } from 'cloudflare:workers';
import { isObj, nextAlert, parsePrefs, parseSubscription, payloadFor, pushMessage, type AlertPayload, type Prefs } from './prefs';
import { concat, generateVapidKeys, sendPush, sendPushDetailed, validDeviceKey, type PushSubscriptionJSON, type VapidKeys } from './webpush';

interface Env {
  HUB: DurableObjectNamespace<Hub>;
  /** حد الطلبات لكل عنوان IP (wrangler.jsonc ← ratelimits) */
  LIMIT?: RateLimit;
}

/** جهة الاتصال في توقيع VAPID: صفحة الدعم في موقع سكينة */
const SUBJECT = 'https://sakeenahapp.net/support.html';
/** تنبيه تأخر إرساله أكثر من هذا لا يُرسل (مثلاً بعد توقف الخادم) */
const STALE_MS = 15 * 60_000;
/** أكبر حجم لطلب واحد بالبايت؛ الطلب الحقيقي أقل من 2 كيلوبايت */
const MAX_BODY = 8192;
/** سقف عدد الأجهزة، حتى لا يملأ أحدٌ قاعدة البيانات باشتراكات وهمية */
const MAX_SUBS = 20_000;
/** كم جهازاً يُرسل له في الدفعة الواحدة: الخطة المجانية تحدّ عدد الطلبات الخارجية في كل تشغيل */
const BATCH = 35;
const TEST_BATCH = 10;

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
    // إشعار تجريبي مؤجّل: يُرسل من طريق الأذان نفسه (المنبّه) والتطبيق مقفل
    this.sql.exec('CREATE TABLE IF NOT EXISTS oneoff (endpoint TEXT PRIMARY KEY, at INTEGER NOT NULL)');
    // نتيجة آخر إرسال لكل جهاز (رمز خدمة الإشعارات ووقته) حتى نعرف هل وصل تنبيه الأذان فعلاً
    for (const col of ['last_status INTEGER', 'last_at INTEGER']) {
      try {
        this.sql.exec(`ALTER TABLE subs ADD COLUMN ${col}`);
      } catch {
        /* العمود موجود */
      }
    }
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

  /**
   * هل الطلب من الجهاز صاحب الاشتراك؟ السر `auth` لا يعرفه إلا متصفحه، فمعرفة العنوان وحده لا تكفي
   * لتغيير إعدادات جهاز آخر أو حذفه أو معرفة مواعيده.
   */
  private owner(sub: PushSubscriptionJSON): 'yes' | 'no' | 'new' {
    const row = this.sql.exec<{ sub: string }>('SELECT sub FROM subs WHERE endpoint = ?', sub.endpoint).toArray()[0];
    if (!row) return 'new';
    const { keys } = JSON.parse(row.sub) as PushSubscriptionJSON;
    return keys.auth === sub.keys.auth && keys.p256dh === sub.keys.p256dh ? 'yes' : 'no';
  }

  async subscribe(sub: PushSubscriptionJSON, prefs: Prefs): Promise<{ next: string | null } | { denied: 403 | 503 }> {
    const who = this.owner(sub);
    if (who === 'no') return { denied: 403 };
    if (who === 'new' && this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM subs').one().n >= MAX_SUBS) return { denied: 503 };
    const next = nextAlert(prefs, new Date());
    this.sql.exec(
      `INSERT INTO subs (endpoint, sub, prefs, next_at, next, updated) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET sub = excluded.sub, prefs = excluded.prefs, next_at = excluded.next_at, next = excluded.next, updated = excluded.updated`,
      sub.endpoint, JSON.stringify(sub), JSON.stringify(prefs), next ? next.at.getTime() : null, next ? JSON.stringify(payloadFor(next)) : null, Date.now(),
    );
    await this.reschedule();
    return { next: next ? next.at.toISOString() : null };
  }

  async unsubscribe(sub: PushSubscriptionJSON): Promise<boolean> {
    if (this.owner(sub) === 'no') return false;
    this.sql.exec('DELETE FROM subs WHERE endpoint = ?', sub.endpoint);
    this.sql.exec('DELETE FROM oneoff WHERE endpoint = ?', sub.endpoint);
    await this.reschedule();
    return true;
  }

  /** إشعار تجريبي لجهاز مسجّل: فوري، أو بعد `delay` ثانية من طريق الأذان نفسه ليجرّبه المستخدم والتطبيق مقفل */
  async test(sub: PushSubscriptionJSON, delay = 0): Promise<{ status: number; next?: string | null; at?: string; lastAt?: string | null; lastStatus?: number | null }> {
    const { endpoint } = sub;
    const row = this.sql.exec<Row & { last_at: number | null; last_status: number | null }>('SELECT * FROM subs WHERE endpoint = ?', endpoint).toArray()[0];
    // غريب يعرف العنوان فقط يرى الرد نفسه كأن الجهاز غير مسجّل
    if (!row || this.owner(sub) !== 'yes') return { status: 404 };
    // آخر تنبيه أذان أُرسل لهذا الجهاز ورد خدمة الإشعارات عليه، قبل أن يكتب فوقه هذا التجريبي
    const last = { lastAt: row.last_at ? new Date(row.last_at).toISOString() : null, lastStatus: row.last_status ?? null };
    if (delay > 0) {
      const at = Date.now() + delay * 1000;
      this.sql.exec('INSERT INTO oneoff (endpoint, at) VALUES (?, ?) ON CONFLICT(endpoint) DO UPDATE SET at = excluded.at', endpoint, at);
      await this.reschedule();
      return { status: 202, at: new Date(at).toISOString(), next: row.next_at ? new Date(row.next_at).toISOString() : null, ...last };
    }
    const status = await sendPush(JSON.parse(row.sub), pushMessage({ title: 'سكينة', body: 'الإشعارات تعمل. سيصلك تنبيه الأذان في وقته بإذن الله.', tag: 'test' }), await this.keys(), SUBJECT, 600);
    if (status === 404 || status === 410) this.sql.exec('DELETE FROM subs WHERE endpoint = ?', endpoint);
    else this.sql.exec('UPDATE subs SET last_status = ?, last_at = ? WHERE endpoint = ?', status, Date.now(), endpoint);
    // موعد التنبيه القادم لهذا الجهاز، ليتأكد المستخدم أنه مجدول فعلاً
    return { status, next: row.next_at ? new Date(row.next_at).toISOString() : null, ...last };
  }

  async stats() {
    const r = this.sql.exec<{ n: number; t: number | null }>('SELECT COUNT(*) AS n, MIN(next_at) AS t FROM subs').one();
    const run = this.sql.exec<{ v: string }>("SELECT v FROM meta WHERE k = 'lastRun'").toArray()[0];
    // ملخص بلا أي بيانات شخصية: كم جهازاً أُرسل له في آخر تنبيه وبأي رموز ردّت خدمات الإشعارات
    return { subscribers: r.n, nextAt: r.t ? new Date(r.t).toISOString() : null, lastRun: run ? JSON.parse(run.v) : null };
  }

  private async reschedule() {
    const t = this.sql.exec<{ t: number | null }>('SELECT MIN(t) AS t FROM (SELECT MIN(next_at) AS t FROM subs UNION ALL SELECT MIN(at) FROM oneoff)').one().t;
    if (t == null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(t);
  }

  async alarm() {
    const now = Date.now();
    const due = this.sql.exec<Row>('SELECT * FROM subs WHERE next_at <= ? ORDER BY next_at LIMIT ?', now + 1000, BATCH).toArray();
    const tests = this.sql.exec<{ endpoint: string; sub: string }>(
      'SELECT o.endpoint, s.sub FROM oneoff o JOIN subs s ON s.endpoint = o.endpoint WHERE o.at <= ? ORDER BY o.at LIMIT ?', now + 1000, TEST_BATCH,
    ).toArray();
    for (const t of tests) this.sql.exec('DELETE FROM oneoff WHERE endpoint = ?', t.endpoint);
    // تجارب لأجهزة أُلغي اشتراكها
    this.sql.exec('DELETE FROM oneoff WHERE endpoint NOT IN (SELECT endpoint FROM subs)');
    const keys = due.length || tests.length ? await this.keys() : null;
    await Promise.all(
      tests.map(async (t) => {
        const status = await deliver(JSON.parse(t.sub), { title: 'سكينة', body: 'تجربة إشعار الأذان والتطبيق مقفل: إن رأيت هذا فالأذان سيصلك في وقته.', tag: 'test-closed', kind: 'adhan' }, keys!);
        console.log('delayed test', status, new URL(t.endpoint).host);
        this.sql.exec('UPDATE subs SET last_status = ?, last_at = ? WHERE endpoint = ?', status, Date.now(), t.endpoint);
      }),
    );
    const statuses: number[] = [];
    let skipped = 0;
    await Promise.all(
      due.map(async (row) => {
        try {
          const at = row.next_at!;
          let gone = false;
          if (row.next && now - at < STALE_MS) {
            const status = await deliver(JSON.parse(row.sub), JSON.parse(row.next), keys!);
            statuses.push(status);
            gone = status === 404 || status === 410;
            this.sql.exec('UPDATE subs SET last_status = ?, last_at = ? WHERE endpoint = ?', status, Date.now(), row.endpoint);
          } else skipped++;
          if (gone) {
            this.sql.exec('DELETE FROM subs WHERE endpoint = ?', row.endpoint);
            return;
          }
          // التنبيه التالي بعد هذا (أو بعد الآن إن كان الخادم متأخراً). نقرأ الإعدادات من جديد لأن الجهاز
          // قد يكون أرسل إعدادات جديدة أثناء الإرسال، ولا نكتب فوقها إن كان قد ضبط موعده التالي بنفسه.
          const cur = this.sql.exec<{ prefs: string; next_at: number | null }>('SELECT prefs, next_at FROM subs WHERE endpoint = ?', row.endpoint).toArray()[0];
          if (!cur || cur.next_at !== at) return;
          const next = nextAlert(JSON.parse(cur.prefs) as Prefs, new Date(Math.max(at, now - STALE_MS) + 1000));
          this.sql.exec(
            'UPDATE subs SET next_at = ?, next = ? WHERE endpoint = ?',
            next ? next.at.getTime() : null, next ? JSON.stringify(payloadFor(next)) : null, row.endpoint,
          );
        } catch (e) {
          // خطأ في جهاز واحد لا يوقف الأذان عن البقية: نؤجله ساعة ثم نحسب موعده من جديد
          console.log('row error', String(e));
          this.sql.exec('UPDATE subs SET next_at = ?, next = NULL WHERE endpoint = ? AND next_at = ?', now + 3600_000, row.endpoint, row.next_at);
        }
      }),
    );
    if (due.length) {
      const run = { at: new Date(now).toISOString(), due: due.length, sent: statuses.length, ok: statuses.filter((s) => s >= 200 && s < 300).length, skipped, statuses };
      console.log('alarm', JSON.stringify(run));
      this.sql.exec("INSERT INTO meta (k, v) VALUES ('lastRun', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", JSON.stringify(run));
    }
    await this.reschedule();
  }
}

/**
 * إرسال تنبيه الأذان مع إعادة المحاولة. الإشعار التجريبي يعيده المستخدم بنفسه إن لم يصل، أما الأذان فيُرسل
 * مرة واحدة في وقته: إن ردّت خدمة آبل أو جوجل بخطأ مؤقت (5xx أو 429) أو انقطع الاتصال نعيد بعد ثوانٍ.
 * يعيد آخر رمز استجابة، أو 0 إن تعذر الاتصال كلياً.
 */
async function deliver(sub: PushSubscriptionJSON, payload: AlertPayload, keys: VapidKeys): Promise<number> {
  let status = 0;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await sendPushDetailed(sub, pushMessage(payload), keys, SUBJECT, 30 * 60);
      status = r.status;
      if (status < 400 || status === 404 || status === 410) return status;
      console.log('push failed', status, new URL(sub.endpoint).host, r.reason);
      if (status !== 429 && status < 500) return status; // خطأ دائم (مثل 400 أو 403): التكرار لا يفيد
    } catch (e) {
      console.log('push error', new URL(sub.endpoint).host, String(e));
    }
    await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
  }
  return status;
}

// ——— الواجهة التي يكلّمها التطبيق ———

/** يقرأ الطلب ويتوقف فور تجاوز الحد، بدل تحميل ملف ضخم كله في الذاكرة ثم رفضه. يعيد null إن تجاوزه. */
async function readBody(req: Request): Promise<string | null> {
  if (Number(req.headers.get('Content-Length') ?? 0) > MAX_BODY) return null;
  if (!req.body) return '';
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = req.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    parts.push(value);
  }
  return new TextDecoder().decode(concat(...parts));
}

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

    const ip = req.headers.get('CF-Connecting-IP') ?? 'unknown';
    if (env.LIMIT && !(await env.LIMIT.limit({ key: ip })).success) return json({ error: 'too many requests' }, 429);

    const text = await readBody(req);
    if (text === null) return json({ error: 'too large' }, 413);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return json({ error: 'bad json' }, 400);
    }
    const sub = parseSubscription(isObj(body) ? body.subscription : null);
    if (!sub || !(await validDeviceKey(sub.keys.p256dh))) return json({ error: 'bad subscription' }, 400);

    switch (pathname) {
      case '/subscribe': {
        const prefs = parsePrefs(body);
        if (!prefs) return json({ error: 'bad prefs' }, 400);
        if (!prefs.alerts.enabled) {
          if (!(await hub.unsubscribe(sub))) return json({ error: 'forbidden' }, 403);
          return json({ ok: true, next: null });
        }
        const r = await hub.subscribe(sub, prefs);
        if ('denied' in r) return json({ error: r.denied === 403 ? 'forbidden' : 'full' }, r.denied);
        return json({ ok: true, next: r.next });
      }
      case '/unsubscribe':
        if (!(await hub.unsubscribe(sub))) return json({ error: 'forbidden' }, 403);
        return json({ ok: true });
      case '/test':
      {
        const d = isObj(body) && typeof body.delay === 'number' && Number.isFinite(body.delay) ? Math.round(body.delay) : 0;
        return json(await hub.test(sub, Math.min(Math.max(d, 0), 600)));
      }
      default:
        return json({ error: 'not found' }, 404);
    }
  },
} satisfies ExportedHandler<Env>;
