(function () {
  'use strict';
  /* ---- Settings: edit config.js, not this file ---- */
  var CFG = window.SEATWISE_CONFIG || {};
  var GOOGLE_CLIENT_ID = CFG.GOOGLE_CLIENT_ID || '437007721003-i8csj3qirbjbgp7d0kjfiso3mevi70q2.apps.googleusercontent.com';
  var API_BASE = String(CFG.API_BASE || '/api').replace(/\/+$/, '');
  var CONTACT_EMAIL = CFG.CONTACT_EMAIL || 'seatwise01@gmail.com';

  var COLS = ['Course','State','Institute','Stipend','Bond Years','Bond Penalty','Beds'];
  // first-click direction per column; every column can be reversed with a second click
  var FIRST_DIR = {3:'desc',4:'asc',5:'asc',6:'desc'};

  function $(id){ return document.getElementById(id); }

  var META = null, VIEW = null, seq = 0, timer = 0;   // the list itself stays on the server
  var PRICING = null;
  var state = { sortKey: null, sortDir: 'desc', page: 0 };

  function esc(s){ return String(s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }

  /* Fill the dropdowns from the loaded CSV so they always match the latest data. */
  function fillSelect(id, items, allLabel){
    var el = $(id), prev = el.value;
    el.innerHTML = '<option value="">' + esc(allLabel) + '</option>' + items.map(function(it){
      return '<option value="' + esc(it[0]) + '">' + esc(it[1]) + '</option>';
    }).join('');
    el.value = items.some(function(it){ return it[0] === prev; }) ? prev : '';
  }
  function populateFilters(){
    function pairs(list){ return list.map(function(v){ return [v, v]; }); }
    fillSelect('course', pairs(META.types), 'All types');
    fillSelect('state', pairs(META.states), 'All states');
    fillSelect('bondy', pairs(META.bondYears), 'All');
    fillSelect('bondp', pairs(META.penalties), 'All');
    $('st-i').textContent = META.total.toLocaleString('en-IN');
    $('st-s').textContent = META.states.length;
    $('st-t').textContent = META.types.length;
    $('stats').hidden = false;
  }

  function draw(){
    var v = VIEW;
    state.page = v.page;
    $('n').textContent = v.total.toLocaleString('en-IN');
    $('rows').innerHTML = v.rows.map(function(r){
      var locked = !!r.l;
      var cells = r.c.map(function(val, j){
        var cls = j === 0 ? 'course' : j === 1 ? 'st' : j === 2 ? 'inst' : 'num';
        if (locked && j === 2){
          return '<td class="' + cls + '"><span class="blur-txt">' + esc(val) + '</span><span class="lockbadge" aria-label="Locked — Upgrade to Premium"><span aria-hidden="true">🔒</span> Unlock</span></td>';
        }
        return '<td class="' + cls + '">' + esc(val) + '</td>';
      }).join('');
      return '<tr' + (locked ? ' class="locked" role="button" tabindex="0" title="Click to unlock with Premium"' : '') + '>' + cells + '</tr>';
    }).join('');
    $('pg').textContent = 'Page ' + (v.page + 1) + ' of ' + v.pages;
    $('prev').disabled = v.page === 0;
    $('next').disabled = v.page >= v.pages - 1;
    Array.prototype.forEach.call(document.querySelectorAll('#thead th'), function(th){
      var k = Number(th.dataset.k), on = k === state.sortKey;
      th.setAttribute('aria-sort', on ? (state.sortDir === 'asc' ? 'ascending' : 'descending') : 'none');
      th.querySelector('.arr').textContent = on ? (state.sortDir === 'asc' ? '↑' : '↓') : '↕';
    });
  }

  function getJSON(path){
    return fetch(API_BASE + path, { cache: 'no-store', credentials: 'same-origin' }).then(function(res){
      return res.json().catch(function(){ return {}; }).then(function(j){
        if (!res.ok) throw new Error(j.error || ('Request failed (' + res.status + ').'));
        return j;
      });
    });
  }

  /* Ask the server for the visible page. Only the newest answer is shown. */
  function render(){
    if (!META) return Promise.resolve();
    var mine = ++seq, q = new URLSearchParams();
    ['q','year','stip','bed','course','state','bondy','bondp'].forEach(function(id){ if ($(id).value !== '') q.set(id, $(id).value); });
    if (state.sortKey != null){ q.set('sort', state.sortKey); q.set('dir', state.sortDir); }
    q.set('page', state.page);
    return getJSON('/data?' + q.toString()).then(function(v){ if (mine === seq){ VIEW = v; draw(); } })
      .catch(function(e){ if (mine === seq) showError(e.message); });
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
    getJSON('/data/meta').then(function(m){
      META = m;
      populateFilters();
      $('thead').innerHTML = COLS.map(function(c, j){
        return '<th scope="col" data-k="' + j + '" aria-sort="none"' + (j > 2 ? ' class="num"' : '') + '><button type="button" class="sortbtn" data-k="' + j + '" title="Sort by ' + esc(c) + '">' + esc(c) + '<span class="arr" aria-hidden="true">↕</span></button></th>';
      }).join('');
      state.page = 0;
      s.hidden = true; $('app').hidden = false;
      return render();
    }).catch(function(err){
      showError(err && err.message ? err.message : String(err));
    });
  }

  ['q','stip','bed'].forEach(function(id){ $(id).addEventListener('input', function(){ state.page = 0; clearTimeout(timer); timer = setTimeout(render, 300); }); });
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
  var UPDATED = '26 December 2026';

  /* ---- Premium: Google sign-in + Razorpay. All checks happen on the server; the session is an HttpOnly cookie. ---- */
  var P = { user: null, msg: '', cls: '', busy: false, ready: false };
  try { localStorage.removeItem('sw_session'); localStorage.removeItem('sw_local_user'); } catch (e) {}
  function rupees(paise){ return '₹' + (paise / 100).toLocaleString('en-IN'); }
  function priceText(){ return PRICING ? rupees(PRICING.price) : '₹499'; }
  function priceHtml(){             // ₹999 (struck through) then the price actually charged
    var mrp = PRICING ? PRICING.mrp : 99900, price = PRICING ? PRICING.price : 49900;
    var was = CFG.SHOW_REFERENCE_PRICE !== false && mrp > price ? '<s class="was"><span class="sr">Original price </span>' + rupees(mrp) + '</s> ' : '';
    return was + '<span class="now">' + priceText() + '</span>';
  }
  function loadPricing(){
    return getJSON('/config').then(function(p){
      PRICING = p;
      if (currentRoute() === 'premium') renderPremium();
      else if (currentRoute() === 'terms' || currentRoute() === 'refunds') route();
    }).catch(function(){});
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
    var opts = { method: body === undefined ? 'GET' : 'POST', headers: {}, credentials: 'same-origin', cache: 'no-store' };
    if (body !== undefined){ opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    return fetch(API_BASE + path, opts).then(function(res){
      return res.json().catch(function(){ return {}; }).then(function(j){
        if (res.status === 401){ P.user = null; }
        if (!res.ok) { var e = new Error(j.error || ('Request failed (' + res.status + ')')); e.status = res.status; throw e; }
        return j;
      });
    }, function(){
      throw new Error('Could not reach the Premium server. Please check your connection and try again.');
    });
  }
  function announce(){ window.dispatchEvent(new CustomEvent('sw:user', { detail: { premium: !!(P.user && P.user.premium), signedIn: !!P.user } })); }
  var RECEIPTS = null;
  function loadReceipts(){
    if (RECEIPTS !== null || !P.user || !P.user.premium) return;
    RECEIPTS = [];
    api('/receipts').then(function(j){ RECEIPTS = j.payments; if (RECEIPTS.length) renderPremium(); }).catch(function(){ RECEIPTS = null; });
  }
  function receiptsHtml(){
    if (!RECEIPTS || !RECEIPTS.length) return '';
    return RECEIPTS.map(function(r){
      return '<div class="note receipt"><b>Payment receipt</b><br>Seatwise Premium · ' + rupees(r.amount) + ' · ' + esc(new Date(r.verified_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })) +
        (r.refunded_at ? ' · Refunded' : '') + '<br>Payment ID: ' + esc(r.payment_id) + '<br>Order ID: ' + esc(r.order_id) + '</div>';
    }).join('');
  }
  function setMsg(m, cls){ P.msg = m || ''; P.cls = cls || ''; if (currentRoute() === 'premium') renderPremium(); }
  function refreshUser(){
    return api('/me').then(function(j){ P.user = j.user; }).catch(function(e){ P.msg = e.message; P.cls = 'err'; }).then(function(){
      P.ready = true;
      if (currentRoute() === 'premium') renderPremium();
      if (P.user && P.user.premium) render();
      announce();
    });
  }
  function onGoogle(resp){
    setMsg('Signing you in…');
    api('/auth/google', { credential: resp.credential }).then(function(j){
      P.user = j.user; RECEIPTS = null; setMsg(''); render(); announce();
    }).catch(function(e){ setMsg('Sign-in failed: ' + e.message, 'err'); });
  }
  function mountGoogle(){
    if (!$('gbtn')) return;
    loadScript('https://accounts.google.com/gsi/client').then(function(){
      if (!window.google || !google.accounts || !$('gbtn')) return;
      google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: onGoogle });
      google.accounts.id.renderButton($('gbtn'), { theme: 'outline', size: 'large', text: 'signin_with', shape: 'pill', width: 280 });
    }).catch(function(e){ setMsg(e.message, 'err'); });
  }
  function signOut(){
    api('/logout', {}).then(function(){
      P.user = null; P.msg = ''; P.cls = '';
      try { if (window.google && google.accounts) google.accounts.id.disableAutoSelect(); } catch (e) {}
      RECEIPTS = null;
      renderPremium();
      render();
      announce();
    }).catch(function(e){ setMsg(e.message, 'err'); });
  }
  function saveUsername(){
    var v = $('uname').value.trim();
    if (!/^[A-Za-z0-9_]{3,20}$/.test(v)){ setMsg('Username must be 3 to 20 characters: letters, numbers or underscore.', 'err'); return; }
    api('/username', { username: v }).then(function(j){ P.user = j.user; setMsg('Username saved.', 'ok'); if (!P.user.premium) buy(); })
      .catch(function(e){ setMsg(e.message, 'err'); });
  }
  function buy(){
    if (P.busy) return;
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
            .then(function(j){ P.user = j.user; RECEIPTS = null; done(); setMsg('Payment verified. You are now a Premium member.', 'ok'); render(); announce(); })
            .catch(function(e){ done(); setMsg('We could not verify your payment (' + e.message + '). Premium has not been activated yet. If your payment is still being processed, reload this page in a few minutes. If money was debited and Premium does not appear, write to ' + CONTACT_EMAIL + ' with payment ID ' + res.razorpay_payment_id + '.', 'err'); });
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
    var plan = '<div class="plan"><div class="tag">Membership</div><div class="price">' + priceHtml() + '</div><p class="once">Launch offer · One-time payment</p>' +
      '<ul class="gets"><li>Full institute list</li><li>Branch Analysis</li><li>Demand</li></ul></div>';
    var act, u = P.user;
    if (!P.ready){
      act = '<p>Loading…</p>';
    } else if (!u){
      act = '<div id="gbtn" style="min-height:44px"></div><p class="agree">By signing in you confirm you are 18 or older and agree to the <a href="#terms">Terms</a> and <a href="#privacy">Privacy Policy</a>.</p>';
    } else if (!u.username){
      act = '<h2>Step 2: Choose your username</h2><p>Signed in as ' + esc(u.email) + '.</p>' +
        '<div class="field"><label for="uname">Username</label><input id="uname" type="search" autocomplete="off" maxlength="20" placeholder="3 to 20 letters, numbers or _"></div>' +
        '<div class="row"><button class="btn" type="button" id="usave">Save username</button><button class="btn sec" type="button" id="sout">Sign out</button></div>';
    } else {
      act = '<div class="profile"><div class="avatar" aria-hidden="true">' + esc(u.username.charAt(0).toUpperCase()) + '</div><div><div class="who"><span>' + esc(u.username) + '</span>' +
        (u.premium ? '<span class="tick" title="Verified Premium member" aria-label="Verified Premium member">✓</span>' : '') + '</div><div class="email">' + esc(u.email) + '</div></div></div>';
      if (u.premium) act += '<div class="badge ok">✓ Verified Premium member</div>' + receiptsHtml();
      else act += '<div class="row"><button class="btn big" type="button" id="buy">Buy Premium ' + priceHtml() + '</button></div><p class="agree">By paying you agree to the <a href="#terms">Terms</a> and the <a href="#refunds">Cancellation and Refund Policy</a>.</p>';
      act += '<div class="row"><button class="btn sec" type="button" id="sout">Sign out</button></div>';
    }
    el.innerHTML = '<h1>Premium</h1>' +
      '<div class="pcard">' + plan + '<div class="pact">' + act + '<div class="msg ' + P.cls + '" role="status" aria-live="polite">' + esc(P.msg) + '</div></div></div>';
    if (P.ready && !u) mountGoogle();
    if ($('sout')) $('sout').addEventListener('click', signOut);
    if ($('usave')) { $('usave').addEventListener('click', saveUsername); $('uname').addEventListener('keydown', function(e){ if (e.key === 'Enter') saveUsername(); }); }
    if ($('buy')) $('buy').addEventListener('click', buy);
    loadReceipts();
  }

  var PAGES = window.SEATWISE_PAGES({ cfg: CFG, updated: UPDATED, email: CONTACT_EMAIL, price: function(){ return priceHtml(); } });

  function currentRoute(){ return (location.hash || '#home').replace(/^#/, ''); }

  function route(){
    var h = currentRoute();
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
  loadPricing();
})();
