(() => {
  'use strict';
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.documentElement;

  // Theme: dark by default, the visitor's choice is remembered.
  const currentTheme = () => root.dataset.theme === 'light' ? 'light' : 'dark';
  const syncTheme = () => {
    const light = currentTheme() === 'light';
    $('meta[name="theme-color"]').setAttribute('content', light ? '#eef2e9' : '#090c0a');
    $('#themeToggle').setAttribute('aria-label', light ? 'Включить тёмную тему' : 'Включить светлую тему');
  };
  $('#themeToggle').addEventListener('click', () => {
    root.dataset.theme = currentTheme() === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('fg-track-theme', root.dataset.theme); } catch (_) {}
    syncTheme();
  });
  syncTheme();

  // The floating header turns to glass once the page is scrolled.
  const header = $('#siteHeader');
  const onScroll = () => header.classList.toggle('is-scrolled', scrollY > 24);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Mobile menu from the original header.
  const menuToggle = $('#menuToggle');
  const mobileMenu = $('#mobileMenu');
  const compactHeader = matchMedia('(max-width: 1100px)');
  function setMenu(open) {
    open = open && compactHeader.matches;
    menuToggle.setAttribute('aria-expanded', String(open));
    menuToggle.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
    mobileMenu.classList.toggle('is-open', open);
    mobileMenu.setAttribute('aria-hidden', String(!open));
    mobileMenu.inert = !open;
    document.body.classList.toggle('menu-open', open);
  }
  menuToggle.addEventListener('click', () => setMenu(menuToggle.getAttribute('aria-expanded') !== 'true'));
  $$('a', mobileMenu).forEach(a => a.addEventListener('click', () => setMenu(false)));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && menuToggle.getAttribute('aria-expanded') === 'true') { setMenu(false); menuToggle.focus(); }
  });
  compactHeader.addEventListener('change', () => setMenu(false));

  // Search across the page sections (Cmd/Ctrl+K or the search button).
  const searchDialog = $('#headerSearchDialog');
  const searchInput = $('#headerSearchInput');
  const searchResults = $('#headerSearchResults');
  const searchSections = $$('#siteNav a').map(link => ({
    label: link.textContent.trim(),
    href: link.getAttribute('href'),
    content: $(link.getAttribute('href'))?.textContent || ''
  }));
  let searchReturnFocus = null;
  function renderSearch() {
    const query = searchInput.value.trim().toLocaleLowerCase('ru');
    const matches = searchSections.filter(item => `${item.label} ${item.content}`.toLocaleLowerCase('ru').includes(query));
    searchResults.replaceChildren();
    matches.forEach(item => {
      const link = document.createElement('a');
      link.href = item.href;
      link.textContent = item.label;
      link.addEventListener('click', () => { searchReturnFocus = null; searchDialog.close(); });
      searchResults.append(link);
    });
    if (!matches.length) {
      const message = document.createElement('p');
      message.textContent = 'Ничего не найдено. Попробуйте другой запрос.';
      searchResults.append(message);
    }
  }
  function openSearch() {
    if (searchDialog.open) return;
    searchReturnFocus = document.activeElement;
    setMenu(false);
    searchInput.value = '';
    renderSearch();
    searchDialog.showModal();
    searchInput.focus();
  }
  $$('[data-header-search]').forEach(button => button.addEventListener('click', openSearch));
  searchInput.addEventListener('input', renderSearch);
  $('#headerSearchClose').addEventListener('click', () => searchDialog.close());
  searchDialog.addEventListener('click', e => { if (e.target === searchDialog) searchDialog.close(); });
  searchDialog.addEventListener('close', () => { if (searchReturnFocus) searchReturnFocus.focus(); });
  document.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); }
  });

  // Keep FAQ exclusive where <details name> is not supported.
  const faq = $$('.faq-items details');
  faq.forEach(item => item.addEventListener('toggle', () => {
    if (item.open) faq.forEach(other => { if (other !== item) other.open = false; });
  }));

  // The hero photo drifts a little slower than the page.
  const heroPhoto = $('.hero-photo');
  if (heroPhoto && !reduceMotion) {
    let pTick = 0;
    const drift = () => { pTick = 0; const y = Math.min(scrollY, innerHeight * 1.2); heroPhoto.style.transform = `translate3d(0, ${(y * 0.16).toFixed(1)}px, 0)`; };
    addEventListener('scroll', () => { if (!pTick) pTick = requestAnimationFrame(drift); }, { passive: true });
  }

  // Section parts rise in once, staggered within each group.
  const reveals = $$('.reveal');
  if (reduceMotion || !('IntersectionObserver' in window)) {
    reveals.forEach(el => el.classList.add('is-in'));
  } else {
    reveals.forEach(el => {
      const siblings = [...el.parentElement.children].filter(c => c.classList.contains('reveal'));
      el.style.transitionDelay = `${siblings.indexOf(el) * 80}ms`;
    });
    const io = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) { entry.target.classList.add('is-in'); io.unobserve(entry.target); }
    }), { rootMargin: '0px 0px -8% 0px' });
    reveals.forEach(el => io.observe(el));
  }

  // Scroll-driven assembly. Without motion or on short screens every step stays readable.
  const assembly = $('#deviceAssembly');
  if (assembly) {
    const sticky = $('.assembly-sticky', assembly);
    const items = $$('.tour-step', assembly);
    const buttons = $$('[data-assembly-step]', assembly);
    const segments = [];
    const shortScreen = matchMedia('(max-height: 600px)');
    const clamp = v => Math.max(0, Math.min(1, v));
    const ease = v => { const t = clamp(v); return t * t * (3 - 2 * t); };
    let enabled = false, raf = 0, current = -1;

    // Frames of the real assembly (rendered from the STL model), played by scroll position.
    const FRAMES = 294;
    const CHAPTERS = [0, 24, 66, 96, 138, 180, 216, 252, 294];   // first frame of the intro and of each of the seven nodes
    const stage = $('.assembly-stage', assembly);
    const canvas = $('.assembly-canvas', assembly);
    const ctx = canvas.getContext('2d');
    const frames = [];
    let wanted = 0, drawn = '', started = false;
    function fitCanvas() {
      const ratio = Math.min(devicePixelRatio || 1, 2);
      canvas.width = Math.round(stage.clientWidth * ratio);
      canvas.height = Math.round(stage.clientHeight * ratio);
      drawn = '';
      drawFrame(wanted);
    }
    const ready = i => frames[i] && frames[i].complete && frames[i].naturalWidth;
    function nearest(i, dir) { while (i >= 0 && i < FRAMES && !ready(i)) i += dir; return i >= 0 && i < FRAMES ? i : -1; }
    function paint(img, alpha) {
      const k = Math.min(canvas.width / img.naturalWidth, canvas.height / img.naturalHeight);
      const w = img.naturalWidth * k, h = img.naturalHeight * k;
      ctx.globalAlpha = alpha;
      ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    }
    // pos is a fractional frame number: the two neighbouring frames are blended
    function drawFrame(pos) {
      wanted = pos;
      pos = Math.max(0, Math.min(FRAMES - 1, pos));
      const lo = nearest(Math.floor(pos), -1) >= 0 ? nearest(Math.floor(pos), -1) : nearest(Math.floor(pos), 1);
      if (lo < 0) return;
      const hi = ready(Math.min(FRAMES - 1, lo + 1)) ? Math.min(FRAMES - 1, lo + 1) : lo;
      const t = hi === lo ? 0 : Math.max(0, Math.min(1, pos - lo));
      const key = `${lo}:${hi}:${Math.round(t * 255)}`;
      if (key === drawn) return;
      drawn = key;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      paint(frames[lo], 1);
      if (t > 0.01) paint(frames[hi], t);
      ctx.globalAlpha = 1;
      stage.classList.add('is-ready');
    }
    function loadFrames() {
      if (started) return;
      started = true;
      for (let i = 0; i < FRAMES; i++) {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => { if (img.decode) img.decode().catch(() => {}); if (Math.abs(i - wanted) < 3 || i === 0) { drawn = ''; drawFrame(wanted); } };
        img.src = `assets/tour/f${String(i).padStart(2, '0')}.webp`;
        frames.push(img);
      }
    }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver((entries, o) => { if (entries.some(e => e.isIntersecting)) { loadFrames(); o.disconnect(); } }, { rootMargin: '900px 0px' }).observe(assembly);
    } else loadFrames();
    if ('ResizeObserver' in window) new ResizeObserver(fitCanvas).observe(stage);
    fitCanvas();

    function setStep(index) {
      if (index === current) return;
      current = index;
      items.forEach((item, i) => {
        item.classList.toggle('is-active', i === index);
        if (i === index) buttons[i].setAttribute('aria-current', 'step');
        else buttons[i].removeAttribute('aria-current');
      });
    }
    let target = 0, shown = 0, lastT = 0;
    function readProgress() {
      const top = parseFloat(getComputedStyle(sticky).top) || 0;
      const distance = Math.max(1, assembly.offsetHeight - sticky.offsetHeight);
      return clamp((top - assembly.getBoundingClientRect().top) / distance);
    }
    const labelCount = $('.tour-label-count', assembly), labelName = $('.tour-label-name', assembly);
    const TAGS = ['Разбор', ...$$('.tour-name small', assembly).map(n => n.textContent.trim())];
    const NAMES = ['Устройство в разборе', ...$$('.tour-name', assembly).map(n => n.firstChild.textContent.trim())];
    function chapterOf(pos) { let c = 0; while (c < CHAPTERS.length - 2 && pos >= CHAPTERS[c + 1]) c++; return c; }
    function updateTour(pos) {
      const c = chapterOf(pos);
      setStep(c === 0 ? -1 : c - 1);
      if (labelCount) labelCount.textContent = c === 0 ? 'Разбор' : TAGS[c];
      if (labelName) labelName.textContent = NAMES[c];
    }
    function renderAssembly() {
      raf = 0;
      if (!enabled) return;
      target = readProgress();
      // critically damped follow: fast when far, soft when close
      const now = performance.now(), dt = Math.min(64, now - (lastT || now - 16));
      lastT = now;
      shown += (target - shown) * (1 - Math.exp(-dt / 140));
      if (Math.abs(target - shown) < 0.00002) shown = target;
      drawFrame(shown * (FRAMES - 1));
      segments.forEach((seg, i) => seg.style.setProperty('--fill', String(clamp(shown * 3 - i))));
      updateTour(shown * (FRAMES - 1));
      if (shown !== target) raf = requestAnimationFrame(renderAssembly); else lastT = 0;
    }
    const schedule = () => { if (enabled && !raf) raf = requestAnimationFrame(renderAssembly); };
    function configure() {
      enabled = !reduceMotion && !shortScreen.matches;
      assembly.classList.toggle('assembly-ready', enabled);
      if (enabled) { shown = target = readProgress(); schedule(); }
      else { assembly.removeAttribute('style'); segments.forEach(seg => seg.style.removeProperty('--fill')); setStep(0); drawFrame(FRAMES - 1); }
    }
    buttons.forEach((button, index) => button.addEventListener('click', () => {
      if (!enabled) { setStep(index); return; }
      const top = parseFloat(getComputedStyle(sticky).top) || 0;
      const distance = Math.max(1, assembly.offsetHeight - sticky.offsetHeight);
      scrollTo({ top: scrollY + assembly.getBoundingClientRect().top - top + distance * (CHAPTERS[index + 1] + 1) / (FRAMES - 1), behavior: 'smooth' });
    }));
    addEventListener('scroll', schedule, { passive: true });
    addEventListener('resize', configure, { passive: true });
    shortScreen.addEventListener('change', configure);
    if ('ResizeObserver' in window) new ResizeObserver(schedule).observe(sticky);
    configure();
  }

  // Jump replay: one FS 360 along a ballistic arc, seen from the side.
  const jump = $('#jump');
  if (!jump) return;
  const AIRTIME = 0.82;
  const G = 9.81;
  const P0 = [428, 322], C = [663, -20], P2 = [902, 404];
  const board = $('#board');
  const spin = $('#boardSpin');
  const ghosts = $('#ghosts');
  const scrub = $('#scrub');
  const out = { time: $('#rTime'), yaw: $('#rYaw'), height: $('#rHeight') };
  const ghostAt = [0, .14, .28, .42, .56, .7, .84, 1];
  const fmt = (n, d = 2) => n.toFixed(d).replace('.', ',');
  const smooth = t => t * t * (3 - 2 * t);

  function pose(u) {
    const a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u;
    const x = a * P0[0] + b * C[0] + c * P2[0];
    const y = a * P0[1] + b * C[1] + c * P2[1];
    const yaw = 360 * smooth(u);
    const cos = Math.cos(yaw * Math.PI / 180);
    // Seen from the side, a spinning board shortens to its width at 90° and 270°.
    const sx = Math.sign(cos || 1) * Math.max(Math.abs(cos), .16);
    const tilt = -18 + 40 * u;
    return { x, y, yaw, sx, tilt };
  }
  const transformFor = p => [`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${p.tilt.toFixed(1)})`, `scale(${p.sx.toFixed(3)} 1)`];

  const states = $$('#jumpStates li');
  const ghostEls = ghostAt.map(u => {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    const inner = spin.cloneNode(true);
    inner.removeAttribute('id');
    const [outer, scale] = transformFor(pose(u));
    g.setAttribute('class', 'ghost');
    g.dataset.fade = (.12 + .38 * u).toFixed(2);
    g.setAttribute('transform', outer);
    inner.setAttribute('transform', scale);
    g.append(inner);
    ghosts.append(g);
    return { u, el: g };
  });

  function render(u) {
    const p = pose(u);
    const [outer, scale] = transformFor(p);
    board.setAttribute('transform', outer);
    spin.setAttribute('transform', scale);
    // Ghosts trail behind the board like a long-exposure photo.
    ghostEls.forEach(g => { g.el.style.opacity = g.u <= u - .02 ? g.el.dataset.fade : 0; });
    const t = u * AIRTIME;
    const h = Math.max(0, G * AIRTIME / 2 * t - G * t * t / 2);
    out.time.textContent = fmt(t);
    out.yaw.textContent = Math.round(p.yaw);
    out.height.textContent = fmt(h);
    scrub.value = Math.round(u * 1000);
    scrub.setAttribute('aria-valuetext', `${fmt(t)} с, поворот ${Math.round(p.yaw)}°`);
    const state = u <= 0 ? 'ground' : u < .08 ? 'takeoff' : u < .92 ? 'airborne' : 'landing';
    states.forEach(li => li.classList.toggle('is-on', li.dataset.state === state));
  }

  let frame = 0;
  function play() {
    cancelAnimationFrame(frame);
    if (reduceMotion) { render(1); return; }
    const duration = 2400;
    let start = 0;
    const step = now => {
      if (!start) start = now;
      const u = Math.min(1, (now - start) / duration);
      render(u);
      if (u < 1) frame = requestAnimationFrame(step);
    };
    render(0);
    frame = requestAnimationFrame(step);
  }

  scrub.addEventListener('input', () => { cancelAnimationFrame(frame); render(scrub.value / 1000); });
  $('#replay').addEventListener('click', play);

  // On narrow screens frame the flight itself, so the labels stay legible.
  const scene = $('.jump-scene');
  const narrow = matchMedia('(max-width: 640px)');
  const frameScene = () => scene.setAttribute('viewBox', narrow.matches ? '300 100 760 430' : '100 100 1100 440');
  narrow.addEventListener('change', frameScene);
  frameScene();

  render(1);
  if (!reduceMotion && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) { io.disconnect(); setTimeout(play, 350); }
    }, { threshold: .45 });
    io.observe(jump);
  }
})();

