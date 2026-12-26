// Run: node tests/backend.test.mjs            (Node 22+. Google, Razorpay and the database are SIMULATED.)
// Optional, with your real files: SEATWISE_DATA=/folder/with/csvs node tests/backend.test.mjs
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { createHmac, webcrypto } from 'node:crypto';
import { handle, _resetForTests } from '../lib/core.js';
import { buildPack } from '../public/pack.js';

const ORIGIN = 'https://seatwise.test';
const CLIENT = '437007721003-i8csj3qirbjbgp7d0kjfiso3mevi70q2.apps.googleusercontent.com';
const KS = 'TEST_KEY_SECRET_not_real', WH = 'TEST_WEBHOOK_SECRET_not_real', AK = 'test-owner-passphrase-123';
const dir = process.env.SEATWISE_DATA;
const read = (n) => dir && existsSync(dir + '/' + n) ? readFileSync(dir + '/' + n, 'utf8') : null;
const LIST = read('all.csv') || 'Course,State,Institute,Stipend,Bond Years,Bond Penalty,Beds\n' + Array.from({ length: 120 }, (_, i) => `DNB,State${i % 3},Secret Hospital ${i + 1},${50000 + i},1,100000,${100 + i}`).join('\n');
const RANKS = read('1.csv') || 'Rank,Allotted Quota,Allotted Institute,Course,Alloted Category\n' + Array.from({ length: 600 }, (_, i) =>
  `${i * 61 + 1},${['All India', 'DNB Quota'][i % 2]},"Institute ${i % 40}, City",${['M.D. General Medicine', 'M.S. Orthopaedics', 'Diploma in Anaesthesiology (D.A.)'][i % 3]},${['Open', 'OBC', 'SC'][i % 5 % 3]}`).join('\n');

const sql = new DatabaseSync(':memory:');
class Stmt {
  constructor(q) { this.q = q; this.a = []; }
  bind(...a) { this.a = a; return this; }
  async first() { const r = sql.prepare(this.q).get(...this.a); return r ? { ...r } : null; }
  async all() { return { results: sql.prepare(this.q).all(...this.a).map((r) => ({ ...r })) }; }
  async run() { return this.sync(); }
  sync() { return { meta: { changes: Number(sql.prepare(this.q).run(...this.a).changes) } }; }
}
let failBatch = false;
const DB = { prepare: (q) => new Stmt(q), batch: async (l) => {      // like D1: all statements or none
  sql.exec('BEGIN');
  try { l.forEach((s, i) => { if (failBatch && i === 1) throw new Error('simulated outage'); s.sync(); }); sql.exec('COMMIT'); }
  catch (e) { sql.exec('ROLLBACK'); throw e; }
} };
const env = { RAZORPAY_KEY_ID: 'rzp_test_FAKEKEYID', RAZORPAY_KEY_SECRET: KS, RAZORPAY_WEBHOOK_SECRET: WH, OWNER_EMAIL: 'owner@example.com', ADMIN_KEY: AK, DB };

const kp = await webcrypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const kp2 = await webcrypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await webcrypto.subtle.exportKey('jwk', kp.publicKey)), kid: 'k1' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
async function idToken(over = {}, key = kp.privateKey) {
  const now = Math.floor(Date.now() / 1000);
  const d = b64({ alg: 'RS256', kid: 'k1' }) + '.' + b64({ iss: 'accounts.google.com', aud: CLIENT, sub: 'x', email: 'x@example.com', email_verified: true, iat: now, exp: now + 3600, ...over });
  return d + '.' + Buffer.from(await webcrypto.subtle.sign('RSASSA-PKCS1-v1_5', key, Buffer.from(d))).toString('base64url');
}
const rz = { orders: {}, payments: {}, n: 0, bodies: [] };
globalThis.fetch = async (url, o = {}) => {
  url = String(url);
  const ok = (v, s = 200) => new Response(JSON.stringify(v), { status: s });
  if (url.endsWith('/certs')) return ok({ keys: [jwk] });
  const p = url.replace('https://api.razorpay.com/v1', ''); let m;
  if (p === '/orders') { const b = JSON.parse(o.body), id = 'order_T' + String(++rz.n).padStart(10, '0'); rz.bodies.push(b); return ok(rz.orders[id] = { id, amount: b.amount, currency: b.currency }); }
  if ((m = /^\/orders\/(\w+)\/payments$/.exec(p))) return ok({ items: Object.values(rz.payments).filter((x) => x.order_id === m[1]) });
  if ((m = /^\/orders\/(\w+)$/.exec(p))) return rz.orders[m[1]] ? ok(rz.orders[m[1]]) : ok({}, 400);
  if ((m = /^\/payments\/(\w+)\/capture$/.exec(p))) { rz.payments[m[1]].status = 'captured'; return ok(rz.payments[m[1]]); }
  if ((m = /^\/payments\/(\w+)$/.exec(p))) return rz.payments[m[1]] ? ok(rz.payments[m[1]]) : ok({}, 404);
  throw new Error('unexpected fetch ' + url);
};

