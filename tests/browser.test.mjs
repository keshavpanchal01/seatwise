// Browser tests (real Chrome) for the website with simulated Google/Razorpay/API.
// Run: node tests/browser.test.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');

const root = path.resolve(new URL('..', import.meta.url).pathname);
const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]); let nocfg = false;
  if (u.startsWith('/nocfg/')) { nocfg = true; u = u.slice(6); }
  if (u === '/config.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end(`window.SEATWISE_CONFIG={GOOGLE_CLIENT_ID:'client-123',API_BASE:'${nocfg ? '' : 'https://api.mock'}',CONTACT_EMAIL:'seatwise01@gmail.com'};`); }
  const f = path.join(root, u === '/' ? 'index.html' : u);
  if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, { 'Content-Type': f.endsWith('.csv') ? 'text/csv; charset=utf-8' : f.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' }); res.end(fs.readFileSync(f));
}).listen(0);
const base = 'http://localhost:' + server.address().port;

// expected values straight from the CSV
const csv = fs.readFileSync(path.join(root, 'all.csv'), 'utf8').replace(/^﻿/, '');
function parse(t) { const rows = []; let row = [], f = '', q = false; for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; } else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; } else if (c === '\n') { row.push(f.replace(/\r$/, '')); rows.push(row); row = []; f = ''; } else f += c; } if (f || row.length) { row.push(f); rows.push(row); } return rows.filter((r) => r.length > 1); }
const all = parse(csv); const H = all[0]; const D = all.slice(1).map((r) => Object.fromEntries(H.map((h, i) => [h, r[i]])));
const num = (s) => { const d = String(s || '').replace(/[^0-9.]/g, ''); return d ? parseFloat(d) : null; };
const typeOf = (c) => ({ 'NBE_DIiploma_Government_-_Bond_Stipend.pdf': 'DIiploma Government', 'NBE_DIiploma_Private_-_Bond_Stipend.pdf': 'DIiploma Private', 'NBE_DIiploma_Public_Sector_-_Bond_Stipend_1.pdf': 'DIiploma Public Sector', 'DNB_Government_-_Bond_Stipend.pdf': 'DNB Government', 'DNB_Private__-_Bond_Stipend.pdf': 'DNB Private', 'DNB_Public_Sector_-_Bond_Stipend.pdf': 'DNB Public Sector' })[c];

let pass = 0, fail = 0; const t = (n, c, extra = '') => { c ? pass++ : fail++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : extra); };
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.route('https://api.mock/**', (r) => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: '{"ok":true,"configured":true,"missing":[]}' }));
const page = await ctx.newPage();
const errors = []; page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(String(e)));
const count = async () => Number((await page.textContent('#n')).replace(/,/g, ''));
const clear = async () => { await page.click('#clear'); };

await page.goto(base + '/');
await page.waitForSelector('#app:not([hidden])');
t('all 2658 CSV rows load', (await count()) === D.length, await count());
t('hero stats computed from CSV', (await page.textContent('#st-i')).replace(/,/g, '') === '2658' && (await page.textContent('#st-s')) === '35' && (await page.textContent('#st-t')) === '6');

// ---- six types / cleaned names ----
const opts = await page.$$eval('#course option', (o) => o.map((x) => x.textContent));
console.log('  course options:', opts.join(' | '));
t('exactly six institute types in dropdown', opts.length === 7);
t('dropdown values contain no NBE/Bond/Stipend/.pdf', opts.every((x) => !/nbe|bond|stipend|\.pdf/i.test(x)));
const expect = {}; D.forEach((r) => { expect[typeOf(r.Course)] = (expect[typeOf(r.Course)] || 0) + 1; });
for (const [label, n] of Object.entries(expect)) {
  await page.selectOption('#course', label); t(`type "${label}" shows ${n} records`, (await count()) === n, await count());
  const cc = await page.$$eval('#rows tr td:first-child', (c) => [...new Set(c.map((y) => y.textContent))]);
  t(`Course column for "${label}" shows the same cleaned value`, cc.length === 1 && cc[0] === label, cc.join());
}
await clear(); t('Clear All restores all rows (type)', (await count()) === D.length);
const courseCells = await page.$$eval('#rows tr td:first-child', (c) => c.map((x) => x.textContent));
t('Course column has no NBE / Bond / Stipend / .pdf', courseCells.every((x) => !/nbe|bond|stipend|\.pdf/i.test(x)), courseCells[0]);
t('Course column keeps the remaining original text', courseCells[0] === 'DIiploma Government', courseCells[0]);

