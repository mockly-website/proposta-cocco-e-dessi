// Cocco & Dessì, bozza Mockly 2: «Lo sfoglio».
// Il testo vive nel sorgente HTML (#source). Qui lo si impagina sullo spazio reale e si girano i fogli con lo scroll.
// Senza JS, o con schermo basso (< 500px di altezza), resta la lettura «a fogli» impilati.
(function () {
  'use strict';

  var root = document.documentElement;
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };

  var deck = $('#deck'), stage = $('#stage'), source = $('#source'), bookEl = $('#book');
  var chips = $('#chips'), live = $('#live'), counter = $('#counter'), tableWord = $('#table-word');
  var btnPrev = $('.bar-prev'), btnNext = $('.bar-next');
  var mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  var WORDS = { cover: '1925', intro: 'Oristano', storia: '1925', cucina: 'Cucina', pizze: 'Pizze', vini: 'Vini', dove: 'Tirso 31', retro: 'Oristano' };
  var CHIP = { intro: '#indice', storia: '#storia', cucina: '#cucina', pizze: '#pizze', vini: '#vini', dove: '#dove', retro: '#dove' };

  var S = { mode: 'flat', spread: 1, pages: [], leaves: [], base: null, L: 0, step: 400, p: 0, cur: -1, sig: '', ids: {}, pw: 0, ph: 0 };
  var raf = 0, resizeT = 0, settleT = 0;

  /* ---------- utilità ---------- */
  function svh() {
    var probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:100svh;visibility:hidden;pointer-events:none';
    document.body.appendChild(probe);
    var h = probe.offsetHeight;
    probe.remove();
    return h > 0 ? h : window.innerHeight;
  }
  function wantBook() { return window.innerHeight >= 500; }
  function setInert(el, on) {
    if (on) { el.setAttribute('inert', ''); el.setAttribute('aria-hidden', 'true'); }
    else { el.removeAttribute('inert'); el.removeAttribute('aria-hidden'); }
  }

  // Titoli di gruppo lunghi: più piccoli, così non occupano mezza pagina.
  $$('.grp-t', source).forEach(function (t) { t.dataset.len = t.textContent.trim().length > 11 ? 'long' : ''; });

  /* ---------- geometria ---------- */
  function geometry() {
    var H = svh(), W = document.documentElement.clientWidth;
    var top = $('.topbar').offsetHeight, bar = $('.bar').offsetHeight;
    var padV = clamp(H * 0.025, 6, 20), padH = clamp(W * 0.03, 8, 30);
    var availH = H - top - bar - padV * 2;
    var availW = W - padH * 2;
    var spread = (availW >= 860 && availW / availH >= 1.3) ? 2 : 1;
    var ph = availH;
    var pw = Math.min(availW / spread, ph * 0.76);
    ph = Math.min(ph, pw / 0.62);
    return { H: H, W: W, spread: spread, pw: Math.floor(pw), ph: Math.floor(ph) };
  }

  /* ---------- pagine ---------- */
  function clonePage(n) {
    var c = n.cloneNode(true);
    c.dataset.id = n.id || '';
    c.removeAttribute('id');
    $$('[id]', c).forEach(function (e) { e.removeAttribute('id'); });
    c.classList.add('page');
    return c;
  }
  function fillPage(theme, chapter) {
    var d = document.createElement('div');
    d.className = 'sheet page fill';
    d.dataset.theme = theme; d.dataset.chapter = chapter; d.dataset.fill = '1';
    d.innerHTML = '<span class="fill-amp" aria-hidden="true">&amp;</span><span class="fill-name">Cocco &amp; Dessì</span>';
    return d;
  }

  var measure;
  function paginate(flow, startIndex, spread) {
    var pages = [], page = null, body = null;
    var attrs = ['theme', 'chapter', 'label', 'flow'];
    function mk() {
      page = document.createElement('section');
      page.className = 'sheet page flow';
      attrs.forEach(function (a) { page.dataset[a] = flow.dataset[a]; });
      var idx = startIndex + pages.length;
      page.classList.add(spread ? (idx % 2 === 0 ? 'is-right' : 'is-left') : 'is-single');
      page.innerHTML = '<div class="pg-head"><span class="pg-lab"></span></div><div class="pg-body"></div>';
      $('.pg-lab', page).textContent = flow.dataset.label;
      body = $('.pg-body', page);
      measure.appendChild(page);
      pages.push(page);
    }
    function over() { return body.scrollHeight - body.clientHeight > 1; }

    $$('.grp', flow).forEach(function (g) {
      var shell = $('.grp-items', g), title = $('.grp-t', g);
      var items = Array.prototype.slice.call(shell.children);
      var i = 0, first = true;
      while (i < items.length) {
        if (!page) mk();
        var sec = g.cloneNode(false);
        if (!first) sec.classList.add('is-cont');
        var list = shell.cloneNode(false);
        sec.appendChild(title.cloneNode(true));
        sec.appendChild(list);
        body.appendChild(sec);
        var placed = 0;
        while (i < items.length) {
          var it = items[i].cloneNode(true);
          list.appendChild(it);
          if (over()) { it.remove(); break; }
          i++; placed++;
        }
        // niente pagina finale con una sola voce: se ne lascia scendere una
        if (i < items.length && items.length - i === 1 && placed >= 3) { list.lastChild.remove(); i--; placed--; }
        var remaining = items.length - i;
        if (placed === 0 || (placed === 1 && remaining > 0)) {
          if (body.children.length > 1) { sec.remove(); i -= placed; page = null; continue; }
          if (placed === 0) { list.appendChild(items[i].cloneNode(true)); i++; }
        }
        first = false;
        if (i < items.length) page = null;
      }
    });
    if (flow.id && pages[0]) pages[0].dataset.id = flow.id;
    return pages;
  }

  function makePages(spread) {
    var out = [], retro = null;
    measure = document.createElement('div');
    measure.className = 'measure';
    stage.appendChild(measure);

    Array.prototype.slice.call(source.children).forEach(function (n) {
      if (n.matches('[data-page="retro"]')) { retro = clonePage(n); return; }
      var needsLeft = n.matches('.sheet--opener, .sheet--anno');
      if (spread && needsLeft && out.length % 2 === 0) {
        out.push(fillPage('lilla', out.length ? out[out.length - 1].dataset.chapter : 'intro'));
      }
      if (n.matches('.flow')) {
        paginate(n, out.length, spread).forEach(function (p) { out.push(p); });
      } else {
        out.push(clonePage(n));
      }
    });
    if (spread && out.length % 2) {
      var di = out.map(function (p) { return p.dataset.id; }).indexOf('dove');
      out.splice(di < 0 ? out.length : di, 0, fillPage('lilla', di > 0 ? out[di - 1].dataset.chapter : 'vini'));
    }
    measure.remove();
    return { pages: out, retro: retro };
  }

  /* ---------- costruzione ---------- */
  function build() {
    var g = geometry();
    S.mode = 'book'; S.spread = g.spread; S.pw = g.pw; S.ph = g.ph;
    root.classList.add('has-book');
    stage.style.setProperty('--pw', g.pw + 'px');
    stage.style.setProperty('--ph', g.ph + 'px');
    bookEl.style.setProperty('--spread', g.spread);
    var spread = g.spread === 2;

    var made = makePages(spread);
    var pages = made.pages;
    S.pages = pages;

    pages.forEach(function (p, i) {
      p.classList.remove('is-left', 'is-right', 'is-single');
      p.classList.add(spread ? (i % 2 === 0 ? 'is-right' : 'is-left') : 'is-single');
      p.dataset.index = i;
      var head = $('.pg-head', p);
      if (head) head.dataset.folio = i;
      if (p.dataset.id) S.ids['#' + p.dataset.id] = i;
    });
    S.ids['#cover'] = 0;
    made.retro.classList.add('is-right');
    if (!spread) { made.retro.classList.remove('is-right'); made.retro.classList.add('is-single'); }

    buildIndex(pages);

    bookEl.textContent = '';
    bookEl.hidden = false;
    var base = document.createElement('div');
    base.className = 'base';
    base.appendChild(made.retro);
    S.base = base;

    function face(kind, page) {
      var f = document.createElement('div');
      f.className = 'face face--' + kind;
      f.appendChild(page);
      var s = document.createElement('i'); s.className = 'shade'; s.setAttribute('aria-hidden', 'true');
      f.appendChild(s);
      return f;
    }
    S.leaves = [];
    var L = spread ? pages.length / 2 : pages.length;
    S.L = L;
    for (var k = 0; k < L; k++) {
      var leaf = document.createElement('div');
      leaf.className = 'leaf';
      var front = face('front', pages[spread ? 2 * k : k]);
      leaf.appendChild(front);
      var back = null;
      if (spread) { back = face('back', pages[2 * k + 1]); leaf.appendChild(back); }
      leaf.style.zIndex = L - k + 1;
      bookEl.appendChild(leaf);
      S.leaves.push({ el: leaf, front: front, back: back, t: -1 });
    }
    bookEl.appendChild(base); // dopo i fogli nel DOM: l'ordine di lettura parte dalla copertina

    // scorrimento: un foglio ogni «step» pixel
    S.step = Math.round(clamp(g.H * 0.6, 300, 520));
    deck.style.setProperty('--range', (L * S.step) + 'px');
    $$('.snap', deck).forEach(function (n) { n.remove(); });
    for (var j = 0; j <= L; j++) {
      var sn = document.createElement('i'); sn.className = 'snap'; sn.style.top = (j * S.step) + 'px'; sn.setAttribute('aria-hidden', 'true');
      deck.appendChild(sn);
    }

    // le pagine fisse che non entrano si rimpiccioliscono
    pages.concat([made.retro]).forEach(function (p) {
      if (p.classList.contains('flow') || p.dataset.fill) return;
      var f = 1;
      p.style.setProperty('--fit', 1);
      while (p.scrollHeight > p.clientHeight + 1 && f > 0.7) { f -= 0.04; p.style.setProperty('--fit', f.toFixed(2)); }
    });

    btnPrev.hidden = false; btnNext.hidden = false;
    S.sig = [g.W, g.H, g.spread].join('x');
    S.cur = -1;
    S.leaves.forEach(function (l) { l.t = -1; });
  }

  function buildIndex(pages) {
    var ix = pages.filter(function (p) { return p.dataset.chapter === 'intro' && $('[data-ix]', p); })[0];
    if (!ix) return;
    var ol = $('[data-ix]', ix);
    $$('li a', ol).forEach(function (a) {
      var n = S.ids[a.getAttribute('href')];
      var span = document.createElement('span'); span.textContent = a.textContent;
      var num = document.createElement('span'); num.className = 'ix-n'; num.textContent = n != null ? 'p. ' + n : '';
      a.textContent = ''; a.appendChild(span); a.appendChild(num);
    });
  }

  function teardown() {
    root.classList.remove('has-book');
    bookEl.hidden = true; bookEl.textContent = '';
    $$('.snap', deck).forEach(function (n) { n.remove(); });
    btnPrev.hidden = true; btnNext.hidden = true;
    stage.removeAttribute('style');
    stage.dataset.chapter = 'cover';
    S.mode = 'flat'; S.pages = []; S.leaves = []; S.ids = {}; S.cur = -1;
    $$('#chips a').forEach(function (a) { a.removeAttribute('aria-current'); });
  }

  /* ---------- rendering dei fogli ---------- */
  function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

  function render(p) {
    var reduced = mqReduce.matches;
    var L = S.L, spread = S.spread === 2, e0 = 0;
    S.leaves.forEach(function (lf, k) {
      var t = clamp(p - k, 0, 1);
      if (reduced) t = t >= 0.5 ? 1 : 0;
      if (k === 0) e0 = ease(t);
      if (t === lf.t) return;
      lf.t = t;
      var e = ease(t);
      lf.el.style.transform = e === 0 ? 'none' : 'rotateY(' + (-180 * e).toFixed(2) + 'deg)';
      lf.el.style.zIndex = t >= 0.5 ? k + 1 : L - k + 1;
      lf.el.style.setProperty('--shf', (t < 0.5 ? t * 0.9 : 0).toFixed(3));
      lf.el.style.setProperty('--shb', (t >= 0.5 ? (1 - t) * 0.9 : 0).toFixed(3));
      lf.el.style.visibility = (!spread && t >= 1) ? 'hidden' : 'visible';
    });
    bookEl.style.setProperty('--shift', spread ? (-S.pw / 2 * (1 - e0)).toFixed(1) : 0);
    stage.style.setProperty('--open', reduced ? 0 : clamp(p, 0, 1).toFixed(3));
    stage.style.setProperty('--prog', (L ? p / L : 0).toFixed(3));
    var s = clamp(Math.round(p), 0, L);
    if (s !== S.cur) setCurrent(s);
  }

  function chapterOf(s) {
    if (s >= S.L) return 'retro';
    var pg = S.spread === 2 ? S.pages[2 * s] : S.pages[s];
    return pg ? pg.dataset.chapter : 'cover';
  }

  function setCurrent(s) {
    var spread = S.spread === 2, L = S.L;
    S.cur = s;
    S.leaves.forEach(function (lf, k) {
      setInert(lf.front, k !== s);
      if (lf.back) setInert(lf.back, k !== s - 1);
    });
    setInert(S.base, s !== L);
    var ch = chapterOf(s);
    if (stage.dataset.chapter !== ch) {
      stage.dataset.chapter = ch;
      var word = WORDS[ch] || '';
      if (mqReduce.matches) tableWord.textContent = word;
      else {
        tableWord.classList.add('is-out');
        setTimeout(function () { tableWord.textContent = word; tableWord.classList.remove('is-out'); }, 200);
      }
    } else if (!tableWord.textContent) tableWord.textContent = WORDS[ch] || '';
    var href = CHIP[ch];
    $$('#chips a').forEach(function (a) {
      if (a.getAttribute('href') === href) {
        a.setAttribute('aria-current', 'true');
        var x = a.offsetLeft - (chips.clientWidth - a.offsetWidth) / 2;
        if (chips.scrollWidth > chips.clientWidth) chips.scrollTo({ left: x, behavior: mqReduce.matches ? 'auto' : 'smooth' });
      } else a.removeAttribute('aria-current');
    });
    var label;
    if (s === 0) label = 'Copertina';
    else if (s >= L) label = 'Retro';
    else label = spread ? 'Pagine ' + (2 * s - 1) + '–' + (2 * s) : 'Pagina ' + s;
    var cur = document.querySelector('.chips a[aria-current="true"]');
    counter.textContent = '';
    var c1 = document.createElement('span'); c1.textContent = label; counter.appendChild(c1);
    if (cur) { var c2 = document.createElement('span'); c2.className = 'counter-ch'; c2.textContent = ' · ' + cur.textContent; counter.appendChild(c2); }
    btnPrev.disabled = s <= 0; btnNext.disabled = s >= L;
    clearTimeout(settleT);
    settleT = setTimeout(function () { live.textContent = counter.textContent; }, 350);
  }

  /* ---------- navigazione ---------- */
  var tgt = null, tgtT = 0;
  function goLeaf(t) {
    t = clamp(t, 0, S.L);
    tgt = t; clearTimeout(tgtT); tgtT = setTimeout(function () { tgt = null; }, 900);
    window.scrollTo({ top: t * S.step, behavior: mqReduce.matches ? 'auto' : 'smooth' });
  }
  function goPage(i) { goLeaf(S.spread === 2 ? Math.ceil(i / 2) : i); }

  function onScroll() {
    if (raf || S.mode !== 'book') return;
    raf = requestAnimationFrame(function () {
      raf = 0;
      S.p = clamp(window.scrollY / S.step, 0, S.L);
      render(S.p);
    });
  }

  document.addEventListener('click', function (ev) {
    if (S.mode !== 'book') return;
    var a = ev.target.closest && ev.target.closest('a[href^="#"]');
    if (!a) return;
    var i = S.ids[a.getAttribute('href')];
    if (i == null) return;
    ev.preventDefault();
    goPage(i);
  });
  function now() { return tgt != null ? tgt : S.cur; }
  btnPrev.addEventListener('click', function () { goLeaf(now() - 1); });
  btnNext.addEventListener('click', function () { goLeaf(now() + 1); });

  document.addEventListener('keydown', function (ev) {
    if (S.mode !== 'book' || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    var tag = (ev.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    var k = ev.key;
    if (k === 'ArrowRight' || k === 'PageDown') { ev.preventDefault(); goLeaf(now() + 1); }
    else if (k === 'ArrowLeft' || k === 'PageUp') { ev.preventDefault(); goLeaf(now() - 1); }
  });

  // swipe orizzontale (il verticale è lo scroll nativo, touch-action: pan-y)
  var sw = null;
  bookEl.addEventListener('pointerdown', function (ev) {
    if (ev.pointerType === 'mouse') return;
    sw = { x: ev.clientX, y: ev.clientY };
  });
  bookEl.addEventListener('pointerup', function (ev) {
    if (!sw) return;
    var dx = ev.clientX - sw.x, dy = ev.clientY - sw.y; sw = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) goLeaf(now() + (dx < 0 ? 1 : -1));
  });
  bookEl.addEventListener('pointercancel', function () { sw = null; });

  /* ---------- ciclo di vita ---------- */
  function init() {
    if (wantBook()) {
      build();
      var h = S.ids[location.hash];
      if (h != null) window.scrollTo({ top: (S.spread === 2 ? Math.ceil(h / 2) : h) * S.step, behavior: 'auto' });
      S.p = clamp(window.scrollY / S.step, 0, S.L);
      render(S.p);
    }
    root.classList.add('ready');
  }

  function onResize() {
    clearTimeout(resizeT);
    resizeT = setTimeout(function () {
      var want = wantBook();
      if (!want && S.mode === 'book') { teardown(); return; }
      if (want && S.mode === 'flat') { init(); return; }
      if (S.mode === 'book') {
        var g = geometry();
        var sig = [g.W, g.H, g.spread].join('x');
        if (sig === S.sig) return;
        var keep = S.L ? S.p / S.L : 0;
        build();
        window.scrollTo({ top: Math.round(keep * S.L * S.step), behavior: 'auto' });
        S.p = clamp(window.scrollY / S.step, 0, S.L);
        render(S.p);
      }
    }, 160);
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onResize);
  var onMq = function () { if (S.mode === 'book') { S.leaves.forEach(function (l) { l.t = -1; }); render(S.p); } };
  if (mqReduce.addEventListener) mqReduce.addEventListener('change', onMq); else if (mqReduce.addListener) mqReduce.addListener(onMq);

  var started = false;
  function start() { if (started) return; started = true; try { init(); } catch (e) { root.classList.add('ready'); if (window.console) console.error(e); } }
  if (document.fonts && document.fonts.load) {
    Promise.all([document.fonts.load('1em "League Gothic"'), document.fonts.load('1em Newsreader'), document.fonts.load('italic 1em Newsreader')]).then(start, start);
    setTimeout(start, 2000);
  } else start();
})();
