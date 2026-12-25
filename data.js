// College list: parsing, filtering and sorting. Runs ONLY on the server, so visitors never receive the full file.
export const COLS = ['Course', 'State', 'Institute', 'Stipend', 'Bond Years', 'Bond Penalty', 'Beds'];
const NUMERIC = { 3: 1, 4: 1, 5: 1, 6: 1 };
const PER = 50;
const collator = new Intl.Collator(undefined, { numeric: true });

function parseCSV(text) {          // RFC 4180: quoted fields, embedded commas/newlines/quotes, CRLF, BOM
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const rows = [];
  let row = [], f = '', q = false, i = 0;
  while (i < text.length) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i += 2; continue; } q = false; i++; continue; }
      f += c; i++; continue;
    }
    if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else if (c !== '\r') f += c;
    i++;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.filter((r) => !(r.length === 1 && r[0].trim() === ''));
}

const IGNORE = { nbe: 1, bond: 1, stipend: 1 };
function cleanCourse(course) {
  const parts = String(course).replace(/\.pdf\s*$/i, '').split(/[_\s]+/)
    .filter((w) => w && !IGNORE[w.toLowerCase()] && !/^-+$/.test(w))
    .map((w) => (/^di+ploma$/i.test(w) ? 'Diploma' : w));
  while (parts.length && /^\d+$/.test(parts[parts.length - 1])) parts.pop();
  return parts.join(' ');
}

/* Returns the list of 7-column rows, or throws an Error with a readable message. */
export function importCSV(text) {
  const rows = parseCSV(String(text));
  if (rows.length < 2) throw new Error('The file has no data rows.');
  const header = rows[0].map((h) => h.trim());
  const missing = COLS.filter((c) => !header.includes(c));
  if (missing.length) throw new Error('The file is missing columns: ' + missing.join(', ') + '.');
  const idx = COLS.map((c) => header.indexOf(c));
  const out = rows.slice(1).map((r) => {
    const v = idx.map((k) => (r[k] != null ? r[k] : '').trim());
    v[0] = cleanCourse(v[0]);
    return v;
  }).filter((v) => v.some((x) => x !== ''));
  if (!out.length) throw new Error('The file has no usable data rows.');
  return out;
}

function toNum(s) {
  const d = String(s == null ? '' : s).replace(/[^0-9.]/g, '');
  if (d === '' || d === '.') return null;
  const v = parseFloat(d);
  return isNaN(v) ? null : v;
}
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function prepare(rows) {
  return rows.map((raw, i) => {
    const key = (raw[2] + ' ' + raw[1] + ' ' + raw[0]).toLowerCase().replace(/[^a-z0-9]+/g, ' ');
    return { i, raw, num: raw.map((v, j) => (NUMERIC[j] ? toNum(v) : null)), key, ckey: key.replace(/ /g, '') };
  });
}

export function meta(data) {
  const uniq = (l) => [...new Set(l.filter((v) => v !== ''))];
  return {
    total: data.length,
    types: uniq(data.map((r) => r.raw[0])).sort((a, b) => a.localeCompare(b)),
    states: uniq(data.map((r) => r.raw[1])).sort(),
    bondYears: uniq(data.filter((r) => r.num[4] != null).map((r) => String(r.num[4]))).sort((a, b) => a - b),
    penalties: uniq(data.map((r) => r.raw[5])).sort((a, b) => (toNum(a) || 0) - (toNum(b) || 0))
  };
}

/* What a locked row contains: fixed filler. No real value of a locked record ever leaves the server. */
const FILLER = ['Course type', 'State name', 'Institute name hidden for members', '₹ 00,000', '0', '₹ 00,000', '000'];

export function query(data, p, premium) {
  const get = (k) => String(p.get(k) || '').slice(0, 120);
  const toks = norm(get('q')).split(' ').filter(Boolean).slice(0, 12);
  const qc = toks.join('');
  const year = 3;                              // stipend column (same as the previous site behaviour)
  const num = (k) => (get(k) === '' || !isFinite(Number(get(k))) ? null : Number(get(k)));
  const sv = num('stip'), bv = num('bed');
  const fc = get('course'), fs = get('state'), fy = get('bondy'), fp = get('bondp');
  let out = data.filter((r) => {
    if (sv != null && !(r.num[year] != null && r.num[year] > sv)) return false;
    if (bv != null && !(r.num[6] != null && r.num[6] > bv)) return false;
    if (fc !== '' && r.raw[0] !== fc) return false;
    if (fs !== '' && r.raw[1] !== fs) return false;
    if (fy !== '' && r.num[4] !== Number(fy)) return false;
    if (fp !== '' && r.raw[5] !== fp) return false;
    if (toks.length && !toks.every((t) => r.key.includes(t)) && !r.ckey.includes(qc)) return false;
    return true;
  });
  const k = /^[0-6]$/.test(get('sort')) ? Number(get('sort')) : null;
  if (k != null) {
    const asc = get('dir') === 'asc';
    out = out.slice().sort((a, b) => {
      const x = NUMERIC[k] ? a.num[k] : a.raw[k], y = NUMERIC[k] ? b.num[k] : b.raw[k];
      const ex = x == null || x === '', ey = y == null || y === '';
      if (ex || ey) return ex && ey ? a.i - b.i : ex ? 1 : -1;      // empty cells always last
      const c = NUMERIC[k] ? x - y : collator.compare(x.toLowerCase(), y.toLowerCase());
      return (asc ? c : -c) || (a.i - b.i);
    });
  }
  const pages = Math.max(1, Math.ceil(out.length / PER));
  const page = Math.min(Math.max(parseInt(get('page'), 10) || 0, 0), pages - 1);
  return {
    total: out.length, page, pages, premium: !!premium,
    rows: out.slice(page * PER, page * PER + PER).map((r) => {
      // Free preview is every 5th record of the WHOLE list, so filtering or sorting cannot reveal more.
      const locked = !premium && (r.i + 1) % 5 !== 0;
      return locked ? { l: 1, c: FILLER } : { c: r.raw };
    })
  };
}
