/**
 * Seatwise backend (Cloudflare Worker).
 *
 * Does four jobs, all on the server so nothing can be faked from the browser:
 *   1. Verifies Google sign-in tokens and issues a Seatwise session token.
 *   2. Stores usernames and Premium status against the stable Google account ID ("sub").
 *   3. Creates Razorpay orders for exactly Rs 10 and verifies payments (signature + Razorpay API check).
 *   4. Optionally receives Razorpay webhooks as a safety net.
 *
 * Secrets (set with `wrangler secret put`, never in code):
 *   RAZORPAY_KEY_SECRET, SESSION_SECRET, and optionally RAZORPAY_WEBHOOK_SECRET
 * Plain variables (wrangler.toml): GOOGLE_CLIENT_ID, RAZORPAY_KEY_ID, ALLOWED_ORIGIN (one or more origins, comma-separated)
 * KV binding: SEATWISE
 */

const PRICE_PAISE = 1000; // exactly Rs 10 - fixed on the server, the browser cannot change it
const CURRENCY = 'INR';
const SESSION_DAYS = 30;
const enc = new TextEncoder();

/* ---------- small helpers ---------- */
function b64url(bytes) {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlToStr(str) {
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  return decodeURIComponent(escape(atob(str)));
}
async function hmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}
function toHex(bytes) { return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join(''); }
function safeEqual(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
function randomId(n = 12) {
  const a = new Uint8Array(n); crypto.getRandomValues(a);
  return toHex(a);
}

function corsHeaders(env) {
  const h = {
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
  if (env.ALLOWED_ORIGIN) h['Access-Control-Allow-Origin'] = env.ALLOWED_ORIGIN;
  return h;
}
/* ALLOWED_ORIGIN may list several origins separated by commas (e.g. your GitHub Pages site and a custom domain). */
function pickOrigin(env, request) {
  const list = String(env.ALLOWED_ORIGIN || '').split(',').map((x) => x.trim().replace(/\/+$/, '')).filter(Boolean);
  const origin = request.headers.get('Origin');
  return origin && list.includes(origin) ? origin : '';
}
/* Names (never values) of settings that are still missing, shown by the health check at the Worker's main address. */
function missingConfig(env) {
  const miss = [];
  for (const k of ['GOOGLE_CLIENT_ID', 'RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'SESSION_SECRET']) if (!env[k]) miss.push(k);
  if (!env.SEATWISE) miss.push('SEATWISE (KV namespace)');
  if (!env.ALLOWED_ORIGIN || /REPLACE/i.test(env.ALLOWED_ORIGIN)) miss.push('ALLOWED_ORIGIN');
  return miss;
}
function json(env, data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...corsHeaders(env) },
  });
}
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

/* ---------- session tokens (signed with SESSION_SECRET) ---------- */
async function makeSession(env, sub) {
  const payload = b64url(enc.encode(JSON.stringify({ sub, exp: Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400 })));
  const sig = b64url(await hmac(env.SESSION_SECRET, payload));
  return payload + '.' + sig;
}
async function readSession(env, request) {
  const h = request.headers.get('Authorization') || '';
  const m = /^Bearer\s+(\S+)$/.exec(h);
  if (!m) throw new HttpError(401, 'Please sign in.');
  const [payload, sig] = m[1].split('.');
  if (!payload || !sig) throw new HttpError(401, 'Please sign in again.');
  const expected = b64url(await hmac(env.SESSION_SECRET, payload));
  if (!safeEqual(sig, expected)) throw new HttpError(401, 'Please sign in again.');
  let data;
  try { data = JSON.parse(b64urlToStr(payload)); } catch { throw new HttpError(401, 'Please sign in again.'); }
  if (!data.sub || !data.exp || data.exp < Date.now() / 1000) throw new HttpError(401, 'Your session expired. Please sign in again.');
  return data.sub;
}

/* ---------- user records in KV (keyed by the stable Google account ID) ---------- */
async function getUser(env, sub) {
  const raw = await env.SEATWISE.get('user:' + sub);
  return raw ? JSON.parse(raw) : null;
}
async function putUser(env, user) { await env.SEATWISE.put('user:' + user.sub, JSON.stringify(user)); }
function publicUser(u) {
  return { email: u.email, username: u.username || '', premium: !!u.premium };
}

/* ---------- Google sign-in ---------- */
async function verifyGoogleCredential(env, credential) {
  if (typeof credential !== 'string' || credential.length < 20 || credential.length > 4096) throw new HttpError(400, 'Invalid sign-in token.');
  const res = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(credential));
  if (!res.ok) throw new HttpError(401, 'Google sign-in could not be verified.');
  const t = await res.json();
  const issOk = t.iss === 'accounts.google.com' || t.iss === 'https://accounts.google.com';
  if (t.aud !== env.GOOGLE_CLIENT_ID || !issOk) throw new HttpError(401, 'Google sign-in was issued for a different application.');
  if (Number(t.exp) < Date.now() / 1000) throw new HttpError(401, 'Google sign-in expired. Please try again.');
  if (String(t.email_verified) !== 'true' || !t.sub || !t.email) throw new HttpError(401, 'Your Google email is not verified.');
  return { sub: String(t.sub), email: String(t.email).toLowerCase() };
}

