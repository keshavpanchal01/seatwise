// Rank analysis. Runs ONLY on the server, on the compact summary built from 1.csv by the owner page (public/pack.js).
// The full rank file is never stored on the website and never sent to a visitor.
const int = (v, max) => Number.isInteger(v) && v >= 0 && v < max;
const strs = (a, max, len) => Array.isArray(a) && a.length > 0 && a.length <= max && a.every((s) => typeof s === 'string' && s.length <= len);
const BANDS = ['10000', '20000', '30000'];
const TYPES = ['ALL', 'MD', 'DNB', 'MS', 'D'];

/* Strict shape check of an uploaded summary. Throws a readable message; nothing is saved if it throws. */
export function validatePack(p) {
  const bad = (w) => { throw new Error('The rank data is not valid (' + w + '). Nothing was changed.'); };
  if (!p || typeof p !== 'object' || p.v !== 1) bad('format');
  if (!int(p.rows, 2000000) || p.rows < 1) bad('row count');
  if (!strs(p.quotas, 100, 200)) bad('quotas');
  if (!strs(p.cats, 100, 200)) bad('categories');
  if (!strs(p.insts, 20000, 600)) bad('institutes');
  if (!strs(p.raws, 2000, 400)) bad('courses');
  if (!Array.isArray(p.mcourses) || !p.mcourses.length || p.mcourses.length > 500 ||
    !p.mcourses.every((c) => c && (c.t === 'M' || c.t === 'D') && typeof c.n === 'string' && c.n.length <= 300)) bad('specialities');
  if (!Array.isArray(p.cells) || !p.cells.length || p.cells.length > 60000) bad('cells');
  for (const x of p.cells) {
    if (!Array.isArray(x) || !int(x[0], p.mcourses.length) || !int(x[1], p.quotas.length) || !int(x[2], p.cats.length) || !(x[3] > 0) || !Array.isArray(x[4]) || !x[4].length || x[4].length > 10) bad('cell');
    for (const e of x[4]) {
      if (!Array.isArray(e) || !(e[0] > 0) || !Array.isArray(e[1]) || !e[1].length || e[1].length % 3) bad('rank');
      for (let i = 0; i < e[1].length; i += 3) if (!int(e[1][i], 2000000) || !int(e[1][i + 1], p.insts.length) || !int(e[1][i + 2], p.raws.length)) bad('record');
    }
  }
  for (const b of BANDS) for (const t of TYPES) {
    const l = p.branches && p.branches[b] && p.branches[b][t];
    if (!Array.isArray(l) || !l.every((e) => Array.isArray(e) && int(e[0], p.mcourses.length) && e[1] > 0)) bad('branch counts');
  }
  return p;
}

export function index(p) {
  const by = p.mcourses.map(() => []);
  for (const x of p.cells) by[x[0]].push(x);
  return { p, by };
}
export const meta = ({ p }) => ({ quotas: p.quotas, cats: p.cats, mcourses: p.mcourses });

/* "0,3,4" -> the set of valid positions. Anything else is ignored. */
export function pick(text, size) {
  const out = new Set();
  for (const s of String(text || '').slice(0, 2000).split(',')) if (/^\d{1,4}$/.test(s) && Number(s) < size) out.add(Number(s));
  return out;
}

/* Closing rank (highest rank) and number of allotments per speciality: used by the Ladder and Demand. */
export function points({ p, by }, qs, cs) {
  const out = [];
  by.forEach((cells, i) => {
    let max = -1, cnt = 0;
    for (const x of cells) if (qs.has(x[1]) && cs.has(x[2])) { cnt += x[3]; if (x[4][0][0] > max) max = x[4][0][0]; }
    if (cnt) out.push({ i, max, cnt });
  });
  return out;
}

/* Cutoff page: closing rank with its records, plus the next 9 highest ranks, for the chosen specialities only. */
export function cutoff({ p, by }, qs, cs, ms) {
  const out = [];
  for (const i of [...ms].sort((a, b) => a - b)) {
    const ranks = new Map();
    let cnt = 0;
    for (const x of by[i]) {
      if (!qs.has(x[1]) || !cs.has(x[2])) continue;
      cnt += x[3];
      for (const [r, h] of x[4]) {
        let a = ranks.get(r);
        if (!a) ranks.set(r, a = []);
        for (let k = 0; k < h.length; k += 3) a.push([h[k], h[k + 1], h[k + 2], x[1], x[2]]);
      }
    }
    const top = [...ranks.keys()].sort((a, b) => b - a).slice(0, 10).map((r) => ({
      rank: r,
      hits: ranks.get(r).sort((a, b) => a[0] - b[0]).map((h) => [p.insts[h[1]], p.raws[h[2]], p.quotas[h[3]], p.cats[h[4]]])
    }));
    out.push({ i, cnt, top });
  }
  return out;
}

/* Branch Analysis: candidates per speciality below a rank limit. */
export function branches({ p }, band, type) {
  return BANDS.includes(band) && TYPES.includes(type) ? p.branches[band][type] : null;
}
