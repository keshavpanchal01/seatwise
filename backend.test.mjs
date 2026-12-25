// Run: node tests/backend.test.mjs  (needs all.csv next to the project; Google, Razorpay and D1 are simulated)
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, existsSync } from 'node:fs';
import { createHmac, webcrypto } from 'node:crypto';
import { handle, _resetForTests } from '../lib/core.js';
import { onRequest as guard } from '../functions/_middleware.js';

const ORIGIN = 'https://seatwise-u4d.pages.dev';
const CLIENT = '437007721003-i8csj3qirbjbgp7d0kjfiso3mevi70q2.apps.googleusercontent.com';
const KS = 'TEST_KEY_SECRET_not_real', WH = 'TEST_WEBHOOK_SECRET_not_real', AK = 'test-owner-passphrase-123';
const csvFile = new URL('../all.csv', import.meta.url);
const CSV = existsSync(csvFile) ? readFileSync(csvFile, 'utf8')
  : 'Course,State,Institute,Stipend,Bond Years,Bond Penalty,Beds\n' + Array.from({ length: 120 }, (_, i) => `DNB,State${i % 3},Secret Hospital ${i + 1},${50000 + i},1,100000,${100 + i}`).join('\n');

const sql = new DatabaseSync(':memory:');
class Stmt {
  constructor(q) { this.q = q; this.a = []; }
  bind(...a) { this.a = a; return this; }
  async first() { const r = sql.prepare(this.q).get(...this.a); return r ? { ...r } : null; }
  async all() { return { results: sql.prepare(this.q).all(...this.a) }; }
  async run() { return { meta: { changes: Number(sql.prepare(this.q).run(...this.a).changes) } }; }
}
const DB = { prepare: (q) => new Stmt(q), batch: async (l) => { for (const s of l) await s.run(); } };
const env = { RAZORPAY_KEY_ID: 'rzp_live_TESTKEYID', RAZORPAY_KEY_SECRET: KS, RAZORPAY_WEBHOOK_SECRET: WH, OWNER_EMAIL: 'owner@example.com', ADMIN_KEY: AK, DB,
  ASSETS: { fetch: async () => new Response(CSV) } };

const kp = await webcrypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const kp2 = await webcrypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await webcrypto.subtle.exportKey('jwk', kp.publicKey)), kid: 'k1' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
async function idToken(over = {}, key = kp.privateKey) {
  const now = Math.floor(Date.now() / 1000);
  const d = b64({ alg: 'RS256', kid: 'k1' }) + '.' + b64({ iss: 'accounts.google.com', aud: CLIENT, sub: 'g-a', email: 'a@example.com', email_verified: true, iat: now, exp: now + 3600, ...over });
  return d + '.' + Buffer.from(await webcrypto.subtle.sign('RSASSA-PKCS1-v1_5', key, Buffer.from(d))).toString('base64url');
}
const rz = { orders: {}, payments: {}, n: 0 };
globalThis.fetch = async (url, o = {}) => {
  url = String(url);
  const ok = (v, s = 200) => new Response(JSON.stringify(v), { status: s });
  if (url.endsWith('/certs')) return ok({ keys: [jwk] });
  const p = url.replace('https://api.razorpay.com/v1', ''); let m;
  if (p === '/orders') { const b = JSON.parse(o.body), id = 'order_T' + String(++rz.n).padStart(10, '0'); return ok(rz.orders[id] = { id, amount: b.amount, currency: b.currency }); }
  if ((m = /^\/orders\/(\w+)\/payments$/.exec(p))) return ok({ items: Object.values(rz.payments).filter((x) => x.order_id === m[1]) });
  if ((m = /^\/orders\/(\w+)$/.exec(p))) return rz.orders[m[1]] ? ok(rz.orders[m[1]]) : ok({}, 400);
  if ((m = /^\/payments\/(\w+)\/capture$/.exec(p))) { rz.payments[m[1]].status = 'captured'; return ok(rz.payments[m[1]]); }
  if ((m = /^\/payments\/(\w+)$/.exec(p))) return rz.payments[m[1]] ? ok(rz.payments[m[1]]) : ok({}, 404);
  throw new Error('unexpected fetch ' + url);
};

