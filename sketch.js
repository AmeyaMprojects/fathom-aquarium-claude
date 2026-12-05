'use strict';
/* =====================================================================
   FATHOM — p5 sketch: tank, seabed, render loop and the ship's-log UI
   ===================================================================== */

const State = { paused: false, mode: 'feed', fade: .76, current: 1, detail: 1, speed: 1,
                snow: true, kelp: true, rays: true, fps: 60, frame: 0 };
const RENDER_MAX = 1680;          // cap internal width; CSS scales the canvas to the window
let BASE = null;                  // static seabed, RGB per pixel — the buffer fades toward this

const SPECIES = [
  { key: 'jelly',    cls: Jelly,    n: 5,  max: 14,  step: 1, label: 'Jellyfish',          sub: 'moon, nettle, crystal & flower-hat', dot: '#ff9bd6' },
  { key: 'squid',    cls: Squid,    n: 4,  max: 12,  step: 1, label: 'Bigfin Reef Squid',  sub: 'Sepioteuthis lessoniana',             dot: '#6f9dff' },
  { key: 'fish',     cls: Fish,     n: 44, max: 140, step: 8, label: 'Schooling fish',     sub: 'golden sweepers & silver sprats',     dot: '#ffc65a' },
  { key: 'manta',    cls: Manta,    n: 1,  max: 3,   step: 1, label: 'Reef Manta Ray',     sub: 'Mobula alfredi',                      dot: '#8fb8ff' },
  { key: 'nautilus', cls: Nautilus, n: 2,  max: 6,   step: 1, label: 'Chambered Nautilus', sub: 'Nautilus pompilius',                  dot: '#f2c9a0' },
  { key: 'seahorse', cls: Seahorse, n: 3,  max: 10,  step: 1, label: 'Lined Seahorse',     sub: 'Hippocampus erectus',                 dot: '#ffb347' }
];

/* ---------------------------- population ---------------------------- */
function waterPos(key) {
  const W = Aq.W, H = Aq.H, x = W * (.1 + .8 * Math.random()), fl = floorAt(x);
  if (key === 'manta') return [x, H * (.16 + .25 * Math.random())];
  if (key === 'seahorse') return [x, fl - (80 + Math.random() * 150) * Aq.S];
  return [x, H * .14 + (fl - H * .2 - H * .14) * Math.random()];
}
function setCount(key, n) {
  const sp = SPECIES.find(s => s.key === key), L = Aq.pop[key];
  n = clamp(n, 0, sp.max);
  if (key === 'fish') {                           // spawn new fish beside their schoolmates
    while (L.length < n) {
      const school = FISH_SCHOOLS[L.length % 2], mate = L.find(f => f.school === school);
      const [x, y] = mate ? [mate.x + (Math.random() - .5) * 60 * Aq.S, mate.y + (Math.random() - .5) * 40 * Aq.S] : waterPos(key);
      L.push(new Fish(x, y, school));
    }
  } else while (L.length < n) { const [x, y] = waterPos(key); L.push(new sp.cls(x, y)); }
  L.length = n; sp.n = n;
  UI.counts();
}

/* ------------------------------ seabed ------------------------------ */
function computeFloor() {
  const W = Aq.W, H = Aq.H, S = Aq.S, f = new Float32Array(W);
  for (let x = 0; x < W; x++)
    f[x] = H * .91 - (18 * Math.sin(x * .004 + 1) + 10 * Math.sin(x * .011 + 2) + 5 * Math.sin(x * .027 + .5)) * S;
  Aq.floorY = f;
}

