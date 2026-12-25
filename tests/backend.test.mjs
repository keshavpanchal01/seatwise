// Run: node tests/backend.test.mjs   (Google, Razorpay and D1 are simulated; no network needed)
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHmac, webcrypto } from 'node:crypto';
import { handle, _resetForTests } from '../lib/core.js';

const ORIGIN = 'https://seatwise-u4d.pages.dev';
const CLIENT = '437007721003-i8csj3qirbjbgp7d0kjfiso3mevi70q2.apps.googleusercontent.com';
const KEY_SECRET = 'TEST_KEY_SECRET_not_real_0123456789';
const WH_SECRET = 'TEST_WEBHOOK_SECRET_not_real';
const SESSION = 'x'.repeat(48);

/* ---- D1 shim over node:sqlite ---- */
const sqlite = new DatabaseSync(':memory:');
// no manual schema: the server creates its own tables on first use
class Stmt {
  constructor(sql) { this.sql = sql; this.a = []; }
  bind(...a) { this.a = a.map((v) => (v === undefined ? null : v)); return this; }
  async first() { const r = sqlite.prepare(this.sql).get(...this.a); return r ? { ...r } : null; }
  async run() { const r = sqlite.prepare(this.sql).run(...this.a); return { success: true, meta: { changes: Number(r.changes) } }; }
}
const DB = { prepare: (s) => new Stmt(s), async batch(list) { sqlite.exec('BEGIN'); try { const o = []; for (const s of list) o.push(await s.run()); sqlite.exec('COMMIT'); return o; } catch (e) { sqlite.exec('ROLLBACK'); throw e; } } };
const env = { RAZORPAY_KEY_ID: 'rzp_live_TESTKEYID', RAZORPAY_KEY_SECRET: KEY_SECRET, RAZORPAY_WEBHOOK_SECRET: WH_SECRET, DB };   // minimal settings: Google ID default + auto session secret

/* ---- simulated Google ---- */
const kp = await webcrypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await webcrypto.subtle.exportKey('jwk', kp.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
const kp2 = await webcrypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const b64u = (b) => Buffer.from(b).toString('base64url');
async function idToken(over = {}, key = kp.privateKey) {
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: 'https://accounts.google.com', aud: CLIENT, sub: 'g-alice', email: 'alice@example.com', email_verified: true, name: 'Alice', iat: now, exp: now + 3600, ...over };
  const h = b64u(JSON.stringify({ alg: 'RS256', kid: 'k1', typ: 'JWT' })), p = b64u(JSON.stringify(claims));
  const sig = await webcrypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(h + '.' + p));
  return h + '.' + p + '.' + b64u(sig);
}

/* ---- simulated Razorpay ---- */
const rz = { orders: {}, payments: {}, n: 0, orderCalls: 0 };
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  url = String(url);
  const ok = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
  if (url.endsWith('/oauth2/v3/certs')) return ok({ keys: [jwk] });
  if (url.startsWith('https://api.razorpay.com/v1')) {
    const want = 'Basic ' + Buffer.from('rzp_live_TESTKEYID:' + KEY_SECRET).toString('base64');
    if (opts.headers.Authorization !== want) return ok({ error: 'auth' }, 401);
    const path = url.slice('https://api.razorpay.com/v1'.length), body = opts.body ? JSON.parse(opts.body) : {};
    if (path === '/orders' && opts.method === 'POST') {
      rz.orderCalls++; const id = 'order_T' + String(++rz.n).padStart(10, '0');
      return ok(rz.orders[id] = { id, amount: body.amount, currency: body.currency, status: 'created' });
    }
    let m;
    if ((m = /^\/orders\/(\w+)$/.exec(path))) return rz.orders[m[1]] ? ok(rz.orders[m[1]]) : ok({ error: 'does not exist' }, 400);
    if ((m = /^\/orders\/(\w+)\/payments$/.exec(path))) return ok({ items: Object.values(rz.payments).filter((p) => p.order_id === m[1]) });
    if ((m = /^\/payments\/(\w+)\/capture$/.exec(path))) { const p = rz.payments[m[1]]; p.status = 'captured'; return ok(p); }
    if ((m = /^\/payments\/(\w+)$/.exec(path))) return rz.payments[m[1]] ? ok(rz.payments[m[1]]) : ok({}, 404);
  }
  throw new Error('unexpected fetch ' + url);
};
const pay = (id, order_id, over = {}) => (rz.payments[id] = { id, order_id, amount: 1000, currency: 'INR', status: 'captured', ...over });
const sigFor = (o, p, secret = KEY_SECRET) => createHmac('sha256', secret).update(o + '|' + p).digest('hex');