let pass = 0, bad = 0;
const t = (name, c) => { if (c) pass++; else { bad++; console.log('FAIL:', name); } };
const seen = [];
async function call(method, path, { as, body, raw, headers = {}, e = env, origin = ORIGIN } = {}) {
  const h = { ...headers };
  if (as) h.Cookie = as;
  if (method === 'POST' && origin) h.Origin = origin;
  if (body !== undefined) { h['Content-Type'] = 'application/json'; raw = JSON.stringify(body); }
  const res = await handle(new Request(ORIGIN + '/api' + path, { method, headers: h, body: raw }), e);
  const text = await res.text(); seen.push(text);
  return { s: res.status, j: JSON.parse(text), text, h: res.headers };
}
async function login(sub, email = sub + '@example.com', username) {
  const r = await call('POST', '/auth/google', { body: { credential: await idToken({ sub, email }) } });
  const c = (r.h.get('Set-Cookie') || '').split(';')[0];
  if (username) await call('POST', '/username', { as: c, body: { username } });
  return { c, r };
}
const pay = (id, order_id, over = {}) => (rz.payments[id] = { id, order_id, amount: rz.orders[order_id].amount, currency: 'INR', status: 'captured', ...over });
const sign = (o, p) => createHmac('sha256', KS).update(o + '|' + p).digest('hex');
const verify = (as, o, p, extra = {}) => call('POST', '/verify', { as, body: { razorpay_order_id: o, razorpay_payment_id: p, razorpay_signature: sign(o, p), ...extra } });
const hook = (event, entity) => { const raw = JSON.stringify({ event, payload: { payment: { entity } } }); return call('POST', '/webhook', { raw, origin: null, headers: { 'X-Razorpay-Signature': createHmac('sha256', WH).update(raw).digest('hex') } }); };
const premium = (sub) => sql.prepare('SELECT premium p FROM users WHERE sub=?').get(sub).p;

/* health and price */
let r = await call('GET', '/'); t('health', r.j.configured === true);
r = await call('GET', '/config'); t('server price is 499, was 999', r.j.price === 49900 && r.j.mrp === 99900);

/* data protection */
r = await call('GET', '/data/meta'); t('list imported privately', r.j.total > 100);
const total = r.j.total;
r = await call('GET', '/data'); t('visitor: 50 rows, 10 open', r.j.rows.length === 50 && r.j.rows.filter((x) => !x.l).length === 10);
t('visitor: locked rows carry only filler', r.j.rows.filter((x) => x.l).every((x) => x.c[2] === 'Institute name hidden for members'));
const openSet = new Set();
for (const q of ['', '&sort=3&dir=desc', '&sort=2&dir=asc', '&stip=60000', '&q=hosp', '&bed=200']) {
  _resetForTests();
  for (let page = 0; ; page++) { const x = await call('GET', '/data?page=' + page + q); x.j.rows.filter((z) => !z.l).forEach((z) => openSet.add(JSON.stringify(z.c))); if (page >= x.j.pages - 1) break; }
}
t('filtering and sorting never reveal more than the fixed 20% preview', openSet.size <= Math.floor(total / 5));
r = await call('GET', '/data?premium=1&l=0', { headers: { 'X-Premium': '1' } }); t('premium cannot be claimed by the browser', r.j.premium === false);
r = await call('GET', '/data?page=999999&sort=__proto__&q=%27%3B--'); t('odd input handled', r.s === 200);
_resetForTests(); let n429 = 0; for (let i = 0; i < 130; i++) { const x = await call('GET', '/data', { headers: { 'CF-Connecting-IP': '5.5.5.5' } }); if (x.s === 429) n429++; } t('data rate limit', n429 === 10);
for (const p of ['/all.csv', '/ALL.CSV', '/all%2Ecsv', '//all.csv', '/lib/core.js', '/tests/backend.test.mjs', '/DEPLOYMENT.md', '/.env.example', '/%2e%2e/all.csv']) {
  const res = await guard({ request: new Request(ORIGIN + p), next: async () => new Response('served') }); t('blocked ' + p, res.status === 404);
}
for (const p of ['/', '/index.html', '/app.js', '/config.js', '/api/data', '/admin.html']) {
  const res = await guard({ request: new Request(ORIGIN + p), next: async () => new Response('served') }); t('served ' + p, res.status === 200);
}