let pass = 0, bad = 0;
const t = (name, c) => { if (c) { pass++; console.log('PASS  ' + name); } else { bad++; console.log('FAIL  ' + name); } };
async function call(method, path, { as, body, raw, headers = {}, e = env, origin = ORIGIN, type = 'application/json', ip } = {}) {
  const h = { ...headers };
  if (as) h.Cookie = as;
  if (ip) h['CF-Connecting-IP'] = ip;
  if (method === 'POST' && origin) h.Origin = origin;
  if (body !== undefined) raw = JSON.stringify(body);
  if (method === 'POST') h['Content-Type'] = type;
  const res = await handle(new Request(ORIGIN + '/api' + path, { method, headers: h, body: raw }), e);
  const text = await res.text();
  return { s: res.status, j: JSON.parse(text), text, h: res.headers };
}
async function login(sub, username, email = sub + '@example.com') {
  const r = await call('POST', '/auth/google', { body: { credential: await idToken({ sub, email }) } });
  const c = (r.h.get('Set-Cookie') || '').split(';')[0];
  if (username) await call('POST', '/username', { as: c, body: { username } });
  return { c, r };
}
const pay = (id, order_id, over = {}) => (rz.payments[id] = { id, order_id, amount: rz.orders[order_id].amount, currency: 'INR', status: 'captured', ...over });
const sign = (o, p) => createHmac('sha256', KS).update(o + '|' + p).digest('hex');
const verify = (as, o, p, extra = {}) => call('POST', '/verify', { as, body: { razorpay_order_id: o, razorpay_payment_id: p, razorpay_signature: sign(o, p), ...extra } });
const hook = (event, payment, key = WH) => { const raw = JSON.stringify({ event, payload: { payment: { entity: payment } } }); return call('POST', '/webhook', { raw, origin: null, headers: { 'X-Razorpay-Signature': createHmac('sha256', key).update(raw).digest('hex') } }); };
const isPremium = async (c) => !!(await call('GET', '/me', { as: c })).j.user?.premium;
const PREMIUM = ['/analysis/demand?q=0,1&c=0,1', '/analysis/branches?band=30000&type=ALL'];

console.log('--- owner uploads');
const owner = (await login('owner', null, 'owner@example.com')).c;
const adm = (path, o = {}) => call(o.method || 'POST', path, { as: owner, ...o, headers: { 'X-Admin-Key': AK, ...(o.headers || {}) } });
t('before upload, list says not uploaded', (await call('GET', '/data')).s === 503);
let r = await adm('/admin/dataset?kind=list', { raw: LIST, type: 'text/csv' });
t('owner can upload all.csv', r.s === 200 && r.j.versions.length === 1);
const { pack } = buildPack(RANKS);
r = await adm('/admin/dataset?kind=ranks', { body: pack });
t('owner can upload 1.csv summary', r.s === 200 && r.j.versions.some((v) => v.kind === 'ranks' && v.records === pack.rows));