// ---- filter order ----
const order = await page.$$eval('.filters > .field > label, .filters > .field > .lbl', (e) => e.map((x) => x.textContent.trim()).filter(Boolean));
t('filters in required order', order.slice(0, 7).join('|') === 'Course Type|State|Institute|Stipends|Bond Years|Bond Penalty|BED', order.join('|'));

// ---- single filters ----
await page.selectOption('#state', 'Madhya Pradesh'); t('state filter', (await count()) === D.filter((r) => r.State === 'Madhya Pradesh').length);
await clear();
await page.selectOption('#bondy', '2'); t('bond years filter', (await count()) === D.filter((r) => num(r['Bond Years']) === 2).length);
await clear();
const pens = await page.$$eval('#bondp option', (o) => o.map((x) => x.value).filter(Boolean)); console.log('  penalties:', pens.join(' | '));
await page.selectOption('#bondp', '₹ 20,00,000'); t('bond penalty filter', (await count()) === D.filter((r) => r['Bond Penalty'].trim() === '₹ 20,00,000').length);
t('penalty dropdown sorted low to high', pens[0] === '₹ 0' && pens[pens.length - 1] === '₹ 2,50,00,000');
await clear();
await page.fill('#bed', '100'); t('BED greater-than filter', (await count()) === D.filter((r) => num(r.BED) > 100).length);
await clear();
await page.selectOption('#year', '4'); await page.fill('#stip', '90000');
t('stipend Year 2 greater-than filter', (await count()) === D.filter((r) => num(r['Stipend Year 2']) > 90000).length);
await page.selectOption('#year', '5');
t('changing stipend year re-applies amount (Year 3)', (await count()) === D.filter((r) => num(r['Stipend Year 3']) > 90000).length);
await clear();
t('Clear All resets stipend year to Year 1', (await page.inputValue('#year')) === '3' && (await page.inputValue('#stip')) === '');

// ---- combined ----
await page.selectOption('#course', 'DNB Private'); await page.selectOption('#state', 'Maharashtra'); await page.selectOption('#bondy', '1');
t('combined: type + state + bond years', (await count()) === D.filter((r) => typeOf(r.Course) === 'DNB Private' && r.State === 'Maharashtra' && num(r['Bond Years']) === 1).length);
await page.fill('#stip', '50000'); await page.selectOption('#year', '3');
t('combined + stipend', (await count()) === D.filter((r) => typeOf(r.Course) === 'DNB Private' && r.State === 'Maharashtra' && num(r['Bond Years']) === 1 && num(r['Stipend Year 1']) > 50000).length);
await clear(); t('Clear All resets every filter', (await count()) === D.length && (await page.inputValue('#course')) === '' && (await page.inputValue('#state')) === '' && (await page.inputValue('#bondy')) === '' && (await page.inputValue('#bondp')) === '');

// ---- search ----
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
const keyOf = (r) => norm(r.Institute + ' ' + r.State + ' ' + typeOf(r.Course));
for (const q of ['hosp', 'MEDICAL', 'Ramachandra', 'ramachandrapuram', 'sriikalahasthi']) {
  await page.fill('#q', q); const exp = D.filter((r) => keyOf(r).includes(norm(q).trim())).length;
  t(`search "${q}" (middle-of-name, any case)`, (await count()) === exp && exp > 0, `${await count()} vs ${exp}`);
}
await page.fill('#q', 'area hospital adoni'); t('multi-word search', (await count()) >= 1);
await page.fill('#q', 'areahospitaladoni'); t('search ignoring spaces', (await count()) >= 1);
await page.fill('#q', 'zzzzqqq'); t('no-match search shows 0', (await count()) === 0);
await page.fill('#q', 'hosp'); await page.selectOption('#state', 'Goa'); t('search works with other filters', (await count()) === D.filter((r) => r.State === 'Goa' && keyOf(r).includes('hosp')).length);
await clear();