function buildBase() {
  const W = Aq.W, H = Aq.H, S = Aq.S;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');

  // water column
  let gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#0e3a66'); gr.addColorStop(.28, '#092a50'); gr.addColorStop(.62, '#051a37'); gr.addColorStop(1, '#030b1c');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  gr = g.createRadialGradient(W * .55, -H * .15, 0, W * .55, -H * .15, H * .95);
  gr.addColorStop(0, 'rgba(90,170,235,.20)'); gr.addColorStop(1, 'rgba(90,170,235,0)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);

  // distant wreck, lost in the blue
  const wx = W * .05, wy = floorAt(W * .2) + 8 * S, L = Math.min(W * .36, 640 * S), Hh = Math.min(H * .15, 140 * S);
  g.save(); g.translate(wx, wy); g.rotate(-.07);
  g.fillStyle = 'rgba(3,13,30,.62)'; g.strokeStyle = 'rgba(3,13,30,.62)';
  g.beginPath(); g.moveTo(0, 0); g.lineTo(L * .05, -Hh * .55); g.lineTo(L * .6, -Hh * .62);
  g.quadraticCurveTo(L * .88, -Hh * .7, L, -Hh * 1.08); g.lineTo(L * .94, -Hh * .2); g.quadraticCurveTo(L * .8, 0, L * .6, 12 * S); g.closePath(); g.fill();
  g.lineCap = 'round';
  g.lineWidth = 5 * S; g.beginPath(); g.moveTo(L * .34, -Hh * .6); g.lineTo(L * .27, -Hh * 2.4); g.stroke();
  g.beginPath(); g.moveTo(L * .64, -Hh * .62); g.lineTo(L * .7, -Hh * 1.7); g.stroke();
  g.lineWidth = 3 * S;
  g.beginPath(); g.moveTo(L * .17, -Hh * 1.9); g.lineTo(L * .4, -Hh * 2.05); g.stroke();
  g.beginPath(); g.moveTo(L * .2, -Hh * 1.4); g.lineTo(L * .44, -Hh * 1.55); g.stroke();
  g.lineWidth = 1 * S; g.beginPath();
  g.moveTo(L * .27, -Hh * 2.4); g.lineTo(L * .02, -Hh * .5); g.moveTo(L * .27, -Hh * 2.4); g.lineTo(L * .58, -Hh * .62);
  g.moveTo(L * .7, -Hh * 1.7); g.quadraticCurveTo(L * .82, -Hh * 1.1, L * .78, -Hh * .5); g.stroke();
  g.restore();

  // sand
  const fy = Aq.floorY;
  gr = g.createLinearGradient(0, H * .82, 0, H);
  gr.addColorStop(0, '#11294c'); gr.addColorStop(1, '#050e1f');
  g.fillStyle = gr; g.beginPath(); g.moveTo(0, H);
  for (let x = 0; x < W; x += 4) g.lineTo(x, fy[x]);
  g.lineTo(W, fy[W - 1]); g.lineTo(W, H); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(130,180,235,.16)'; g.lineWidth = 1.5; g.beginPath();
  for (let x = 0; x < W; x += 4) x ? g.lineTo(x, fy[x]) : g.moveTo(x, fy[x]);
  g.stroke();
  for (let i = 0; i < W * .9; i++) {
    const x = Math.random() * W, y = fy[x | 0] + Math.random() * (H - fy[x | 0]);
    g.fillStyle = `rgba(150,195,240,${.03 + Math.random() * .06})`; g.fillRect(x, y, 1, 1);
  }

  // rocks
  for (let i = 0; i < 7; i++) {
    const x = W * (.08 + .86 * ((i * .618 + .13) % 1)), r = (18 + 30 * ((i * .754) % 1)) * S, y = fy[x | 0] + r * .3;
    g.fillStyle = '#071631'; g.beginPath(); g.ellipse(x, y, r * 1.4, r * .75, 0, PI, TAU); g.fill();
    g.strokeStyle = 'rgba(120,170,230,.10)'; g.lineWidth = 1.2; g.beginPath(); g.ellipse(x, y, r * 1.4, r * .75, 0, PI * 1.1, PI * 1.6); g.stroke();
  }

  // the anchor, half-buried, with its chain
  const ax = W * .74, ay = fy[(W * .74) | 0] + 6 * S, A = Math.min(H * .16, 150 * S), rot = .45;
  g.save(); g.translate(ax, ay); g.rotate(rot); g.lineCap = 'round';
  const anchorPath = () => {
    g.beginPath(); g.moveTo(0, -A); g.lineTo(0, 0);
    g.moveTo(-A * .32, -A * .82); g.lineTo(A * .32, -A * .82);
    g.moveTo(A * .38, -A * .38); g.arc(0, -A * .38, A * .38, 0, PI);
    g.moveTo(A * .09, -A * 1.09); g.arc(0, -A * 1.09, A * .09, 0, TAU);
  };
  g.strokeStyle = '#17325a'; g.lineWidth = A * .07; anchorPath(); g.stroke();
  g.strokeStyle = 'rgba(110,165,225,.28)'; g.lineWidth = A * .018; g.save(); g.translate(-A * .02, -A * .015); anchorPath(); g.stroke(); g.restore();
  g.fillStyle = '#17325a';
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * A * .38, -A * .38); g.lineTo(s * A * .52, -A * .5); g.lineTo(s * A * .3, -A * .55); g.closePath(); g.fill(); }
  g.restore();
  Aq.anchor = { x: ax + A * 1.09 * Math.sin(rot), y: ay - A * 1.09 * Math.cos(rot) };
  g.fillStyle = '#0d2245'; g.beginPath(); g.ellipse(ax + A * .05, ay + 4 * S, A * .55, A * .14, 0, PI, TAU); g.fill();
  g.strokeStyle = '#132c52'; g.lineWidth = 2.2 * S;
  for (let i = 0; i < 26; i++) {
    const cx = Aq.anchor.x + (8 + i * 9) * S, cy = Math.min(fy[Math.min(W - 1, cx | 0)] - 3 * S, Aq.anchor.y + i * i * .6 * S);
    g.beginPath(); g.ellipse(cx, cy, (i % 2 ? 2.2 : 5) * S, (i % 2 ? 4 : 3) * S, .2, 0, TAU); g.stroke();
  }
  Aq.vents = [{ x: wx + L * .64, y: wy - Hh * .55 }, { x: W * .38, y: fy[(W * .38) | 0] }];

  // into a byte buffer, dithered so the gradient does not band
  const src = g.getImageData(0, 0, W, H).data, n = W * H;
  BASE = new Uint8Array(n * 3);
  for (let i = 0, k = 0, j = 0; i < n; i++, k += 4, j += 3) {
    const d = (Math.random() - .5) * 2.4;
    BASE[j] = clamp(src[k] + d, 0, 255); BASE[j + 1] = clamp(src[k + 1] + d, 0, 255); BASE[j + 2] = clamp(src[k + 2] + d, 0, 255);
  }
}