console.log('--- visitors and free users');
const meta = (await call('GET', '/ranks/meta')).j;
const allM = meta.mcourses.map((_, i) => i).join(',');
for (const p of PREMIUM) t('signed-out user calling ' + p.split('?')[0] + ' is rejected', (await call('GET', p)).s === 401);
const free = (await login('free', 'freeuser')).c;
for (const p of PREMIUM) { const x = await call('GET', p, { as: free }); t('free user calling ' + p.split('?')[0] + ' directly is rejected, no data', x.s === 403 && !x.j.points && !x.j.counts); }
for (const p of PREMIUM) t('forged premium parameter/header/cookie ignored: ' + p.split('?')[0], (await call('GET', p + '&premium=1', { as: free + '; premium=1', headers: { 'X-Premium': '1', Authorization: 'Bearer premium' } })).s === 403);
t('forged session token rejected', (await call('GET', PREMIUM[0], { as: '__Host-sw=' + 'a'.repeat(64) })).s === 401);
t('free cutoff page still works', (await call('GET', '/ranks/cutoff?q=0&c=0&s=' + allM, { as: free })).s === 200);
t('free ladder still works', (await call('GET', '/ranks/ladder?q=0&c=0')).j.points.length > 0);
r = await call('GET', '/data');
t('visitor list: preview only, locked rows carry filler', r.j.rows.length === 50 && r.j.rows.filter((x) => !x.l).length === 10 && r.j.rows.filter((x) => x.l).every((x) => /hidden/.test(x.c[2])));
t('no endpoint returns a CSV or the whole rank set', (await call('GET', '/1.csv')).s === 404 && (await call('GET', '/all.csv')).s === 404 && (await call('GET', '/ranks/all')).s === 404);
t('public folder contains no data, server code or notes', !readdirSync(new URL('../public', import.meta.url)).some((f) => /\.(csv|md|env|sql|map|bak)$/.test(f) || statSync(new URL('../public/' + f, import.meta.url)).isDirectory()));
t('customer cannot upload a dataset', (await call('POST', '/admin/dataset?kind=list', { as: free, raw: LIST, type: 'text/csv', headers: { 'X-Admin-Key': AK } })).s === 403);
t('customer cannot reach the admin status', (await call('GET', '/admin/status', { as: free })).s === 403);
t('signed-out cannot reach admin', (await call('GET', '/admin/status', { headers: { 'X-Admin-Key': AK } })).s === 403);
t('owner account without passphrase is refused', (await call('GET', '/admin/status', { as: owner })).s === 403);
sql.exec("UPDATE sessions SET created=created-3600000 WHERE sub='owner'");
t('owner session older than 30 minutes must sign in again', (await adm('/admin/status', { method: 'GET' })).s === 401);
sql.exec("UPDATE sessions SET created=created+3600000 WHERE sub='owner'");

console.log('--- price and payments');
t('config: 49900 charged, 99900 shown struck through', await call('GET', '/config').then((x) => x.j.price === 49900 && x.j.mrp === 99900));
const u = (await login('buyer', 'buyer1')).c;
r = await call('POST', '/order', { as: u, body: { amount: 100, price: 1, currency: 'USD' } });
const oid = r.j.order_id;
t('tampered amount ignored: order is 49900 INR', r.j.amount === 49900 && rz.bodies.at(-1).amount === 49900 && rz.bodies.at(-1).currency === 'INR');
t('secret key never sent to browser', !r.text.includes(KS));
t('cross-site order request refused (CSRF)', (await call('POST', '/order', { as: u, body: {}, origin: 'https://evil.test' })).s === 403);
t('forged success without a real payment: locked', (await verify(u, oid, 'pay_FORGED00001')).s >= 400 && !(await isPremium(u)));
pay('pay_REAL0000001', oid);
r = await verify(u, oid, 'pay_REAL0000001', { razorpay_signature: '0'.repeat(64) });
t('invalid signature: locked', r.s === 400 && !sql.prepare("SELECT premium FROM users WHERE sub='buyer'").get().premium);
for (const [name, over] of [['pending', { status: 'created' }], ['failed', { status: 'failed' }], ['wrong amount (Rs 1)', { amount: 100 }], ['wrong currency', { currency: 'USD' }], ['wrong order', { order_id: 'order_SOMEOTHER001' }]]) {
  _resetForTests(); delete rz.payments.pay_REAL0000001; pay('pay_BAD00000001', oid, over);
  const x = await verify(u, oid, 'pay_BAD00000001');
  t(name + ' payment: locked', x.s === 402 && !(await isPremium(u)));
  delete rz.payments.pay_BAD00000001;
}
const other = (await login('other', 'other1')).c;
pay('pay_REAL0000001', oid);
t("another customer cannot claim this order", (await verify(other, oid, 'pay_REAL0000001')).s === 404 && !(await isPremium(other)));
_resetForTests();
r = await verify(u, oid, 'pay_REAL0000001');
t('valid Rs 499 payment unlocks', r.s === 200 && r.j.user.premium === true);
for (const p of PREMIUM) t('after payment ' + p.split('?')[0] + ' works', (await call('GET', p, { as: u })).s === 200);
t('after payment full list is unlocked', (await call('GET', '/data', { as: u })).j.rows.every((x) => !x.l));
const count = () => sql.prepare('SELECT COUNT(*) c FROM payments').get().c;
await verify(u, oid, 'pay_REAL0000001');
t('replayed callback: no second record', count() === 1);
await hook('payment.captured', rz.payments.pay_REAL0000001); await hook('payment.captured', rz.payments.pay_REAL0000001); await hook('order.paid', rz.payments.pay_REAL0000001);
t('duplicate webhooks: no duplicate entitlement', count() === 1 && sql.prepare("SELECT COUNT(*) c FROM audit WHERE event='premium_granted'").get().c === 1);
t('replay by another customer: rejected', (await verify(other, oid, 'pay_REAL0000001')).s === 404 && !(await isPremium(other)));
t('second order refused for a member', (await call('POST', '/order', { as: u, body: {} })).s === 409);
r = await call('GET', '/receipts', { as: u });
t('buyer sees own receipt', r.j.payments.length === 1 && r.j.payments[0].amount === 49900);
t("other customer sees none of it", (await call('GET', '/receipts?sub=buyer&payment_id=pay_REAL0000001', { as: other })).j.payments.length === 0 && (await call('GET', '/receipts')).s === 401);
t('/me returns only own basic fields', Object.keys((await call('GET', '/me?sub=buyer', { as: other })).j.user).sort().join() === 'email,name,premium,username' && (await call('GET', '/me?sub=buyer', { as: other })).j.user.email === 'other@example.com');
t('premium persists on a new sign-in', (await call('GET', PREMIUM[0], { as: (await login('buyer')).c })).s === 200);