/* ---- helpers ---- */
let pass = 0, failN = 0;
const t = (name, cond) => { if (cond) pass++; else { failN++; console.log('FAIL:', name); } };
const call = async (method, path, { token, body, headers = {}, raw, e = env } = {}) => {
  const h = { ...headers }; if (token) h.Authorization = 'Bearer ' + token;
  if (body !== undefined) h['Content-Type'] = 'application/json';
  const res = await handle(new Request(ORIGIN + '/api' + path, { method, headers: h, body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined }), e);
  const text = await res.text(); let j = {}; try { j = JSON.parse(text); } catch {}
  return { s: res.status, j, text };
};
const login = async (sub, email) => (await call('POST', '/auth/google', { body: { credential: await idToken({ sub, email }) } }));
const allText = [];
const track = (r) => { allText.push(r.text); return r; };
const row = (sql, ...a) => sqlite.prepare(sql).get(...a);

/* ======================= TESTS ======================= */
// health + config
let r = await call('GET', '/'); t('health ok + configured', r.s === 200 && r.j.configured === true);
r = await call('GET', '/', { e: { ...env, RAZORPAY_KEY_SECRET: '' } }); t('health lists missing setting names only', r.j.configured === false && r.j.missing.includes('RAZORPAY_KEY_SECRET'));
r = await call('POST', '/order', { e: { ...env, RAZORPAY_KEY_ID: '' } }); t('refuses to run when Razorpay settings missing', r.s === 503);

// Google auth
r = await call('POST', '/auth/google', { body: { credential: 'a.b.c' } }); t('garbage credential rejected', r.s === 401);
r = await call('POST', '/auth/google', { body: { credential: await idToken({}, kp2.privateKey) } }); t('forged Google signature rejected', r.s === 401);
r = await call('POST', '/auth/google', { body: { credential: await idToken({ aud: 'other-client' }) } }); t('wrong audience rejected', r.s === 401);
r = await call('POST', '/auth/google', { body: { credential: await idToken({ exp: Math.floor(Date.now() / 1000) - 3600 }) } }); t('expired token rejected', r.s === 401);
r = await call('POST', '/auth/google', { body: { credential: await idToken({ email_verified: false }) } }); t('unverified email rejected', r.s === 401);
r = await call('POST', '/auth/google', { body: { credential: await idToken({ iss: 'https://evil.example' }) } }); t('wrong issuer rejected', r.s === 401);
const A = track(await login('g-alice', 'alice@example.com')); t('valid Google token accepted', A.s === 200 && A.j.token && A.j.user.premium === false && !A.j.user.username);
const aTok = A.j.token;
t('database tables were created automatically', row("SELECT COUNT(*) c FROM sqlite_master WHERE name IN ('users','orders','payments','audit','settings')").c === 5);
t('response does not leak internal id', !('sub' in A.j.user));

// sessions
r = await call('GET', '/me'); t('/me needs sign-in', r.s === 401);
r = await call('GET', '/me', { token: aTok.slice(0, -2) + 'AA' }); t('tampered session rejected', r.s === 401);
const forgedPayload = Buffer.from(JSON.stringify({ sub: 'g-alice', iat: 1, exp: 9999999999, v: 1 })).toString('base64url');
r = await call('GET', '/me', { token: forgedPayload + '.' + aTok.split('.')[1] }); t('forged session payload rejected', r.s === 401);
r = await call('GET', '/me', { token: aTok }); t('/me works with real session', r.s === 200 && r.j.user.email === 'alice@example.com');

