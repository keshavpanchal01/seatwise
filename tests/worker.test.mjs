// Backend tests with a fake KV, fake Google and fake Razorpay. Run: node tests/worker.test.mjs
import crypto from 'node:crypto';
import worker from '../worker/worker.js';

const SECRET = 'test_rzp_secret';
const env = {
  GOOGLE_CLIENT_ID: 'client-123', RAZORPAY_KEY_ID: 'rzp_test_key', RAZORPAY_KEY_SECRET: SECRET,
  SESSION_SECRET: 'session-secret-xyz', ALLOWED_ORIGIN: 'https://me.github.io', RAZORPAY_WEBHOOK_SECRET: 'whsec',
  SEATWISE: (() => { const m = new Map(); return { get: async (k) => m.has(k) ? m.get(k) : null, put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } }; })(),
};

// ---- fakes ----
const googleTokens = { good_alice: { iss: 'https://accounts.google.com', aud: 'client-123', sub: 'g-alice', email: 'Alice@Gmail.com', email_verified: 'true', exp: String(Math.floor(Date.now() / 1000) + 3000) },
  good_bob: { iss: 'accounts.google.com', aud: 'client-123', sub: 'g-bob', email: 'bob@gmail.com', email_verified: 'true', exp: String(Math.floor(Date.now() / 1000) + 3000) },
  wrongaud: { iss: 'accounts.google.com', aud: 'other', sub: 'g-x', email: 'x@gmail.com', email_verified: 'true', exp: String(Math.floor(Date.now() / 1000) + 3000) },
  unverified: { iss: 'accounts.google.com', aud: 'client-123', sub: 'g-y', email: 'y@gmail.com', email_verified: 'false', exp: String(Math.floor(Date.now() / 1000) + 3000) } };
const orders = {}; const payments = {}; let orderSeq = 0;
globalThis.fetch = async (url, opts = {}) => {
  url = String(url);
  const R = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
  if (url.startsWith('https://oauth2.googleapis.com/tokeninfo')) {
    const t = decodeURIComponent(url.split('id_token=')[1]);
    return googleTokens[t] ? R(googleTokens[t]) : R({ error: 'invalid' }, 400);
  }
  if (url.endsWith('/orders') && opts.method === 'POST') {
    const b = JSON.parse(opts.body); const id = 'order_' + (++orderSeq) + 'ABCDEF';
    orders[id] = { id, amount: b.amount, currency: b.currency, notes: b.notes }; return R(orders[id]);
  }
  let m = /payments\/([^/]+)\/capture$/.exec(url);
  if (m) { payments[m[1]].status = 'captured'; return R(payments[m[1]]); }
  m = /payments\/([^/]+)$/.exec(url);
  if (m) return payments[m[1]] ? R(payments[m[1]]) : R({ error: { description: 'nope' } }, 404);
  return R({}, 404);
};

const call = async (method, path, body, token, extraHeaders = {}) => {
  const headers = { Origin: 'https://me.github.io', ...extraHeaders }; if (token) headers.Authorization = 'Bearer ' + token;
  const req = new Request('https://api.test' + path, { method, headers, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)) });
  const res = await worker.fetch(req, env); return { status: res.status, body: await res.json(), headers: res.headers };
};
const sign = (o, p, s = SECRET) => crypto.createHmac('sha256', s).update(o + '|' + p).digest('hex');

let pass = 0, fail = 0;
const t = (name, cond) => { if (cond) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name); } };

// ---- auth ----
let r = await call('POST', '/auth/google', { credential: 'wrongaud-token-not-known-xxxxxxxx' });
t('rejects unknown Google token', r.status === 401);
r = await call('POST', '/auth/google', { credential: 'wrongaud'.padEnd(30, 'x') }); t('rejects unknown/short token', r.status === 401 || r.status === 400);
googleTokens['wrongaud'.padEnd(30, 'x')] = googleTokens.wrongaud;
r = await call('POST', '/auth/google', { credential: 'wrongaud'.padEnd(30, 'x') }); t('rejects token for another client ID', r.status === 401);
googleTokens['unverified'.padEnd(30, 'x')] = googleTokens.unverified;
r = await call('POST', '/auth/google', { credential: 'unverified'.padEnd(30, 'x') }); t('rejects unverified email', r.status === 401);
googleTokens['good_alice'.padEnd(30, 'x')] = googleTokens.good_alice; googleTokens['good_bob'.padEnd(30, 'x')] = googleTokens.good_bob;
r = await call('POST', '/auth/google', { credential: 'good_alice'.padEnd(30, 'x') });
t('Google sign-in works', r.status === 200 && r.body.token && r.body.user.email === 'alice@gmail.com' && r.body.user.premium === false);
const alice = r.body.token;
r = await call('GET', '/me', undefined, alice); t('/me returns profile', r.status === 200 && r.body.user.username === '');
r = await call('GET', '/me'); t('/me without token is 401', r.status === 401);
r = await call('GET', '/me', undefined, alice.slice(0, -3) + 'abc'); t('tampered session token rejected', r.status === 401);
r = await call('GET', '/me', undefined, 'x.y'); t('garbage token rejected', r.status === 401);
t('CORS header uses configured origin', r.headers.get('access-control-allow-origin') === 'https://me.github.io');

// ---- username ----
r = await call('POST', '/order', {}, alice); t('cannot buy before choosing username', r.status === 400);
r = await call('POST', '/username', { username: 'a b' }, alice); t('invalid username rejected', r.status === 400);
r = await call('POST', '/username', { username: 'Alice_PG' }, alice); t('username saved', r.status === 200 && r.body.user.username === 'Alice_PG');
r = await call('POST', '/auth/google', { credential: 'good_bob'.padEnd(30, 'x') }); const bob = r.body.token;
r = await call('POST', '/username', { username: 'alice_pg' }, bob); t('duplicate username (case-insensitive) rejected', r.status === 409);
r = await call('POST', '/username', { username: 'Bob_PG' }, bob); t('second user username saved', r.status === 200);