console.log('--- webhook, missed callback, old orders, refunds');
const w = (await login('hook', 'hook1')).c;
const o2 = (await call('POST', '/order', { as: w, body: {} })).j.order_id;
pay('pay_HOOK0000001', o2);
t('webhook with wrong signature rejected', (await hook('payment.captured', rz.payments.pay_HOOK0000001, 'wrong')).s === 400 && !sql.prepare("SELECT premium FROM users WHERE sub='hook'").get().premium);
await hook('payment.captured', rz.payments.pay_HOOK0000001);
t('genuine webhook unlocks even if the browser closed', !!sql.prepare("SELECT premium FROM users WHERE sub='hook'").get().premium);
const old = (await login('old', 'olduser')).c;
sql.prepare("INSERT INTO orders VALUES ('order_OLDPRICE0001','old',1000,'INR','created',?)").run(Date.now());
rz.orders.order_OLDPRICE0001 = { id: 'order_OLDPRICE0001', amount: 1000, currency: 'INR' };
pay('pay_OLD00000001', 'order_OLDPRICE0001');
await hook('payment.captured', rz.payments.pay_OLD00000001);
t('an old cheaper order cannot unlock', (await verify(old, 'order_OLDPRICE0001', 'pay_OLD00000001')).s === 402 && !(await isPremium(old)));
t('a new Rs 499 order replaces it', (await call('POST', '/order', { as: old, body: {} })).j.amount === 49900);
await hook('refund.processed', { ...rz.payments.pay_HOOK0000001, amount_refunded: 100 });
t('partial refund keeps Premium', await isPremium(w));
await hook('refund.processed', { ...rz.payments.pay_HOOK0000001, amount_refunded: 49900 });
t('full refund removes Premium', !(await isPremium(w)) && (await call('GET', PREMIUM[0], { as: w })).s === 403);
await hook('payment.captured', rz.payments.pay_HOOK0000001);
t('refunded payment cannot be replayed', !(await isPremium(w)));

