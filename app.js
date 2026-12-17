/* app.js — মঞ্জিল অ্যাপের মূল লজিক
   কার্ডের সংখ্যা কোথাও হার্ডকোড নেই: data/ayah-01.json, ayah-02.json ... ক্রমানুসারে লোড হয়,
   যে নাম প্রথম পাওয়া যায় না সেখানে থামে। */

(function () {
  'use strict';

  var KEY = {
    pos: 'manzil_pos',
    bm: 'manzil_bookmarks',
    done: 'manzil_done',
    font: 'manzil_font',
    bmMode: 'manzil_bmmode'
  };
  var FONT_STEP = 2, ARABIC_BASE = 30, ARABIC_BASE_SMALL = 26, BANGLA_BASE = 17, ARABIC_MIN = 20, ARABIC_MAX = 56;

  var cards = [];
  var cur = 0;
  var bookmarks = new Set();
  var done = new Set();
  var fontOffset = 0;
  var bmMode = false;
  var audio = null, audioBtn = null;

  var $ = function (id) { return document.getElementById(id); };

  /* ---------- সেভ / লোড ---------- */
  function load(key, fallback) {
    try { var v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); }
    catch (e) { return fallback; }
  }
  function save(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }

  /* ---------- সাহায্যকারী ---------- */
  function toBn(n) {
    return String(n).replace(/\d/g, function (d) { return '০১২৩৪৫৬৭৮৯'[d]; });
  }
  /* আয়াত নম্বর: উর্দু/ইন্দো-পাক ধাঁচের আরবি-লিপির অঙ্ক (۰۱۲۳۴۵۶۷۸۹)।
     আগের আরবি-হিন্দি ٥ দেখতে শূন্যের (٠) মতো ছিল, এই ধাঁচে ۵ আলাদা দেখায়। */
  function toAr(n) {
    return String(n).replace(/\d/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'[d]; });
  }
  function bnToEn(s) {
    return String(s).replace(/[০-৯]/g, function (d) { return '০১২৩৪৫৬৭৮৯'.indexOf(d); });
  }
  function pad(n) { return n < 10 ? '0' + n : String(n); }

  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, 1600);
  }

  function copyText(text) {
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); toast('কপি হয়েছে'); } catch (e) { toast('কপি করা যায়নি'); }
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('কপি হয়েছে'); }, fallback);
    } else { fallback(); }
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  /* ---------- আয়াতের লাইন: শব্দ + ওয়াকফ + আয়াত নম্বর + গোল অর্নামেন্ট ---------- */
  /* ayah_ref (বাংলা অঙ্ক) থেকে প্রথম আয়াত নম্বর: ":"-এর পরের প্রথম সংখ্যা */
  function startAyah(ref) {
    var part = bnToEn(ref || '').split(':')[1];
    if (!part) return null;
    var m = part.match(/\d+/);
    return m ? parseInt(m[0], 10) : null;
  }

  /* শুধু হরকত/ওয়াকফ চিহ্ন দিয়ে গড়া টোকেন (যেমন ۙ ؕ ۚ ۘۙ) */
  var MARK_ONLY = /^[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED]+$/;

  /* হরকত বাদ দিয়ে মূল অক্ষর — إ / أ / آ সবকটাই ا ধরা হয় */
  function stripMarks(t) {
    return String(t)
      .replace(/[\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED]/g, '')
      .replace(/[\u0622\u0623\u0625]/g, '\u0627');
  }

  /* ---------- বিসমিল্লাহ ---------- */
  /* কার্ড যদি কোনো সূরার ১ নম্বর আয়াত থেকে শুরু হয়, তাহলে শুরুতে বিসমিল্লাহ।
     বাদ: ফাতিহা (বিসমিল্লাহ নিজেই ১ নম্বর আয়াত) ও তাওবা (৯)। */
  function needsBismillah(c) {
    var surahNo = parseInt(bnToEn(c.ayah_ref || '').split(':')[0], 10);
    return startAyah(c.ayah_ref) === 1 && surahNo !== 1 && surahNo !== 9;
  }

  /* লেখাটা ফাতিহা কার্ডের প্রথম লাইন থেকে নেওয়া হয় (মাসহাফের সাথে মিলানো বানান);
     না পাওয়া গেলে নিচের লেখাটা ব্যবহার হবে। */
  var BISMILLAH = 'بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ';
  function bismillahText() {
    for (var i = 0; i < cards.length; i++) {
      if (bnToEn(cards[i].ayah_ref || '').indexOf('1:1') !== 0) continue;
      var words = String(cards[i].arabic || '').split('\n')[0].trim().split(/\s+/)
        .filter(function (w) { return !MARK_ONLY.test(w) && stripMarks(w) !== 'لا'; });
      if (words.length === 4 && stripMarks(words[0]) === 'بسم') return words.join(' ');
    }
    return BISMILLAH;
  }

  /* আউযুবিল্লাহ: শুধু প্রথম কার্ডে (ফাতিহা, ১:১) */
  var AUZUBILLAH = 'اَعُوْذُ بِاللّٰهِ مِنَ الشَّيْطٰنِ الرَّجِيْمِ';
  function needsAuzubillah(c) {
    return bnToEn(c.ayah_ref || '').indexOf('1:1') === 0;
  }

  /* অডিও তালিকার শুরুতে বিসমিল্লাহর ফাইল (একই ক্বারীর 001001.mp3) */
  function audioList(c) {
    var url = c.audio_url;
    var list = Array.isArray(url) ? url.slice() : (url ? [url] : []);
    if (list.length && needsBismillah(c)) {
      var bis = list[0].replace(/\/\d{6}\.mp3$/, '/001001.mp3');
      if (bis !== list[0]) list.unshift(bis);
    }
    if (list.length && needsAuzubillah(c)) {
      /* ফাইলটা ক্বারীর ফোল্ডারে না, data/ ফোল্ডারে */
      list.unshift('https://everyayah.com/data/audhubillah.mp3');
    }
    return list;
  }

  /* ع = রুকু, ج / ط / ق / ز / قف / قلى = অক্ষর-ওয়াকফ (মুসহাফের ছোট চিহ্ন), وَقْفَة / لا = শব্দ-ওয়াকফ */
  function isRuku(t) { return t === '\u0639'; } /* ع */
  function isWaqfLetter(t) { return t === '\u062C' || t === '\u0637' || t === '\u0642' || t === '\u0632' || t === 'قف' || t === 'قلى' || t === 'صلى'; } /* ج ط ق ز قف قلى صلى */
  /* لا ওয়াকফ হবে যখন পরের শব্দ وَ / فَ দিয়ে শুরু হবে, অথবা পরের শব্দটাও আরেকটা لا হবে —
     هُوَ لا وَالْمَلَائِكَةُ, حَثِيثًا لا وَالشَّمْسَ, آخَرَ لا فَإِنَّمَا, بِهِ لا فَإِنَّمَا,
     আর آخَرَ لا لَا بُرْهَانَ-এর মতো জোড়া لا-তে ১মটা ওয়াকফ, ২য়টা আয়াতের শব্দ।
     لَا إِلَهَ / لَا بُرْهَانَ / لَا يُحِبُّ-এর পরের শব্দ وَ / فَ / لا দিয়ে শুরু না, তাই ওইগুলো আয়াতের শব্দ, বড় থাকবে
     নতুন (১১ নম্বর কার্ড, ৩৭:১-১১): لا ওয়াকফ হবে যখন আগের শব্দে তানবীন (ً ٌ ٍ) থাকবে AND পরের শব্দ ا দিয়ে শুরু হবে —
     صَفًّا لا, زَجْرًا لا, ذِكْرًا لا إِنَّ, بِزِينَةٍ لا الْكَوَاكِبِ, وَاصِبٌ لا إِلَّا।
     সতর্কতা (১২ নম্বর কার্ড, ৫৫:৩৯): فَيَوْمَئِذٍ لَّا يُسْأَلُ — আগের শব্দে তানবীন থাকলেও পরের শব্দ ي দিয়ে শুরু, তাই لَّا আয়াতের শব্দ, বড় থাকবে।
     তাই শুধু তানবীন দিয়ে চেক করলে ভুল হবে — দুটো শর্ত একসাথে লাগবে।
     সতর্কতা: صَفًّا-তে তানবীন শেষে না, ا-এর আগে থাকে — তাই শেষে ($ ) দিয়ে নয়, শব্দের যেকোনো জায়গায় তানবীন আছে কিনা দিয়ে চেক করতে হবে।
     নতুন (১৪ নম্বর কার্ড, ৭২:১-৪): لا যদি লাইনের শেষ শব্দ হয় — পরের শব্দ নেই — তাহলে সেটাও ওয়াকফ, ছোট হবে।
     عَجَبًا لا, أَحَدًا لا, وَلَدًا لا, شَطَطًا لا। আয়াতের শব্দ لَا কখনো আয়াতের শেষে একা থাকে না, তার পরে ক্রিয়া/নাম থাকে — তাই শেষের لا সবসময় ওয়াকফ।
     আগের শব্দে তানবীন না থাকলে এই নতুন নিয়ম লাগবে না, পুরনো নিয়মই চলবে। */
  function isWaqfWord(t, next, prev) {
    var base = stripMarks(t);
    if (base === 'وقفة') return true; /* وَقْفَة */
    if (base === 'لا') {
      if (!next) return true; /* লাইনের শেষে لا — ১৪ নম্বর কার্ডের কেস, ওয়াকফ */
      var nb = stripMarks(next || '');
      if (nb === 'لا') return true; /* জোড়া لا — ১মটা ওয়াকফ */
      var n = nb.charAt(0);
      if (n === 'و' || n === 'ف') return true; /* لا, শুধু যখন পরের শব্দ وَ বা فَ দিয়ে শুরু */
      /* আগের শব্দে তানবীন + পরের শব্দ ا দিয়ে শুরু — ১১ নম্বর কার্ডের কেস, দুটো শর্ত একসাথে */
      if (/[\u064B\u064C\u064D]/.test(String(prev || '')) && n === 'ا') return true;
    }
    return false;
  }
  function isWaqfMark(t, next, prev) { return isRuku(t) || isWaqfLetter(t) || isWaqfWord(t, next, prev) || MARK_ONLY.test(t); }

  function addToken(parent, t, isWaqf) {
    if (isRuku(t)) parent.appendChild(el('span', 'ruku-sign', t));
    else if (isWaqfLetter(t) || isWaqf) {
      var wl = el('span', 'waqf-letter', t);
      wl.setAttribute('data-w', t); /* CSS-এ অক্ষরভেদে আকার বদলাতে (যেমন ج) */
      parent.appendChild(wl);
    }
    else if (MARK_ONLY.test(t)) {
      var wp = el('span', 'waqf', t);
      /* দুটো ওয়াকফ চিহ্ন একসাথে (صلى + قلى, যেমন ৩৭:৮) — জোড়া চিহ্ন বেশি উপরে উঠে যায়, তাই একটু নামানো।
         মান বদলাতে --waqf2-down (বেশি হলে আরো নিচে) */
      if (t === '\u06D6\u06D7') {
        wp.style.position = 'relative';
        wp.style.top = 'var(--waqf2-down, 1.6em)';
      }
      parent.appendChild(wp);
    }
    else appendWord(parent, t);
  }

  /* সাধারণ শব্দ বসানো। মাদ্দা (ٓ U+0653 / ۤ U+06E4)-র ঠিক আগে যদি সুকুন (ْ), খাড়া যবর (ٰ)
     অথবা তাশদীদ (ّ) থাকে (যেমন كَفَرُوْٓا, اُولٰٓئِكَ, مّٓ) ফন্ট মাদ্দাকে নিচে বসিয়ে ফেলে বা
     অন্য চিহ্নের সাথে কাটাকাটি করে, অথচ হওয়ার কথা উপরে। তাই মাদ্দা চিহ্নটা আলাদা span-এ নিয়ে
     CSS দিয়ে তোলা হয় (.madd-up, উচ্চতা extra.css-এর --madd-up-top-এ)।
     span ছোট-বড় বা ফন্ট বদলায় না, তাই শেপিং ভাঙে না। */
  function appendWord(parent, t) {
    /* দুটো নিয়ম: (১) সুকুনের পরে মাদ্দা → মাদ্দা উপরে তোলা; (২) কাসরা + ছোট নূন ۨ (U+06E8, যেমন بِزِيْنَةِۨ)
       → ফন্ট নূনটাকে উপরে বসায়, অথচ মাসহাফে নূন নিচে, নূনের নিচে নিজের কাসরাসহ। তাই আলাদা ছোট span-এ নিচে নামানো। */
    var re = /(\u0652)([\u0653\u06E4])|(\u0650)\u06E8/g;
    var last = 0, m, found = false;
    while ((m = re.exec(t)) !== null) {
      found = true;
      parent.appendChild(document.createTextNode(t.slice(last, m.index + 1))); /* ...আগের চিহ্ন পর্যন্ত */
      if (m[3] !== undefined) {
        var nl = el('span', 'noon-low', '\u0646\u0650');
        /* মান বদলাতে --noon-low-size (আকার) ও --noon-low-top (বেশি হলে আরো নিচে) */
        nl.style.fontSize = 'var(--noon-low-size, 0.5em)';
        nl.style.position = 'relative';
        nl.style.top = 'var(--noon-low-top, 1.3em)';
        parent.appendChild(nl);
      } else {
        var mu = el('span', 'madd-up', m[2]);
        /* ইনলাইন স্টাইল: extra.css বদল না হলেও কাজ করবে; মান বদলাতে extra.css-এ --madd-up-top দিন */
        mu.style.position = 'relative';
        mu.style.top = 'var(--madd-up-top, -1.1em)';
        parent.appendChild(mu);
      }
      last = m.index + 2;
    }
    if (!found) { parent.appendChild(document.createTextNode(t)); return; }
    if (last < t.length) parent.appendChild(document.createTextNode(t.slice(last)));
  }

  /* যে শব্দ লাইনের শেষে একা পড়লে ভালো দেখায় না, তাকে পরের শব্দের সাথে বেঁধে দেওয়া হয় (যেমন ولا الضالين) */
  function isJoiner(g) {
    return g.toks.length === 1 && stripMarks(g.toks[0]) === 'ولا';
  }

  function buildLine(div, line, no) {
    var tokens = line.trim().split(/\s+/);
    /* প্রতিটা শব্দ + তার পরের ওয়াকফ এক গ্রুপ — লাইন ভাঙলেও আলাদা হবে না */
    /* প্রতিটা টোকেনের ওয়াকফ কিনা তা আগের / পরের টোকেন দেখে ঠিক করা হয় */
    var isWaqfArr = tokens.map(function (t, i) { return isWaqfMark(t, tokens[i + 1], tokens[i - 1]); });
    var groups = [];
    var curGroup = [];
    var curWaqf = [];
    tokens.forEach(function (t, i) {
      if (isWaqfArr[i] && curGroup.length) {
        curGroup.push(t);
        curWaqf.push(true);
      } else {
        if (curGroup.length) groups.push({ toks: curGroup, waqfs: curWaqf });
        curGroup = [t];
        curWaqf = [false];
      }
    });
    if (curGroup.length) groups.push({ toks: curGroup, waqfs: curWaqf });

    /* ولا আর তার পরের গ্রুপ একসাথে */
    var merged = [];
    groups.forEach(function (g) {
      var last = merged[merged.length - 1];
      if (last && isJoiner(last)) {
        last.toks = last.toks.concat(g.toks);
        last.waqfs = last.waqfs.concat(g.waqfs);
      } else {
        merged.push(g);
      }
    });
    groups = merged;

    groups.forEach(function (g, gi) {
      var nw = el('span', 'nw');
      g.toks.forEach(function (t, ti) {
        /* ওয়াকফ চিহ্নের আগে স্পেস নেই — চিহ্ন শব্দের গায়ে লেগে থাকবে, ভেসে যাবে না */
        if (ti > 0 && !(g.waqfs[ti] && !g.waqfs[ti - 1])) nw.appendChild(document.createTextNode(' '));
        addToken(nw, t, g.waqfs[ti]);
      });
      /* শেষ গ্রুপের সাথে আয়াত নম্বর একসাথে */
      if (gi === groups.length - 1 && no !== null) {
        nw.appendChild(document.createTextNode(' '));
        nw.appendChild(el('span', 'ayah-end', toAr(no)));
      }
      div.appendChild(nw);
      if (gi < groups.length - 1) div.appendChild(document.createTextNode(' '));
    });
  }

  /* ---------- ডাটা লোড (ডায়নামিক) ---------- */
  async function loadCards() {
    var list = [];
    for (var n = 1; n < 1000; n++) {
      var res;
      try { res = await fetch('data/ayah-' + pad(n) + '.json', { cache: 'no-cache' }); }
      catch (e) { break; }
      if (!res.ok) break;
      try { list.push(await res.json()); } catch (e) { break; }
    }
    return list;
  }

  /* ---------- ভিউ তালিকা (সব / শুধু বুকমার্ক) ---------- */
  function visible() {
    var out = [];
    for (var i = 0; i < cards.length; i++) {
      if (!bmMode || bookmarks.has(i)) out.push(i);
    }
    return out;
  }

  /* ---------- ফন্ট ---------- */
  /* ছোট স্ক্রিনে (≤380px) বেস ২৬px — CSS-এর media query ইনলাইন স্টাইলে চাপা পড়ত, তাই এখানেই ধরা হলো */
  function arabicBase() {
    var small = window.matchMedia && window.matchMedia('(max-width: 380px)').matches;
    return small ? ARABIC_BASE_SMALL : ARABIC_BASE;
  }
  function applyFont() {
    var r = document.documentElement.style;
    var a = Math.min(ARABIC_MAX, Math.max(ARABIC_MIN, arabicBase() + fontOffset));
    r.setProperty('--arabic-size', a + 'px');
    r.setProperty('--bangla-size', Math.max(13, BANGLA_BASE + fontOffset / 2) + 'px');
  }
  function changeFont(delta) {
    var next = arabicBase() + fontOffset + delta;
    if (next < ARABIC_MIN || next > ARABIC_MAX) return;
    fontOffset += delta;
    save(KEY.font, fontOffset);
    applyFont();
  }

  /* ---------- অডিও (কার্ডভিত্তিক) ---------- */
  function stopAudio() {
    if (audio) { audio.pause(); audio = null; }
    if (audioBtn) { audioBtn.classList.remove('playing', 'loading'); audioBtn.textContent = '▶ শুনুন'; audioBtn = null; }
  }
  function toggleAudio(btn, url) {
    if (audioBtn === btn) { stopAudio(); return; }
    stopAudio();
    if (window.Manzil && window.Manzil.stopFull) window.Manzil.stopFull();
    var list = Array.isArray(url) ? url : (url ? [url] : []);
    if (!list.length) { btn.classList.add('error'); toast('অডিও লিংক নেই'); return; }
    btn.classList.remove('error');
    btn.classList.add('loading');
    audioBtn = btn;
    /* একটাই অডিও প্লেয়ার বারবার ব্যবহার হবে। প্রতি আয়াতে নতুন Audio() বানালে ফোনের ব্রাউজার
       বাটন চাপা ছাড়া সেটা চালাতে দেয় না, তাই প্রথম ফাইলের পর আওয়াজ বন্ধ হয়ে যায়। */
    var player = new Audio();
    var k = 0;
    audio = player;
    function fail() {
      /* আউযুবিল্লাহর ফাইল না পেলে সেটা বাদ দিয়ে আয়াত চলবে */
      if (/audhubillah\.mp3$/.test(list[k]) && k + 1 < list.length) { playAt(k + 1); return; }
      stopAudio(); btn.classList.add('error'); toast('অডিও চালানো যায়নি');
    }
    function playAt(n) {
      k = n;
      player.src = list[k];
      var p = player.play();
      if (p && p.catch) p.catch(function (e) {
        /* ফোন নিজে থেকে চালাতে না দিলে বাটন আটকে থাকবে না */
        if (audio === player && e && e.name === 'NotAllowedError') { stopAudio(); toast('আবার শুনুন চাপুন'); }
      });
    }
    player.addEventListener('playing', function () {
      if (audio !== player) return;
      btn.classList.remove('loading'); btn.classList.add('playing'); btn.textContent = '⏸ থামান';
    });
    player.addEventListener('ended', function () {
      if (audio !== player) return;
      if (k + 1 < list.length) playAt(k + 1); else stopAudio();
    });
    player.addEventListener('error', function () {
      if (audio === player) fail();
    });
    playAt(0);
  }

  /* ---------- কার্ড রেন্ডার ---------- */
  function render(dir) {
    stopAudio();
    var area = $('card-area');
    area.innerHTML = '';
    var vis = visible();
    $('empty-msg').hidden = vis.length > 0;
    if (!vis.length) { updateUI(); return; }
    if (vis.indexOf(cur) === -1) cur = vis[0];

    var c = cards[cur];
    var card = el('article', 'card' + (dir ? ' slide-' + dir : ''));

    var head = el('div', 'card-head');
    var bm = el('button', 'btn-bookmark' + (bookmarks.has(cur) ? ' active' : ''), bookmarks.has(cur) ? '★' : '☆');
    bm.setAttribute('aria-label', 'বুকমার্ক');
    bm.addEventListener('click', function () { toggleBookmark(cur); });
    head.appendChild(bm);
    head.appendChild(el('h2', 'card-title', c.title || ''));
    var ref = [c.location, c.ayah_ref].filter(Boolean).join(' • ');
    head.appendChild(el('div', 'card-ref', ref + (ref ? ' • ' : '') + 'কার্ড ' + toBn(cur + 1) + ' / ' + toBn(cards.length)));

    var lab = el('label', 'card-check');
    var cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = done.has(cur);
    cb.addEventListener('change', function () {
      if (cb.checked) done.add(cur); else done.delete(cur);
      save(KEY.done, Array.from(done));
      updateUI();
    });
    lab.appendChild(cb);
    lab.appendChild(document.createTextNode('পড়া হয়েছে'));
    head.appendChild(lab);
    card.appendChild(head);

    /* প্রথমে শুধু আরবি — lang="ar" দেওয়া হলো, যাতে ব্রাউজার (পেজের lang="bn" ধরে) বাংলা ফন্টে
       না গিয়ে আরবি ফন্ট ও আরবি শেপিং বেছে নেয়; এতে হরকত ও ওয়াকফ চিহ্ন অক্ষরের গায়ে ঠিকমতো বসে।
       প্রতিটা আয়াত আলাদা লাইনে; শেষে ওয়াকফ + আরবি অঙ্কে আয়াত নম্বর + গোল অর্নামেন্ট। */
    var ar = el('div', 'arabic');
    ar.setAttribute('lang', 'ar');
    ar.setAttribute('dir', 'rtl');
    if (needsAuzubillah(c)) {
      var al = el('div', 'ayah-line auzubillah');
      al.style.textAlign = 'center';
      al.style.fontSize = '0.85em';
      al.style.color = 'var(--auzu-color, #3F7A57)'; /* রঙ বদলাতে এখানে */
      buildLine(al, AUZUBILLAH, null);
      ar.appendChild(al);
    }
    /* বিসমিল্লাহ: আলাদা লাইন, আয়াত নম্বর ছাড়া */
    if (needsBismillah(c)) {
      var bl = el('div', 'ayah-line bismillah');
      bl.style.textAlign = 'center';
      buildLine(bl, bismillahText(), null);
      ar.appendChild(bl);
    }
    var startNo = startAyah(c.ayah_ref);
    var k = 0;
    String(c.arabic || '').split('\n').forEach(function (line) {
      if (!line.trim()) return;
      var d = el('div', 'ayah-line');
      buildLine(d, line, startNo === null ? null : startNo + k);
      k++;
      ar.appendChild(d);
    });
    card.appendChild(ar);

    var det = el('div', 'details');
    var b1 = el('div', 'detail-block');
    b1.appendChild(el('div', 'detail-label', 'উচ্চারণ'));
    b1.appendChild(el('div', 'detail-text', c.transliteration || ''));
    var b2 = el('div', 'detail-block');
    b2.appendChild(el('div', 'detail-label', 'বাংলা অর্থ'));
    b2.appendChild(el('div', 'detail-text', c.bangla || ''));
    det.appendChild(b1);
    det.appendChild(b2);
    var hide = el('button', 'btn-hide', 'বিস্তারিত লুকান');
    det.appendChild(hide);
    card.appendChild(det);

    var show = el('button', 'btn-details', 'বিস্তারিত দেখুন');
    show.addEventListener('click', function () { det.classList.add('open'); show.hidden = true; });
    hide.addEventListener('click', function () { det.classList.remove('open'); show.hidden = false; });
    card.appendChild(show);

    /* টুলস: অডিও, ফন্ট +/-, কপি */
    var tools = el('div', 'card-tools');
    var au = el('button', 'tool-btn btn-audio', '▶ শুনুন');
    au.addEventListener('click', function () { toggleAudio(au, audioList(c)); });
    tools.appendChild(au);

    var fc = el('div', 'font-ctl');
    var minus = el('button', '', '−');
    var plus = el('button', '', '+');
    minus.setAttribute('aria-label', 'ফন্ট ছোট');
    plus.setAttribute('aria-label', 'ফন্ট বড়');
    minus.addEventListener('click', function () { changeFont(-FONT_STEP); });
    plus.addEventListener('click', function () { changeFont(FONT_STEP); });
    fc.appendChild(minus);
    fc.appendChild(plus);
    tools.appendChild(fc);

    var cp = el('button', 'tool-btn', 'কপি');
    cp.addEventListener('click', function () {
      /* ক্রম ফাইনাল: আরবি, উচ্চারণ, বাংলা অর্থ */
      copyText([c.arabic, c.transliteration, c.bangla].join('\n\n'));
    });
    tools.appendChild(cp);

    /* ডেভেলপমেন্ট-অনলি — কাজ শেষে হাইড/রিমুভ */
    var dj = el('button', 'tool-btn btn-dev-json', 'JSON কপি');
    dj.addEventListener('click', function () { copyText(JSON.stringify(c, null, 2)); });
    tools.appendChild(dj);

    card.appendChild(tools);
    area.appendChild(card);
    $('app').scrollTop = 0;
    save(KEY.pos, cur);
    updateUI();
  }

  /* ---------- UI আপডেট ---------- */
  function updateUI() {
    var total = cards.length;
    $('progress-text').textContent = 'পঠিত ' + toBn(done.size) + ' / ' + toBn(total);
    $('progress-fill').style.width = (total ? (done.size / total) * 100 : 0) + '%';

    var vis = visible();
    var p = vis.indexOf(cur);
    $('btn-prev').disabled = p <= 0;
    $('btn-next').disabled = p === -1 || p >= vis.length - 1;
    $('btn-bookmarks').classList.toggle('active', bmMode);
    buildTOC();
  }

  function buildTOC() {
    var ul = $('toc-list');
    ul.innerHTML = '';
    cards.forEach(function (c, i) {
      var li = el('li', (bookmarks.has(i) ? 'bookmarked ' : '') + (i === cur ? 'current' : ''));
      li.tabIndex = 0;
      li.appendChild(document.createTextNode(toBn(i + 1) + '. ' + (c.title || '')));
      var r = el('span', 'toc-ref', [c.location, c.ayah_ref].filter(Boolean).join(' • '));
      li.appendChild(r);
      function go() { bmMode = false; save(KEY.bmMode, false); closeDrawer(); goTo(i); }
      li.addEventListener('click', go);
      li.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
      ul.appendChild(li);
    });
  }

  /* ---------- নেভিগেশন ---------- */
  function goTo(i, dir) {
    if (i < 0 || i >= cards.length) return;
    cur = i;
    render(dir);
  }
  function step(delta) {
    var vis = visible();
    var p = vis.indexOf(cur) + delta;
    if (p < 0 || p >= vis.length) return;
    goTo(vis[p], delta > 0 ? 'next' : 'prev');
  }

  function toggleBookmark(i) {
    if (bookmarks.has(i)) bookmarks.delete(i); else bookmarks.add(i);
    save(KEY.bm, Array.from(bookmarks));
    if (bmMode && !bookmarks.size) bmMode = false;
    render();
  }

  function toggleBmMode() {
    if (!bmMode && !bookmarks.size) { toast('কোনো কার্ড বুকমার্ক করা নেই'); return; }
    bmMode = !bmMode;
    save(KEY.bmMode, bmMode);
    render();
  }

  /* ---------- ড্রয়ার ---------- */
  function openDrawer(tab) {
    $('drawer').classList.add('open');
    $('drawer').setAttribute('aria-hidden', 'false');
    $('drawer-overlay').hidden = false;
    if (tab) showTab(tab);
  }
  function closeDrawer() {
    $('drawer').classList.remove('open');
    $('drawer').setAttribute('aria-hidden', 'true');
    $('drawer-overlay').hidden = true;
  }
  function showTab(name) {
    document.querySelectorAll('.drawer-tab').forEach(function (b) {
      b.classList.toggle('active', b.dataset.tab === name);
    });
    document.querySelectorAll('.drawer-panel').forEach(function (p) {
      p.classList.toggle('active', p.id === 'tab-' + name);
    });
  }

  function resetAll() {
    if (!confirm('সব বুকমার্ক, টিক, ফন্ট সাইজ ও শেষ অবস্থান রিসেট হবে। নিশ্চিত?')) return;
    Object.keys(KEY).forEach(function (k) { try { localStorage.removeItem(KEY[k]); } catch (e) {} });
    bookmarks = new Set(); done = new Set(); fontOffset = 0; bmMode = false; cur = 0;
    applyFont();
    closeDrawer();
    render();
    toast('রিসেট হয়েছে');
  }

  /* ---------- সুইপ ---------- */
  function setupSwipe() {
    var x0 = null, y0 = null;
    var area = $('app');
    area.addEventListener('touchstart', function (e) {
      x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
    }, { passive: true });
    area.addEventListener('touchend', function (e) {
      if (x0 === null) return;
      var dx = e.changedTouches[0].clientX - x0;
      var dy = e.changedTouches[0].clientY - y0;
      x0 = null;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      /* বামে টান = পরে, ডানে টান = আগে */
      step(dx < 0 ? 1 : -1);
    }, { passive: true });
  }

  /* ---------- শুরু ---------- */
  async function init() {
    bookmarks = new Set(load(KEY.bm, []));
    done = new Set(load(KEY.done, []));
    fontOffset = load(KEY.font, 0);
    bmMode = load(KEY.bmMode, false);
    applyFont();
    window.addEventListener('resize', applyFont);

    $('btn-prev').addEventListener('click', function () { step(-1); });
    $('btn-next').addEventListener('click', function () { step(1); });
    $('btn-toc').addEventListener('click', function () { openDrawer('toc'); });
    $('btn-bookmarks').addEventListener('click', toggleBmMode);
    $('settings-btn').addEventListener('click', function () { openDrawer(); });
    $('drawer-close').addEventListener('click', closeDrawer);
    $('drawer-overlay').addEventListener('click', closeDrawer);
    document.querySelectorAll('.drawer-tab').forEach(function (b) {
      b.addEventListener('click', function () { showTab(b.dataset.tab); });
    });
    $('reset-all').addEventListener('click', resetAll);
    $('copy-full-arabic').addEventListener('click', function () {
      copyText(cards.map(function (c) { return c.arabic; }).join('\n\n'));
    });
    setupSwipe();

    cards = await loadCards();
    if (!cards.length) {
      $('card-area').innerHTML = '';
      $('empty-msg').hidden = false;
      $('empty-msg').textContent = 'data/ ফোল্ডারে ayah-XX.json পাওয়া যায়নি। অ্যাপ ওয়েব সার্ভার থেকে চালাতে হবে (file:// চলবে না)।';
      return;
    }

    /* বুকমার্ক/টিক-এর যেসব ইনডেক্স এখন আর নেই সেগুলো বাদ */
    bookmarks = new Set(Array.from(bookmarks).filter(function (i) { return i < cards.length; }));
    done = new Set(Array.from(done).filter(function (i) { return i < cards.length; }));
    if (bmMode && !bookmarks.size) bmMode = false;

    var p = load(KEY.pos, 0);
    cur = (typeof p === 'number' && p >= 0 && p < cards.length) ? p : 0;
    render();

    window.dispatchEvent(new CustomEvent('manzil:ready'));
  }

  /* extra.js-এর জন্য */
  window.Manzil = {
    getCards: function () { return cards; },
    getCurrent: function () { return cur; },
    goTo: goTo,
    toast: toast,
    copyText: copyText,
    stopCardAudio: stopAudio
  };

  document.addEventListener('DOMContentLoaded', init);
})();