// ---- sorting (column headings) ----
const col = async (c) => page.$$eval('#rows tr', (trs, i) => trs.map((tr) => tr.children[i].textContent), c);
const head = (k) => `#thead th[data-k="${k}"] .sortbtn`;
const sortOf = (k) => page.getAttribute(`#thead th[data-k="${k}"]`, 'aria-sort');
t('no separate sort chips remain', !(await page.$('#sort')) && !(await page.$('.chip')));
t('every column heading is a sort button', (await page.$$('#thead .sortbtn')).length === 9);
await page.click(head(6)); let v = (await col(6)).map(Number);
t('Bond Years heading: first click low to high', v[0] === 0 && v.every((x, i) => i === 0 || x >= v[i - 1]) && (await sortOf(6)) === 'ascending');
await page.click(head(6)); v = (await col(6)).map(Number);
t('Bond Years heading: second click high to low', v[0] === 3 && v.every((x, i) => i === 0 || x <= v[i - 1]) && (await sortOf(6)) === 'descending');
await page.click(head(6)); v = (await col(6)).map(Number); t('Bond Years heading: third click back to low to high', v[0] === 0);
await clear();
await page.click(head(7)); let pv = (await col(7)).map(num);
t('Bond Penalty heading: low to high', pv[0] === 0 && pv.every((x, i) => i === 0 || x >= pv[i - 1]) && (await sortOf(7)) === 'ascending');
await page.click(head(7)); pv = (await col(7)).map(num);
t('Bond Penalty heading: reverses to high to low', pv[0] === 25000000 && pv.every((x, i) => i === 0 || x <= pv[i - 1]));
await clear();
for (const [k, name] of [[3, 'Stipend Year 1'], [4, 'Stipend Year 2'], [5, 'Stipend Year 3'], [8, 'BED']]) {
  await page.click(head(k)); let a1 = (await col(k)).map(num).filter((x) => x != null);
  t(`${name} heading: first click high to low`, a1.length > 0 && a1.every((x, i) => i === 0 || x <= a1[i - 1]));
  await page.click(head(k)); a1 = (await col(k)).map(num).filter((x) => x != null);
  t(`${name} heading: second click low to high`, a1.every((x, i) => i === 0 || x >= a1[i - 1]));
  await clear();
}
await page.click(head(2)); let names = (await col(2)).map((x) => x.toLowerCase());
t('Institute heading sorts A to Z', names.every((x, i) => i === 0 || x.localeCompare(names[i - 1], undefined, { numeric: true }) >= 0));
await page.click(head(2)); names = (await col(2)).map((x) => x.toLowerCase());
t('Institute heading reverses Z to A', names.every((x, i) => i === 0 || x.localeCompare(names[i - 1], undefined, { numeric: true }) <= 0));
await clear();
await page.click(head(1)); const sts = await col(1); t('State heading sorts', sts[0] === 'Andaman and Nicobar Islands');
await page.click(head(0)); const crs = await col(0); t('Course heading sorts', crs[0] === 'DIiploma Government');
await clear();
await page.click(head(4)); await page.selectOption('#state', 'Kerala'); const kv = (await col(4)).map(num).filter((x) => x != null); t('sorting persists while filtering', kv.length > 0 && kv.every((x, i) => i === 0 || x <= kv[i - 1]));
await clear(); t('Clear All resets sorting', (await sortOf(4)) === 'none' && (await sortOf(6)) === 'none');
await page.click(head(6)); await page.keyboard.press('Tab'); await page.focus(head(7)); await page.keyboard.press('Enter'); t('heading sort works from keyboard', (await sortOf(7)) === 'ascending');
await clear();

// ---- pagination still works ----
await page.click('#next'); t('pagination next works', (await page.textContent('#pg')).startsWith('Page 2'));