console.log('--- sessions and limits');
const s = await login('buyer');
t('cookie is HttpOnly, Secure, SameSite=Strict, expiring', /HttpOnly/.test(s.r.h.get('Set-Cookie')) && /Secure/.test(s.r.h.get('Set-Cookie')) && /SameSite=Strict/.test(s.r.h.get('Set-Cookie')) && /Max-Age=1209600/.test(s.r.h.get('Set-Cookie')));
await call('POST', '/logout', { as: s.c, body: {} });
t('after logout the old cookie is useless', (await call('GET', PREMIUM[0], { as: s.c })).s === 401);
sql.exec('UPDATE sessions SET exp=0');
t('expired session rejected', (await call('GET', PREMIUM[0], { as: u })).s === 401);
t('token signed by the wrong key rejected', (await call('POST', '/auth/google', { body: { credential: await idToken({}, kp2.privateKey) } })).s === 401);
t('token for another app rejected', (await call('POST', '/auth/google', { body: { credential: await idToken({ aud: 'someone-else' }) } })).s === 401);
t('oversized request refused', (await call('POST', '/auth/google', { raw: '{"a":"' + 'x'.repeat(9000) + '"}' })).s === 413);
let last; for (let i = 0; i < 95; i++) last = await call('GET', '/ranks/ladder?q=0&c=0', { ip: '9.9.9.9' });
t('excessive analysis requests are rate limited', last.s === 429);
_resetForTests(); for (let i = 0; i < 32; i++) last = await call('POST', '/auth/google', { body: { credential: 'x' }, ip: '8.8.8.8' });
t('excessive sign-in attempts are rate limited', last.s === 429);
_resetForTests();
r = await call('GET', '/data', { e: { ...env, DB: { prepare() { throw new Error('secret internal detail'); }, batch() { throw new Error('secret internal detail'); } } } });
t('errors do not leak internals', r.s === 500 && !r.text.includes('internal'));

console.log('--- dataset updates');
const owner2 = (await login('owner', null, 'owner@example.com')).c;
const adm2 = (path, o = {}) => call(o.method || 'POST', path, { as: owner2, ...o, headers: { 'X-Admin-Key': AK } });
const live = async () => (await adm2('/admin/status', { method: 'GET' })).j.live;
const before = await live();
t('malformed list (missing columns) refused', (await adm2('/admin/dataset?kind=list', { raw: 'a,b\n1,2', type: 'text/csv' })).s === 400);
t('malformed rank data refused', (await adm2('/admin/dataset?kind=ranks', { body: { ...pack, cells: [[999, 0, 0, 1, []]] } })).s === 400);
t('non-JSON rank upload refused', (await adm2('/admin/dataset?kind=ranks', { raw: RANKS.slice(0, 500) })).s === 400);
t('oversized list refused', (await adm2('/admin/dataset?kind=list', { raw: 'x'.repeat(900001), type: 'text/csv' })).s === 413);
t('path-like dataset name refused', (await adm2('/admin/dataset?kind=../../etc', { raw: LIST, type: 'text/csv' })).s === 400);
const small = LIST.split('\n').slice(0, 5).join('\n');
t('suspiciously small file needs confirmation', (await adm2('/admin/dataset?kind=list', { raw: small, type: 'text/csv' })).s === 409);
failBatch = true;
t('outage during save changes nothing', (await adm2('/admin/dataset?kind=list', { raw: LIST, type: 'text/csv' })).s === 500);
failBatch = false;
t('after all failed updates previous data is still live', JSON.stringify(await live()) === JSON.stringify(before) && (await call('GET', '/data/meta')).s === 200);
const firstTotal = (await call('GET', '/data')).j.total;
await adm2('/admin/dataset?kind=list&confirm=yes', { raw: small, type: 'text/csv' });
t('confirmed replacement goes live', (await call('GET', '/data')).j.total < firstTotal);
await adm2('/admin/rollback', { body: { id: before.list } });
t('rollback restores the previous list', (await call('GET', '/data')).j.total === firstTotal);
for (let i = 0; i < 7; i++) await adm2('/admin/dataset?kind=list', { raw: LIST, type: 'text/csv' });
t('only 5 versions are kept', sql.prepare("SELECT COUNT(*) c FROM datasets WHERE kind='list'").get().c === 5);
await adm2('/admin/erase', { body: { email: 'other@example.com' } });
t('account erasure removes user and sessions', !sql.prepare("SELECT 1 FROM users WHERE sub='other'").get() && !sql.prepare("SELECT 1 FROM sessions WHERE sub='other'").get());

console.log(`\n${pass} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