function fade(f) {
  const P = Aq.pix, B = BASE, n = Aq.W * Aq.H;
  for (let i = 0, k = 0, j = 0; i < n; i++, k += 4, j += 3) {
    const b0 = B[j], b1 = B[j + 1], b2 = B[j + 2];
    P[k] = b0 + ((P[k] - b0) * f | 0);
    P[k + 1] = b1 + ((P[k + 1] - b1) * f | 0);
    P[k + 2] = b2 + ((P[k + 2] - b2) * f | 0);
  }
}

function resize(p) {
  const oldW = Aq.W, oldH = Aq.H;
  const k = Math.min(1, RENDER_MAX / innerWidth);
  Aq.W = Math.max(2, Math.round(innerWidth * k)); Aq.H = Math.max(2, Math.round(innerHeight * k));
  Aq.S = clamp(Math.min(Aq.H / 880, Aq.W / 720), .5, 1.35);
  p.resizeCanvas(Aq.W, Aq.H, true);
  computeFloor(); buildBase();
  p.background(0); p.loadPixels(); Aq.pix = p.pixels;
  const P = Aq.pix, n = Aq.W * Aq.H;
  for (let i = 0, k2 = 0, j = 0; i < n; i++, k2 += 4, j += 3) { P[k2] = BASE[j]; P[k2 + 1] = BASE[j + 1]; P[k2 + 2] = BASE[j + 2]; P[k2 + 3] = 255; }

  Aq.kelp = [];
  const nk = Math.max(4, Math.round(Aq.W / 140));
  for (let i = 0; i < nk; i++) {
    const x = Aq.W * (.03 + .94 * ((i * .618 + .31) % 1));
    if (Math.abs(x - Aq.W * .74) < 70 * Aq.S) continue;        // leave the anchor clear
    Aq.kelp.push(new Kelp(x));
  }
  if (oldW > 2) {
    const kx = Aq.W / oldW, ky = Aq.H / oldH;
    for (const key in Aq.pop) for (const c of Aq.pop[key]) {
      if (c.shift) c.shift(c.x * kx - c.x); else c.x *= kx;
      c.y *= ky; c.warm = 0; if (c.home !== undefined) c.home *= kx;
    }
  }
}