// ---- pages & nav ----
const navOrder = await page.$$eval('nav a', (a) => a.map((x) => x.textContent)); t('nav order Home > Premium > Contact', navOrder.join('>') === 'Home>Premium>Contact', navOrder.join('>'));
await page.goto(base + '/#contact'); const ctext = (await page.textContent('#page')).trim();
t('Contact page: medical icon + email, no form', ctext.includes('seatwise01@gmail.com') && ctext.includes('🩺') && !(await page.$('#page form')) && !(await page.$('#page textarea')), ctext);
t('Contact email is a mailto link', (await page.getAttribute('#page a.mail', 'href')) === 'mailto:seatwise01@gmail.com');
await page.waitForTimeout(900); await page.screenshot({ path: path.join(root, 'tests', 'contact.png') });
for (const [h, title] of [['terms', 'Terms and Conditions'], ['privacy', 'Privacy Policy'], ['refunds', 'Cancellation and Refund Policy'], ['shipping', 'Shipping and Exchange Policy']]) {
  await page.goto(base + '/#' + h); await page.waitForSelector('#page h1'); const h1 = await page.textContent('#page h1');
  t(`footer policy "${title}" opens with content`, h1 === title && (await page.textContent('#page')).length > 800);
}
await page.waitForTimeout(900); await page.screenshot({ path: path.join(root, 'tests', 'policy.png') });
await page.goto(base + '/#home'); t('Home route shows listings again', await page.isVisible('#app'));
const footLinks = await page.$$eval('footer a', (a) => a.map((x) => x.getAttribute('href'))); t('footer links intact', footLinks.join() === '#terms,#privacy,#refunds,#shipping,#contact');

// ---- Premium flow with simulated Google / Razorpay / API ----
const state = { premium: false, username: '', outcome: 'success' };
const user = () => ({ email: 'alice@gmail.com', username: state.username, premium: state.premium });
await ctx.route('https://accounts.google.com/gsi/client', (r) => r.fulfill({ contentType: 'text/javascript', body: `window.google={accounts:{id:{initialize(o){window.__cb=o.callback;window.__cid=o.client_id},renderButton(el){el.innerHTML='<button id="fakeg">Sign in with Google</button>';el.firstChild.onclick=()=>window.__cb({credential:'tok'})},disableAutoSelect(){}}}};` }));
await ctx.route('https://checkout.razorpay.com/v1/checkout.js', (r) => r.fulfill({ contentType: 'text/javascript', body: `window.__opened=0;window.Razorpay=function(o){this.o=o;this.h={};};Razorpay.prototype.on=function(e,f){this.h[e]=f};Razorpay.prototype.open=function(){window.__opened++;window.__opts=this.o;var oc=window.__outcome;if(oc==='success')this.o.handler({razorpay_order_id:this.o.order_id,razorpay_payment_id:'pay_1',razorpay_signature:'sig'});else if(oc==='failed')this.h['payment.failed']({error:{description:'Card declined'}});else this.o.modal.ondismiss();};` }));
await ctx.route('https://api.mock/**', async (r) => {
  const req = r.request(); const p = new URL(req.url()).pathname; const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
  if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: h });
  const ok = (o, s = 200) => r.fulfill({ status: s, headers: h, body: JSON.stringify(o) });
  const authed = (req.headers()['authorization'] || '') === 'Bearer T1';
  if (p === '/') return ok({ ok: true, configured: true, missing: [] });
  if (p === '/auth/google') return ok({ token: 'T1', user: user() });
  if (p === '/me') return authed ? ok({ user: user() }) : ok({ error: 'Please sign in.' }, 401);
  if (p === '/username') { state.username = JSON.parse(req.postData()).username; return ok({ user: user() }); }
  if (p === '/order') return ok({ order_id: 'order_X', amount: 1000, currency: 'INR', key_id: 'rzp_live_TvxgDmQODaEt0i' });
  if (p === '/verify') { if (state.outcome === 'verifyfail') return ok({ error: 'Payment signature is invalid.' }, 400); state.premium = true; return ok({ user: user() }); }
  return ok({ error: 'nf' }, 404);
});
await page.goto(base + '/#premium'); await page.waitForSelector('#fakeg');
t('Premium shows Google sign-in when signed out', true);
t('Google sign-in is initialised with the configured client ID', (await page.evaluate(() => window.__cid)) === 'client-123');
await page.waitForTimeout(900); await page.screenshot({ path: path.join(root, 'tests', 'premium-out.png') });
await page.click('#fakeg'); await page.waitForSelector('#uname');
t('after Google sign-in, asks for a username', (await page.textContent('#page')).includes('alice@gmail.com'));
await page.fill('#uname', 'a!'); await page.click('#usave'); t('invalid username rejected client-side', (await page.textContent('.msg')).includes('3 to 20'));
await page.fill('#uname', 'Dr_Alice'); await page.click('#usave'); await page.waitForSelector('#buy');
t('username displayed after saving', (await page.textContent('.who')).includes('Dr_Alice'));
t('no tick before payment', !(await page.$('.tick')));
t('button text is "Buy Premium – ₹10"', (await page.textContent('#buy')).trim() === 'Buy Premium – ₹10');
await page.waitForTimeout(900); await page.screenshot({ path: path.join(root, 'tests', 'premium-in.png') });

