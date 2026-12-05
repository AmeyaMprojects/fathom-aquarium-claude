'use strict';
/* =====================================================================
   FATHOM — p5 sketch: tank, seabed, render loop and the ship's-log UI
   ===================================================================== */

const State = { paused: false, mode: 'feed', fade: .76, current: 1, detail: 1, speed: 1,
                snow: true, kelp: true, rays: true, fps: 60, frame: 0 };
const RENDER_MAX = 1680;          // cap internal width; CSS scales the canvas to the window
let BASE0 = null;                 // painted seabed, RGB per pixel, at full daylight
let BASE = null;                  // BASE0 lit for the hour — the buffer fades toward this

/* ---------------------------- daylight ------------------------------ */
const Light = { follow: true, hour: 12, sun: 1, warm: 0, applied: -1 };
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function clockHour() { const d = new Date(); return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; }
function phaseName(h) { return h < 5 || h >= 21 ? 'Night' : h < 8 ? 'Dawn' : h < 17 ? 'Day' : 'Dusk'; }
function lightAt(h) {
  return { sun: smoothstep(5, 8, h) * (1 - smoothstep(17.5, 20.5, h)),
           warm: Math.min(1, Math.exp(-(((h - 6.6) / 1.2) ** 2)) + Math.exp(-(((h - 19) / 1.3) ** 2))) };
}
function updateLight(force) {
  if (Light.follow) Light.hour = clockHour();
  const L = lightAt(Light.hour);
  Light.sun = L.sun; Light.warm = L.warm;
  Aq.night = 1 - Light.sun;
  const key = Math.round(Light.sun * 200) * 1000 + Math.round(Light.warm * 200);
  if (force || key !== Light.applied) { Light.applied = key; applyLight(); }
}
function applyLight() {
  if (!BASE0) return;
  const W = Aq.W, H = Aq.H, s = Light.sun, w = Light.warm;
  // night keeps a deep blue; dawn and dusk warm the water from the surface down
  let mr = .38 + .62 * s, mg = .46 + .54 * s, mb = .68 + .32 * s;
  mr *= 1 + .3 * w; mg *= 1 + .05 * w; mb *= 1 - .2 * w;
  BASE = BASE || new Uint8Array(BASE0.length);
  for (let y = 0, j = 0; y < H; y++) {
    const g = w * (1 - y / H) ** 3, ar = 48 * g, ag = 20 * g, ab = 4 * g;
    for (let x = 0; x < W; x++, j += 3) {
      BASE[j] = Math.min(255, BASE0[j] * mr + ar); BASE[j + 1] = Math.min(255, BASE0[j + 1] * mg + ag); BASE[j + 2] = Math.min(255, BASE0[j + 2] * mb + ab);
    }
  }
  const st = document.body.style;
  st.setProperty('--sun', (.15 + .85 * s).toFixed(3)); st.setProperty('--warm', w.toFixed(3));
}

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
      Eco.spawn('fish', x, y, { school }).E = .7;
    }
  } else while (L.length < n) { const [x, y] = waterPos(key); Eco.spawn(key, x, y).E = .7; }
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
  BASE0 = new Uint8Array(n * 3); const B = BASE0; BASE = null;
  for (let i = 0, k = 0, j = 0; i < n; i++, k += 4, j += 3) {
    const d = (Math.random() - .5) * 2.4;
    B[j] = clamp(src[k] + d, 0, 255); B[j + 1] = clamp(src[k + 1] + d, 0, 255); B[j + 2] = clamp(src[k + 2] + d, 0, 255);
  }
  updateLight(true);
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
    for (const k in Aq.pop) for (const c of Aq.pop[k]) { const e = ECO[k]; c.E = .55 + Math.random() * .35; c.age = Math.random() * e.mature * 1.6; }
    Sound.init(p);
    UI.init(p);
  };

  p.draw = () => {
    const fdt = Math.min(1 / 30, (p.deltaTime || 16.7) / 1000);
    State.fps += (1 / Math.max(fdt, 1e-3) - State.fps) * .05;
    State.frame++;
    if (!State.paused) {
      const dt = fdt * State.speed;
      Aq.T += dt;
      if (State.frame % 30 === 0) updateLight(false);
      updateCurrent(dt);
      Eco.step(dt);
      fade(State.fade);
      const N = Aq.night;
      Aq.gain = 1; if (State.snow) drawSnow();
      Aq.gain = 1 - .7 * N; if (State.kelp) for (const k of Aq.kelp) { k.update(); k.draw(); }
      Aq.gain = 1 - .5 * N; ambientBubbles(dt); updateBubbles(dt);
      Aq.gain = 1; updateFood(dt); updateRipples(dt);
      for (const s of SPECIES) {
        const L = Aq.pop[s.key], g = s.key === 'jelly' ? 1 + .45 * N : 1 - .65 * N;  // only jellies glow after dark
        for (const c of L) c.update(dt, L);
        for (const c of L) { Aq.gain = g * (c.fade === undefined ? 1 : c.fade); c.draw(); }
      }
      Aq.gain = 1;
      p.updatePixels();
    }
    Sound.update(State.paused);
    UI.frame();
  };

  let rt;
  p.windowResized = () => { clearTimeout(rt); rt = setTimeout(() => resize(p), 160); };
});

