'use strict';
(function () {
  const $ = (s, r) => (r || document).querySelector(s);
  const TAU = Math.PI * 2;
  const reduceMQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  const reduced = () => reduceMQ.matches;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const nf = new Intl.NumberFormat();
  const pf = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 0 });

  /* ================= Fair randomness (crypto.getRandomValues) ================= */
  const hasCrypto = !!(window.crypto && window.crypto.getRandomValues);
  function u32() {
    if (hasCrypto) { const a = new Uint32Array(1); window.crypto.getRandomValues(a); return a[0]; }
    return Math.floor(Math.random() * 0x100000000);
  }
  // Unbiased integer in [0, n) via rejection sampling
  function randInt(n) {
    const lim = 0x100000000 - (0x100000000 % n);
    let x;
    do { x = u32(); } while (x >= lim);
    return x % n;
  }
  const rand = () => u32() / 0x100000000;
  const uid = () => Date.now().toString(36) + u32().toString(36);

  /* ================= State + storage ================= */
  const KEY = 'spin.v1';
  const MIN = 2, MAX = 30, SIDES = [4, 6, 8, 10, 12, 20];

  function mkList(name, texts) {
    return { id: uid(), name, items: texts.map(t => ({ id: uid(), text: t, out: false })) };
  }
  function defaults() {
    const a = mkList('Lunch', ['Pizza', 'Sushi', 'Tacos', 'Burgers', 'Ramen', 'Salad', 'Curry', 'Falafel']);
    const b = mkList('Who pays?', ['Alex', 'Sam', 'Jordan', 'Taylor', 'Riley']);
    return {
      v: 1, lists: [a, b], activeId: a.id, removeWinner: false, sound: true, tab: 'wheel',
      coin: { heads: 0, tails: 0, recent: [] },
      dice: { count: 2, sides: 6, history: [] }
    };
  }
  function load() {
    const d = defaults();
    let s = null;
    try { const raw = localStorage.getItem(KEY); if (raw) s = JSON.parse(raw); } catch (e) { s = null; }
    if (!s || typeof s !== 'object') return d;
    try {
      const lists = (Array.isArray(s.lists) ? s.lists : [])
        .filter(l => l && Array.isArray(l.items))
        .map(l => ({
          id: String(l.id || uid()),
          name: String(l.name || 'List').slice(0, 30),
          items: l.items.filter(i => i && typeof i.text === 'string').slice(0, MAX)
            .map(i => ({ id: String(i.id || uid()), text: i.text.slice(0, 40), out: !!i.out }))
        }))
        .filter(l => l.items.length >= MIN);
      if (!lists.length) return d;
      const c = s.coin || {}, di = s.dice || {};
      return {
        v: 1, lists,
        activeId: lists.some(l => l.id === s.activeId) ? s.activeId : lists[0].id,
        removeWinner: !!s.removeWinner,
        sound: s.sound !== false,
        tab: ['wheel', 'coin', 'dice'].includes(s.tab) ? s.tab : 'wheel',
        coin: {
          heads: Math.max(0, Math.floor(+c.heads || 0)),
          tails: Math.max(0, Math.floor(+c.tails || 0)),
          recent: Array.isArray(c.recent) ? c.recent.filter(x => x === 'H' || x === 'T').slice(-24) : []
        },
        dice: {
          count: clamp(Math.floor(+di.count || 2), 1, 6),
          sides: SIDES.includes(+di.sides) ? +di.sides : 6,
          history: (Array.isArray(di.history) ? di.history : [])
            .filter(h => h && Array.isArray(h.values) && SIDES.includes(+h.sides))
            .slice(0, 10)
        }
      };
    } catch (e) { return d; }
  }
  const state = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* storage unavailable: keep working in memory */ } }

  const currentList = () => state.lists.find(l => l.id === state.activeId) || state.lists[0];
  const activeItems = () => currentList().items.filter(i => !i.out);

  /* ================= Sound + haptics ================= */
  let actx = null, lastTick = 0, lastBuzz = 0;
  function audio() {
    if (!state.sound) return null;
    try {
      if (!actx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        actx = new AC();
      }
      if (actx.state === 'suspended') actx.resume();
      return actx;
    } catch (e) { return null; }
  }
  function tick() {
    const now = performance.now();
    if (now - lastTick < 28) return;
    lastTick = now;
    if (now - lastBuzz > 70) { lastBuzz = now; buzz(4); }
    const a = audio(); if (!a) return;
    const t = a.currentTime;
    const o = a.createOscillator(), g = a.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(1500, t);
    o.frequency.exponentialRampToValueAtTime(500, t + 0.03);
    g.gain.setValueAtTime(0.06, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    o.connect(g); g.connect(a.destination);
    o.start(t); o.stop(t + 0.05);
  }
  function notes(freqs, step, type, vol, len) {
    const a = audio(); if (!a) return;
    const t0 = a.currentTime + 0.01;
    freqs.forEach((f, i) => {
      const t = t0 + i * step;
      const o = a.createOscillator(), g = a.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g); g.connect(a.destination);
      o.start(t); o.stop(t + len + 0.02);
    });
  }
  const fanfare = () => notes([523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5], 0.09, 'triangle', 0.18, 0.35);
  const ting = () => notes([1318.5, 1975.5], 0.06, 'sine', 0.12, 0.6);
  function rattle(count) {
    const a = audio(); if (!a) return;
    const n = Math.min(14, 5 + count * 2);
    for (let i = 0; i < n; i++) {
      const t = a.currentTime + 0.02 + i * (0.04 + Math.random() * 0.04);
      const len = 0.03;
      const buf = a.createBuffer(1, Math.floor(a.sampleRate * len), a.sampleRate);
      const d = buf.getChannelData(0);
      for (let j = 0; j < d.length; j++) d[j] = (Math.random() * 2 - 1) * (1 - j / d.length);
      const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
      src.buffer = buf; f.type = 'bandpass'; f.frequency.value = 1800 + Math.random() * 1600; f.Q.value = 2;
      g.gain.value = 0.35;
      src.connect(f); f.connect(g); g.connect(a.destination);
      src.start(t);
    }
  }
  function buzz(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* ignore */ } }

  const soundBtn = $('#soundBtn');
  function renderSound() { soundBtn.setAttribute('aria-pressed', String(state.sound)); }
  soundBtn.addEventListener('click', () => {
    state.sound = !state.sound; save(); renderSound();
    if (state.sound) ting();
  });

  /* ================= Wheel ================= */
  const COLORS = ['#FF4D3D', '#FFB020', '#19B394', '#3D6BFF', '#E8458B', '#7CC943', '#8B5CF6', '#22C3E6'];
  const DARK_TEXT = new Set(['#FFB020', '#7CC943', '#22C3E6']);
  const INK = '#1A1450';
  const FONT = 'ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", system-ui, sans-serif';
  function segColor(i, n) {
    let c = i % COLORS.length;
    if (n > 1 && i === n - 1 && c === 0) c = 3; // avoid last segment matching the first
    return COLORS[c];
  }
  const textOn = col => (DARK_TEXT.has(col) ? INK : '#FFFFFF');

  const canvas = $('#wheel'), ctx = canvas.getContext('2d');
  const wheelBox = $('#wheelBox'), pointerEl = $('#pointer'), spinBtn = $('#spinBtn'), hintEl = $('#wheelHint');
  let dpr = 1, cache = null, wheelN = 0, rot = 0;
  let lastIdx = -1, pointerKick = 0, pointerDir = 1, celebrating = false;
  const sp = { active: false, from: 0, to: 0, start: 0, dur: 0, dir: 1 };

  function geo() {
    const S = canvas.width, c = S / 2;
    const outer = c - dpr;
    const rimW = Math.max(12 * dpr, S * 0.058);
    return { S, c, outer, rimW, R: outer - rimW };
  }
  function resize() {
    const w = wheelBox.clientWidth;
    if (!w) return;
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    const px = Math.round(w * dpr);
    if (canvas.width !== px) { canvas.width = px; canvas.height = px; }
    buildCache(); draw();
  }
  function fit(g, text, max) {
    if (g.measureText(text).width <= max) return text;
    let s = text;
    while (s.length > 1 && g.measureText(s + '…').width > max) s = s.slice(0, -1);
    return s.trimEnd() + '…';
  }
  function buildCache() {
    const items = activeItems();
    const n = items.length;
    wheelN = n;
    const { S, c, R } = geo();
    if (!S) return;
    if (!cache) cache = document.createElement('canvas');
    cache.width = S; cache.height = S;
    const g = cache.getContext('2d');
    g.clearRect(0, 0, S, S);
    if (n === 0) return;
    const seg = TAU / n;
    for (let i = 0; i < n; i++) {
      const a0 = -Math.PI / 2 + i * seg;
      g.beginPath(); g.moveTo(c, c); g.arc(c, c, R, a0, a0 + seg); g.closePath();
      g.fillStyle = segColor(i, n); g.fill();
    }
    // soft dome shading
    const rg = g.createRadialGradient(c, c, R * 0.15, c, c, R);
    rg.addColorStop(0, 'rgba(255,255,255,0.18)');
    rg.addColorStop(0.65, 'rgba(255,255,255,0)');
    rg.addColorStop(1, 'rgba(10,6,60,0.18)');
    g.fillStyle = rg; g.beginPath(); g.arc(c, c, R, 0, TAU); g.fill();
    // dividers
    if (n > 1) {
      g.strokeStyle = 'rgba(255,255,255,0.9)';
      g.lineWidth = Math.max(1.5 * dpr, R * 0.009);
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + i * seg;
        g.beginPath(); g.moveTo(c, c); g.lineTo(c + Math.cos(a) * R, c + Math.sin(a) * R); g.stroke();
      }
    }
    // labels
    const hubR = R * 0.3;
    const maxW = R - hubR - R * 0.1;
    const fs = Math.max(9 * dpr, Math.min(R * 0.115, seg * R * 0.36));
    g.font = `800 ${fs}px ${FONT}`;
    g.textBaseline = 'middle'; g.textAlign = 'right';
    for (let i = 0; i < n; i++) {
      const col = segColor(i, n);
      g.save();
      g.translate(c, c);
      g.rotate(-Math.PI / 2 + (i + 0.5) * seg);
      g.fillStyle = textOn(col);
      g.fillText(fit(g, items[i].text.trim() || '…', maxW), R - R * 0.07, fs * 0.04);
      g.restore();
    }
    lastIdx = idxAt(rot);
    const names = items.map(i => i.text).join(', ');
    canvas.setAttribute('aria-label', `Wheel with ${n} options: ${names}. Press Enter to spin.`);
  }
  function rimColor() {
    return getComputedStyle(document.documentElement).getPropertyValue('--rim').trim() || '#2A1FA8';
  }
  let rimCol = rimColor();
  function draw(now) {
    now = now || performance.now();
    const { S, c, outer, rimW, R } = geo();
    if (!S || !cache) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, S, S);
    // rim
    ctx.beginPath(); ctx.arc(c, c, outer, 0, TAU); ctx.fillStyle = rimCol; ctx.fill();
    ctx.beginPath(); ctx.arc(c, c, outer - rimW * 0.12, 0, TAU);
    ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = rimW * 0.08; ctx.stroke();
    // face
    ctx.save(); ctx.translate(c, c); ctx.rotate(rot); ctx.drawImage(cache, -c, -c); ctx.restore();
    if (!wheelN) {
      ctx.beginPath(); ctx.arc(c, c, R, 0, TAU); ctx.fillStyle = '#D6DAF5'; ctx.fill();
    }
    ctx.beginPath(); ctx.arc(c, c, R, 0, TAU);
    ctx.strokeStyle = 'rgba(10,6,60,0.35)'; ctx.lineWidth = Math.max(2 * dpr, R * 0.012); ctx.stroke();
    // marquee bulbs
    const nb = 24, br = rimW * 0.2, rr = R + rimW / 2;
    const anim = !reduced();
    let mode = 'all';
    if (anim && sp.active) mode = 'chase';
    else if (anim && celebrating) mode = 'flash';
    const chase = Math.floor(now / 70) % 3, flash = Math.floor(now / 220) % 2;
    for (let k = 0; k < nb; k++) {
      const a = (k / nb) * TAU - Math.PI / 2 + Math.PI / nb;
      const x = c + Math.cos(a) * rr, y = c + Math.sin(a) * rr;
      let on = true;
      if (mode === 'chase') on = k % 3 === chase;
      else if (mode === 'flash') on = k % 2 === flash;
      if (on) {
        const halo = ctx.createRadialGradient(x, y, 0, x, y, br * 2.6);
        halo.addColorStop(0, 'rgba(255,214,94,0.75)');
        halo.addColorStop(1, 'rgba(255,214,94,0)');
        ctx.fillStyle = halo;
        ctx.beginPath(); ctx.arc(x, y, br * 2.6, 0, TAU); ctx.fill();
        ctx.fillStyle = '#FFF4C7';
      } else {
        ctx.fillStyle = '#8A6A2A';
      }
      ctx.beginPath(); ctx.arc(x, y, br, 0, TAU); ctx.fill();
    }
  }

  function idxAt(r) {
    const n = wheelN;
    if (n < 1) return -1;
    let p = (-r) % TAU; if (p < 0) p += TAU;
    return Math.min(n - 1, Math.floor(p / (TAU / n)));
  }
  function checkTick(dir) {
    const i = idxAt(rot);
    if (i !== lastIdx) {
      if (lastIdx !== -1) { tick(); pointerKick = 1; pointerDir = dir; }
      lastIdx = i;
    }
  }
  function applyPointer() {
    const deg = reduced() ? 0 : -pointerDir * pointerKick * 24;
    pointerEl.style.transform = `translateX(-50%) rotate(${deg.toFixed(2)}deg)`;
  }

  let rafId = 0;
  function kick() { if (!rafId) rafId = requestAnimationFrame(frame); }
  function frame(now) {
    rafId = 0;
    let more = false;
    if (sp.active) {
      const t = Math.min(1, (now - sp.start) / sp.dur);
      const e = 1 - Math.pow(1 - t, 3); // ease-out cubic: friction-like deceleration
      rot = sp.from + (sp.to - sp.from) * e;
      checkTick(sp.dir);
      if (t >= 1) { sp.active = false; rot = sp.to % TAU; finishSpin(); }
      else more = true;
    }
    if (pointerKick > 0.02) { pointerKick *= 0.82; more = true; } else pointerKick = 0;
    applyPointer();
    if (celebrating && !reduced()) more = true;
    draw(now);
    if (more) kick();
  }

  function spin(opts) {
    opts = opts || {};
    if (sp.active || drag.on) return;
    const n = wheelN;
    if (n < 2) return;
    audio(); // unlock audio inside the user gesture
    const strength = opts.strength != null ? opts.strength : 0.55 + rand() * 0.45;
    const dir = opts.dir || 1;
    // The result is chosen first with crypto randomness: every option has exactly 1/n chance.
    const winner = randInt(n);
    const seg = TAU / n;
    const pos = (winner + 0.1 + rand() * 0.8) * seg; // landing point inside the winning segment
    const want = -pos; // rotation that puts `pos` under the pointer
    const turns = reduced() ? 1 : Math.round(3 + strength * 5);
    const mod = x => ((x % TAU) + TAU) % TAU;
    let to;
    if (dir > 0) { const base = rot + turns * TAU; to = base + mod(want - base); }
    else { const base = rot - turns * TAU; to = base - mod(base - want); }
    const dist = Math.abs(to - rot);
    let dur;
    if (reduced()) dur = 1200;
    else if (opts.v0) dur = clamp((3 * dist) / opts.v0, 2600, 9000); // match the flick's speed at release
    else dur = 3800 + strength * 2600;
    Object.assign(sp, { active: true, from: rot, to, start: performance.now(), dur, dir });
    lockWheel(true);
    buzz(12);
    kick();
  }
  function lockWheel(on) {
    spinBtn.disabled = on || wheelN < 2;
    $('#editor').disabled = on;
    document.querySelectorAll('#listChips .chip').forEach(b => { b.disabled = on; });
  }
  function finishSpin() {
    lockWheel(false);
    const items = activeItems();
    const i = idxAt(rot);
    const item = items[i];
    if (!item) return;
    showWinner(item, segColor(i, items.length));
  }

  /* ---- drag / flick ---- */
  const drag = { on: false, id: null, last: 0, samples: [], moved: 0, t0: 0 };
  function angleAt(e) {
    const r = canvas.getBoundingClientRect();
    return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2));
  }
  canvas.addEventListener('pointerdown', e => {
    if (sp.active || wheelN < 2 || (e.pointerType === 'mouse' && e.button !== 0)) return;
    drag.on = true; drag.id = e.pointerId; drag.last = angleAt(e); drag.moved = 0; drag.t0 = e.timeStamp;
    drag.samples = [{ t: e.timeStamp, r: rot }];
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    audio();
  });
  canvas.addEventListener('pointermove', e => {
    if (!drag.on || e.pointerId !== drag.id) return;
    const a = angleAt(e);
    let d = a - drag.last;
    if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
    drag.last = a;
    rot += d;
    drag.moved += Math.abs(d);
    drag.samples.push({ t: e.timeStamp, r: rot });
    while (drag.samples.length > 2 && e.timeStamp - drag.samples[0].t > 90) drag.samples.shift();
    checkTick(d >= 0 ? 1 : -1);
    kick();
  });
  function endDrag(e) {
    if (!drag.on || e.pointerId !== drag.id) return;
    drag.on = false;
    const s = drag.samples;
    const first = s[0], last = s[s.length - 1];
    const dt = Math.max(1, e.timeStamp - first.t);
    const v = (last.r - first.r) / dt; // rad per ms
    const recent = e.timeStamp - last.t < 80;
    if (recent && Math.abs(v) > 0.004) {
      const av = Math.abs(v);
      spin({ dir: Math.sign(v), v0: av, strength: clamp(av / 0.03, 0.25, 1) });
    } else if (drag.moved < 0.04 && e.timeStamp - drag.t0 < 350 && e.type === 'pointerup') {
      spin(); // a simple tap spins too
    }
  }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); spin(); }
  });
  spinBtn.addEventListener('click', () => spin());

  /* ---- winner modal + confetti ---- */
  const modal = $('#modal'), winText = $('#winText'), winNote = $('#winNote');
  const doneBtn = $('#doneBtn'), againBtn = $('#againBtn'), live = $('#live');
  let pendingOut = null, lastFocus = null;
  function showWinner(item, color) {
    winText.textContent = item.text;
    winText.style.setProperty('--win', color);
    winText.style.setProperty('--wint', textOn(color));
    const left = activeItems().length - 1;
    if (state.removeWinner) {
      pendingOut = item.id;
      winNote.textContent = left >= 2
        ? `“${item.text}” sits out the next spin. ${nf.format(left)} left.`
        : `“${item.text}” is out. That was the final draw.`;
      againBtn.textContent = left >= 2 ? 'Spin again' : 'Start over';
    } else {
      pendingOut = null;
      winNote.textContent = '';
      againBtn.textContent = 'Spin again';
    }
    lastFocus = document.activeElement;
    modal.hidden = false;
    celebrating = true;
    againBtn.focus();
    live.textContent = `Winner: ${item.text}`;
    fanfare();
    buzz([40, 60, 40, 60, 120]);
    confetti();
    kick();
  }
  function closeModal(again) {
    if (modal.hidden) return;
    modal.hidden = true;
    celebrating = false;
    let restart = false;
    if (pendingOut) {
      const it = currentList().items.find(i => i.id === pendingOut);
      if (it) it.out = true;
      pendingOut = null;
      if (activeItems().length < 2) {
        if (again) { currentList().items.forEach(i => { i.out = false; }); restart = true; }
      }
      save(); renderEditor(); buildCache();
    }
    kick();
    if (again && wheelN >= 2) setTimeout(() => spin(), restart ? 250 : 60);
    else (lastFocus && document.contains(lastFocus) && !lastFocus.disabled ? lastFocus : spinBtn).focus();
  }
  doneBtn.addEventListener('click', () => closeModal(false));
  againBtn.addEventListener('click', () => closeModal(true));
  modal.addEventListener('click', e => { if (e.target === modal) closeModal(false); });
  document.addEventListener('keydown', e => {
    if (modal.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); closeModal(false); }
    else if (e.key === 'Tab') {
      e.preventDefault();
      (document.activeElement === againBtn ? doneBtn : againBtn).focus();
    }
  });

  const cf = $('#confetti'), cfx = cf.getContext('2d');
  let parts = [], cfRaf = 0;
  function confetti() {
    if (reduced()) return;
    const d = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth, h = window.innerHeight;
    cf.width = Math.round(w * d); cf.height = Math.round(h * d);
    cfx.setTransform(d, 0, 0, d, 0, 0);
    const N = 200;
    for (let i = 0; i < N; i++) {
      const left = i % 2 === 0;
      const sp0 = 9 + Math.random() * 11;
      const ang = (left ? -1 : -1) * (Math.PI / 2) + (left ? 1 : -1) * (0.25 + Math.random() * 0.55);
      parts.push({
        x: left ? -10 : w + 10, y: h * 0.72,
        vx: Math.cos(ang) * sp0 * (left ? 1 : 1), vy: Math.sin(ang) * sp0,
        s: 6 + Math.random() * 7, r: Math.random() * TAU, vr: (Math.random() - 0.5) * 0.35,
        f: Math.random() * TAU, vf: 0.08 + Math.random() * 0.12,
        c: COLORS[i % COLORS.length], shape: i % 5 === 0 ? 'c' : (i % 3 === 0 ? 's' : 'r'),
        delay: Math.floor(Math.random() * 14)
      });
    }
    if (!cfRaf) cfRaf = requestAnimationFrame(cfFrame);
  }
  function cfFrame() {
    cfRaf = 0;
    const w = window.innerWidth, h = window.innerHeight;
    cfx.clearRect(0, 0, w, h);
    parts = parts.filter(p => p.y < h + 40);
    for (const p of parts) {
      if (p.delay > 0) { p.delay--; continue; }
      p.vy += 0.32; p.vx *= 0.985; p.vy *= 0.985;
      p.x += p.vx + Math.sin(p.f) * 0.6; p.y += p.vy;
      p.r += p.vr; p.f += p.vf;
      cfx.save();
      cfx.translate(p.x, p.y); cfx.rotate(p.r); cfx.scale(1, Math.cos(p.f));
      cfx.fillStyle = p.c;
      if (p.shape === 'c') { cfx.beginPath(); cfx.arc(0, 0, p.s / 2.4, 0, TAU); cfx.fill(); }
      else if (p.shape === 's') cfx.fillRect(-p.s, -p.s / 6, p.s * 2, p.s / 3);
      else cfx.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * 0.66);
      cfx.restore();
    }
    if (parts.length) cfRaf = requestAnimationFrame(cfFrame);
    else cfx.clearRect(0, 0, w, h);
  }

  /* ---- list chips + editor ---- */
  const chipsEl = $('#listChips'), itemsEl = $('#items'), listName = $('#listName');
  const addForm = $('#addForm'), addInput = $('#addInput'), addBtn = $('#addBtn');
  const countEl = $('#count'), elim = $('#elim'), restoreBtn = $('#restore'), delList = $('#delList');

  function renderChips() {
    chipsEl.textContent = '';
    state.lists.forEach(l => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chip';
      b.textContent = l.name || 'Untitled';
      b.setAttribute('aria-pressed', String(l.id === state.activeId));
      b.addEventListener('click', () => {
        if (l.id === state.activeId) return;
        state.activeId = l.id; save(); renderWheelTab();
      });
      chipsEl.appendChild(b);
    });
    const nb = document.createElement('button');
    nb.type = 'button'; nb.className = 'chip new'; nb.textContent = '+ New list';
    nb.addEventListener('click', () => {
      const l = mkList('New list', ['Option 1', 'Option 2']);
      state.lists.push(l); state.activeId = l.id; save(); renderWheelTab();
      const act = chipsEl.querySelector('[aria-pressed="true"]');
      if (act && act.scrollIntoView) act.scrollIntoView({ inline: 'nearest', block: 'nearest' });
      listName.focus(); listName.select();
    });
    chipsEl.appendChild(nb);
  }

  let rebuildQueued = false;
  function queueRebuild() {
    if (rebuildQueued) return;
    rebuildQueued = true;
    requestAnimationFrame(() => { rebuildQueued = false; buildCache(); draw(); });
  }

  function renderEditor() {
    const L = currentList();
    if (document.activeElement !== listName) listName.value = L.name;
    itemsEl.textContent = '';
    const act = L.items.filter(i => !i.out);
    L.items.forEach((it, idx) => {
      const li = document.createElement('li');
      li.className = 'item' + (it.out ? ' is-out' : '');
      const sw = document.createElement('span');
      sw.className = 'swatch';
      const ai = act.indexOf(it);
      if (ai >= 0) sw.style.setProperty('--c', segColor(ai, act.length));
      const inp = document.createElement('input');
      inp.className = 'item-input'; inp.type = 'text'; inp.maxLength = 40; inp.value = it.text;
      inp.autocomplete = 'off';
      inp.setAttribute('aria-label', `Option ${idx + 1}`);
      inp.addEventListener('input', () => { it.text = inp.value; save(); queueRebuild(); });
      inp.addEventListener('blur', () => {
        if (!inp.value.trim()) { it.text = `Option ${idx + 1}`; inp.value = it.text; save(); queueRebuild(); }
      });
      inp.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); inp.blur(); }
      });
      const actions = document.createElement('div');
      actions.className = 'item-actions';
      if (it.out) {
        const back = iconButton('Put back ' + it.text, '<path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>');
        back.addEventListener('click', () => { it.out = false; save(); renderEditor(); buildCache(); draw(); });
        actions.appendChild(back);
      }
      const rm = iconButton('Remove ' + it.text, '<path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>');
      rm.disabled = L.items.length <= MIN;
      rm.addEventListener('click', () => {
        L.items.splice(L.items.indexOf(it), 1); save(); renderEditor(); buildCache(); draw();
        const btns = itemsEl.querySelectorAll('.item-input');
        const next = btns[Math.min(idx, btns.length - 1)];
        if (next) next.focus();
      });
      actions.appendChild(rm);
      li.append(sw, inp, actions);
      itemsEl.appendChild(li);
    });
    const total = L.items.length, outN = total - act.length;
    addBtn.disabled = total >= MAX;
    addInput.disabled = total >= MAX;
    addInput.placeholder = total >= MAX ? `List is full (${MAX} max)` : 'Add an option';
    countEl.textContent = `${nf.format(total)} of ${MAX} options` + (outN ? `, ${nf.format(outN)} sitting out` : '');
    restoreBtn.hidden = outN === 0;
    restoreBtn.textContent = outN === 1 ? 'Bring 1 back' : `Bring ${nf.format(outN)} back`;
    elim.checked = state.removeWinner;
    delList.disabled = state.lists.length <= 1;
    renderHint();
  }
  function iconButton(label, path) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'icon-btn small';
    b.setAttribute('aria-label', label);
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
    return b;
  }
  function renderHint() {
    const act = activeItems();
    spinBtn.disabled = act.length < 2 || sp.active;
    if (act.length >= 2) hintEl.textContent = 'Tap Spin or flick the wheel';
    else if (act.length === 1) hintEl.textContent = `Only “${act[0].text}” is left. Bring the others back to spin again.`;
    else hintEl.textContent = 'Bring options back to spin again.';
  }

  addForm.addEventListener('submit', e => {
    e.preventDefault();
    const L = currentList();
    const v = addInput.value.trim();
    if (!v || L.items.length >= MAX) return;
    L.items.push({ id: uid(), text: v.slice(0, 40), out: false });
    addInput.value = '';
    save(); renderEditor(); buildCache(); draw();
    addInput.focus();
  });
  listName.addEventListener('input', () => {
    currentList().name = listName.value.slice(0, 30); save();
    const act = chipsEl.querySelector('[aria-pressed="true"]');
    if (act) act.textContent = listName.value || 'Untitled';
  });
  listName.addEventListener('blur', () => {
    if (!listName.value.trim()) { currentList().name = 'Untitled'; listName.value = 'Untitled'; save(); renderChips(); }
  });
  listName.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); listName.blur(); } });
  delList.addEventListener('click', () => {
    if (state.lists.length <= 1) return;
    const L = currentList();
    if (!window.confirm(`Delete the list “${L.name}”?`)) return;
    state.lists = state.lists.filter(l => l.id !== L.id);
    state.activeId = state.lists[0].id;
    save(); renderWheelTab();
  });
  elim.addEventListener('change', () => { state.removeWinner = elim.checked; save(); });
  restoreBtn.addEventListener('click', () => {
    currentList().items.forEach(i => { i.out = false; });
    save(); renderEditor(); buildCache(); draw(); spinBtn.focus();
  });

  function renderWheelTab() {
    renderChips(); renderEditor(); buildCache(); draw();
  }

  /* ================= Coin ================= */
  const coinEl = $('#coin'), tossEl = $('#coinToss'), coinResult = $('#coinResult'), flipBtn = $('#flipBtn');
  let coinDeg = 0, flipping = false;
  function flip() {
    if (flipping) return;
    flipping = true; flipBtn.disabled = true;
    const heads = randInt(2) === 0;
    const turns = reduced() ? 1 : 5 + randInt(3);
    let target = coinDeg + turns * 360;
    const want = heads ? 0 : 180;
    target += (((want - target) % 360) + 360) % 360;
    coinDeg = target;
    const ms = reduced() ? 250 : 1600;
    coinEl.style.transition = `transform ${ms}ms cubic-bezier(.2,.65,.25,1)`;
    coinEl.style.transform = `rotateX(${target}deg)`;
    tossEl.classList.remove('tossing'); void tossEl.offsetWidth;
    if (!reduced()) tossEl.classList.add('tossing');
    coinResult.className = 'result quiet'; coinResult.textContent = 'In the air…';
    notes([880], 0.01, 'sine', 0.06, 0.15);
    buzz(10);
    setTimeout(() => {
      flipping = false; flipBtn.disabled = false;
      if (heads) state.coin.heads++; else state.coin.tails++;
      state.coin.recent.push(heads ? 'H' : 'T');
      state.coin.recent = state.coin.recent.slice(-24);
      save();
      coinResult.className = 'result';
      coinResult.textContent = heads ? 'Heads!' : 'Tails!';
      ting(); buzz(30);
      renderCoin();
    }, ms + 30);
  }
  function renderCoin() {
    const { heads, tails, recent } = state.coin;
    const total = heads + tails;
    $('#headsN').textContent = nf.format(heads);
    $('#tailsN').textContent = nf.format(tails);
    $('#headsP').textContent = total ? pf.format(heads / total) : '';
    $('#tailsP').textContent = total ? pf.format(tails / total) : '';
    $('#tallyBar').style.width = (total ? (heads / total) * 100 : 50) + '%';
    $('#flipsN').textContent = total ? `${nf.format(total)} ${total === 1 ? 'flip' : 'flips'}` : 'No flips yet';
    const ol = $('#recent');
    ol.textContent = '';
    recent.forEach(r => {
      const li = document.createElement('li');
      li.className = r; li.textContent = r;
      li.setAttribute('aria-label', r === 'H' ? 'Heads' : 'Tails');
      ol.appendChild(li);
    });
    $('#resetCoin').disabled = total === 0;
  }
  flipBtn.addEventListener('click', flip);
  $('#coinToss').addEventListener('click', flip);
  $('#resetCoin').addEventListener('click', () => {
    state.coin = { heads: 0, tails: 0, recent: [] }; save(); renderCoin();
    coinResult.className = 'result quiet'; coinResult.textContent = 'Tally reset. Call it, then flip.';
  });

  /* ================= Dice ================= */
  const DIE_COLORS = { 4: '#FF4D3D', 6: '#FFFFFF', 8: '#19B394', 10: '#3D6BFF', 12: '#E8458B', 20: '#8B5CF6' };
  const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  const tray = $('#tray'), totalEl = $('#total'), rollBtn = $('#rollBtn');
  let rolling = false;

  function makeSeg(el, values, labelFn, current, onPick) {
    el.textContent = '';
    values.forEach(v => {
      const b = document.createElement('button');
      b.type = 'button'; b.setAttribute('role', 'radio');
      b.textContent = labelFn(v);
      const on = v === current;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
      b.addEventListener('click', () => onPick(v));
      b.addEventListener('keydown', e => {
        const i = values.indexOf(v);
        let j = -1;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % values.length;
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + values.length) % values.length;
        if (j >= 0) { e.preventDefault(); onPick(values[j]); el.children[j].focus(); }
      });
      el.appendChild(b);
    });
  }
  function renderDiceControls() {
    makeSeg($('#countSeg'), [1, 2, 3, 4, 5, 6], v => String(v), state.dice.count, v => {
      if (rolling) return;
      state.dice.count = v; save(); renderDiceControls(); renderTray(null);
    });
    makeSeg($('#typeSeg'), SIDES, v => 'd' + v, state.dice.sides, v => {
      if (rolling) return;
      state.dice.sides = v; save(); renderDiceControls(); renderTray(null);
    });
  }
  function dieEl(sides, value) {
    const d = document.createElement('div');
    d.className = 'die'; d.dataset.s = String(sides);
    const shape = document.createElement('div');
    shape.className = 'die-shape';
    shape.style.setProperty('--c', DIE_COLORS[sides]);
    d.appendChild(shape);
    if (sides === 6) {
      const p = document.createElement('div');
      p.className = 'pips';
      for (let k = 0; k < 9; k++) {
        const i = document.createElement('i');
        if (value && PIPS[value].includes(k)) i.className = 'on';
        p.appendChild(i);
      }
      d.appendChild(p);
      if (!value) {
        const q = document.createElement('span');
        q.className = 'die-num'; q.style.setProperty('--t', INK); q.textContent = '?';
        d.appendChild(q);
      }
    } else {
      const n = document.createElement('span');
      n.className = 'die-num';
      n.textContent = value ? String(value) : '?';
      d.appendChild(n);
    }
    return d;
  }
  function renderTray(values, cls) {
    const { count, sides } = state.dice;
    tray.textContent = '';
    tray.classList.toggle('many', count > 3);
    for (let i = 0; i < count; i++) {
      const el = dieEl(sides, values ? values[i] : 0);
      if (cls) el.classList.add(cls);
      tray.appendChild(el);
    }
    if (!values) totalEl.innerHTML = '<span class="total-label">Ready to roll</span>';
  }
  function roll() {
    if (rolling) return;
    rolling = true; rollBtn.disabled = true;
    const { count, sides } = state.dice;
    const values = Array.from({ length: count }, () => randInt(sides) + 1);
    const total = values.reduce((a, b) => a + b, 0);
    rattle(count); buzz(15);
    const finish = () => {
      rolling = false; rollBtn.disabled = false;
      renderTray(values, reduced() ? '' : 'landed');
      totalEl.innerHTML = '';
      const lab = document.createElement('span');
      lab.className = 'total-label';
      lab.textContent = count === 1 ? 'You rolled' : 'Total';
      const num = document.createElement('span');
      num.className = 'total-num';
      num.textContent = nf.format(total);
      totalEl.append(lab, num);
      state.dice.history.unshift({ count, sides, values, total, t: Date.now() });
      state.dice.history = state.dice.history.slice(0, 10);
      save(); renderHistory(); buzz(25);
    };
    if (reduced()) { finish(); return; }
    const t0 = performance.now();
    const flicker = () => {
      renderTray(values.map(() => 1 + Math.floor(Math.random() * sides)), 'rolling');
      totalEl.innerHTML = '<span class="total-label">Rolling…</span>';
      if (performance.now() - t0 < 720) setTimeout(flicker, 85);
      else finish();
    };
    flicker();
  }
  function renderHistory() {
    const ol = $('#hist');
    ol.textContent = '';
    const h = state.dice.history;
    $('#clearHist').disabled = !h.length;
    if (!h.length) {
      const li = document.createElement('li');
      li.className = 'empty'; li.textContent = 'Your rolls will show up here.';
      ol.appendChild(li); return;
    }
    const tf = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
    h.forEach(r => {
      const li = document.createElement('li');
      const k = document.createElement('span'); k.className = 'kind'; k.textContent = `${r.count}d${r.sides}`;
      const v = document.createElement('span'); v.className = 'vals';
      v.textContent = r.values.map(x => nf.format(x)).join(' + ');
      const s = document.createElement('span'); s.className = 'sum';
      s.textContent = nf.format(r.total);
      const w = document.createElement('span'); w.className = 'when';
      try { w.textContent = tf.format(new Date(r.t)); } catch (e) { w.textContent = ''; }
      s.appendChild(w);
      li.append(k, v, s);
      ol.appendChild(li);
    });
  }
  rollBtn.addEventListener('click', roll);
  tray.addEventListener('click', roll);
  $('#clearHist').addEventListener('click', () => { state.dice.history = []; save(); renderHistory(); });

  /* ================= Tabs ================= */
  const tabs = Array.from(document.querySelectorAll('.tab'));
  function setTab(name, focus) {
    state.tab = name; save();
    tabs.forEach(t => {
      const on = t.dataset.tab === name;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      $('#panel-' + t.dataset.tab).hidden = !on;
      if (on && focus) t.focus();
    });
    if (name === 'wheel') resize();
    window.scrollTo(0, 0);
  }
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => { if (!sp.active) setTab(t.dataset.tab); });
    t.addEventListener('keydown', e => {
      let j = -1;
      if (e.key === 'ArrowRight') j = (i + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') j = (i - 1 + tabs.length) % tabs.length;
      if (j >= 0 && !sp.active) { e.preventDefault(); setTab(tabs[j].dataset.tab, true); }
    });
  });

  /* ================= Boot ================= */
  renderSound();
  renderWheelTab();
  renderCoin();
  renderDiceControls();
  renderTray(null);
  renderHistory();
  const hashTab = location.hash.slice(1);
  setTab(['wheel', 'coin', 'dice'].includes(hashTab) ? hashTab : state.tab);

  if (window.ResizeObserver) new ResizeObserver(() => resize()).observe(wheelBox);
  else window.addEventListener('resize', resize);
  if (window.matchMedia) {
    const dark = window.matchMedia('(prefers-color-scheme: dark)');
    const onScheme = () => { rimCol = rimColor(); draw(); };
    if (dark.addEventListener) dark.addEventListener('change', onScheme);
  }
  // re-render when moving between screens of different pixel density
  window.addEventListener('resize', () => { if ((window.devicePixelRatio || 1) !== dpr) resize(); });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => { /* offline support unavailable */ });
    });
  }
})();