await page.evaluate(() => { window.__outcome = 'cancel'; }); await page.click('#buy'); await page.waitForSelector('.msg:has-text("Checkout closed")');
t('cancelled payment: no premium, clear message', !(await page.$('.tick')) && state.premium === false);
await page.evaluate(() => { window.__outcome = 'failed'; }); await page.click('#buy'); await page.waitForSelector('.msg:has-text("Payment failed")');
t('failed payment: no premium, shows reason', !(await page.$('.tick')) && (await page.textContent('.msg')).includes('Card declined'));
state.outcome = 'verifyfail'; await page.evaluate(() => { window.__outcome = 'success'; }); await page.click('#buy'); await page.waitForSelector('.msg:has-text("could not verify")');
t('backend verification failure: premium NOT shown, no success claimed', !(await page.$('.tick')) && !(await page.textContent('.msg')).includes('now a Premium'));
t('checkout opened with backend order + amount 1000 paise', await page.evaluate(() => window.__opts.amount === 1000 && window.__opts.currency === 'INR' && window.__opts.order_id === 'order_X'));
state.outcome = 'ok'; await page.click('#buy'); await page.waitForSelector('.tick');
t('verified payment shows tick beside username', (await page.textContent('.who')).includes('✓') && (await page.textContent('.msg')).includes('verified'));
t('Buy button gone for premium user', !(await page.$('#buy')));
await page.waitForTimeout(900); await page.screenshot({ path: path.join(root, 'tests', 'premium-done.png') });

await page.click('#sout'); await page.waitForSelector('#fakeg');
t('sign out returns to sign-in', !(await page.$('.tick')) && (await page.evaluate(() => localStorage.getItem('sw_session'))) === null);
t('sign out did not remove membership (server still premium)', state.premium === true);
await page.click('#fakeg'); await page.waitForSelector('.tick');
t('signing in again restores premium + username', (await page.textContent('.who')).includes('Dr_Alice'));
await page.reload(); await page.waitForSelector('.tick'); t('session survives page reload', true);

// not configured notice
const p2 = await ctx.newPage(); await p2.goto(base + '/nocfg/index.html#premium'); await p2.waitForSelector('#page .note'); t('Premium page without backend shows a clear notice (no fake data)', (await p2.textContent('#page')).includes('not available yet'));

// unreachable server gives a helpful message
const p6 = await ctx.newPage(); await p6.route('https://api.mock/**', (r) => r.abort()); await p6.goto(base + '/#premium'); await p6.waitForSelector('.msg.err');
t('unreachable Premium server shows a helpful message', (await p6.textContent('.msg')).includes('Could not reach the Premium server'));
// misconfigured server is reported by name
const p7 = await ctx.newPage(); await p7.route('https://api.mock/**', (r) => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify({ ok: true, configured: false, missing: ['ALLOWED_ORIGIN', 'SESSION_SECRET'] }) })); await p7.goto(base + '/#premium'); await p7.waitForSelector('.msg.err');
t('missing server settings are named on the Premium page', (await p7.textContent('.msg')).includes('ALLOWED_ORIGIN'));