/* Google sign-in and sessions */
_resetForTests();
for (const [name, tok] of [['garbage', 'a.b.c'], ['forged', await idToken({}, kp2.privateKey)], ['audience', await idToken({ aud: 'x' })], ['expired', await idToken({ exp: 1000 })], ['issuer', await idToken({ iss: 'evil' })], ['unverified', await idToken({ email_verified: false })]]) {
  r = await call('POST', '/auth/google', { body: { credential: tok } }); t('rejects ' + name + ' token', r.s === 401);
}
const A = await login('g-a', 'a@example.com');
t('cookie flags', /^__Host-sw=[a-f0-9]{64}; Path=\/; HttpOnly; Secure; SameSite=Strict/.test(A.r.h.get('Set-Cookie')));
t('token not in response body', !A.r.text.includes(A.c.split('=')[1]));
t('only token hash stored', !JSON.stringify(sql.prepare('SELECT * FROM sessions').all()).includes(A.c.split('=')[1]));
r = await call('GET', '/me', { as: A.c }); t('/me works', r.j.user.email === 'a@example.com');
r = await call('GET', '/me', { as: '__Host-sw=' + 'a'.repeat(64) }); t('made-up session rejected', r.j.user === null);
r = await call('POST', '/username', { as: A.c, origin: 'https://evil.example', body: { username: 'Evil' } }); t('foreign origin blocked', r.s === 403);
r = await call('POST', '/username', { as: A.c, origin: null, body: { username: 'Evil' } }); t('missing origin blocked', r.s === 403);
r = await call('POST', '/username', { as: A.c, raw: '{"username":"Evil"}', headers: { 'Content-Type': 'text/plain' } }); t('wrong content type blocked', r.s === 415);
r = await call('POST', '/username', { as: A.c, body: { username: 'x'.repeat(9000) } }); t('oversized body blocked', r.s === 413);
r = await call('POST', '/username', { as: A.c, body: { username: "x';DROP TABLE users;--" } }); t('injection rejected', r.s === 400);

/* payment */
r = await call('POST', '/order', { body: {} }); t('order needs sign-in', r.s === 401);
await call('POST', '/username', { as: A.c, body: { username: 'Alice' } });
r = await call('POST', '/order', { as: A.c, body: { amount: 1, price: 1, currency: 'USD' } });
t('order is 499 INR whatever the browser sends', r.j.amount === 49900 && r.j.currency === 'INR' && rz.orders[r.j.order_id].amount === 49900);
const oA = r.j.order_id;
pay('pay_CHEAP00000001', oA, { amount: 100 }); r = await verify(A.c, oA, 'pay_CHEAP00000001'); t('wrong amount rejected', r.s === 402 && !premium('g-a'));
pay('pay_FAILED0000001', oA, { status: 'failed' }); r = await verify(A.c, oA, 'pay_FAILED0000001'); t('failed payment rejected', r.s === 402);
r = await call('POST', '/verify', { as: A.c, body: { razorpay_order_id: oA, razorpay_payment_id: 'pay_FORGED0000001', razorpay_signature: '0'.repeat(64) } }); t('forged signature rejected', r.s === 400);
const B = await login('g-b', 'b@example.com', 'Bob');
pay('pay_GOOD000000001', oA); r = await verify(B.c, oA, 'pay_GOOD000000001'); t('another user cannot claim the order', r.s === 404 && !premium('g-b'));
r = await verify(A.c, oA, 'pay_GOOD000000001'); t('valid payment grants premium', r.j.user.premium === true);
r = await verify(A.c, oA, 'pay_GOOD000000001'); t('replay is harmless', sql.prepare('SELECT COUNT(*) c FROM payments').get().c === 1);
r = await call('GET', '/data', { as: A.c }); t('member sees every row', r.j.premium === true && r.j.rows.every((x) => !x.l && x.c[2] !== 'Institute name hidden for members'));
r = await call('GET', '/data', { as: B.c }); t('non-member still locked', r.j.rows.filter((x) => x.l).length === 40);
r = await call('POST', '/order', { as: A.c, body: {} }); t('member is never charged twice', r.s === 409);

/* refunds */
await hook('refund.processed', { ...rz.payments['pay_GOOD000000001'], status: 'captured', amount_refunded: 100 }); t('partial refund keeps premium', premium('g-a') === 1);
await hook('refund.processed', { ...rz.payments['pay_GOOD000000001'], status: 'refunded', amount_refunded: 49900 }); t('full refund removes premium', premium('g-a') === 0);
r = await verify(A.c, oA, 'pay_GOOD000000001'); t('refunded payment cannot be replayed', r.s === 402 && !premium('g-a'));