// username
r = await call('POST', '/order', { token: aTok, body: {} }); t('order needs username first', r.s === 400);
r = await call('POST', '/username', { token: aTok, body: { username: 'a b' } }); t('bad username rejected', r.s === 400);
r = await call('POST', '/username', { token: aTok, body: { username: "x'; DROP TABLE users;--" } }); t('SQL injection username rejected', r.s === 400 && row('SELECT COUNT(*) c FROM users').c === 1);
r = await call('POST', '/username', { token: aTok, body: { username: 'Alice_1' } }); t('username saved', r.s === 200 && r.j.user.username === 'Alice_1');
r = await call('POST', '/username', { token: aTok, body: { username: 'Other' } }); t('username is set once', r.s === 409);
const B = await login('g-bob', 'bob@example.com'); const bTok = B.j.token;
r = await call('POST', '/username', { token: bTok, body: { username: 'alice_1' } }); t('username unique ignoring case', r.s === 409);
r = await call('POST', '/username', { token: bTok, body: { username: 'Bobby' } }); t('second user username ok', r.s === 200);

// CSRF / input
r = await call('POST', '/order', { token: aTok, body: {}, headers: { Origin: 'https://evil.example' } }); t('foreign Origin blocked', r.s === 403);
r = await call('POST', '/order', { token: aTok, raw: '{not json' }); t('bad JSON rejected', r.s === 400);
r = await call('POST', '/username', { token: aTok, raw: 'x'.repeat(9000) }); t('oversized body rejected', r.s === 413);
r = await call('GET', '/order', { token: aTok }); t('wrong method rejected', r.s === 405);
r = await call('GET', '/nope'); t('unknown route 404', r.s === 404);

// order
r = track(await call('POST', '/order', { token: aTok, body: { amount: 1, currency: 'USD' } }));
const oA = r.j.order_id; t('order created with fixed Rs10 INR (client amount ignored)', r.s === 200 && r.j.amount === 1000 && r.j.currency === 'INR' && rz.orders[oA].amount === 1000 && rz.orders[oA].currency === 'INR');
t('only public Key ID returned, never the secret', r.j.key_id === 'rzp_live_TESTKEYID' && !r.text.includes(KEY_SECRET));
r = await call('POST', '/order', { token: aTok, body: {} }); t('retry reuses same order (no duplicate order)', r.j.order_id === oA && rz.orderCalls === 1 && row('SELECT COUNT(*) c FROM orders WHERE sub=?', 'g-alice').c === 1);

// verify: failures
r = await call('POST', '/verify', { token: aTok, body: { razorpay_order_id: oA, razorpay_payment_id: 'pay_FAKE000000001', razorpay_signature: 'f'.repeat(64) } }); t('forged signature rejected', r.s === 400);
let u = await call('GET', '/me', { token: aTok }); t('still not premium after forged verify', u.j.user.premium === false);
pay('pay_FAILED0000001', oA, { status: 'failed' });
r = await call('POST', '/verify', { token: aTok, body: { razorpay_order_id: oA, razorpay_payment_id: 'pay_FAILED0000001', razorpay_signature: sigFor(oA, 'pay_FAILED0000001') } }); t('failed payment -> no premium', r.s === 402);
pay('pay_WRONGAMT00001', oA, { amount: 100 });
r = await call('POST', '/verify', { token: aTok, body: { razorpay_order_id: oA, razorpay_payment_id: 'pay_WRONGAMT00001', razorpay_signature: sigFor(oA, 'pay_WRONGAMT00001') } }); t('wrong amount -> no premium', r.s === 402);
pay('pay_OTHERORD0001', 'order_Tsomeother1', {});
r = await call('POST', '/verify', { token: aTok, body: { razorpay_order_id: oA, razorpay_payment_id: 'pay_OTHERORD0001', razorpay_signature: sigFor(oA, 'pay_OTHERORD0001') } }); t('payment of another order -> no premium', r.s === 402);
r = await call('POST', '/verify', { token: aTok, body: { razorpay_order_id: oA, razorpay_payment_id: 'pay_BADSIGSECRET1', razorpay_signature: sigFor(oA, 'pay_BADSIGSECRET1', 'wrong-secret') } }); t('signature made with wrong secret rejected', r.s === 400);
u = await call('GET', '/me', { token: aTok }); t('cancelled/failed attempts leave user unpaid', u.j.user.premium === false);
r = await call('POST', '/order', { token: aTok, body: {} }); t('retry after failure: same order, no extra order', r.j.order_id === oA && rz.orderCalls === 1);

// IDOR: Bob uses Alice's order + a genuinely valid payment/signature
pay('pay_ALICEPAYS0001', oA);
r = await call('POST', '/verify', { token: bTok, body: { razorpay_order_id: oA, razorpay_payment_id: 'pay_ALICEPAYS0001', razorpay_signature: sigFor(oA, 'pay_ALICEPAYS0001') } });
t("another user cannot claim Alice's order", r.s === 404 && row('SELECT premium p FROM users WHERE sub=?', 'g-bob').p === 0);