// ---- payment ----
r = await call('POST', '/order', {}, alice);
t('order created for exactly 10 rupees (1000 paise)', r.status === 200 && r.body.amount === 1000 && r.body.currency === 'INR' && r.body.key_id === 'rzp_test_key');
const o1 = r.body.order_id;
r = await call('POST', '/order', { amount: 1 }, alice); t('client-supplied amount is ignored', orders['order_2ABCDEF'].amount === 1000);

// fake payment before real payment: forged signature
r = await call('POST', '/verify', { razorpay_order_id: o1, razorpay_payment_id: 'pay_fake1', razorpay_signature: 'deadbeef'.repeat(8) }, alice);
t('forged signature rejected', r.status === 400);
r = await call('GET', '/me', undefined, alice); t('still not premium after forged verify', r.body.user.premium === false);

// valid signature but payment does not exist at Razorpay
r = await call('POST', '/verify', { razorpay_order_id: o1, razorpay_payment_id: 'pay_ghost', razorpay_signature: sign(o1, 'pay_ghost') }, alice);
t('valid-looking signature without real payment rejected', r.status >= 400);

// failed payment
payments['pay_failed'] = { id: 'pay_failed', order_id: o1, amount: 1000, currency: 'INR', status: 'failed' };
r = await call('POST', '/verify', { razorpay_order_id: o1, razorpay_payment_id: 'pay_failed', razorpay_signature: sign(o1, 'pay_failed') }, alice);
t('failed payment does not grant premium', r.status === 402);

// wrong amount
payments['pay_low'] = { id: 'pay_low', order_id: o1, amount: 100, currency: 'INR', status: 'captured' };
r = await call('POST', '/verify', { razorpay_order_id: o1, razorpay_payment_id: 'pay_low', razorpay_signature: sign(o1, 'pay_low') }, alice);
t('wrong amount rejected', r.status === 400);

// another user cannot claim alice's order
payments['pay_ok'] = { id: 'pay_ok', order_id: o1, amount: 1000, currency: 'INR', status: 'authorized' };
r = await call('POST', '/verify', { razorpay_order_id: o1, razorpay_payment_id: 'pay_ok', razorpay_signature: sign(o1, 'pay_ok') }, bob);
t("another account cannot claim someone else's order", r.status === 403);
r = await call('GET', '/me', undefined, bob); t('bob not premium', r.body.user.premium === false);

// signature made with wrong secret
r = await call('POST', '/verify', { razorpay_order_id: o1, razorpay_payment_id: 'pay_ok', razorpay_signature: sign(o1, 'pay_ok', 'wrong') }, alice);
t('signature with wrong secret rejected', r.status === 400);

// genuine payment (authorized -> captured by backend)
r = await call('POST', '/verify', { razorpay_order_id: o1, razorpay_payment_id: 'pay_ok', razorpay_signature: sign(o1, 'pay_ok') }, alice);
t('genuine payment verified and premium granted', r.status === 200 && r.body.user.premium === true);
t('authorized payment was captured by the backend', payments.pay_ok.status === 'captured');
r = await call('POST', '/verify', { razorpay_order_id: o1, razorpay_payment_id: 'pay_ok', razorpay_signature: sign(o1, 'pay_ok') }, alice);
t('repeat verify is harmless (idempotent)', r.status === 200 && r.body.user.premium === true);
r = await call('POST', '/order', {}, alice); t('premium user cannot buy again', r.status === 409);

// persistence: new sign-in session for same Google account
r = await call('POST', '/auth/google', { credential: 'good_alice'.padEnd(30, 'x') });
t('premium restored after signing in again (same Google account)', r.status === 200 && r.body.user.premium === true && r.body.user.username === 'Alice_PG');
r = await call('GET', '/me', undefined, bob); t('other account unaffected', r.body.user.premium === false);

// reuse payment on another account
r = await call('POST', '/order', {}, bob); const o2 = r.body.order_id;
payments['pay_ok'].order_id = o2;
r = await call('POST', '/verify', { razorpay_order_id: o2, razorpay_payment_id: 'pay_ok', razorpay_signature: sign(o2, 'pay_ok') }, bob);
t('a payment cannot unlock a second account', r.status === 409);

// ---- webhook ----
payments['pay_wh'] = { id: 'pay_wh', order_id: o2, amount: 1000, currency: 'INR', status: 'captured' };
const evt = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_wh', order_id: o2 } } } });
r = await call('POST', '/webhook', evt, undefined, { 'X-Razorpay-Signature': 'bad' }); t('webhook with bad signature rejected', r.status === 400);
r = await call('POST', '/webhook', evt, undefined, { 'X-Razorpay-Signature': crypto.createHmac('sha256', 'whsec').update(evt).digest('hex') });
t('signed webhook accepted', r.status === 200);
r = await call('GET', '/me', undefined, bob); t('webhook grants premium to the order owner', r.body.user.premium === true);

// ---- misc ----
const pre = await worker.fetch(new Request('https://api.test/order', { method: 'OPTIONS' }), env); t('CORS preflight OK', pre.status === 204);
r = await call('GET', '/nope'); t('unknown route 404', r.status === 404);
const src = (await import('node:fs')).readFileSync(new URL('../worker/worker.js', import.meta.url), 'utf8');
t('no live secrets hardcoded in worker.js', !/GOCSPX|sb_secret_|RAZORPAY_KEY_SECRET\s*[:=]\s*["']/.test(src));

console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