/* webhook */
r = await call('POST', '/webhook', { raw: '{}', origin: null }); t('unsigned webhook rejected', r.s === 400);
r = await call('POST', '/order', { as: B.c, body: {} }); const oB = r.j.order_id;
await hook('payment.captured', pay('pay_BHOOK00000001', oB)); t('signed webhook grants premium', premium('g-b') === 1);

/* owner controls */
_resetForTests(); sql.prepare('DELETE FROM rate').run();
const O = await login('g-owner', 'owner@example.com');
const newPrice = { price: 1, mrp: 999 };
r = await call('POST', '/admin/price', { body: newPrice }); t('admin: visitor refused', r.s === 403);
r = await call('POST', '/admin/price', { as: B.c, body: newPrice, headers: { 'X-Admin-Key': AK } }); t('admin: other user with passphrase refused', r.s === 403);
r = await call('POST', '/admin/price', { as: O.c, body: newPrice, headers: { 'X-Admin-Key': 'wrong-passphrase-000' } }); t('admin: owner with wrong passphrase refused', r.s === 403);
r = await call('POST', '/admin/price', { as: O.c, body: newPrice, origin: 'https://evil.example', headers: { 'X-Admin-Key': AK } }); t('admin: foreign origin refused', r.s === 403);
r = await call('GET', '/admin/status', { as: O.c, e: { ...env, ADMIN_KEY: undefined }, headers: { 'X-Admin-Key': '' } }); t('admin: off until configured', r.s === 503);
r = await call('GET', '/config'); t('price unchanged by refused attempts', r.j.price === 49900);
const C = await login('g-c', 'c@example.com', 'Carol');
r = await call('POST', '/order', { as: C.c, body: {} }); const oC = r.j.order_id;
const owner = { as: O.c, headers: { 'X-Admin-Key': AK } };
r = await call('POST', '/admin/price', { ...owner, body: { price: 0, mrp: 999 } }); t('admin: bad price refused', r.s === 400);
r = await call('POST', '/admin/price', { ...owner, body: { price: 599, mrp: 999 } }); t('owner changes price', r.j.price === 59900);
t('price change logged with identity', r.j.log.some((l) => l.event === 'price_changed' && l.detail.includes('owner@example.com')));
r = await call('POST', '/order', { as: C.c, body: {} }); t('open order gets the new price', r.j.amount === 59900 && r.j.order_id !== oC);
sql.prepare('UPDATE orders SET created_at=? WHERE order_id=?').run(Date.now() - 48 * 3600e3, oC);
pay('pay_OLDPRICE00001', oC); r = await verify(C.c, oC, 'pay_OLDPRICE00001'); t('day-old order at an old price refused', r.s === 402 && !premium('g-c'));
r = await call('POST', '/admin/dataset', { ...owner, raw: 'a,b\n1,2', headers: { ...owner.headers, 'Content-Type': 'text/csv' } }); t('admin: bad file refused', r.s === 400);
r = await call('POST', '/admin/dataset', { ...owner, raw: 'Course,State,Institute,Stipend,Bond Years,Bond Penalty,Beds\nX,Y,Z,1,1,1,1', headers: { ...owner.headers, 'Content-Type': 'text/csv' } }); t('owner replaces the list', r.j.records === 1);
r = await call('GET', '/data/meta'); t('new list is live', r.j.total === 1);
sql.prepare('UPDATE sessions SET created=? WHERE sub=?').run(Date.now() - 3600e3, 'g-owner');
r = await call('GET', '/admin/status', owner); t('admin: stale sign-in must sign in again', r.s === 401);
_resetForTests(); sql.prepare('DELETE FROM rate').run(); let last; for (let i = 0; i < 25; i++) last = await call('GET', '/admin/status', { headers: { 'X-Admin-Key': 'guess' } }); t('admin guessing rate limited', last.s === 429);

/* logout */
r = await call('POST', '/logout', { as: B.c, body: {} }); t('logout clears cookie', /Max-Age=0/.test(r.h.get('Set-Cookie')));
r = await call('GET', '/me', { as: B.c }); t('logged-out cookie is dead', r.j.user === null);

/* leaks */
t('no secret in responses or log', [KS, WH, AK].every((s) => !seen.join('').includes(s) && !JSON.stringify(sql.prepare('SELECT * FROM audit').all()).includes(s)));
console.log(`${pass} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