// success path (authorized -> server captures)
rz.payments['pay_ALICEPAYS0001'].status = 'authorized';
r = track(await call('POST', '/verify', { token: aTok, body: { razorpay_order_id: oA, razorpay_payment_id: 'pay_ALICEPAYS0001', razorpay_signature: sigFor(oA, 'pay_ALICEPAYS0001') } }));
t('valid payment -> premium (server captured authorized payment)', r.s === 200 && r.j.user.premium === true && rz.payments['pay_ALICEPAYS0001'].status === 'captured');
r = await call('POST', '/verify', { token: aTok, body: { razorpay_order_id: oA, razorpay_payment_id: 'pay_ALICEPAYS0001', razorpay_signature: sigFor(oA, 'pay_ALICEPAYS0001') } });
t('verifying twice is harmless (one payment row)', r.s === 200 && row('SELECT COUNT(*) c FROM payments').c === 1);
r = await call('POST', '/order', { token: aTok, body: {} }); t('paid user is never asked to pay again', r.s === 409 && rz.orderCalls === 1);

// returning user
const A2 = await login('g-alice', 'alice@example.com');
t('sign-out/sign-in: premium + username restored', A2.j.user.premium === true && A2.j.user.username === 'Alice_1');
r = await call('GET', '/me', { token: A2.j.token }); t('/me confirms premium from database', r.j.user.premium === true);
r = await call('GET', '/me', { token: bTok }); t('other user still not premium', r.j.user.premium === false);

// webhook
const wh = (obj, secret = WH_SECRET) => { const raw = JSON.stringify(obj); return { raw, headers: { 'X-Razorpay-Signature': createHmac('sha256', secret).update(raw).digest('hex') } }; };
r = await call('POST', '/order', { token: bTok, body: {} }); const oB = r.j.order_id;
const evt = (id, order, over = {}) => ({ event: 'payment.captured', payload: { payment: { entity: { id, order_id: order, amount: 1000, currency: 'INR', status: 'captured', ...over } } } });
let w = wh(evt('pay_BOBHOOK0000001', oB), 'wrong'); r = await call('POST', '/webhook', w); t('webhook with bad signature rejected', r.s === 400 && row('SELECT premium p FROM users WHERE sub=?', 'g-bob').p === 0);
r = await call('POST', '/webhook', { raw: '{"event":"payment.captured"}' }); t('webhook with no signature rejected', r.s === 400);
w = wh(evt('pay_BOBHOOK0000001', oB, { amount: 100 })); r = await call('POST', '/webhook', w); t('webhook wrong amount ignored', row('SELECT premium p FROM users WHERE sub=?', 'g-bob').p === 0);
w = wh(evt('pay_BOBHOOK0000001', oB, { status: 'failed' })); r = await call('POST', '/webhook', w); t('webhook non-captured ignored', row('SELECT premium p FROM users WHERE sub=?', 'g-bob').p === 0);
w = wh(evt('pay_UNKNOWN0000001', 'order_Tnotours0001')); r = await call('POST', '/webhook', w); t('webhook for unknown order ignored', r.s === 200 && r.j.ignored === true);
w = wh({ event: 'refund.created', payload: {} }); r = await call('POST', '/webhook', w); t('other webhook events ignored', r.s === 200 && r.j.ignored === true);
w = wh(evt('pay_BOBHOOK0000001', oB)); r = await call('POST', '/webhook', w); t('valid webhook grants premium to the order owner (even if browser never confirmed)', r.s === 200 && row('SELECT premium p FROM users WHERE sub=?', 'g-bob').p === 1);
r = await call('POST', '/webhook', w); t('webhook replay is idempotent', r.s === 200 && row("SELECT COUNT(*) c FROM payments WHERE payment_id='pay_BOBHOOK0000001'").c === 1);
u = await call('GET', '/me', { token: bTok }); t('webhook-granted premium visible on next sign-in', u.j.user.premium === true);