/* Floating CTA appears once the hero is scrolled past. */
(() => {
  const cta = document.querySelector('.float-cta');
  const hero = document.querySelector('.hero');
  const contact = document.querySelector('#apply') || document.querySelector('#contact');
  if (!cta || !hero) return;
  const update = () => {
    const past = window.scrollY > hero.offsetHeight * 0.8;
    const atEnd = contact && contact.getBoundingClientRect().top < window.innerHeight * 0.7;
    cta.classList.toggle('is-shown', past && !atEnd);
  };
  window.addEventListener('scroll', update, { passive: true });
  update();
})();

/* App cards: the scene is pinned, scroll position picks the card, the phone follows. */
(() => {
  const scene = document.querySelector('#appScroll');
  const tabs = [...document.querySelectorAll('[data-app-tab]')];
  const shots = [...document.querySelectorAll('.app-phone img')];
  if (!scene || !tabs.length) return;
  const sticky = scene.querySelector('.app-sticky');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const narrow = matchMedia('(max-width: 820px), (max-height: 600px)');
  let cur = -1, raf = 0;
  const pick = (i) => {
    if (i === cur) return;
    cur = i;
    tabs.forEach((t, k) => { t.setAttribute('aria-selected', String(k === i)); t.tabIndex = k === i ? 0 : -1; });
    shots.forEach((im, k) => im.classList.toggle('is-on', k === i));
  };
  const pinned = () => !reduce && !narrow.matches;
  const read = () => {
    raf = 0;
    scene.classList.toggle('is-pinned', pinned());
    if (!pinned()) return;
    const top = parseFloat(getComputedStyle(sticky).top) || 0;
    const dist = Math.max(1, scene.offsetHeight - sticky.offsetHeight);
    const p = Math.max(0, Math.min(0.9999, (top - scene.getBoundingClientRect().top) / dist));
    pick(Math.floor(p * tabs.length));
  };
  const schedule = () => { if (!raf) raf = requestAnimationFrame(read); };
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule, { passive: true });
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => {
      if (!pinned()) { pick(i); return; }
      const top = parseFloat(getComputedStyle(sticky).top) || 0;
      const dist = Math.max(1, scene.offsetHeight - sticky.offsetHeight);
      scrollTo({ top: scrollY + scene.getBoundingClientRect().top - top + dist * ((i + 0.5) / tabs.length), behavior: 'smooth' });
    });
    t.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
      if (d) { e.preventDefault(); const n = (i + d + tabs.length) % tabs.length; tabs[n].focus(); tabs[n].click(); }
    });
  });

  read();
})();

