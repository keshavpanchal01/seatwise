(function () {
  'use strict';
  /* ---- Settings: edit config.js, not this file ---- */
  var CFG = window.SEATWISE_CONFIG || {};
  var GOOGLE_CLIENT_ID = CFG.GOOGLE_CLIENT_ID || '437007721003-i8csj3qirbjbgp7d0kjfiso3mevi70q2.apps.googleusercontent.com';
  var API_BASE = String(CFG.API_BASE || '').replace(/\/+$/, '');
  var CONTACT_EMAIL = CFG.CONTACT_EMAIL || 'seatwise01@gmail.com';

  var CSV_URL = './all.csv';
  var PER = 50;
  var COLS = ['Course','State','Institute','Stipend','Bond Years','Bond Penalty','Beds'];
  var NUMERIC = {3:1,4:1,5:1,6:1};
  // first-click direction per column; every column can be reversed with a second click
  var FIRST_DIR = {3:'desc',4:'asc',5:'asc',6:'desc'};

  function $(id){ return document.getElementById(id); }

  /* RFC 4180 parser: quoted fields, embedded commas/newlines/quotes, CRLF, BOM. */
  function parseCSV(text){
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    var rows = [], row = [], f = '', q = false, i = 0, n = text.length, c;
    while (i < n){
      c = text[i];
      if (q){
        if (c === '"'){
          if (text[i+1] === '"'){ f += '"'; i += 2; continue; }
          q = false; i++; continue;
        }
        f += c; i++; continue;
      }
      if (c === '"'){ q = true; i++; }
      else if (c === ','){ row.push(f); f = ''; i++; }
      else if (c === '\r'){ i++; }
      else if (c === '\n'){ row.push(f); rows.push(row); row = []; f = ''; i++; }
      else { f += c; i++; }
    }
    if (f !== '' || row.length){ row.push(f); rows.push(row); }
    return rows.filter(function(r){ return !(r.length === 1 && r[0].trim() === ''); });
  }

  function toNum(s){
    if (s == null) return null;
    var d = String(s).replace(/[^0-9.]/g, '');
    if (d === '' || d === '.') return null;
    var v = parseFloat(d);
    return isNaN(v) ? null : v;
  }

  var DATA = [];   // each: {raw:[9 strings], num:[null|number x9], key:string, ckey:string, type:string}
  var state = { sortKey: null, sortDir: 'desc', page: 0 };

  /* Cleaned course name: the words NBE, Bond, Stipend and the .pdf extension are removed; everything else is kept as written.
     "NBE_DNB_Private__-_Bond_Stipend.pdf" -> "DNB Private". The same value fills the Course column and the Course Type dropdown. */
  var IGNORE_WORDS = { nbe:1, bond:1, stipend:1 };
  function cleanCourse(course){
    var parts = String(course).replace(/\.pdf\s*$/i, '').split(/[_\s]+/).filter(function(w){
      return w && !IGNORE_WORDS[w.toLowerCase()] && !/^-+$/.test(w);
    }).map(function(w){
      return /^di+ploma$/i.test(w) ? 'Diploma' : w;
    });
    while (parts.length && /^\d+$/.test(parts[parts.length - 1])) parts.pop();   // stray file-copy number such as "_1"
    return parts.join(' ');
  }

  function build(rows){
    var header = rows[0].map(function(h){ return h.trim(); });
    var idx = COLS.map(function(name){ return header.indexOf(name); });
    DATA = rows.slice(1).map(function(r){
      var raw = idx.map(function(k){ return (k >= 0 && r[k] != null ? r[k] : '').trim(); });
      raw[0] = cleanCourse(raw[0]);
      var num = raw.map(function(v, j){ return NUMERIC[j] ? toNum(v) : null; });
      var key = (raw[2] + ' ' + raw[1] + ' ' + raw[0]).toLowerCase().replace(/[^a-z0-9]+/g, ' ');
      return { raw: raw, num: num, key: key, ckey: key.replace(/ /g, ''), type: raw[0] };
    }).filter(function(r){ return r.raw.some(function(v){ return v !== ''; }); });
  }

  function norm(s){ return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function esc(s){ return String(s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }

  /* Fill the dropdowns from the loaded CSV so they always match the latest data. */
  function fillSelect(id, items, allLabel){
    var el = $(id), prev = el.value;
    el.innerHTML = '<option value="">' + esc(allLabel) + '</option>' + items.map(function(it){
      return '<option value="' + esc(it[0]) + '">' + esc(it[1]) + '</option>';
    }).join('');
    el.value = items.some(function(it){ return it[0] === prev; }) ? prev : '';
  }
  function uniq(list){ var seen = {}, out = []; list.forEach(function(v){ if (v !== '' && !seen[v]){ seen[v] = 1; out.push(v); } }); return out; }
  function populateFilters(){
    var types = uniq(DATA.map(function(r){ return r.type; })).sort(function(a, b){ return a.localeCompare(b); });
    fillSelect('course', types.map(function(t){ return [t, t]; }), 'All types');
    var states = uniq(DATA.map(function(r){ return r.raw[1]; })).sort();
    fillSelect('state', states.map(function(s){ return [s, s]; }), 'All states');
    var by = uniq(DATA.filter(function(r){ return r.num[4] != null; }).map(function(r){ return String(r.num[4]); })).sort(function(a, b){ return a - b; });
    fillSelect('bondy', by.map(function(v){ return [v, v]; }), 'All');
    var seen = {}, pen = [];
    DATA.forEach(function(r){ if (r.raw[5] !== '' && !seen[r.raw[5]]){ seen[r.raw[5]] = 1; pen.push(r); } });
    pen.sort(function(a, b){ return (toNum(a.raw[5]) || 0) - (toNum(b.raw[5]) || 0); });
    fillSelect('bondp', pen.map(function(r){ return [r.raw[5], r.raw[5]]; }), 'All');
    $('st-i').textContent = DATA.length.toLocaleString('en-IN');
    $('st-s').textContent = states.length;
    $('st-t').textContent = types.length;
    $('stats').hidden = false;
  }

  function filtered(){
    var qn = norm($('q').value);
    var toks = qn.split(' ').filter(Boolean);
    var qc = qn.replace(/ /g, '');
    var yr = 3;
    var sv = $('stip').value === '' ? null : Number($('stip').value);
    var bv = $('bed').value === '' ? null : Number($('bed').value);
    var fc = $('course').value, fs = $('state').value, fy = $('bondy').value, fp = $('bondp').value;
    var out = DATA.filter(function(r){
      if (sv != null && !(r.num[yr] != null && r.num[yr] > sv)) return false;
      if (bv != null && !(r.num[6] != null && r.num[6] > bv)) return false;
      if (fc !== '' && r.type !== fc) return false;
      if (fs !== '' && r.raw[1] !== fs) return false;
      if (fy !== '' && r.num[4] !== Number(fy)) return false;
      if (fp !== '' && r.raw[5] !== fp) return false;
      if (toks.length){
        // substring match anywhere (each word, any order) or the whole query ignoring spaces/punctuation
        var all = true;
        for (var t = 0; t < toks.length; t++) if (r.key.indexOf(toks[t]) === -1){ all = false; break; }
        if (!all && r.ckey.indexOf(qc) === -1) return false;
      }
      return true;
    });
    if (state.sortKey != null){
      var k = state.sortKey, asc = state.sortDir === 'asc', isNum = !!NUMERIC[k];
      out = out.map(function(r, i){ return [r, i]; }).sort(function(a, b){
        var x, y, c;
        if (isNum){
          x = a[0].num[k]; y = b[0].num[k];
          if (x == null && y == null) return a[1] - b[1];
          if (x == null) return 1;          // empty cells always last
          if (y == null) return -1;
          c = x - y;
        } else {
          x = a[0].raw[k]; y = b[0].raw[k];
          if (x === '' && y === '') return a[1] - b[1];
          if (x === '') return 1;
          if (y === '') return -1;
          c = x.toLowerCase().localeCompare(y.toLowerCase(), undefined, { numeric: true });
        }
        return (asc ? c : -c) || (a[1] - b[1]);
      }).map(function(p){ return p[0]; });
    }
    return out;
  }

  function isUserPremium(){
    return !!(P.user && P.user.premium);
  }

  function render(){
    var list = filtered();
    var pages = Math.max(1, Math.ceil(list.length / PER));
    if (state.page >= pages) state.page = pages - 1;
    if (state.page < 0) state.page = 0;
    var slice = list.slice(state.page * PER, state.page * PER + PER);
    var premium = isUserPremium();
    $('n').textContent = list.length.toLocaleString('en-IN');
    $('rows').innerHTML = slice.map(function(r, idx){
      var globalIndex = state.page * PER + idx;
      var locked = !premium && ((globalIndex + 1) % 5 !== 0);
      var cells = r.raw.map(function(v, j){
        var cls = j === 0 ? 'course' : j === 1 ? 'st' : j === 2 ? 'inst' : 'num';
        if (locked && j === 2){
          return '<td class="' + cls + '"><span class="blur-txt">' + esc(v) + '</span><span class="lockbadge" aria-label="Locked — Upgrade to Premium"><span aria-hidden="true">🔒</span> Unlock</span></td>';
        }
        return '<td class="' + cls + '">' + esc(v) + '</td>';
      }).join('');
      return '<tr' + (locked ? ' class="locked" role="button" tabindex="0" title="Click to unlock with Premium"' : '') + '>' + cells + '</tr>';
    }).join('');
    $('pg').textContent = 'Page ' + (state.page + 1) + ' of ' + pages;
    $('prev').disabled = state.page === 0;
    $('next').disabled = state.page >= pages - 1;
    Array.prototype.forEach.call(document.querySelectorAll('#thead th'), function(th){
      var k = Number(th.dataset.k), on = k === state.sortKey;
      th.setAttribute('aria-sort', on ? (state.sortDir === 'asc' ? 'ascending' : 'descending') : 'none');
      th.querySelector('.arr').textContent = on ? (state.sortDir === 'asc' ? '↑' : '↓') : '↕';
    });
  }

  function showError(msg){
    var s = $('status');
    s.className = 'status err';
    s.innerHTML = '<h2>Could not load the college list</h2><p>' + esc(msg) + '</p><button type="button" id="retry">Try again</button>';
    $('app').hidden = true;
    s.hidden = false;
    $('retry').addEventListener('click', load);
  }

  function load(){
    var s = $('status');
    s.className = 'status';
    s.innerHTML = '<div class="spin" aria-hidden="true"></div><h2>Loading the latest data…</h2><p>Fetching the college list.</p>';
    s.hidden = false; $('app').hidden = true;
    // Cache-busting: a fresh query string on every load plus no-store, so a replaced all.csv is always picked up.
    fetch(CSV_URL + '?v=' + Date.now(), { cache: 'no-store' }).then(function(res){
      if (!res.ok) throw new Error('all.csv returned HTTP ' + res.status + '. Make sure it sits next to index.html.');
      return res.text();
    }).then(function(text){
      var rows = parseCSV(text);
      if (rows.length < 2) throw new Error('all.csv has no data rows.');
      var header = rows[0].map(function(h){ return h.trim(); });
      var missing = COLS.filter(function(c){ return header.indexOf(c) === -1; });
      if (missing.length) throw new Error('all.csv is missing columns: ' + missing.join(', ') + '.');
      build(rows);
      if (!DATA.length) throw new Error('all.csv has no usable data rows.');
      populateFilters();
      $('thead').innerHTML = COLS.map(function(c, j){
        return '<th scope="col" data-k="' + j + '" aria-sort="none"' + (j > 2 ? ' class="num"' : '') + '><button type="button" class="sortbtn" data-k="' + j + '" title="Sort by ' + esc(c) + '">' + esc(c) + '<span class="arr" aria-hidden="true">↕</span></button></th>';
      }).join('');
      state.page = 0;
      s.hidden = true; $('app').hidden = false;
      render();
    }).catch(function(err){
      var m = err && err.message ? err.message : String(err);
      if (location.protocol === 'file:') m += ' Browsers block fetch() on file:// pages; serve the folder over http (for example "python3 -m http.server") or deploy it.';
      showError(m);
    });
  }

  ['q','stip','bed'].forEach(function(id){ $(id).addEventListener('input', function(){ state.page = 0; render(); }); });
  ['year','course','state','bondy','bondp'].forEach(function(id){ $(id).addEventListener('change', function(){ state.page = 0; render(); }); });
  $('clear').addEventListener('click', function(){
    ['q','stip','bed','course','state','bondy','bondp'].forEach(function(id){ $(id).value = ''; });
    $('year').value = '3';
    state.sortKey = null; state.sortDir = 'desc'; state.page = 0; render();
  });
  // Column headings are the sort controls: first click uses the natural direction, each further click reverses it.
  $('thead').addEventListener('click', function(e){
    var b = e.target.closest('.sortbtn'); if (!b) return;
    var k = Number(b.dataset.k);
    if (state.sortKey === k) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
    else { state.sortKey = k; state.sortDir = FIRST_DIR[k] || 'asc'; }
    state.page = 0; render();
  });
  $('prev').addEventListener('click', function(){ state.page--; render(); window.scrollTo(0, 0); });
  $('next').addEventListener('click', function(){ state.page++; render(); window.scrollTo(0, 0); });
  $('rows').addEventListener('click', function(e){
    if (e.target.closest('tr.locked')) location.hash = '#premium';
  });
  $('rows').addEventListener('keydown', function(e){
    if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('tr.locked')){
      e.preventDefault();
      location.hash = '#premium';
    }
  });

  /* Auto-scroll the table sideways when the mouse is near its left or right edge. */
  (function(){
    var wrap = document.querySelector('.tablewrap');
    var ZONE = 90, MAXSPEED = 14, dir = 0, speed = 0, raf = 0;
    function step(){
      if (!dir){ raf = 0; return; }
      wrap.scrollLeft += dir * speed;
      raf = requestAnimationFrame(step);
    }
    function stop(){ dir = 0; speed = 0; }
    wrap.addEventListener('mousemove', function(e){
      var r = wrap.getBoundingClientRect();
      var x = e.clientX - r.left;
      if (x < ZONE){ dir = -1; speed = Math.max(1, MAXSPEED * (ZONE - Math.max(x, 0)) / ZONE); }
      else if (x > r.width - ZONE){ dir = 1; speed = Math.max(1, MAXSPEED * (ZONE - Math.max(r.width - x, 0)) / ZONE); }
      else { stop(); return; }
      if (!raf) raf = requestAnimationFrame(step);
    });
    wrap.addEventListener('mouseleave', stop);
  })();

  /* ---- Local pages and hash routing (no external navigation) ---- */
  var UPDATED = '14 November 2026';

  /* ---- Premium: Google sign-in + Razorpay, verified by the backend (with direct Google Sign-In fallback when API_BASE is unset) ---- */
  var P = { token: null, user: null, msg: '', cls: '', busy: false, ready: false, health: null };
  try { P.token = localStorage.getItem('sw_session'); } catch (e) {}
  function saveToken(t){ P.token = t; try { if (t) localStorage.setItem('sw_session', t); else localStorage.removeItem('sw_session'); } catch (e) {} }
  function loadLocalUser(){
    try { var raw = localStorage.getItem('sw_local_user'); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function saveLocalUser(u){
    try {
      if (u) {
        localStorage.setItem('sw_local_user', JSON.stringify(u));
        if (u.sub && u.username) localStorage.setItem('sw_uname_' + u.sub, u.username);
      } else {
        localStorage.removeItem('sw_local_user');
      }
    } catch (e) {}
  }
  function decodeJwt(token){
    try {
      var b64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      var json = decodeURIComponent(atob(b64).split('').map(function(c){
        return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
      }).join(''));
      return JSON.parse(json);
    } catch (e) { return null; }
  }
  function loadScript(src){
    return new Promise(function(resolve, reject){
      if (document.querySelector('script[src="' + src + '"]')) { resolve(); return; }
      var s = document.createElement('script'); s.src = src; s.async = true;
      s.onload = resolve; s.onerror = function(){ reject(new Error('Could not load ' + src.split('/')[2] + '. Check your connection or ad-blocker.')); };
      document.head.appendChild(s);
    });
  }
  function api(path, body){
    if (!API_BASE) return Promise.reject(new Error('The Premium payment backend is not connected yet. Set API_BASE in config.js after deploying the Cloudflare Worker.'));
    var opts = { method: body === undefined ? 'GET' : 'POST', headers: {} };
    if (P.token) opts.headers['Authorization'] = 'Bearer ' + P.token;
    if (body !== undefined){ opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    return fetch(API_BASE + path, opts).then(function(res){
      return res.json().catch(function(){ return {}; }).then(function(j){
        if (res.status === 401 && P.token){ saveToken(null); P.user = null; }
        if (!res.ok) { var e = new Error(j.error || ('Request failed (' + res.status + ')')); e.status = res.status; throw e; }
        return j;
      });
    }, function(){
      throw new Error('Could not reach the Premium server. Check API_BASE in config.js and that the Worker allows this website (ALLOWED_ORIGIN).');
    });
  }
  function setMsg(m, cls){ P.msg = m || ''; P.cls = cls || ''; if (currentRoute() === 'premium') renderPremium(); }
  function refreshUser(){
    if (!API_BASE){
      P.user = loadLocalUser();
      P.ready = true;
      if (currentRoute() === 'premium') renderPremium();
      if (DATA.length) render();
      return Promise.resolve();
    }
    var h = fetch(API_BASE + '/').then(function(r){ return r.json(); }).then(function(j){
      P.health = j; if (j && j.configured === false) P.msg = 'The Premium server is missing settings: ' + j.missing.join(', ') + '.', P.cls = 'err';
    }).catch(function(){ P.msg = 'Could not reach the Premium server. Check API_BASE in config.js and the Worker address.'; P.cls = 'err'; });
    var u = P.token ? api('/me').then(function(j){ P.user = j.user; }).catch(function(){ P.user = null; }) : Promise.resolve();
    return Promise.all([h, u]).then(function(){ P.ready = true; if (currentRoute() === 'premium') renderPremium(); if (DATA.length) render(); });
  }
  function onGoogle(resp){
    if (!API_BASE){
      var payload = decodeJwt(resp && resp.credential);
      if (!payload || !payload.email){ setMsg('Sign-in failed: Invalid Google credential.', 'err'); return; }
      var savedName = '';
      try { savedName = localStorage.getItem('sw_uname_' + payload.sub) || ''; } catch (e) {}
      P.user = { sub: payload.sub, email: payload.email, name: payload.name || '', username: savedName, premium: false };
      saveLocalUser(P.user);
      setMsg('Signed in with Google.', 'ok');
      if (DATA.length) render();
      return;
    }
    setMsg('Signing you in…');
    api('/auth/google', { credential: resp.credential }).then(function(j){
      saveToken(j.token); P.user = j.user; setMsg(''); if (DATA.length) render();
    }).catch(function(e){ setMsg('Sign-in failed: ' + e.message, 'err'); });
  }
  function mountGoogle(){
    if (!$('gbtn')) return;
    loadScript('https://accounts.google.com/gsi/client').then(function(){
      if (!window.google || !google.accounts || !$('gbtn')) return;
      google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: onGoogle });
      google.accounts.id.renderButton($('gbtn'), { theme: 'filled_black', size: 'large', text: 'signin_with', shape: 'pill', width: 280 });
    }).catch(function(e){ setMsg(e.message, 'err'); });
  }
  function signOut(){
    saveToken(null); saveLocalUser(null); P.user = null; P.msg = ''; P.cls = '';
    try { if (window.google && google.accounts) google.accounts.id.disableAutoSelect(); } catch (e) {}
    renderPremium();
    if (DATA.length) render();
  }
  function saveUsername(){
    var v = $('uname').value.trim();
    if (!/^[A-Za-z0-9_]{3,20}$/.test(v)){ setMsg('Username must be 3 to 20 characters: letters, numbers or underscore.', 'err'); return; }
    if (!API_BASE){
      if (!P.user) return;
      P.user.username = v;
      saveLocalUser(P.user);
      setMsg('Username saved.', 'ok');
      return;
    }
    api('/username', { username: v }).then(function(j){ P.user = j.user; setMsg('Username saved.', 'ok'); if (DATA.length) render(); if (!P.user.premium) buy(); })
      .catch(function(e){ setMsg(e.message, 'err'); });
  }
  function buy(){
    if (P.busy) return;
    if (!API_BASE){
      setMsg('Payment checkout requires the Cloudflare Worker backend (set API_BASE in config.js per DEPLOYMENT.md).', 'err');
      return;
    }
    P.busy = true; setMsg('Opening secure checkout…');
    var done = function(){ P.busy = false; };
    Promise.all([api('/order', {}), loadScript('https://checkout.razorpay.com/v1/checkout.js')]).then(function(r){
      var o = r[0];
      var rzp = new Razorpay({
        key: o.key_id, amount: o.amount, currency: o.currency, order_id: o.order_id,
        name: 'Seatwise', description: 'Premium membership',
        prefill: { email: P.user && P.user.email ? P.user.email : '' },
        theme: { color: '#8b7cff' },
        handler: function(res){
          setMsg('Payment received. Verifying with our server…');
          api('/verify', { razorpay_order_id: res.razorpay_order_id, razorpay_payment_id: res.razorpay_payment_id, razorpay_signature: res.razorpay_signature })
            .then(function(j){ P.user = j.user; done(); setMsg('Payment verified. You are now a Premium member.', 'ok'); if (DATA.length) render(); })
            .catch(function(e){ done(); setMsg('We could not verify your payment (' + e.message + '). Premium has not been activated. If money was debited, write to ' + CONTACT_EMAIL + ' with payment ID ' + res.razorpay_payment_id + '.', 'err'); });
        },
        modal: { ondismiss: function(){ done(); setMsg('Checkout closed. Premium has not been activated.'); } }
      });
      rzp.on('payment.failed', function(res){
        done(); var d = res && res.error && res.error.description ? res.error.description : 'The payment did not go through.';
        setMsg('Payment failed: ' + d + ' Premium has not been activated.', 'err');
      });
      setMsg(''); rzp.open();
    }).catch(function(e){ done(); setMsg(e.message, 'err'); });
  }
  function renderPremium(){
    var el = $('page'); if (!el || currentRoute() !== 'premium') return;
    var plan = '<div class="plan"><div class="tag">Membership</div><div class="price">₹10</div><p class="once">One-time payment</p></div>';
    var act, u = P.user;
    if (!P.ready){
      act = '<p>Loading…</p>';
    } else if (!u){
      act = '<div id="gbtn" style="min-height:44px"></div>';
    } else if (!u.username){
      act = '<h2>Step 2: Choose your username</h2><p>Signed in as ' + esc(u.email) + '.</p>' +
        '<div class="field"><label for="uname">Username</label><input id="uname" type="search" autocomplete="off" maxlength="20" placeholder="3 to 20 letters, numbers or _"></div>' +
        '<div class="row"><button class="btn" type="button" id="usave">Save username</button><button class="btn sec" type="button" id="sout">Sign out</button></div>';
    } else {
      act = '<div class="profile"><div class="avatar" aria-hidden="true">' + esc(u.username.charAt(0).toUpperCase()) + '</div><div><div class="who"><span>' + esc(u.username) + '</span>' +
        (u.premium ? '<span class="tick" title="Verified Premium member" aria-label="Verified Premium member">✓</span>' : '') + '</div><div class="email">' + esc(u.email) + '</div></div></div>';
      if (u.premium) act += '<div class="badge ok">✓ Verified Premium member</div><p>Your membership is linked to your Google account and is restored automatically when you sign in again.</p>';
      else act += '<div class="row"><button class="btn big" type="button" id="buy">Buy Premium ₹10</button></div>';
      act += '<div class="row"><button class="btn sec" type="button" id="sout">Sign out</button></div>';
    }
    el.innerHTML = '<span class="eyebrow"><i></i>Membership</span><h1>Premium</h1>' +
      '<div class="pcard">' + plan + '<div class="pact">' + act + '<div class="msg ' + P.cls + '" role="status" aria-live="polite">' + esc(P.msg) + '</div></div></div>';
    if (P.ready && !u) mountGoogle();
    if ($('sout')) $('sout').addEventListener('click', signOut);
    if ($('usave')) { $('usave').addEventListener('click', saveUsername); $('uname').addEventListener('keydown', function(e){ if (e.key === 'Enter') saveUsername(); }); }
    if ($('buy')) $('buy').addEventListener('click', buy);
  }

  function policy(title, sub, sections){
    return '<div class="doc"><h1>' + title + '</h1><p class="sub">' + sub + '</p>' + sections.map(function(s){
      return '<h2>' + s[0] + '</h2>' + s[1].map(function(p){
        return p.charAt(0) === '*' ? '<ul>' + p.slice(1).split('|').map(function(li){ return '<li>' + li + '</li>'; }).join('') + '</ul>' : '<p>' + p + '</p>';
      }).join('');
    }).join('') + '<p class="upd">Last updated: ' + UPDATED + '</p></div>';
  }
  var MAIL = '<a href="mailto:' + CONTACT_EMAIL + '">' + CONTACT_EMAIL + '</a>';

  var PAGES = {
    contact: { title: 'Contact', html: function(){
      return '<div class="contact"><div class="ico" aria-hidden="true">🩺</div><h1>Contact</h1><p>Questions, corrections or feedback? Write to us at the address below.</p>' +
        '<a class="mail" href="mailto:' + CONTACT_EMAIL + '">' + CONTACT_EMAIL + '</a></div>';
    }},
    premium: { title: 'Premium', wide: true, html: function(){ return ''; }},
    terms: { title: 'Terms and Conditions', html: function(){ return policy('Terms and Conditions', 'Please read these terms before using Seatwise.', [
      ['1. About Seatwise', ['Seatwise is a digital information website that lets NEET PG candidates search, filter and compare institutes by details such as stipend, bond, bond penalty and bed count. By using the website you agree to these Terms and Conditions. If you do not agree, please do not use it.']],
      ['2. Eligibility', ['The listings are free for anyone to browse. To create a Premium account you must be at least 18 years old, or use the website under the supervision of a parent or guardian, and be legally able to enter into a contract under the Indian Contract Act, 1872. You must have a valid Google account.']],
      ['3. Your responsibilities', ['*Provide accurate information when signing in and choosing a username.|Keep access to your Google account secure. Activity under your account is your responsibility.|Choose a username that is lawful and not offensive or misleading, and does not impersonate another person.|Do not misuse the website, including attempting to bypass payment, tamper with premium status, interfere with its operation, or access it by automated means at scale.|Do not copy, scrape, resell or republish the data in bulk without our written permission.']],
      ['4. Use of the website', ['You may use Seatwise for personal, non-commercial research about your own admission choices. We may change, suspend or withdraw any part of the website at any time, and we may suspend or remove an account that breaks these terms.']],
      ['5. Premium membership and payments', ['Premium membership is offered for a payment shown on the Premium page (currently ₹10), made through the Razorpay payment gateway. Premium status is activated only after the payment has been verified by our server and is linked to the Google account used to buy it. Payments are governed by our <a href="#refunds">Cancellation and Refund Policy</a>.']],
      ['6. Intellectual property', ['The Seatwise name, website design, layout and the way the information is compiled and presented belong to Seatwise. Underlying figures originate from published stipend and bond documents of the respective institutes and authorities, which remain the property of their respective owners. You receive a limited, personal, non-transferable licence to use the website; no other rights are granted.']],
      ['7. Accuracy and disclaimer', ['The information is compiled from published stipend and bond documents and may contain errors, omissions or be out of date. Seatwise is an independent information service. It is not affiliated with, endorsed by or acting for the National Board of Examinations in Medical Sciences, the National Medical Commission, any government or any institute. Always confirm details with the institute and the official notification before making any admission, financial or career decision. The website is provided on an "as is" and "as available" basis without warranties of any kind, to the extent permitted by law.']],
      ['8. Limitation of liability', ['To the extent permitted by applicable law, Seatwise will not be liable for any indirect, incidental or consequential loss, or for any loss arising from decisions made on the basis of the information on the website, or from interruptions or errors in the service. Nothing in these terms excludes any right you have under the Consumer Protection Act, 2019 or any other law that cannot be excluded.']],
      ['9. Third-party services', ['Sign-in is provided by Google and payments by Razorpay. Their own terms and privacy policies apply to your use of those services. See our <a href="#privacy">Privacy Policy</a>.']],
      ['10. Changes to these terms', ['We may update these terms from time to time. The date above shows when they were last changed. Continued use of the website after a change means you accept the updated terms.']],
      ['11. Governing law', ['These terms are governed by the laws of India. Disputes will be subject to the jurisdiction of the competent courts in India.']],
      ['12. Contact', ['Questions about these terms: ' + MAIL + '.']]
    ]); }},
    privacy: { title: 'Privacy Policy', html: function(){ return policy('Privacy Policy', 'How Seatwise collects, uses and protects your information.', [
      ['1. Overview', ['This policy explains what personal data Seatwise handles and why. We handle it in line with the Information Technology Act, 2000 and the Digital Personal Data Protection Act, 2023, and we collect only what is needed to run the website and Premium membership.']],
      ['2. Browsing the listings', ['The institute listings run in your browser. Your searches, filters and sorting choices stay in your browser and are not sent to us or stored.']],
      ['3. Information we collect when you use Premium', ['*Google sign-in data: your email address, your Google account identifier and, if provided, your name. We use Google Sign-In only to identify you; we do not receive your Google password and we do not access your contacts, Gmail, Drive or other Google data.|Username: the name you choose on the Premium page.|Premium status: whether your membership is verified, the time of activation, and the Razorpay order and payment reference numbers.|Basic technical logs: such as IP address and browser type, which our hosting and backend providers may record for security and reliability.']],
      ['4. Payment information', ['Payments are processed by Razorpay. Your card, UPI, net banking or wallet details are entered on Razorpay\'s checkout and are never received or stored by Seatwise. We receive only confirmation of the payment and its reference numbers.']],
      ['5. How we use your information', ['*To sign you in and keep you signed in.|To show your username and apply your Premium status.|To verify payments and restore your Premium membership when you sign in again with the same Google account.|To respond to messages sent to us, and to detect and prevent misuse or fraud.']],
      ['6. Cookies and local storage', ['Seatwise does not use advertising or analytics cookies. After you sign in, a sign-in token is kept in your browser\'s local storage so that you stay signed in; it is removed when you sign out. Google and Razorpay may set their own cookies or similar technologies when their sign-in or checkout appears, under their own policies.']],
      ['7. Where your data is stored', ['Account and Premium records are stored with our backend provider, Cloudflare, which may process data on servers located outside India. We keep this data only as long as your account exists or as needed to meet legal, accounting and dispute-resolution requirements.']],
      ['8. Third-party services', ['*Google LLC (Google Sign-In)|Razorpay Software Private Limited (payments)|Cloudflare, Inc. (backend hosting and storage)|The provider that hosts this website (for example GitHub Pages), which may keep standard server logs']],
      ['9. Sharing', ['We do not sell your personal data. We share it only with the service providers above as needed to run the website, or where the law requires.']],
      ['10. Your rights', ['Subject to applicable law, you may ask us to give you a summary of the personal data we hold about you, correct it, or erase it, and you may withdraw your consent at any time. You may also nominate another person to exercise these rights for you. To make a request, write to ' + MAIL + ' from the email address linked to your account. Erasing your account will also remove your Premium status. If you are not satisfied with our response, you may complain to the Data Protection Board of India once it is operational.']],
      ['11. Security', ['Payment confirmation and Premium status are checked and stored on our server, not in your browser. No system is completely secure, so we cannot guarantee absolute security.']],
      ['12. Children', ['Premium accounts are meant for adults. We do not knowingly collect personal data from children.']],
      ['13. Changes and grievances', ['We may update this policy and will change the date above when we do. For privacy questions or grievances, write to ' + MAIL + '.']]
    ]); }},
    refunds: { title: 'Cancellation and Refund Policy', html: function(){ return policy('Cancellation and Refund Policy', 'Payments, cancellations and refunds for Seatwise Premium.', [
      ['1. What you pay for', ['Browsing the institute listings is free. Premium membership is a digital service purchased through a single payment of ₹10 (Indian Rupees) on the Premium page.']],
      ['2. How payment works', ['*Payments are made through Razorpay using the methods Razorpay offers at checkout, such as UPI, cards, net banking and wallets.|The amount charged is exactly the price shown on the Premium page.|Premium is activated only after our server verifies the payment with Razorpay. Until then, no membership is granted.|Your membership is linked to the Google account you were signed in with when paying.']],
      ['3. Cancellation', ['You can cancel before paying by closing the checkout window; nothing is charged and no membership is activated. Because Premium is a digital service that is activated as soon as payment is verified, it cannot be cancelled for a refund once activated, except as set out below.']],
      ['4. Refund eligibility', ['We will refund a payment in these cases:', '*You were charged more than once for the same purchase (duplicate payment).|Money was debited from your account but Premium was not activated on your account.|A payment was taken in error because of a technical fault on our side.', 'We do not offer refunds for a change of mind after Premium has been activated. This does not affect any right you have under the Consumer Protection Act, 2019 or other applicable law.']],
      ['5. How to request a refund', ['Write to ' + MAIL + ' from your registered email address and include the Razorpay payment ID (shown on your payment receipt or bank message), the date of payment and a short description of the problem. We may ask for additional details to confirm the payment.']],
      ['6. Refund processing', ['Approved refunds are returned to the original payment method through Razorpay. Once we initiate a refund, the time it takes to appear depends on your bank or payment provider, and is typically a few working days. If a refund is issued, Premium status linked to that payment will be removed.']],
      ['7. Questions', ['For anything about payments or refunds, write to ' + MAIL + '.']]
    ]); }},
    shipping: { title: 'Shipping and Exchange Policy', html: function(){ return policy('Shipping and Exchange Policy', 'Delivery of Seatwise services.', [
      ['1. Digital platform only', ['Seatwise is a digital information platform. We do not sell, ship or deliver any physical products, so physical shipping, delivery charges and exchanges of goods do not apply.']],
      ['2. How Premium is delivered', ['Premium membership is delivered electronically. Once your payment is verified, Premium status is applied to your account immediately and a verification tick appears beside your username on the Premium page. No physical item or document is sent to you.']],
      ['3. Exchanges', ['Because nothing physical is supplied, there is nothing to exchange. Premium membership cannot be exchanged or transferred to another account. Refunds, where applicable, are covered by our <a href="#refunds">Cancellation and Refund Policy</a>.']],
      ['4. If Premium does not appear', ['If you have paid but Premium does not show after signing in with the same Google account, write to ' + MAIL + ' with your Razorpay payment ID and we will look into it.']]
    ]); }}
  };

  function currentRoute(){ return (location.hash || '#home').replace(/^#/, ''); }

  function route(){
    var h = currentRoute();
    var tool = h === 'cutoff' || h === 'ladder' || h === 'demand' || h === 'analysis';
    if (tool){
      $('home').hidden = true;
      $('page').hidden = true;
      $('nav-home').classList.remove('active');
      $('nav-premium').classList.remove('active');
      $('nav-contact').classList.remove('active');
      return;
    }
    var p = PAGES.hasOwnProperty(h) ? PAGES[h] : null;
    $('home').hidden = !!p;
    $('page').hidden = !p;
    $('nav-home').classList.toggle('active', !p);
    $('nav-premium').classList.toggle('active', h === 'premium');
    $('nav-contact').classList.toggle('active', h === 'contact');
    if (p){
      var pg = $('page');
      pg.className = 'page' + (p.wide ? ' wide' : '');
      pg.style.animation = 'none'; void pg.offsetWidth; pg.style.animation = '';
      pg.innerHTML = p.html();
      document.title = p.title + ' — Seatwise';
      if (h === 'premium') renderPremium();
    } else {
      document.title = 'Seatwise — NEET PG institute information';
    }
    window.scrollTo(0, 0);
  }

  window.addEventListener('hashchange', route);
  route();
  load();
  refreshUser();
})();