// reconcile without webhook
const C = await login('g-carol', 'carol@example.com'); const cTok = C.j.token;
await call('POST', '/username', { token: cTok, body: { username: 'Carol' } });
r = await call('POST', '/order', { token: cTok, body: {} }); const oC = r.j.order_id;
pay('pay_CAROL00000001', oC);
_resetForTests();
u = await call('GET', '/me', { token: cTok }); t('missed webhook + closed tab: /me asks Razorpay and grants premium', u.j.user.premium === true);

// extra payment after premium is flagged
await call('POST', '/webhook', wh(evt('pay_CAROLDUP000001', oC)));
t('a second payment is recorded and flagged for refund, no second membership', row("SELECT COUNT(*) c FROM audit WHERE event='extra_payment_needs_refund'").c === 1 && row('SELECT COUNT(*) c FROM users WHERE premium=1').c === 3);

// optional webhook: everything else still works without it
const envNoWh = { ...env, RAZORPAY_WEBHOOK_SECRET: undefined };
r = await call('POST', '/webhook', { raw: '{}', e: envNoWh }); t('webhook disabled cleanly when its secret is not set', r.s === 503);
r = await call('GET', '/', { e: envNoWh }); t('health stays configured without webhook secret', r.j.configured === true && r.j.webhook === false);
const D = await login('g-dave', 'dave@example.com'); await call('POST', '/username', { token: D.j.token, body: { username: 'Dave' } });
r = await call('POST', '/order', { token: D.j.token, body: {}, e: envNoWh }); const oD = r.j.order_id; pay('pay_DAVE000000001', oD);
r = await call('POST', '/verify', { token: D.j.token, e: envNoWh, body: { razorpay_order_id: oD, razorpay_payment_id: 'pay_DAVE000000001', razorpay_signature: sigFor(oD, 'pay_DAVE000000001') } }); t('payment verification works without webhook', r.s === 200 && r.j.user.premium === true);
// session secret survives restarts (stored, not regenerated)
const t1 = D.j.token; _resetForTests(); r = await call('GET', '/me', { token: t1 }); t('sessions remain valid across restarts', r.s === 200);

// an order unknown to the current keys (made in Test mode) is replaced, not reused forever
const E = await login('g-erin', 'erin@example.com'); await call('POST', '/username', { token: E.j.token, body: { username: 'Erin' } });
r = await call('POST', '/order', { token: E.j.token, body: {} }); const oldOrder = r.j.order_id; delete rz.orders[oldOrder];
r = await call('POST', '/order', { token: E.j.token, body: {} }); t('unknown saved order is replaced', r.s === 200 && r.j.order_id !== oldOrder && !!rz.orders[r.j.order_id]);
const newOrder = r.j.order_id;
r = await call('POST', '/order', { token: E.j.token, body: {} }); t('the replacement order is then reused', r.j.order_id === newOrder);

// rate limiting
_resetForTests(); let blocked = 0; for (let i = 0; i < 35; i++) { const x = await call('POST', '/auth/google', { body: { credential: 'a.b.c' }, headers: { 'CF-Connecting-IP': '9.9.9.9' } }); if (x.s === 429) blocked++; }
t('auth endpoint rate-limited', blocked >= 5);

// no secrets anywhere
const autoSecret = row("SELECT v FROM settings WHERE k='session_secret'").v;
t('session secret was generated automatically (64 hex chars)', /^[a-f0-9]{64}$/.test(autoSecret));
t('no secret appears in any response', allText.every((x) => !x.includes(KEY_SECRET) && !x.includes(WH_SECRET) && !x.includes(autoSecret)));
const audits = sqlite.prepare('SELECT * FROM audit').all().map((x) => JSON.stringify(x)).join('');
t('no secret in audit log', !audits.includes(KEY_SECRET) && !audits.includes(WH_SECRET));
const proj = ['../lib/core.js', '../index.html', '../config.js', '../_headers'].map((f) => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n');
t('core.js has no hardcoded credentials', !/RAZORPAY_KEY_SECRET\s*[:=]\s*['"][^'"]+['"]/.test(readFileSync(new URL('../lib/core.js', import.meta.url), 'utf8')));
t('premium granted only server-side (frontend never sends a premium flag)', !/premium\s*:\s*true/.test(readFileSync(new URL('../index.html', import.meta.url), 'utf8')));

globalThis.fetch = realFetch;
console.log(`\n${pass} passed, ${failN} failed`);
process.exit(failN ? 1 : 0);