/* ---------- Razorpay ---------- */
function rzpAuth(env) { return 'Basic ' + btoa(env.RAZORPAY_KEY_ID + ':' + env.RAZORPAY_KEY_SECRET); }
async function rzp(env, method, path, body) {
  const res = await fetch('https://api.razorpay.com/v1' + path, {
    method,
    headers: { Authorization: rzpAuth(env), 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(502, (data.error && data.error.description) || 'Razorpay request failed.');
  return data;
}

async function grantPremium(env, sub, paymentId, orderId) {
  const user = await getUser(env, sub);
  if (!user) throw new HttpError(404, 'Account not found.');
  if (!user.premium) {
    user.premium = true;
    user.premiumAt = new Date().toISOString();
    user.paymentId = paymentId;
    user.orderId = orderId;
    await putUser(env, user);
  }
  return user;
}

/* Confirms with Razorpay itself that this payment is real, is for our order, and is exactly Rs 10. */
async function confirmPayment(env, orderId, paymentId) {
  let p = await rzp(env, 'GET', '/payments/' + encodeURIComponent(paymentId));
  if (p.order_id !== orderId) throw new HttpError(400, 'Payment does not belong to this order.');
  if (Number(p.amount) !== PRICE_PAISE || p.currency !== CURRENCY) throw new HttpError(400, 'Payment amount does not match.');
  if (p.status === 'authorized') {
    p = await rzp(env, 'POST', '/payments/' + encodeURIComponent(paymentId) + '/capture', { amount: PRICE_PAISE, currency: CURRENCY });
  }
  if (p.status !== 'captured') throw new HttpError(402, 'Payment has not been completed.');
  return p;
}

/* ---------- route handlers ---------- */
async function handleGoogleLogin(env, request) {
  const body = await request.json().catch(() => ({}));
  const g = await verifyGoogleCredential(env, body.credential);
  let user = await getUser(env, g.sub);
  if (!user) {
    user = { sub: g.sub, email: g.email, username: '', premium: false, createdAt: new Date().toISOString() };
  } else {
    user.email = g.email;
  }
  await putUser(env, user);
  return json(env, { token: await makeSession(env, g.sub), user: publicUser(user) });
}

async function handleMe(env, request) {
  const sub = await readSession(env, request);
  const user = await getUser(env, sub);
  if (!user) throw new HttpError(401, 'Please sign in again.');
  return json(env, { user: publicUser(user) });
}

async function handleUsername(env, request) {
  const sub = await readSession(env, request);
  const user = await getUser(env, sub);
  if (!user) throw new HttpError(401, 'Please sign in again.');
  const body = await request.json().catch(() => ({}));
  const name = typeof body.username === 'string' ? body.username.trim() : '';
  if (!/^[A-Za-z0-9_]{3,20}$/.test(name)) throw new HttpError(400, 'Username must be 3 to 20 characters: letters, numbers or underscore.');
  const key = 'uname:' + name.toLowerCase();
  const holder = await env.SEATWISE.get(key);
  if (holder && holder !== sub) throw new HttpError(409, 'That username is already taken.');
  await env.SEATWISE.put(key, sub);
  if (user.username && user.username.toLowerCase() !== name.toLowerCase()) await env.SEATWISE.delete('uname:' + user.username.toLowerCase());
  user.username = name;
  await putUser(env, user);
  return json(env, { user: publicUser(user) });
}

async function handleOrder(env, request) {
  const sub = await readSession(env, request);
  const user = await getUser(env, sub);
  if (!user) throw new HttpError(401, 'Please sign in again.');
  if (!user.username) throw new HttpError(400, 'Please choose a username first.');
  if (user.premium) throw new HttpError(409, 'You are already a Premium member.');
  const order = await rzp(env, 'POST', '/orders', {
    amount: PRICE_PAISE, currency: CURRENCY, receipt: 'sw_' + randomId(8), notes: { sub },
  });
  if (Number(order.amount) !== PRICE_PAISE) throw new HttpError(502, 'Unexpected order amount.');
  await env.SEATWISE.put('order:' + order.id, JSON.stringify({ sub, amount: PRICE_PAISE, createdAt: Date.now() }), { expirationTtl: 60 * 60 * 24 * 30 });
  return json(env, { order_id: order.id, amount: PRICE_PAISE, currency: CURRENCY, key_id: env.RAZORPAY_KEY_ID });
}

async function handleVerify(env, request) {
  const sub = await readSession(env, request);
  const body = await request.json().catch(() => ({}));
  const orderId = body.razorpay_order_id, paymentId = body.razorpay_payment_id, signature = body.razorpay_signature;
  if (![orderId, paymentId, signature].every((v) => typeof v === 'string' && v.length > 5 && v.length < 100)) throw new HttpError(400, 'Missing payment details.');

  const rec = await env.SEATWISE.get('order:' + orderId);
  if (!rec) throw new HttpError(400, 'Unknown order.');
  if (JSON.parse(rec).sub !== sub) throw new HttpError(403, 'This order belongs to a different account.');

  // 1) Razorpay signature: HMAC-SHA256(order_id + "|" + payment_id) with the Key Secret
  const expected = toHex(await hmac(env.RAZORPAY_KEY_SECRET, orderId + '|' + paymentId));
  if (!safeEqual(expected, signature)) throw new HttpError(400, 'Payment signature is invalid.');

  // 2) Ask Razorpay directly that the payment is captured, for this order, and exactly Rs 10
  await confirmPayment(env, orderId, paymentId);

  // 3) One payment can only ever unlock one account
  const used = await env.SEATWISE.get('payment:' + paymentId);
  if (used && used !== sub) throw new HttpError(409, 'This payment was already used.');
  await env.SEATWISE.put('payment:' + paymentId, sub);

  const user = await grantPremium(env, sub, paymentId, orderId);
  return json(env, { user: publicUser(user) });
}

/* Optional safety net: if a buyer pays but closes the tab, Razorpay tells us and Premium is still applied. */
async function handleWebhook(env, request) {
  if (!env.RAZORPAY_WEBHOOK_SECRET) throw new HttpError(404, 'Not enabled.');
  const raw = await request.text();
  const sig = request.headers.get('X-Razorpay-Signature') || '';
  const expected = toHex(await hmac(env.RAZORPAY_WEBHOOK_SECRET, raw));
  if (!safeEqual(expected, sig)) throw new HttpError(400, 'Bad signature.');
  const evt = JSON.parse(raw);
  if (evt.event === 'payment.captured' || evt.event === 'order.paid') {
    const pay = evt.payload && evt.payload.payment && evt.payload.payment.entity;
    if (pay && pay.order_id && pay.id) {
      const rec = await env.SEATWISE.get('order:' + pay.order_id);
      if (rec) {
        const { sub } = JSON.parse(rec);
        await confirmPayment(env, pay.order_id, pay.id);
        const used = await env.SEATWISE.get('payment:' + pay.id);
        if (!used || used === sub) {
          await env.SEATWISE.put('payment:' + pay.id, sub);
          await grantPremium(env, sub, pay.id, pay.order_id);
        }
      }
    }
  }
  return json(env, { ok: true });
}

export default {
  async fetch(request, baseEnv) {
    const env = Object.create(baseEnv);
    env.ALLOWED_ORIGIN = pickOrigin(baseEnv, request);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(env) });
    const { pathname } = new URL(request.url);
    try {
      if (request.method === 'GET' && pathname === '/') {
        const missing = missingConfig(baseEnv);
        return json(env, { ok: true, service: 'seatwise-api', configured: missing.length === 0, missing });
      }
      if (!baseEnv.SESSION_SECRET || !baseEnv.RAZORPAY_KEY_SECRET || !baseEnv.RAZORPAY_KEY_ID || !baseEnv.GOOGLE_CLIENT_ID || !baseEnv.SEATWISE) {
        throw new HttpError(500, 'The server is not fully configured yet.');
      }
      if (request.method === 'GET' && pathname === '/me') return await handleMe(env, request);
      if (request.method === 'POST') {
        if (pathname === '/auth/google') return await handleGoogleLogin(env, request);
        if (pathname === '/username') return await handleUsername(env, request);
        if (pathname === '/order') return await handleOrder(env, request);
        if (pathname === '/verify') return await handleVerify(env, request);
        if (pathname === '/webhook') return await handleWebhook(env, request);
      }
      throw new HttpError(404, 'Not found.');
    } catch (e) {
      if (e instanceof HttpError) return json(env, { error: e.message }, e.status);
      return json(env, { error: 'Something went wrong. Please try again.' }, 500);
    }
  },
};
