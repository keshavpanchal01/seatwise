// Seatwise server (Cloudflare Pages Functions). Contains NO secrets: they come from env (Cloudflare "Variables and Secrets").
import { importCSV, prepare, meta, query } from './data.js';
import * as ranks from './ranks.js';

// Fixed on the server. Nothing sent by a browser, and nothing in the database, can change the amount charged.
const PRICE = 49900;                                     // paise: Rs 499
const MRP = 99900;                                       // paise: Rs 999 (display only, never charged)
const CURRENCY = 'INR';
const SESSION_SECONDS = 14 * 86400;
const ADMIN_FRESH_MS = 30 * 60e3;                        // owner must have signed in within 30 minutes
const MAX_CSV = 900000;                                  // college list upload limit
const MAX_PACK = 1800000;                                // rank summary upload limit (database row limit is 2 MB)
const KEEP = 5;                                          // earlier versions kept for rollback
const te = new TextEncoder();
const DEFAULT_GOOGLE_CLIENT_ID = '437007721003-i8csj3qirbjbgp7d0kjfiso3mevi70q2.apps.googleusercontent.com';
const COOKIE = '__Host-sw';

/* ---------------- helpers ---------------- */
export function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
      'Referrer-Policy': 'no-referrer',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Strict-Transport-Security': 'max-age=31536000',
      ...extra
    }
  });
}
const fail = (status, error) => json({ error }, status);
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const random = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha256 = async (s) => hex(await crypto.subtle.digest('SHA-256', te.encode(s)));
async function hmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', te.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, te.encode(data)));
}
function safeEq(a, b) {
  a = String(a); b = String(b);
  let d = a.length ^ b.length;
  for (let i = 0, n = Math.max(a.length, b.length); i < n; i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}
function b64uDec(str) {
  const p = str.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(p + '='.repeat((4 - (p.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
const ipOf = (r) => r.headers.get('CF-Connecting-IP') || 'unknown';

/* Reading is limited in memory (cheap). Sensitive actions are limited in the database (shared by all servers). */
const hits = new Map();
function memLimited(key, max, windowMs) {
  const now = Date.now();
  let h = hits.get(key);
  if (!h || now > h.reset) { h = { n: 0, reset: now + windowMs }; hits.set(key, h); }
  h.n++;
  if (hits.size > 5000) for (const [k, v] of hits) if (now > v.reset) hits.delete(k);
  return h.n > max;
}
async function limited(env, key, max, windowMs) {
  const now = Date.now();
  const row = await env.DB.prepare('INSERT INTO rate (k,n,reset) VALUES (?1,1,?2) ON CONFLICT(k) DO UPDATE SET n=CASE WHEN reset<?3 THEN 1 ELSE n+1 END, reset=CASE WHEN reset<?3 THEN ?2 ELSE reset END RETURNING n')
    .bind(key, now + windowMs, now).first();
  if (Math.random() < 0.01) await env.DB.prepare('DELETE FROM rate WHERE reset<?').bind(now).run();
  return row.n > max;
}

/* ---------------- database ---------------- */
const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS users (sub TEXT PRIMARY KEY, email TEXT NOT NULL, name TEXT, username TEXT, username_lc TEXT UNIQUE, premium INTEGER NOT NULL DEFAULT 0, premium_at INTEGER, created_at INTEGER NOT NULL)',
  "CREATE TABLE IF NOT EXISTS orders (order_id TEXT PRIMARY KEY, sub TEXT NOT NULL, amount INTEGER NOT NULL, currency TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'created', created_at INTEGER NOT NULL)",
  'CREATE INDEX IF NOT EXISTS idx_orders_sub ON orders (sub)',
  'CREATE TABLE IF NOT EXISTS payments (payment_id TEXT PRIMARY KEY, order_id TEXT NOT NULL, sub TEXT NOT NULL, amount INTEGER NOT NULL, currency TEXT NOT NULL, source TEXT NOT NULL, verified_at INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS idx_payments_sub ON payments (sub)',
  'CREATE TABLE IF NOT EXISTS refunds (payment_id TEXT PRIMARY KEY, ts INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, event TEXT NOT NULL, sub TEXT, ref TEXT, detail TEXT)',
  'CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS sessions (h TEXT PRIMARY KEY, sub TEXT NOT NULL, created INTEGER NOT NULL, exp INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS datasets (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, created INTEGER NOT NULL, records INTEGER NOT NULL, data TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS rate (k TEXT PRIMARY KEY, n INTEGER NOT NULL, reset INTEGER NOT NULL)'
];
const schemaReady = new WeakSet();
async function ensureSchema(env) {
  if (schemaReady.has(env.DB)) return;
  await env.DB.batch(SCHEMA.map((q) => env.DB.prepare(q)));
  schemaReady.add(env.DB);
}
async function audit(env, event, sub, ref, detail) {
  try {
    await env.DB.prepare('INSERT INTO audit (ts,event,sub,ref,detail) VALUES (?,?,?,?,?)')
      .bind(Date.now(), event, sub || null, ref || null, detail ? String(detail).slice(0, 300) : null).run();
  } catch (e) { /* logging must never break a payment */ }
}
const pricing = () => ({ price: PRICE, mrp: MRP, currency: CURRENCY });

/* ---------------- private datasets (list = all.csv, ranks = 1.csv) ---------------- */
let cache = {};
const current = async (env, kind) => {
  const row = await env.DB.prepare('SELECT v FROM settings WHERE k=?').bind('current_' + kind).first();
  return row ? Number(row.v) : null;
};
// One atomic batch: the new version is stored AND becomes live together, or nothing changes.
async function saveDataset(env, kind, records, data) {
  await env.DB.batch([
    env.DB.prepare('INSERT INTO datasets (kind,created,records,data) VALUES (?,?,?,?)').bind(kind, Date.now(), records, data),
    env.DB.prepare('INSERT INTO settings (k,v) SELECT ?1, CAST(MAX(id) AS TEXT) FROM datasets WHERE kind=?2 ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind('current_' + kind, kind),
    env.DB.prepare('DELETE FROM datasets WHERE kind=?1 AND id NOT IN (SELECT id FROM datasets WHERE kind=?1 ORDER BY id DESC LIMIT ?2)').bind(kind, KEEP)
  ]);
}
async function dataset(env, kind) {
  const id = await current(env, kind);
  if (!id) return null;
  const c = cache[kind];
  if (c && c.db === env.DB && c.id === id) return c;
  const row = await env.DB.prepare('SELECT data FROM datasets WHERE id=? AND kind=?').bind(id, kind).first();
  if (!row) return null;
  const parsed = JSON.parse(row.data);
  if (kind === 'list') { const data = prepare(parsed); return (cache[kind] = { db: env.DB, id, data, meta: meta(data) }); }
  return (cache[kind] = { db: env.DB, id, ix: ranks.index(parsed) });
}

/* ---------------- sessions (random token in an HttpOnly cookie; only its hash is stored) ---------------- */
const cookie = (v, age) => `${COOKIE}=${v}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`;
function cookieToken(request) {
  const m = new RegExp('(?:^|;\\s*)' + COOKIE + '=([a-f0-9]{64})(?:;|$)').exec(request.headers.get('Cookie') || '');
  return m ? m[1] : null;
}
async function authed(env, request) {
  const t = cookieToken(request);
  if (!t) return null;
  const s = await env.DB.prepare('SELECT sub, created FROM sessions WHERE h=? AND exp>?').bind(await sha256(t), Date.now()).first();
  if (!s) return null;
  const user = await env.DB.prepare('SELECT * FROM users WHERE sub=?').bind(s.sub).first();
  return user ? { sub: s.sub, user, created: s.created } : null;
}
const publicUser = (u) => ({ email: u.email, name: u.name || '', username: u.username || '', premium: !!u.premium });
const getUser = (env, sub) => env.DB.prepare('SELECT * FROM users WHERE sub=?').bind(sub).first();

/* ---------------- Google ID-token verification ---------------- */
let jwks = { at: 0, keys: null };
async function googleKeys(force) {
  if (jwks.keys && Date.now() - jwks.at < (force ? 60e3 : 3600e3)) return jwks.keys;
  const r = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  if (!r.ok) throw new Error('google_keys_unavailable');
  const j = await r.json();
  jwks = { at: Date.now(), keys: Array.isArray(j.keys) ? j.keys : [] };
  return jwks.keys;
}
async function verifyGoogle(env, credential) {
  const parts = String(credential || '').split('.');
  if (parts.length !== 3) return null;
  let header, claims, signature;
  try {
    header = JSON.parse(new TextDecoder().decode(b64uDec(parts[0])));
    claims = JSON.parse(new TextDecoder().decode(b64uDec(parts[1])));
    signature = b64uDec(parts[2]);
  } catch (e) { return null; }
  if (!header || header.alg !== 'RS256' || typeof header.kid !== 'string' || !claims) return null;
  let jwk = (await googleKeys(false)).find((k) => k.kid === header.kid);
  if (!jwk) jwk = (await googleKeys(true)).find((k) => k.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, te.encode(parts[0] + '.' + parts[1])))) return null;
  const now = Math.floor(Date.now() / 1000);
  if (claims.iss !== 'accounts.google.com' && claims.iss !== 'https://accounts.google.com') return null;
  if (claims.aud !== env.GOOGLE_CLIENT_ID) return null;
  if (!(claims.exp > now - 30) || !(claims.iat <= now + 300)) return null;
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
// Exactly Rs 499, in rupees, captured, not refunded, and for this very order.
const paymentOk = (p, o) => !!p && RE_PAY.test(p.id || '') && p.order_id === o.order_id && o.amount === PRICE &&
  p.amount === PRICE && p.currency === CURRENCY && p.status === 'captured' && !p.amount_refunded;

async function grant(env, { sub, order, paymentId, source }) {
  if (await env.DB.prepare('SELECT payment_id FROM refunds WHERE payment_id=?').bind(paymentId).first()) return false;
  const prior = await env.DB.prepare('SELECT COUNT(*) AS c FROM payments WHERE sub=? AND payment_id NOT IN (SELECT payment_id FROM refunds)').bind(sub).first();
  const ins = await env.DB.prepare('INSERT OR IGNORE INTO payments (payment_id,order_id,sub,amount,currency,source,verified_at) VALUES (?,?,?,?,?,?,?)')
    .bind(paymentId, order.order_id, sub, order.amount, CURRENCY, source, Date.now()).run();
  const fresh = !!(ins.meta && ins.meta.changes > 0);
  if (!fresh) return false;                        // a payment is applied once only: replays change nothing
  await env.DB.batch([
    env.DB.prepare("UPDATE orders SET status='paid' WHERE order_id=?").bind(order.order_id),
    env.DB.prepare('UPDATE users SET premium=1, premium_at=COALESCE(premium_at,?) WHERE sub=?').bind(Date.now(), sub)
  ]);
  await audit(env, prior && prior.c > 0 ? 'extra_payment_needs_refund' : 'premium_granted', sub, paymentId, source);
  return true;
}

const openOrder = (env, sub) => env.DB.prepare("SELECT * FROM orders WHERE sub=? AND status='created' ORDER BY created_at DESC LIMIT 1").bind(sub).first();
async function reconcile(env, sub) {               // asks Razorpay directly whether the open order was paid
  const o = await openOrder(env, sub);
  if (!o || memLimited('rec:' + sub, 1, 15000)) return false;
  const list = await rzp(env, 'GET', '/orders/' + o.order_id + '/payments');
  const p = (list.items || []).find((x) => paymentOk(x, o));
  if (!p) return false;
  return grant(env, { sub, order: o, paymentId: p.id, source: 'reconcile' });
}

/* ---------------- endpoints ---------------- */
async function readText(request, max) {
  if (Number(request.headers.get('Content-Length') || 0) > max) return null;
  const reader = request.body ? request.body.getReader() : null;
  const dec = new TextDecoder();
  let text = '', size = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await reader.cancel(); return null; }
    text += dec.decode(value, { stream: true });
  }
  return text + dec.decode();
}

async function epGoogle(request, env, body) {
  if (await limited(env, 'g:' + ipOf(request), 30, 600e3)) return fail(429, 'Too many attempts. Please wait a few minutes.');
  const claims = await verifyGoogle(env, body.credential);
  if (!claims) return fail(401, 'Google sign-in could not be verified.');
  await env.DB.prepare('INSERT INTO users (sub,email,name,created_at) VALUES (?,?,?,?) ON CONFLICT(sub) DO UPDATE SET email=excluded.email, name=excluded.name')
    .bind(claims.sub, claims.email, typeof claims.name === 'string' ? claims.name.slice(0, 100) : '', Date.now()).run();
  const token = random(32), now = Date.now(), old = cookieToken(request);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE exp<? OR h=?').bind(now, old ? await sha256(old) : ''),
    env.DB.prepare('INSERT INTO sessions (h,sub,created,exp) VALUES (?,?,?,?)').bind(await sha256(token), claims.sub, now, now + SESSION_SECONDS * 1000)
  ]);
  return json({ user: publicUser(await getUser(env, claims.sub)) }, 200, { 'Set-Cookie': cookie(token, SESSION_SECONDS) });
}

async function epLogout(request, env) {
  const t = cookieToken(request);
  if (t) await env.DB.prepare('DELETE FROM sessions WHERE h=?').bind(await sha256(t)).run();
  return json({ ok: true }, 200, { 'Set-Cookie': cookie('', 0) });
}

async function epMe(request, env) {
  if (memLimited('me:' + ipOf(request), 120, 60e3)) return fail(429, 'Too many requests.');
  const a = await authed(env, request);
  if (!a) return json({ user: null });
  let user = a.user;
  if (!user.premium && env.RAZORPAY_KEY_SECRET) {
    try { if (await reconcile(env, a.sub)) user = await getUser(env, a.sub); } catch (e) { /* retried next time */ }
  }
  return json({ user: publicUser(user) });
}

async function epUsername(request, env, body) {
  const a = await authed(env, request);
  if (!a) return fail(401, 'Please sign in again.');
  if (await limited(env, 'u:' + a.sub, 10, 600e3)) return fail(429, 'Too many attempts. Please wait a few minutes.');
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

async function epOrder(request, env) {             // any amount sent by the browser is ignored
  const a = await authed(env, request);
  if (!a) return fail(401, 'Please sign in again.');
  if (await limited(env, 'o:' + a.sub, 10, 600e3)) return fail(429, 'Too many attempts. Please wait a few minutes.');
  if (!a.user.username) return fail(400, 'Please choose a username first.');
  if (a.user.premium) return fail(409, 'You are already a Premium member. Please reload the page.');
  try { if (await reconcile(env, a.sub)) return fail(409, 'Your payment was already received. Premium is now active - please reload the page.'); } catch (e) { /* continue */ }
  let order = await openOrder(env, a.sub);
  if (order) {
    let usable = order.amount === PRICE;
    if (usable) {
      try { await rzp(env, 'GET', '/orders/' + order.order_id); }
      catch (e) { if (e.status !== 400 && e.status !== 404) throw e; usable = false; }
    }
    if (!usable) {
      await env.DB.prepare("UPDATE orders SET status='stale' WHERE order_id=?").bind(order.order_id).run();
      order = null;
    }
  }
  if (!order) {
    const created = await rzp(env, 'POST', '/orders', { amount: PRICE, currency: CURRENCY, receipt: ('sw_' + Date.now().toString(36) + random(6)).slice(0, 40) });
    if (!created || !RE_ORDER.test(created.id || '') || created.amount !== PRICE || created.currency !== CURRENCY) throw new Error('bad_order_response');
    await env.DB.prepare('INSERT INTO orders (order_id,sub,amount,currency,status,created_at) VALUES (?,?,?,?,?,?)')
      .bind(created.id, a.sub, PRICE, CURRENCY, 'created', Date.now()).run();
    await audit(env, 'order_created', a.sub, created.id, PRICE);
    order = { order_id: created.id };
  }
  return json({ key_id: env.RAZORPAY_KEY_ID, order_id: order.order_id, amount: PRICE, currency: CURRENCY });
}

async function epVerify(request, env, body) {
  const a = await authed(env, request);
  if (!a) return fail(401, 'Please sign in again.');
  if (await limited(env, 'v:' + a.sub, 20, 600e3)) return fail(429, 'Too many attempts. Please wait a few minutes.');
  const oid = body.razorpay_order_id, pid = body.razorpay_payment_id, sig = body.razorpay_signature;
  if (!RE_ORDER.test(oid || '') || !RE_PAY.test(pid || '') || !/^[a-f0-9]{64}$/.test(sig || '')) return fail(400, 'Invalid payment details.');
  const order = await env.DB.prepare('SELECT * FROM orders WHERE order_id=? AND sub=?').bind(oid, a.sub).first();
  if (!order) { await audit(env, 'verify_wrong_order', a.sub, oid); return fail(404, 'Order not found for this account.'); }
  if (!safeEq(await hmac(env.RAZORPAY_KEY_SECRET, oid + '|' + pid), sig)) { await audit(env, 'verify_bad_signature', a.sub, pid); return fail(400, 'Payment signature is invalid.'); }
  let p = await rzp(env, 'GET', '/payments/' + pid);
  if (order.amount !== PRICE) { await audit(env, 'verify_old_price', a.sub, pid, order.amount); return fail(402, 'This order was made at a different price. Please contact us.'); }
  if (p && p.status === 'authorized' && p.order_id === oid && p.amount === PRICE && order.amount === PRICE && p.currency === CURRENCY) {
    p = await rzp(env, 'POST', '/payments/' + pid + '/capture', { amount: PRICE, currency: CURRENCY });
  }
  if (!paymentOk(p, order)) { await audit(env, 'verify_not_captured', a.sub, pid, p && p.status); return fail(402, 'The payment was not completed.'); }
  await grant(env, { sub: a.sub, order, paymentId: pid, source: 'verify' });
  const user = await getUser(env, a.sub);
  if (!user.premium) return fail(402, 'This payment can no longer be used.');
  return json({ user: publicUser(user) });
}

async function epWebhook(request, env) {
  if (!env.RAZORPAY_WEBHOOK_SECRET) return fail(503, 'Webhook is not configured.');
  if (memLimited('wh:' + ipOf(request), 120, 60e3)) return fail(429, 'Too many requests.');
  const raw = await readText(request, 100000);
  if (raw === null) return fail(413, 'Too large.');
  if (!safeEq(await hmac(env.RAZORPAY_WEBHOOK_SECRET, raw), request.headers.get('X-Razorpay-Signature') || '')) return fail(400, 'Invalid signature.');
  let evt;
  try { evt = JSON.parse(raw); } catch (e) { return fail(400, 'Invalid body.'); }
  const refund = evt.event === 'refund.processed';
  if (!refund && evt.event !== 'payment.captured' && evt.event !== 'order.paid') return json({ ok: true, ignored: true });
  const p = evt.payload && evt.payload.payment && evt.payload.payment.entity;
  if (!p || !RE_ORDER.test(p.order_id || '') || !RE_PAY.test(p.id || '')) return json({ ok: true, ignored: true });
  const order = await env.DB.prepare('SELECT * FROM orders WHERE order_id=?').bind(p.order_id).first();
  if (!order) return json({ ok: true, ignored: true });
  if (refund) {                                     // a FULL refund removes Premium, as the refund policy says
    if (!(p.amount_refunded >= order.amount)) return json({ ok: true, ignored: true });
    await env.DB.batch([
      env.DB.prepare('INSERT OR IGNORE INTO refunds (payment_id,ts) VALUES (?,?)').bind(p.id, Date.now()),
      env.DB.prepare('UPDATE users SET premium=0, premium_at=NULL WHERE sub=? AND EXISTS (SELECT 1 FROM payments WHERE payment_id=?) AND NOT EXISTS (SELECT 1 FROM payments WHERE sub=? AND payment_id NOT IN (SELECT payment_id FROM refunds))').bind(order.sub, p.id, order.sub)
    ]);
    await audit(env, 'refund_processed', order.sub, p.id);
    return json({ ok: true });
  }
  if (!paymentOk(p, order)) { await audit(env, 'webhook_payment_rejected', order.sub, p.id, p.status); return json({ ok: true, ignored: true }); }
  await grant(env, { sub: order.sub, order, paymentId: p.id, source: 'webhook' });
  return json({ ok: true });
}

/* ---------------- owner only ---------------- */
// All three must hold: signed in with the OWNER_EMAIL Google account, signed in recently, and the ADMIN_KEY passphrase.
async function owner(env, request) {
  if (!env.OWNER_EMAIL || !env.ADMIN_KEY || String(env.ADMIN_KEY).length < 16) return { error: fail(503, 'Owner access is not set up. Add OWNER_EMAIL and ADMIN_KEY (16+ characters).') };
  if (await limited(env, 'adm:' + ipOf(request), 60, 900e3)) return { error: fail(429, 'Too many attempts. Please wait 15 minutes.') };
  const a = await authed(env, request);
  const ok = !!a && a.user.email.toLowerCase() === String(env.OWNER_EMAIL).trim().toLowerCase() &&
    safeEq(await sha256(request.headers.get('X-Admin-Key') || ''), await sha256(String(env.ADMIN_KEY)));
  if (!ok) { await audit(env, 'admin_denied', a && a.sub, null, ipOf(request)); return { error: fail(403, 'Not allowed.') }; }
  if (Date.now() - a.created > ADMIN_FRESH_MS) return { error: fail(401, 'For safety, sign out and sign in with Google again.') };
  return { a };
}
async function adminView(env) {
  const log = await env.DB.prepare("SELECT ts, event, detail FROM audit WHERE event IN ('dataset_replaced','dataset_rolled_back','admin_denied','extra_payment_needs_refund','account_erased','webhook_payment_rejected') ORDER BY id DESC LIMIT 20").all();
  const v = await env.DB.prepare('SELECT id, kind, created, records FROM datasets ORDER BY id DESC').all();
  return { price: PRICE, mrp: MRP, live: { list: await current(env, 'list'), ranks: await current(env, 'ranks') }, versions: v.results || [], log: log.results || [] };
}
async function epAdmin(request, env, route, url) {
  const who = await owner(env, request);
  if (who.error) return who.error;
  const { a } = who;
  if (route === '/admin/status' && request.method === 'GET') return json(await adminView(env));
  if (request.method !== 'POST') return fail(405, 'Method not allowed.');
  if (route === '/admin/dataset') {
    const kind = url.searchParams.get('kind');
    if (kind !== 'list' && kind !== 'ranks') return fail(400, 'Unknown data type.');
    const text = await readText(request, kind === 'list' ? MAX_CSV : MAX_PACK);
    if (text === null) return fail(413, 'The file is too large.');
    let records, data;
    try {
      if (kind === 'list') { const rows = importCSV(text); records = rows.length; data = JSON.stringify(rows); }
      else { const pack = ranks.validatePack(JSON.parse(text)); records = pack.rows; data = JSON.stringify(pack); }
    } catch (e) { return fail(400, e instanceof SyntaxError ? 'The rank data is not valid. Nothing was changed.' : e.message); }
    // Guard against uploading a cut-off or wrong file: a big drop in records needs an explicit confirmation.
    const old = await env.DB.prepare('SELECT records FROM datasets WHERE id=?').bind(await current(env, kind) || 0).first();
    if (old && records < old.records / 2 && url.searchParams.get('confirm') !== 'yes') return fail(409, `The new file has ${records} records and the live one has ${old.records}. Upload again and confirm if this is intended.`);
    await saveDataset(env, kind, records, data);
    await audit(env, 'dataset_replaced', a.sub, null, `${a.user.email}: ${kind}, ${records} records`);
    return json(await adminView(env));
  }
  const text = await readText(request, 1000);
  let b;
  try { b = JSON.parse(text); } catch (e) { return fail(400, 'Invalid request.'); }
  if (route === '/admin/rollback') {
    const row = Number.isInteger(b && b.id) ? await env.DB.prepare('SELECT id, kind, records FROM datasets WHERE id=?').bind(b.id).first() : null;
    if (!row) return fail(404, 'That version does not exist.');
    await env.DB.prepare('INSERT INTO settings (k,v) VALUES (?1,?2) ON CONFLICT(k) DO UPDATE SET v=?2').bind('current_' + row.kind, String(row.id)).run();
    await audit(env, 'dataset_rolled_back', a.sub, null, `${a.user.email}: ${row.kind} to version ${row.id}`);
    return json(await adminView(env));
  }
  if (route === '/admin/erase') {                    // privacy request: remove the account, keep payment records
    const email = String((b && b.email) || '').trim().toLowerCase();
    const u = email ? await env.DB.prepare('SELECT sub FROM users WHERE lower(email)=?').bind(email).first() : null;
    if (!u) return fail(404, 'No account with that email.');
    if (u.sub === a.sub) return fail(400, 'You cannot erase the owner account here.');
    await env.DB.batch([
      env.DB.prepare('DELETE FROM sessions WHERE sub=?').bind(u.sub),
      env.DB.prepare('DELETE FROM users WHERE sub=?').bind(u.sub)
    ]);
    await audit(env, 'account_erased', a.sub, null, a.user.email);
    return json(await adminView(env));
  }
  return fail(404, 'Not found.');
}

/* ---------------- signed-in customer: own payments only ---------------- */
async function epReceipts(request, env) {
  const a = await authed(env, request);
  if (!a) return fail(401, 'Please sign in again.');
  const r = await env.DB.prepare('SELECT p.payment_id, p.order_id, p.amount, p.currency, p.verified_at, (SELECT ts FROM refunds r WHERE r.payment_id=p.payment_id) AS refunded_at FROM payments p WHERE p.sub=? ORDER BY p.verified_at DESC LIMIT 20').bind(a.sub).all();
  return json({ payments: r.results || [] });
}

/* ---------------- rank pages ---------------- */
// Cutoff and Ladder are free. Demand and Branch Analysis are Premium: checked here, on every request, before anything is read.
async function epRanks(request, env, route, q) {
  if (memLimited('r:' + ipOf(request), 90, 60e3)) return fail(429, 'Too many requests. Please wait a minute.');
  if (route.startsWith('/analysis/')) {
    const a = await authed(env, request);
    if (!a) return fail(401, 'Please sign in with a Premium account.');
    if (!a.user.premium) return fail(403, 'Premium membership is required.');
  }
  const d = await dataset(env, 'ranks');
  if (!d) return fail(503, 'The rank data has not been uploaded yet.');
  const ix = d.ix, P = ix.p;
  if (route === '/ranks/meta') return json(ranks.meta(ix));
  if (route === '/analysis/branches') {
    const list = ranks.branches(ix, q.get('band'), q.get('type'));
    return list ? json({ counts: list }) : fail(400, 'Invalid request.');
  }
  const qs = ranks.pick(q.get('q'), P.quotas.length), cs = ranks.pick(q.get('c'), P.cats.length);
  if (route === '/analysis/demand' || route === '/ranks/ladder') return json({ points: ranks.points(ix, qs, cs) });
  if (route === '/ranks/cutoff') return json({ courses: ranks.cutoff(ix, qs, cs, ranks.pick(q.get('s'), P.mcourses.length)) });
  return fail(404, 'Not found.');
}

/* ---------------- router ---------------- */
export function _resetForTests() { hits.clear(); jwks = { at: 0, keys: null }; cache = {}; }

export async function handle(request, rawEnv) {
  const url = new URL(request.url);
  const route = url.pathname.replace(/^\/api/, '').replace(/\/+$/, '') || '/';
  const method = request.method;
  try {
    const missing = ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'DB'].filter((k) => !rawEnv[k]);
    if (route === '/' && method === 'GET') return json({ ok: true, service: 'seatwise-api', configured: !missing.length, missing });
    if (!rawEnv.DB) return fail(503, 'The Premium server is not fully configured yet.');
    const env = { ...rawEnv, DB: rawEnv.DB, GOOGLE_CLIENT_ID: rawEnv.GOOGLE_CLIENT_ID || DEFAULT_GOOGLE_CLIENT_ID };
    await ensureSchema(env);

    // No CORS headers are ever sent, so other websites cannot read this API.
    // Browsers always send Origin on POST: require it to be this site (CSRF protection, on top of SameSite cookies).
    if (method === 'POST' && route !== '/webhook' && request.headers.get('Origin') !== url.origin) return fail(403, 'Request not allowed.');

    if (route.startsWith('/admin/')) return await epAdmin(request, env, route, url);
    if (method === 'GET') {
      if (route === '/me') return await epMe(request, env);
      if (route === '/config') return memLimited('c:' + ipOf(request), 120, 60e3) ? fail(429, 'Too many requests.') : json(pricing());
      if (route === '/receipts') return await epReceipts(request, env);
      if (/^\/(ranks|analysis)\/[a-z]+$/.test(route)) return await epRanks(request, env, route, url.searchParams);
      if (route === '/data' || route === '/data/meta') {
        if (memLimited('d:' + ipOf(request), 120, 60e3)) return fail(429, 'Too many requests. Please wait a minute.');
        const d = await dataset(env, 'list');
        if (!d) return fail(503, 'The college list has not been uploaded yet.');
        if (route === '/data/meta') return json(d.meta);
        const a = await authed(env, request);
        return json(query(d.data, url.searchParams, a && a.user.premium));
      }
    }
    if (route === '/logout' && method === 'POST') return await epLogout(request, env);
    const posts = { '/auth/google': epGoogle, '/username': epUsername, '/order': epOrder, '/verify': epVerify };
    if (posts[route] || route === '/webhook') {
      if (method !== 'POST') return fail(405, 'Method not allowed.');
      if (missing.length && route !== '/auth/google' && route !== '/username') return fail(503, 'The Premium server is not fully configured yet.');
      if (route === '/webhook') return await epWebhook(request, env);
      if (!/^application\/json\b/i.test(request.headers.get('Content-Type') || '')) return fail(415, 'Invalid request.');
      const text = await readText(request, 8192);
      if (text === null) return fail(413, 'Request too large.');
      let body;
      try { body = JSON.parse(text || '{}'); } catch (e) { return fail(400, 'Invalid request.'); }
      return await posts[route](request, env, body && typeof body === 'object' ? body : {});
    }
    return fail(404, 'Not found.');
  } catch (e) {
    console.error('seatwise error:', e && e.message);     // message only: never secrets or request bodies
    return fail(500, 'Something went wrong. Please try again.');
  }
}