/* ------------------------------ current ----------------------------- */
function updateCurrent(dt) {
  const T = Aq.T, c = Aq.cur;
  c.ang = PI * (.5 - .5 * Math.sin(T * .011)) + .3 * Math.sin(T * .05);
  c.spd = (7 + 4 * Math.sin(T * .07)) * Aq.S * State.current;
  c.x = Math.cos(c.ang) * c.spd; c.y = Math.sin(c.ang) * c.spd * .25;
  Aq.driftX += c.x * dt / Aq.W;
}

let bubbleClock = 0;
function ambientBubbles(dt) {
  bubbleClock += dt;
  while (bubbleClock > .35) {
    bubbleClock -= .35;
    const a = Aq.anchor; spawnBubble(a.x + (Math.random() - .5) * 4, a.y, 1.5 + Math.random() * 2.5);
    if (Math.random() < .5) { const v = Aq.vents[(Math.random() * Aq.vents.length) | 0]; spawnBubble(v.x, v.y, 1.2 + Math.random() * 2); }
  }
}

/* ============================== p5 ================================= */
new p5(p => {
  p.setup = () => {
    p.pixelDensity(1);
    const c = p.createCanvas(4, 4); c.parent('stage');
    resize(p);
    for (const s of SPECIES) setCount(s.key, s.n);
    UI.init(p);
  };

  p.draw = () => {
    const fdt = Math.min(1 / 30, (p.deltaTime || 16.7) / 1000);
    State.fps += (1 / Math.max(fdt, 1e-3) - State.fps) * .05;
    State.frame++;
    if (!State.paused) {
      const dt = fdt * State.speed;
      Aq.T += dt;
      updateCurrent(dt);
      fade(State.fade);
      if (State.snow) drawSnow();
      if (State.kelp) for (const k of Aq.kelp) { k.update(); k.draw(); }
      ambientBubbles(dt); updateBubbles(dt); updateFood(dt); updateRipples(dt);
      for (const s of SPECIES) {
        const L = Aq.pop[s.key];
        for (const c of L) c.update(dt, L);
        for (const c of L) c.draw();
      }
      p.updatePixels();
    }
    UI.frame();
  };

  let rt;
  p.windowResized = () => { clearTimeout(rt); rt = setTimeout(() => resize(p), 160); };
});