/* =============================== UI ================================= */
const UI = (() => {
  const $ = s => document.querySelector(s);
  let p5i, hover = null, tagEl, needle, readout, timeRead, mark, depth, stats, hint;
  const outputs = {}, sparks = {};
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
    if (State.mode === 'feed') { dropFood(x, y); addRipple(x, y); Sound.cue({ t: 'drop', x, y }); }
    else if (State.mode === 'startle') { scareAll(x, y); Sound.cue({ t: 'startle', x, y }); }
    else { for (let i = 0; i < 26; i++) spawnBubble(x + (Math.random() - .5) * 24 * Aq.S, y + Math.random() * 40 * Aq.S, 1.5 + Math.random() * 5); Sound.cue({ t: 'bubbles', x, y }); }
  }

  function buildSpecies() {
    const ul = $('#species');
    const sparkSvg = c => `<svg class="spark" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true" style="color:${c}"><polyline/></svg>`;
    for (const s of SPECIES) {
      const li = document.createElement('li');
      li.innerHTML = `<span class="dot" style="color:${s.dot}"></span>
        <div><span class="nm">${s.label}</span><span class="lt">${s.sub}</span></div>
        ${sparkSvg(s.dot)}
        <div class="step"><button aria-label="Fewer ${s.label}">−</button><output></output><button aria-label="More ${s.label}">+</button></div>`;
      const [minus, plus] = li.querySelectorAll('button');
      minus.onclick = () => setCount(s.key, Aq.pop[s.key].length - s.step);
      plus.onclick = () => setCount(s.key, Aq.pop[s.key].length + s.step);
      outputs[s.key] = li.querySelector('output');
      sparks[s.key] = li.querySelector('polyline');
      ul.appendChild(li);
    }
    const li = document.createElement('li');
    li.className = 'plankton';
    li.innerHTML = `<span class="dot" style="color:var(--color-plankton)"></span>
      <div><span class="nm">Plankton</span><span class="lt">regrows faster by daylight</span></div>
      ${sparkSvg('var(--color-plankton)')}<output></output>`;
    outputs.plankton = li.querySelector('output'); sparks.plankton = li.querySelector('polyline');
    ul.appendChild(li);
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
      timeRead = $('#timeRead');
      buildSpecies(); buildGauge(); this.counts();

      // light: follow the visitor's clock, or scrub the hour by hand
      const hourEl = $('#hour'), follow = $('#followClock'), vhour = $('#vhour');
      const hhmm = m => `${String(m / 60 | 0).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      const showHour = () => { vhour.textContent = hhmm(Math.round(Light.hour * 60) % 1440); };
      // the time dial: midnight at the foot, noon at the crown, ring shaded by the light of each hour
      const dial = $('#timeDial'), segs = $('#tdSegs'), handle = $('#tdHandle'), knob = handle.firstElementChild,
            tdTime = $('#tdTime'), nowBtn = $('#tdNow'), DR = 24;
      const onRing = h => { const t = h / 24 * TAU; return [-DR * sin(t), DR * cos(t)]; };
      for (let i = 0; i < 48; i++) {
        const [x0, y0] = onRing(i / 2), [x1, y1] = onRing(Math.min(24, (i + 1) / 2 + .02)), L = lightAt(i / 2 + .25);
        const seg = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        seg.setAttribute('d', `M${x0.toFixed(2)} ${y0.toFixed(2)}A${DR} ${DR} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`);
        seg.style.stroke = `color-mix(in oklch, var(--color-dial-warm) ${(L.warm * 70).toFixed(0)}%, color-mix(in oklch, var(--color-dial-day) ${(L.sun * 100).toFixed(0)}%, var(--color-dial-night)))`;
        segs.appendChild(seg);
      }
      const syncTime = () => {
        const m = Math.round(Light.hour * 60) % 1440, [x, y] = onRing(m / 60);
        hourEl.value = m; showHour();
        handle.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
        knob.classList.toggle('moon', Light.sun < .5);
        tdTime.textContent = hhmm(m);
        dial.setAttribute('aria-valuenow', m);
        dial.setAttribute('aria-valuetext', `${hhmm(m)}, ${phaseName(m / 60).toLowerCase()}`);
        nowBtn.hidden = Light.follow;
        follow.checked = Light.follow;
      };
      const setMinutes = m => {
        Light.follow = false;
        Light.hour = (((Math.round(m / 5) * 5) % 1440) + 1440) % 1440 / 60;
        updateLight(true); syncTime();
      };
      const minutesAt = e => {
        const r = dial.getBoundingClientRect();
        let t = atan2(-(e.clientX - r.left - r.width / 2), e.clientY - r.top - r.height / 2);
        if (t < 0) t += TAU;
        return t / TAU * 1440;
      };
      let dragging = false;
      dial.addEventListener('pointerdown', e => { dragging = true; dial.setPointerCapture(e.pointerId); dial.classList.add('dragging'); setMinutes(minutesAt(e)); });
      dial.addEventListener('pointermove', e => { if (dragging) setMinutes(minutesAt(e)); });
      const endDrag = () => { dragging = false; dial.classList.remove('dragging'); };
      dial.addEventListener('pointerup', endDrag); dial.addEventListener('pointercancel', endDrag);
      dial.addEventListener('keydown', e => {
        const m = Math.round(Light.hour * 60), step = { ArrowRight: 15, ArrowUp: 15, ArrowLeft: -15, ArrowDown: -15, PageUp: 60, PageDown: -60 }[e.key];
        if (step) setMinutes(m + step);
        else if (e.key === 'Home') setMinutes(0);
        else if (e.key === 'End') setMinutes(1435);
        else return;
        e.preventDefault(); e.stopPropagation();
      });
      nowBtn.addEventListener('click', () => { Light.follow = true; updateLight(true); syncTime(); dial.focus(); });

      hourEl.addEventListener('input', () => setMinutes(+hourEl.value));
      follow.addEventListener('change', () => { Light.follow = follow.checked; updateLight(true); syncTime(); });
      this.syncHour = () => { if (Light.follow) syncTime(); };
      syncTime();

      $('#eco').addEventListener('change', e => { Aq.eco = e.target.checked; });
      bindRange('vol', v => v + '%', v => Sound.setVolume(v / 100));
      const sndBtn = $('#sound');
      const toggleSound = async () => { const on = await Sound.toggle(); sndBtn.setAttribute('aria-pressed', on); sndBtn.classList.toggle('active', on); sndBtn.textContent = on ? 'Sound on' : 'Sound'; };
      sndBtn.onclick = toggleSound;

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

      // fade the interface after a quiet spell; a click, tap or key brings it back
      const IDLE_MS = 5000;
      let idleTimer = 0;
      const goIdle = () => {
        const busy = document.body.classList.contains('log-open') || document.querySelector('.tdial.dragging') ||
                     (document.activeElement && document.activeElement !== document.body && document.activeElement.matches(':focus-visible'));
        if (busy) { idleTimer = setTimeout(goIdle, IDLE_MS); return; }
        document.body.classList.add('idle');
      };
      const wake = () => {
        document.body.classList.remove('idle');
        clearTimeout(idleTimer); idleTimer = setTimeout(goIdle, IDLE_MS);
      };
      ['pointerdown', 'keydown', 'touchstart'].forEach(t => addEventListener(t, wake, { passive: true }));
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
        else if (k === 'm') $('#sound').click();
        else if (k === 'escape') toggleLog(false);
      });
    },
    counts() {
      for (const s of SPECIES) if (outputs[s.key]) outputs[s.key].value = Aq.pop[s.key].filter(c => !c.dying).length;
      if (outputs.plankton) outputs.plankton.value = Math.round(Aq.plankton * 100) + '%';
      const M = Eco.histMax;
      for (const k in sparks) {
        const a = Eco.hist[k] || [], n = a.length;
        if (n < 2) { sparks[k].setAttribute('points', ''); continue; }
        const mx = Math.max(1, ...a);
        sparks[k].setAttribute('points', a.map((v, i) => `${((i + M - n) / (M - 1) * 100).toFixed(1)},${(22 - v / mx * 20).toFixed(1)}`).join(' '));
      }
    },
    frame() {
      const c = Aq.cur, deg = c.ang * 180 / PI + 90;
      if (State.frame % 6 === 0) {
        needle.style.transform = `rotate(${deg.toFixed(1)}deg)`;
        const brg = ((deg % 360) + 360) % 360, kn = c.spd / Aq.S * .06;
        readout.textContent = `Current ${kn.toFixed(1)} kn · ${DIRS[Math.round(brg / 22.5) % 16]}`;
        const m = Math.round(Light.hour * 60) % 1440;
        timeRead.textContent = `${phaseName(Light.hour)} · ${String(m / 60 | 0).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
        if (State.frame % 60 === 0) this.syncHour();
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
        if (State.frame % 5 === 0) tagEl.querySelector('small').textContent = Aq.eco ? Eco.condition(hover) : '';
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
