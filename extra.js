/* extra.js — অতিরিক্ত ফিচার: ফুল মঞ্জিল অডিও + শেষ কার্ড থেকে শুরুতে ফেরা + ডেভেলপমেন্ট JSON কপি বাটনের সুইচ
   app.js-এ হাত দেওয়া হয়নি; window.Manzil API ব্যবহার করা হয়েছে। */

(function () {
  'use strict';

  /* ফুল মঞ্জিলের অডিও — শেইখ সুদাইস (muzammilapps.com/manzil/ পেজে এই ফাইলটিই
     "Sheikh Abdul Rahman Al-Sudais (Full Manzil Tilawat)" হিসেবে দেওয়া আছে) */
  var AUDIO_FULL_URL = 'https://muzammilapps.com/audio/manzilaudio.mp3';

  /* কাজ শেষে এটা false করলেই ডেভেলপমেন্ট-অনলি "JSON কপি" বাটন লুকিয়ে যাবে */
  var SHOW_DEV_JSON = true;

  if (!SHOW_DEV_JSON) document.body.classList.add('hide-dev');

  var full = null;
  var bar, btn, status;

  function setState(state) {
    btn.classList.remove('playing');
    if (state === 'playing') { btn.classList.add('playing'); btn.textContent = '⏸ থামান'; status.textContent = 'চলছে'; }
    else if (state === 'loading') { btn.textContent = '⏳ লোড হচ্ছে'; status.textContent = ''; }
    else if (state === 'error') { btn.textContent = '▶ ফুল মঞ্জিল শুনুন'; status.textContent = 'অডিও চালানো যায়নি'; }
    else { btn.textContent = '▶ ফুল মঞ্জিল শুনুন'; status.textContent = ''; }
  }

  function stopFull() {
    if (full) { full.pause(); full = null; }
    setState('idle');
  }

  function startFull() {
    if (window.Manzil && window.Manzil.stopCardAudio) window.Manzil.stopCardAudio();
    setState('loading');
    full = new Audio(AUDIO_FULL_URL);
    full.preload = 'none';
    full.addEventListener('playing', function () { setState('playing'); });
    full.addEventListener('pause', function () { if (full && !full.ended && full.currentTime > 0) setState('idle'); });
    full.addEventListener('ended', stopFull);
    full.addEventListener('error', function () { full = null; setState('error'); });
    full.play().catch(function () { full = null; setState('error'); });
  }

  function toggleFull() {
    if (full && !full.paused) { full.pause(); return; }
    if (full && full.paused) {
      if (window.Manzil && window.Manzil.stopCardAudio) window.Manzil.stopCardAudio();
      full.play().catch(function () { stopFull(); setState('error'); });
      return;
    }
    startFull();
  }

  function buildBar() {
    var area = document.getElementById('card-area');
    if (!area || !area.parentNode) return;
    bar = document.createElement('div');
    bar.className = 'audio-bar';
    btn = document.createElement('button');
    btn.className = 'tool-btn btn-audio-full';
    status = document.createElement('span');
    bar.appendChild(btn);
    bar.appendChild(status);
    btn.addEventListener('click', toggleFull);
    area.parentNode.insertBefore(bar, area);
    setState('idle');
  }

  buildBar();

  /* app.js কার্ড অডিও চালালে ফুল অডিও থামাতে এটা ডাকে */
  if (window.Manzil) window.Manzil.stopFull = stopFull;

  /* ---------- শেষ কার্ড থেকে শুরুতে ফেরা (বাটন + সুইপ) ---------- */
  function setupLoop() {
    var next = document.getElementById('btn-next');
    var area = document.getElementById('card-area');
    var app = document.getElementById('app');
    var M = window.Manzil;
    if (!next || !area || !app || !M) return;

    /* এখন যে তালিকা দেখা হচ্ছে (সব কার্ড, অথবা শুধু বুকমার্ক) */
    function visible() {
      var all = M.getCards().map(function (c, i) { return i; });
      var bmBtn = document.getElementById('btn-bookmarks');
      if (!bmBtn || !bmBtn.classList.contains('active')) return all;
      var saved = [];
      try { saved = JSON.parse(localStorage.getItem('manzil_bookmarks')) || []; } catch (e) {}
      return all.filter(function (i) { return saved.indexOf(i) !== -1; });
    }

    function atEnd() {
      var vis = visible();
      return vis.length > 1 && M.getCurrent() === vis[vis.length - 1];
    }

    function goFirst() { M.goTo(visible()[0], 'next'); }

    /* শেষ কার্ডে "পরে" বাটন চালু থাকবে এবং লেখা হবে "শুরুতে" */
    function sync() {
      var end = atEnd();
      var label = end ? 'শুরুতে' : 'পরে';
      if (next.textContent.trim() !== label) next.textContent = label;
      if (end) next.disabled = false;
    }
    new MutationObserver(sync).observe(area, { childList: true });
    new MutationObserver(sync).observe(next, { attributes: true, attributeFilter: ['disabled'] });
    sync();

    /* capture ধাপে ধরা হলো, যাতে app.js-এর আগে কাজ করে */
    document.addEventListener('click', function (e) {
      if (!next.contains(e.target) || !atEnd()) return;
      e.stopPropagation();
      goFirst();
    }, true);

    var x0 = null, y0 = null;
    document.addEventListener('touchstart', function (e) {
      x0 = null;
      if (!app.contains(e.target)) return;
      x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
    }, { capture: true, passive: true });
    document.addEventListener('touchend', function (e) {
      if (x0 === null) return;
      var dx = e.changedTouches[0].clientX - x0;
      var dy = e.changedTouches[0].clientY - y0;
      x0 = null;
      /* শুধু বামে টান (পরে) — app.js-এর সুইপের একই মাপ */
      if (dx > -60 || Math.abs(dx) < Math.abs(dy) * 1.5 || !atEnd()) return;
      e.stopPropagation();
      goFirst();
    }, { capture: true, passive: true });
  }

  setupLoop();
})();
