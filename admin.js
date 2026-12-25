/* Owner page. It holds no secrets: the server checks every request. */
(function () {
  'use strict';
  var CFG = window.SEATWISE_CONFIG || {};
  function $(id){ return document.getElementById(id); }
  function say(t){ $('msg').textContent = t; }
  function call(path, opts){
    opts = opts || {};
    opts.credentials = 'same-origin';
    opts.cache = 'no-store';
    opts.headers = Object.assign({ 'X-Admin-Key': $('key').value }, opts.headers || {});
    return fetch('/api' + path, opts).then(function(r){
      return r.json().catch(function(){ return {}; }).then(function(j){
        if (!r.ok) throw new Error(j.error || ('Request failed (' + r.status + ')'));
        return j;
      });
    });
  }
  function show(v){
    $('panel').hidden = false;
    $('price').value = v.price / 100;
    $('mrp').value = v.mrp / 100;
    $('records').textContent = v.records;
    $('log').textContent = '';
    v.log.forEach(function(e){
      var li = document.createElement('li');
      li.textContent = new Date(e.ts).toLocaleString('en-IN') + ' · ' + e.event + (e.detail ? ' · ' + e.detail : '');
      $('log').appendChild(li);
    });
  }
  function fail(e){ say(e.message); }
  $('open').addEventListener('click', function(){ say('Checking…'); call('/admin/status').then(function(v){ show(v); say(''); }).catch(fail); });
  $('saveprice').addEventListener('click', function(){
    var p = Number($('price').value), m = Number($('mrp').value);
    if (!confirm('Change the price to ₹' + p + ' (original ₹' + m + ')?')) return;
    call('/admin/price', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ price: p, mrp: m }) })
      .then(function(v){ show(v); say('Price saved. It is live now.'); }).catch(fail);
  });
  $('upload').addEventListener('click', function(){
    var f = $('file').files[0];
    if (!f) return say('Choose a file first.');
    f.text().then(function(text){
      return call('/admin/dataset', { method: 'POST', headers: { 'Content-Type': 'text/csv' }, body: text });
    }).then(function(v){ show(v); say('List updated: ' + v.records + ' records.'); }).catch(fail);
  });
  var s = document.createElement('script');
  s.src = 'https://accounts.google.com/gsi/client';
  s.onload = function(){
    google.accounts.id.initialize({ client_id: CFG.GOOGLE_CLIENT_ID, callback: function(res){
      fetch('/api/auth/google', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential: res.credential }) })
        .then(function(r){ return r.json().then(function(j){ say(r.ok ? 'Signed in as ' + j.user.email + '. Now enter your passphrase.' : j.error); }); }).catch(fail);
    } });
    google.accounts.id.renderButton($('gbtn'), { theme: 'filled_black', size: 'large', shape: 'pill', width: 280 });
  };
  document.head.appendChild(s);
})();