/* Apply form: sends the request to the team's email via FormSubmit; falls back to a prefilled email. */
(() => {
  'use strict';
  const form = document.getElementById('applyForm');
  if (!form) return;
  const status = document.getElementById('applyStatus');
  const consent = form.querySelector('.apply-consent');
  const btn = form.querySelector('button[type="submit"]');
  const setStatus = (text, kind) => { status.textContent = text; status.className = 'apply-status' + (kind ? ' is-' + kind : ''); };
  const labels = { type: 'Тип заявки', name: 'Имя', contact: 'Контакт', city: 'Город или курорт', level: 'Уровень катания', comment: 'Комментарий' };
  const mail = document.querySelector('a[href^="mailto:"]');
  const to = mail ? mail.getAttribute('href').replace(/^mailto:/, '').split('?')[0] : '';
  const endpoint = (form.dataset.endpoint || '').trim() || (to ? 'https://formsubmit.co/ajax/' + to : '');
  const openMail = (subject, body) => { location.href = 'mailto:' + to + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body); };

  form.addEventListener('input', e => { if (e.target.getAttribute('aria-invalid') === 'true' && e.target.value.trim()) e.target.removeAttribute('aria-invalid'); });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    form.querySelectorAll('[aria-invalid]').forEach(el => el.removeAttribute('aria-invalid'));
    consent.classList.remove('is-invalid');
    const invalid = [...form.querySelectorAll('input[required], textarea[required]')].filter(el => !(el.type === 'checkbox' ? el.checked : el.value.trim()));
    if (invalid.length) {
      invalid.forEach(el => el.type === 'checkbox' ? consent.classList.add('is-invalid') : el.setAttribute('aria-invalid', 'true'));
      invalid[0].focus();
      setStatus('Заполни имя, контакт и подтверди согласие.', 'error');
      return;
    }
    const data = new FormData(form);
    if (String(data.get('_honey') || '')) return;
    const fields = Object.keys(labels).map(k => [labels[k], String(data.get(k) || '').trim()]).filter(([, v]) => v);
    const subject = 'Заявка FG-Track: ' + data.get('type');
    const body = fields.map(([l, v]) => l + ': ' + v).join('\n');
    if (!endpoint) { openMail(subject, body); return; }

    btn.disabled = true;
    setStatus('Отправляем…');
    try {
      const payload = Object.fromEntries(fields);
      Object.assign(payload, { _subject: subject, _template: 'table', _captcha: 'false' });
      const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(payload) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || String(json.success) !== 'true') throw new Error(json.message || res.status);
      form.reset();
      setStatus('Готово! Заявка отправлена, мы скоро напишем.', 'ok');
    } catch (_) {
      setStatus('Не получилось отправить с сайта. Открываем почту с готовым письмом.', 'error');
      openMail(subject, body);
    } finally {
      btn.disabled = false;
    }
  });
})();