// CSV failure shows a clear error
const p3 = await ctx.newPage(); await p3.route('**/all.csv*', (r) => r.fulfill({ status: 404, body: 'x' })); await p3.goto(base + '/#home'); await p3.waitForSelector('.status.err');
t('CSV load failure shows clear error', (await p3.textContent('.status')).includes('Could not load'));

// cache busting
const urls = []; const p4 = await ctx.newPage(); p4.on('request', (r) => { if (r.url().includes('all.csv')) urls.push(r.url()); }); await p4.goto(base + '/'); await p4.waitForSelector('#app:not([hidden])'); await p4.reload(); await p4.waitForSelector('#app:not([hidden])');
t('CSV requested with cache-busting query each load', urls.length >= 2 && urls[0] !== urls[1] && /all\.csv\?v=\d+/.test(urls[0]));

// CSV update
const p5 = await ctx.newPage();
await p5.route('**/all.csv*', (r) => r.fulfill({ contentType: 'text/csv', body: '﻿Course,State,Institute,Stipend Year 1,Stipend Year 2,Stipend Year 3,Bond Years,Bond Penalty,BED\nNBE_New_Type_Stipend.pdf,Goa,"Test, Institute ""X""","₹ 1,23,456",,,5,"₹ 9,99,999",12\nNBE_New_Type_Stipend.pdf,Kerala,Other Inst,,,,0,₹ 0,\n' }));
await p5.goto(base + '/#home'); await p5.waitForSelector('#app:not([hidden])');
t('updated CSV: new rows shown', (await p5.textContent('#n')) === '2');
t('updated CSV: type dropdown rebuilt from data (cleaned)', (await p5.$$eval('#course option', (o) => o.map((x) => x.textContent))).join('|') === 'All types|New Type');
t('updated CSV: bond years/penalty/state dropdowns rebuilt', (await p5.$$eval('#bondy option', (o) => o.map((x) => x.value))).join() === ',0,5' && (await p5.$$eval('#state option', (o) => o.length)) === 3);
t('updated CSV: quotes, commas and ₹ formatting parsed', (await p5.textContent('#rows tr:first-child td:nth-child(3)')) === 'Test, Institute "X"');

// ---- responsive ----
const mob = await browser.newContext({ viewport: { width: 375, height: 800 }, isMobile: true }); const mp = await mob.newPage();
await mp.route('https://api.mock/**', (r) => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify({ ok: true, configured: true, missing: [] }) }));
await mp.route('https://accounts.google.com/gsi/client', (r) => r.fulfill({ contentType: 'text/javascript', body: 'window.google={accounts:{id:{initialize(){},renderButton(el){el.innerHTML="<button>Sign in with Google</button>"}}}};' }));
await mp.goto(base + '/'); await mp.waitForSelector('#app:not([hidden])');
const ov = async () => mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
t('mobile home: no page-level horizontal scroll', (await ov()) <= 1, await ov());
await mp.waitForTimeout(900); await mp.screenshot({ path: path.join(root, 'tests', 'mobile.png') }); await page.goto(base + '/#home'); await page.waitForSelector('#app:not([hidden])'); await page.waitForTimeout(900); t('nav highlights Home after returning from Premium', (await page.getAttribute('#nav-home','class')) === 'active' && !(await page.getAttribute('#nav-premium','class')), await page.getAttribute('#nav-premium','class')); await page.screenshot({ path: path.join(root, 'tests', 'desktop.png') });
for (const h of ['premium', 'contact', 'terms']) { await mp.goto(base + '/#' + h); await mp.waitForTimeout(500); t(`mobile ${h}: no horizontal scroll`, (await ov()) <= 1, await ov()); await mp.waitForTimeout(900); await mp.screenshot({ path: path.join(root, 'tests', `mobile-${h}.png`) }); }

const real = errors.filter((e) => !/Failed to load resource.*(404|401|400)/.test(e)); console.log('  console errors:', real.length ? real : 'none');
t('no unexpected console errors', real.length === 0, JSON.stringify(real));
await browser.close(); server.close();
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
