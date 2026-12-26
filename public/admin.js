/* Owner page. It holds no secrets: the server checks every request. */
import { buildPack } from './pack.js';

const CFG = window.SEATWISE_CONFIG || {};
const $ = (id) => document.getElementById(id);
const say = (t) => { $('msg').textContent = t; };

function call(path, opts = {}) {
  opts.credentials = 'same-origin';
  opts.cache = 'no-store';
  opts.headers = Object.assign({ 'X-Admin-Key': $('key').value }, opts.headers || {});
  return fetch('/api' + path, opts).then((r) => r.json().catch(() => ({})).then((j) => {
    if (!r.ok) { const e = new Error(j.error || ('Request failed (' + r.status + ')')); e.status = r.status; throw e; }
    return j;
  }));
}
const post = (path, type, body) => call(path, { method: 'POST', headers: { 'Content-Type': type }, body });

function item(list, text, button, onClick) {
  const li = document.createElement('li');
  li.textContent = text;
  if (button) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = button; b.addEventListener('click', onClick);
    li.appendChild(b);
  }
  $(list).appendChild(li);
}
const when = (t) => new Date(t).toLocaleString('en-IN');
function show(v) {
  $('panel').hidden = false;
  $('versions').textContent = '';
  $('log').textContent = '';
  if (!v.versions.length) item('versions', 'Nothing uploaded yet. Upload both files.');
  v.versions.forEach((x) => {
    const live = v.live[x.kind] === x.id;
    const name = x.kind === 'list' ? 'College list' : 'Rank file';
    item('versions', `${name} · ${x.records.toLocaleString('en-IN')} records · ${when(x.created)}${live ? ' · LIVE' : ''}`, live ? null : 'Roll back to this', () => {
      if (!confirm(`Make this older ${name.toLowerCase()} live again?`)) return;
      post('/admin/rollback', 'application/json', JSON.stringify({ id: x.id })).then((r) => { show(r); say('Rolled back.'); }).catch(fail);
    });
  });
  v.log.forEach((e) => item('log', when(e.ts) + ' · ' + e.event + (e.detail ? ' · ' + e.detail : '')));
}
function fail(e) { say(e.message); }

$('open').addEventListener('click', () => { say('Checking…'); call('/admin/status').then((v) => { show(v); say(''); }).catch(fail); });

function send(kind, body, type) {
  say('Uploading…');
  return post('/admin/dataset?kind=' + kind, type, body).catch((e) => {
    if (e.status === 409 && confirm(e.message)) return post('/admin/dataset?kind=' + kind + '&confirm=yes', type, body);
    throw e;
  }).then((v) => { show(v); say('Updated. The website is using the new file now.'); });
}
$('upload').addEventListener('click', () => {
  const f = $('file').files[0];
  if (!f) return say('Choose a file first.');
  if (f.size > 900000) return say('all.csv must be smaller than 900 KB.');
  f.text().then((text) => send('list', text, 'text/csv')).catch(fail);
});
$('uploadranks').addEventListener('click', () => {
  const f = $('rankfile').files[0];
  if (!f) return say('Choose a file first.');
  if (f.size > 40e6) return say('That file is too large.');
  say('Checking the file in your browser…');
  f.text().then((text) => {
    const { pack, report } = buildPack(text);       // the full file never leaves your computer
    const notes = [`${report.rows.toLocaleString('en-IN')} records read.`];
    if (report.skipped) notes.push(`${report.skipped} rows will be skipped (bad rank or missing quota, category or course).`);
    if (report.unknownCourses.length) notes.push(`New course names: ${report.unknownCourses.slice(0, 5).join('; ')}`);
    if (!confirm(notes.join('\n') + '\n\nUpload?')) return say('Cancelled. Nothing was changed.');
    return send('ranks', JSON.stringify(pack), 'application/json');
  }).catch(fail);
});
$('erase').addEventListener('click', () => {
  const email = $('email').value.trim();
  if (!email || !confirm('Delete the account for ' + email + '? This cannot be undone.')) return;
  post('/admin/erase', 'application/json', JSON.stringify({ email })).then((v) => { show(v); $('email').value = ''; say('Account deleted.'); }).catch(fail);
});

const s = document.createElement('script');
s.src = 'https://accounts.google.com/gsi/client';
s.onload = () => {
  google.accounts.id.initialize({ client_id: CFG.GOOGLE_CLIENT_ID, callback: (res) => {
    post('/auth/google', 'application/json', JSON.stringify({ credential: res.credential }))
      .then((j) => say('Signed in as ' + j.user.email + '. Now enter your passphrase.')).catch(fail);
  } });
  google.accounts.id.renderButton($('gbtn'), { theme: 'filled_black', size: 'large', shape: 'pill', width: 280 });
};
document.head.appendChild(s);
