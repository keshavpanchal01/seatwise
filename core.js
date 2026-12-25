// Seatwise server logic (runs as Cloudflare Pages Functions). Contains NO secrets.
// All secrets come from Cloudflare "Variables and Secrets" (env.*).

const PRICE = 1000;            // paise  => exactly Rs 10, fixed on the server
const CURRENCY = 'INR';
const SESSION_DAYS = 14;
const te = new TextEncoder();
// Public value (also in config.js). Can be overridden with the GOOGLE_CLIENT_ID setting.
const DEFAULT_GOOGLE_CLIENT_ID = '437007721003-i8csj3qirbjbgp7d0kjfiso3mevi70q2.apps.googleusercontent.com';

/* ---------------- helpers ---------------- */
export function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}
const fail = (status, error) => json({ error }, status);

function b64uEnc(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64uDec(str) {
  const p = str.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(p + '='.repeat((4 - (p.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function hmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', te.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, te.encode(data)));
}
const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
function safeEq(a, b) {           // constant-time string compare
  a = String(a); b = String(b);
  let d = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}

/* Best-effort per-instance rate limiter (no database writes). Cloudflare's own
   rate-limiting rule (see DEPLOYMENT.md) is the strong, account-wide layer. */
const hits = new Map();
function limited(key, max, windowMs) {
  const now = Date.now();
  let h = hits.get(key);
  if (!h || now > h.reset) { h = { n: 0, reset: now + windowMs }; hits.set(key, h); }
  h.n++;
  if (hits.size > 5000) for (const [k, v] of hits) if (now > v.reset) hits.delete(k);
  return h.n > max;
}
export function _resetForTests() { hits.clear(); jwks = { at: 0, keys: null }; }

/* ---------------- sessions (signed, server-checked) ---------------- */
async function makeSession(env, sub) {
  const now = Math.floor(Date.now() / 1000);
  const p = b64uEnc(te.encode(JSON.stringify({ sub, iat: now, exp: now + SESSION_DAYS * 86400, v: 1 })));
  return p + '.' + b64uEnc(await hmac(env.SESSION_SECRET, 's1.' + p));
}
async function readSession(env, request) {
  const m = /^Bearer ([A-Za-z0-9_-]{10,2000})\.([A-Za-z0-9_-]{20,100})$/.exec(request.headers.get('Authorization') || '');
  if (!m) return null;
  if (!safeEq(b64uEnc(await hmac(env.SESSION_SECRET, 's1.' + m[1])), m[2])) return null;
  let p;
  try { p = JSON.parse(new TextDecoder().decode(b64uDec(m[1]))); } catch (e) { return null; }
  if (!p || p.v !== 1 || typeof p.sub !== 'string' || !(p.exp > Math.floor(Date.now() / 1000))) return null;
  return p.sub;
}

/* ---------------- Google ID-token verification (server side) ---------------- */
let jwks = { at: 0, keys: null };
async function googleKeys(force) {
  if (!force && jwks.keys && Date.now() - jwks.at < 3600e3) return jwks.keys;
  const r = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  if (!r.ok) throw new Error('google_keys_unavailable');
  const j = await r.json();
  jwks = { at: Date.now(), keys: Array.isArray(j.keys) ? j.keys : [] };
  return jwks.keys;
}
async function verifyGoogle(env, credential) {
  const parts = String(credential || '').split('.');
  if (parts.length !== 3) return null;
  let header, claims;
  try {
    header = JSON.parse(new TextDecoder().decode(b64uDec(parts[0])));
    claims = JSON.parse(new TextDecoder().decode(b64uDec(parts[1])));
  } catch (e) { return null; }
  if (!header || header.alg !== 'RS256' || typeof header.kid !== 'string') return null;
  let keys = await googleKeys(false);
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) { keys = await googleKeys(true); jwk = keys.find((k) => k.kid === header.kid); }
  if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64uDec(parts[2]), te.encode(parts[0] + '.' + parts[1]));
  if (!ok) return null;
  const now = Math.floor(Date.now() / 1000);
  if (claims.iss !== 'accounts.google.com' && claims.iss !== 'https://accounts.google.com') return null;
  if (claims.aud !== env.GOOGLE_CLIENT_ID) return null;
  if (!(claims.exp > now - 30) || (claims.iat && claims.iat > now + 300)) return null;
  if (claims.email_verified !== true && claims.email_verified !== 'true') return null;
  if (typeof claims.sub !== 'string' || !claims.sub || typeof claims.email !== 'string') return null;
  return claims;
}

/* ---------------- Razorpay ---------------- */
async function rzp(env, method, path, body) {
  const r = await fetch('https://api.razorpay.com/v1' + path, {
    method,
    headers: { Authorization: 'Basic ' + btoa(env.RAZORPAY_KEY_ID + ':' + env.RAZORPAY_KEY_SECRET), 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error('razorpay_' + r.status); e.status = r.status; throw e; }
  return j;
}
const RE_ORDER = /^order_[A-Za-z0-9]{8,40}$/;
const RE_PAY = /^pay_[A-Za-z0-9]{8,40}$/;
const paymentOk = (p, orderId) => !!p && RE_PAY.test(p.id || '') && p.order_id === orderId &&
  p.amount === PRICE && p.currency === CURRENCY && p.status === 'captured';

/* ---------------- database ---------------- */
async function audit(env, event, sub, ref, detail) {
  try {
    await env.DB.prepare('INSERT INTO audit (ts,event,sub,ref,detail) VALUES (?,?,?,?,?)')
      .bind(Date.now(), event, sub || null, ref || null, detail ? String(detail).slice(0, 200) : null).run();
  } catch (e) { /* logging must never break a payment */ }
}
const publicUser = (u) => ({ email: u.email, name: u.name || '', username: u.username || '', premium: !!u.premium });
const getUser = (env, sub) => env.DB.prepare('SELECT * FROM users WHERE sub=?').bind(sub).first();

// Idempotent: the same payment can never be applied twice, and it is bound to the user stored with the ORDER on our server.
async function grant(env, { sub, orderId, paymentId, source }) {
  const prior = await env.DB.prepare('SELECT COUNT(*) AS c FROM payments WHERE sub=?').bind(sub).first();
  const ins = await env.DB.prepare('INSERT OR IGNORE INTO payments (payment_id,order_id,sub,amount,currency,source,verified_at) VALUES (?,?,?,?,?,?,?)')
    .bind(paymentId, orderId, sub, PRICE, CURRENCY, source, Date.now()).run();
  await env.DB.batch([
    env.DB.prepare("UPDATE orders SET status='paid' WHERE order_id=?").bind(orderId),
    env.DB.prepare('UPDATE users SET premium=1, premium_at=COALESCE(premium_at,?) WHERE sub=?').bind(Date.now(), sub)
  ]);
  const fresh = !!(ins.meta && ins.meta.changes > 0);
  if (fresh) await audit(env, prior && prior.c > 0 ? 'extra_payment_needs_refund' : 'premium_granted', sub, paymentId, source);
  return fresh;
}

async function reconcile(env, sub) {          // asks Razorpay directly whether a pending order was paid
  const o = await env.DB.prepare("SELECT order_id FROM orders WHERE sub=? AND status='created' ORDER BY created_at DESC LIMIT 1").bind(sub).first();
  if (!o || limited('rec:' + sub, 1, 15000)) return false;
  const list = await rzp(env, 'GET', '/orders/' + o.order_id + '/payments');
  const p = (list.items || []).find((x) => paymentOk(x, o.order_id));
  if (!p) return false;
  await grant(env, { sub, orderId: o.order_id, paymentId: p.id, source: 'reconcile' });
  return true;
}

/* ---------------- request plumbing ---------------- */
// Only these are truly required. GOOGLE_CLIENT_ID has a built-in default, SESSION_SECRET is generated
// automatically, and the webhook is an optional safety net (payments are also confirmed without it).
function missingSettings(env) {
  return ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'DB'].filter((k) => !env[k]);
}

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS users (sub TEXT PRIMARY KEY, email TEXT NOT NULL, name TEXT, username TEXT, username_lc TEXT UNIQUE, premium INTEGER NOT NULL DEFAULT 0, premium_at INTEGER, created_at INTEGER NOT NULL)',
  "CREATE TABLE IF NOT EXISTS orders (order_id TEXT PRIMARY KEY, sub TEXT NOT NULL, amount INTEGER NOT NULL, currency TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'created', created_at INTEGER NOT NULL)",
  'CREATE INDEX IF NOT EXISTS idx_orders_sub ON orders (sub)',
  'CREATE TABLE IF NOT EXISTS payments (payment_id TEXT PRIMARY KEY, order_id TEXT NOT NULL, sub TEXT NOT NULL, amount INTEGER NOT NULL, currency TEXT NOT NULL, source TEXT NOT NULL, verified_at INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS idx_payments_sub ON payments (sub)',
  'CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, event TEXT NOT NULL, sub TEXT, ref TEXT, detail TEXT)',
  'CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT NOT NULL)'
];
const schemaReady = new WeakSet(), secretCache = new WeakMap();
async function ensureSchema(env) {          // creates the tables on first use, so no manual database setup is needed
  if (schemaReady.has(env.DB)) return;
  await env.DB.batch(SCHEMA.map((q) => env.DB.prepare(q)));
  schemaReady.add(env.DB);
}
async function sessionSecret(env) {          // own random secret, kept in the private database, unless one is supplied
  if (env.SESSION_SECRET && String(env.SESSION_SECRET).length >= 32) return env.SESSION_SECRET;
  if (secretCache.has(env.DB)) return secretCache.get(env.DB);
  let row = await env.DB.prepare("SELECT v FROM settings WHERE k='session_secret'").first();
  if (!row) {
    await env.DB.prepare("INSERT OR IGNORE INTO settings (k,v) VALUES ('session_secret',?)").bind(hex(crypto.getRandomValues(new Uint8Array(32)))).run();
    row = await env.DB.prepare("SELECT v FROM settings WHERE k='session_secret'").first();
  }
  secretCache.set(env.DB, row.v);
  return row.v;
}
async function readJson(request) {
  const text = await request.text();
  if (text.length > 8192) return { error: fail(413, 'Request too large.') };
  try { const v = text ? JSON.parse(text) : {}; return { value: v && typeof v === 'object' ? v : {} }; }
  catch (e) { return { error: fail(400, 'Invalid request.') }; }
}
const ipOf = (request) => request.headers.get('CF-Connecting-IP') || 'unknown';

async function authed(env, request) {
  const sub = await readSession(env, request);
  if (!sub) return null;
  const user = await getUser(env, sub);
  return user ? { sub, user } : null;
}

/* ---------------- endpoints ---------------- */
async function epGoogle(request, env, body) {
  if (limited('g:' + ipOf(request), 30, 600e3)) return fail(429, 'Too many attempts. Please wait a few minutes.');
  const claims = await verifyGoogle(env, body.credential);
  if (!claims) return fail(401, 'Google sign-in could not be verified.');
  await env.DB.prepare('INSERT INTO users (sub,email,name,created_at) VALUES (?,?,?,?) ON CONFLICT(sub) DO UPDATE SET email=excluded.email, name=excluded.name')
    .bind(claims.sub, claims.email, typeof claims.name === 'string' ? claims.name.slice(0, 100) : '', Date.now()).run();
  const user = await getUser(env, claims.sub);
  return json({ token: await makeSession(env, claims.sub), user: publicUser(user) });
}

async function epMe(request, env) {
  if (limited('me:' + ipOf(request), 120, 60e3)) return fail(429, 'Too many requests.');
  const a = await authed(env, request);
  if (!a) return fail(401, 'Please sign in again.');
  let user = a.user;
  if (!user.premium) {
    try { if (await reconcile(env, a.sub)) user = await getUser(env, a.sub); } catch (e) { /* ignore, retried next time */ }
  }
  return json({ user: publicUser(user) });
}

async function epUsername(request, env, body) {
  const a = await authed(env, request);
  if (!a) return fail(401, 'Please sign in again.');
  if (limited('u:' + a.sub, 10, 600e3)) return fail(429, 'Too many attempts. Please wait a few minutes.');
  const v = typeof body.username === 'string' ? body.username.trim() : '';
  if (!/^[A-Za-z0-9_]{3,20}$/.test(v)) return fail(400, 'Username must be 3 to 20 characters: letters, numbers or underscore.');
  if (a.user.username) return fail(409, 'You already have a username.');
  try {
    const r = await env.DB.prepare('UPDATE users SET username=?, username_lc=? WHERE sub=? AND username IS NULL').bind(v, v.toLowerCase(), a.sub).run();
    if (!r.meta || r.meta.changes < 1) return fail(409, 'You already have a username.');
  } catch (e) {
    if (/UNIQUE/i.test(String(e.message))) return fail(409, 'That username is taken. Please choose another.');
    throw e;
  }
  return json({ user: publicUser(await getUser(env, a.sub)) });
}

async function epOrder(request, env) {
  const a = await authed(env, request);
  if (!a) return fail(401, 'Please sign in again.');
  if (limited('o:' + a.sub, 10, 600e3)) return fail(429, 'Too many attempts. Please wait a few minutes.');
  if (!a.user.username) return fail(400, 'Please choose a username first.');
  if (a.user.premium) return fail(409, 'You are already a Premium member. Please reload the page.');
  try { if (await reconcile(env, a.sub)) return fail(409, 'Your payment was already received. Premium is now active - please reload the page.'); } catch (e) { /* fall through */ }
  // Reuse the open order so retries never create duplicate charges.
  let order = await env.DB.prepare("SELECT order_id FROM orders WHERE sub=? AND status='created' ORDER BY created_at DESC LIMIT 1").bind(a.sub).first();
  if (order) {                 // an order made with other keys (Test mode, then Live) can never be paid: replace it
    try { await rzp(env, 'GET', '/orders/' + order.order_id); }
    catch (e) {
      if (e.status !== 400 && e.status !== 404) throw e;
      await env.DB.prepare("UPDATE orders SET status='stale' WHERE order_id=?").bind(order.order_id).run();
      order = null;
    }
  }
  if (!order) {
    const rnd = crypto.getRandomValues(new Uint8Array(6));
    const created = await rzp(env, 'POST', '/orders', {
      amount: PRICE, currency: CURRENCY,                       // never taken from the browser
      receipt: ('sw_' + Date.now().toString(36) + hex(rnd)).slice(0, 40),
      notes: { uid: a.sub }
    });
    if (!created || !RE_ORDER.test(created.id || '') || created.amount !== PRICE || created.currency !== CURRENCY) throw new Error('bad_order_response');
    await env.DB.prepare('INSERT INTO orders (order_id,sub,amount,currency,status,created_at) VALUES (?,?,?,?,?,?)')
      .bind(created.id, a.sub, PRICE, CURRENCY, 'created', Date.now()).run();
    await audit(env, 'order_created', a.sub, created.id);
    order = { order_id: created.id };
  }
  return json({ key_id: env.RAZORPAY_KEY_ID, order_id: order.order_id, amount: PRICE, currency: CURRENCY });
}

async function epVerify(request, env, body) {
  const a = await authed(env, request);
  if (!a) return fail(401, 'Please sign in again.');
  if (limited('v:' + a.sub, 20, 600e3)) return fail(429, 'Too many attempts. Please wait a few minutes.');
  const oid = body.razorpay_order_id, pid = body.razorpay_payment_id, sig = body.razorpay_signature;
  if (!RE_ORDER.test(oid || '') || !RE_PAY.test(pid || '') || !/^[a-f0-9]{64}$/.test(sig || '')) return fail(400, 'Invalid payment details.');
  // The order must belong to the signed-in user (stops one user claiming another's order).
  const order = await env.DB.prepare('SELECT order_id FROM orders WHERE order_id=? AND sub=?').bind(oid, a.sub).first();
  if (!order) { await audit(env, 'verify_wrong_order', a.sub, oid); return fail(404, 'Order not found for this account.'); }
  const expected = hex(await hmac(env.RAZORPAY_KEY_SECRET, oid + '|' + pid));
  if (!safeEq(expected, sig)) { await audit(env, 'verify_bad_signature', a.sub, pid); return fail(400, 'Payment signature is invalid.'); }
  // Confirm directly with Razorpay: amount, currency, order and status.
  let p = await rzp(env, 'GET', '/payments/' + pid);
  if (p && p.status === 'authorized' && p.order_id === oid && p.amount === PRICE && p.currency === CURRENCY) {
    p = await rzp(env, 'POST', '/payments/' + pid + '/capture', { amount: PRICE, currency: CURRENCY });
  }
  if (!paymentOk(p, oid)) { await audit(env, 'verify_not_captured', a.sub, pid, p && p.status); return fail(402, 'The payment was not completed.'); }
  await grant(env, { sub: a.sub, orderId: oid, paymentId: pid, source: 'verify' });
  return json({ user: publicUser(await getUser(env, a.sub)) });
}

async function epWebhook(request, env) {
  if (!env.RAZORPAY_WEBHOOK_SECRET) return fail(503, 'Webhook is not configured.');
  const raw = await request.text();
  if (raw.length > 100000) return fail(413, 'Too large.');
  const given = request.headers.get('X-Razorpay-Signature') || '';
  const expected = hex(await hmac(env.RAZORPAY_WEBHOOK_SECRET, raw));
  if (!safeEq(expected, given)) { await audit(env, 'webhook_bad_signature', null, null); return fail(400, 'Invalid signature.'); }
  let evt;
  try { evt = JSON.parse(raw); } catch (e) { return fail(400, 'Invalid body.'); }
  if (evt.event !== 'payment.captured' && evt.event !== 'order.paid') return json({ ok: true, ignored: true });
  const p = evt.payload && evt.payload.payment && evt.payload.payment.entity;
  if (!p || !RE_ORDER.test(p.order_id || '')) return json({ ok: true, ignored: true });
  const order = await env.DB.prepare('SELECT order_id, sub FROM orders WHERE order_id=?').bind(p.order_id).first();
  if (!order) return json({ ok: true, ignored: true });                    // not one of our orders
  if (!paymentOk(p, order.order_id)) { await audit(env, 'webhook_payment_rejected', order.sub, p.id, p.status); return json({ ok: true, ignored: true }); }
  await grant(env, { sub: order.sub, orderId: order.order_id, paymentId: p.id, source: 'webhook' });
  return json({ ok: true });
}

/* ---------------- router ---------------- */
export async function handle(request, rawEnv) {
  let env = rawEnv;
  const url = new URL(request.url);
  const route = url.pathname.replace(/^\/api/, '').replace(/\/+$/, '') || '/';
  const method = request.method;
  try {
    if (route === '/' && method === 'GET') {
      const missing = missingSettings(env);
      return json({ ok: true, service: 'seatwise-api', configured: missing.length === 0, missing, webhook: !!env.RAZORPAY_WEBHOOK_SECRET });
    }
    if (missingSettings(env).length) return fail(503, 'The Premium server is not fully configured yet.');
    await ensureSchema(env);
    env = { ...env, GOOGLE_CLIENT_ID: env.GOOGLE_CLIENT_ID || DEFAULT_GOOGLE_CLIENT_ID, SESSION_SECRET: await sessionSecret(env) };

    if (route === '/webhook' && method === 'POST') return await epWebhook(request, env);
    if (route === '/me' && method === 'GET') return await epMe(request, env);

    const posts = { '/auth/google': epGoogle, '/username': epUsername, '/order': epOrder, '/verify': epVerify };
    if (posts[route]) {
      if (method !== 'POST') return fail(405, 'Method not allowed.');
      const origin = request.headers.get('Origin');
      if (origin && origin !== url.origin) return fail(403, 'Request not allowed.');   // CSRF defence in depth
      const b = await readJson(request);
      if (b.error) return b.error;
      return await posts[route](request, env, b.value);
    }
    return fail(404, 'Not found.');
  } catch (e) {
    console.error('seatwise error:', e && e.message);        // message only: never secrets or request bodies
    return fail(500, 'Something went wrong. Please try again.');
  }
}