/* =============================== UI ================================= */
const UI = (() => {
  const $ = s => document.querySelector(s);
  let p5i, hover = null, tagEl, needle, readout, mark, depth, stats, hint;
  const outputs = {};
  const DIRS = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
  const HINTS = { feed: 'Six kinds of sea creature, drawn in light. Click the water to feed them; hover one to read its name.',
                  startle: 'Click the water and everything nearby scatters. Squid jet, fish flee, jellies pulse.',
                  bubbles: 'Click the water to release a column of bubbles.' };

  function toCanvas(e) { return [e.clientX / innerWidth * Aq.W, e.clientY / innerHeight * Aq.H]; }

  function setMode(m) {
    State.mode = m;
    document.querySelectorAll('.seg button').forEach(b => { const on = b.dataset.mode === m; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
    hint.textContent = HINTS[m];
  }
  function togglePause() {
    State.paused = !State.paused;
    const b = $('#pause'); b.textContent = State.paused ? 'Resume' : 'Pause'; b.classList.toggle('active', State.paused);
  }
  function toggleLog(force) {
    const open = force !== undefined ? force : !document.body.classList.contains('log-open');
    document.body.classList.toggle('log-open', open);
    $('#log').setAttribute('aria-hidden', !open); $('#logBtn').setAttribute('aria-expanded', open);
    $('#logBtn').classList.toggle('active', open);
  }
  function snapshot() { p5i.saveCanvas('fathom-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-'), 'png'); }

  function act(x, y) {
    if (State.mode === 'feed') { dropFood(x, y); addRipple(x, y); }
    else if (State.mode === 'startle') scareAll(x, y);
    else for (let i = 0; i < 26; i++) spawnBubble(x + (Math.random() - .5) * 24 * Aq.S, y + Math.random() * 40 * Aq.S, 1.5 + Math.random() * 5);
  }

  function buildSpecies() {
    const ul = $('#species');
    for (const s of SPECIES) {
      const li = document.createElement('li');
      li.innerHTML = `<span class="dot" style="color:${s.dot}"></span>
        <div><span class="nm">${s.label}</span><span class="lt">${s.sub}</span></div>
        <div class="step"><button aria-label="Fewer ${s.label}">−</button><output></output><button aria-label="More ${s.label}">+</button></div>`;
      const [minus, plus] = li.querySelectorAll('button');
      minus.onclick = () => setCount(s.key, s.n - s.step);
      plus.onclick = () => setCount(s.key, s.n + s.step);
      outputs[s.key] = li.querySelector('output');
      ul.appendChild(li);
    }
  }
  function bindRange(id, fmt, apply) {
    const el = $('#' + id), lab = $('#v' + id);
    const upd = () => { const v = +el.value; apply(v); lab.textContent = fmt(v); };
    el.addEventListener('input', upd); upd();
  }
  function buildGauge() {
    const sc = $('#scale');
    for (let f = 0; f <= 60; f += 5) {
      const i = document.createElement('i'); i.style.top = (f / 60 * 100) + '%';
      if (f % 10 === 0) { i.className = 'maj'; i.innerHTML = `<span>${f}</span>`; }
      sc.appendChild(i);
    }
  }

  function findHover() {
    const P = Aq.ptr; if (!P.in) return null;
    let best = null, bs = 1;
    for (const k in Aq.pop) for (const c of Aq.pop[k]) {
      const s = hyp(c.x - P.x, c.y - P.y) / c.r;
      if (s < bs) { bs = s; best = c; }
    }
    return best;
  }

  return {
    init(p) {
      p5i = p; tagEl = $('#tag'); needle = $('#needle'); readout = $('#currentRead');
      mark = $('#mark'); depth = $('#depth'); stats = $('#stats'); hint = $('#hint');
      buildSpecies(); buildGauge(); this.counts();

      bindRange('fade', v => (v / 100).toFixed(2), v => State.fade = v / 100);
      bindRange('current', v => (v / 100).toFixed(2) + '×', v => State.current = v / 100);
      bindRange('detail', v => (v / 100).toFixed(2) + '×', v => { State.detail = v / 100; Aq.detail = v / 100; });
      bindRange('speed', v => (v / 100).toFixed(2) + '×', v => State.speed = v / 100);

      document.querySelectorAll('.seg button').forEach(b => b.onclick = () => setMode(b.dataset.mode));
      document.querySelectorAll('[data-tog]').forEach(b => b.onchange = () => {
        const k = b.dataset.tog; State[k] = b.checked;
        if (k === 'rays') document.body.classList.toggle('no-rays', !State.rays);
      });
      $('#pause').onclick = togglePause;
      $('#snap').onclick = snapshot;
      $('#logBtn').onclick = () => toggleLog();
      $('#logClose').onclick = () => toggleLog(false);

      const stage = $('#stage');
      addEventListener('pointermove', e => {
        const [x, y] = toCanvas(e);
        const overUI = e.target !== stage && !stage.contains(e.target);
        Aq.ptr.x = x; Aq.ptr.y = y; Aq.ptr.in = !overUI;
        const fm = clamp(y / floorAt(x), 0, 1) * 60;
        depth.textContent = fm.toFixed(1);
        const g = mark.parentElement.getBoundingClientRect();
        mark.style.top = clamp(e.clientY - g.top, 0, g.height) + 'px';
      });
      document.addEventListener('pointerleave', () => { Aq.ptr.in = false; });
      stage.addEventListener('pointerdown', e => { const [x, y] = toCanvas(e); act(x, y); });

      // fade the interface after a quiet spell; any input brings it back
      const IDLE_MS = 5000;
      let idleTimer = 0;
      const goIdle = () => {
        const busy = document.body.classList.contains('log-open') ||
                     (document.activeElement && document.activeElement !== document.body && document.activeElement.matches(':focus-visible'));
        if (busy) { idleTimer = setTimeout(goIdle, IDLE_MS); return; }
        document.body.classList.add('idle');
      };
      const wake = () => {
        document.body.classList.remove('idle');
        clearTimeout(idleTimer); idleTimer = setTimeout(goIdle, IDLE_MS);
      };
      ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart', 'focusin'].forEach(t => addEventListener(t, wake, { passive: true }));
      wake();

      addEventListener('keydown', e => {
        if (e.target.tagName === 'INPUT' || e.metaKey || e.ctrlKey) return;
        const k = e.key.toLowerCase();
        if (k === ' ') { e.preventDefault(); togglePause(); }
        else if (k === 'f') setMode('feed');
        else if (k === 's') setMode('startle');
        else if (k === 'b') setMode('bubbles');
        else if (k === 'l') toggleLog();
        else if (k === 'p') snapshot();
        else if (k === 'escape') toggleLog(false);
      });
    },
    counts() { for (const s of SPECIES) if (outputs[s.key]) outputs[s.key].value = Aq.pop[s.key].length; },
    frame() {
      const c = Aq.cur, deg = c.ang * 180 / PI + 90;
      if (State.frame % 6 === 0) {
        needle.style.transform = `rotate(${deg.toFixed(1)}deg)`;
        const brg = ((deg % 360) + 360) % 360, kn = c.spd / Aq.S * .06;
        readout.textContent = `Current ${kn.toFixed(1)} kn · ${DIRS[Math.round(brg / 22.5) % 16]}`;
      }
      if (State.frame % 5 === 0) hover = findHover();
      if (hover && Aq.ptr.in) {
        if (tagEl.dataset.for !== String(hover.s1)) {
          const inf = hover.info();
          tagEl.querySelector('strong').textContent = inf.name;
          tagEl.querySelector('em').textContent = inf.latin;
          tagEl.querySelector('span').textContent = inf.note;
          tagEl.dataset.for = hover.s1;
        }
        const x = hover.x / Aq.W * innerWidth, y = (hover.y - hover.r * .9) / Aq.H * innerHeight;
        tagEl.style.left = clamp(x, 140, innerWidth - 140) + 'px'; tagEl.style.top = Math.max(110, y) + 'px';
        tagEl.classList.add('on');
      } else tagEl.classList.remove('on');
      if (State.frame % 30 === 0) {
        let n = 0; for (const k in Aq.pop) n += Aq.pop[k].length;
        stats.textContent = `${n} residents · ${Aq.W}×${Aq.H} · ${State.fps.toFixed(0)} fps`;
      }
    }
  };
})();
