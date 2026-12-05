'use strict';
/* =====================================================================
   FATHOM — creatures
   Every creature is a cloud of additive light points written straight
   into the p5 pixel buffer. Quasi-random (R2) sequences give each body a
   stable texture; the sketch fades the buffer each frame so motion
   leaves soft wakes.
   ===================================================================== */

const PI = Math.PI, TAU = PI * 2, sin = Math.sin, cos = Math.cos, atan2 = Math.atan2,
      pow = Math.pow, abs = Math.abs, min = Math.min, max = Math.max, hyp = Math.hypot,
      flr = Math.floor, sqrt = Math.sqrt, exp = Math.exp, rand = Math.random;
const fract = x => x - flr(x);
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const wrapA = a => { while (a > PI) a -= TAU; while (a < -PI) a += TAU; return a; };
const G1 = .6180339887, G2 = .7548776662, G3 = .5698402910;

/* shared world state, filled in by sketch.js */
const Aq = {
  W: 1, H: 1, S: 1, T: 0, pix: null, detail: 1,
  cur: { x: 0, y: 0, ang: 0, spd: 0 }, driftX: 0,
  ptr: { x: -1e4, y: -1e4, in: false },
  floorY: null, food: [], bubbles: [], ripples: [], kelp: [],
  anchor: { x: 0, y: 0 }, vents: [],
  gain: 1, night: 0, eco: true, plankton: .7, listen: false, events: [],
  pop: { jelly: [], squid: [], fish: [], manta: [], nautilus: [], seahorse: [] }
};

function plot(x, y, r, g, b, a) {
  x = x | 0; y = y | 0;
  const W = Aq.W;
  if (x < 0 || y < 0 || x >= W || y >= Aq.H) return;
  const k = (y * W + x) << 2, d = Aq.pix;
  a *= Aq.gain;
  d[k] += r * a; d[k + 1] += g * a; d[k + 2] += b * a;   // Uint8ClampedArray clamps for us
}
function emit(e) { if (Aq.listen && Aq.events.length < 64) Aq.events.push(e); }
function floorAt(x) { const f = Aq.floorY; return f[x < 0 ? 0 : x >= Aq.W ? Aq.W - 1 : x | 0]; }

let cR = 0, cG = 0, cB = 0;
function mix(a, b, t) { cR = a[0] + (b[0] - a[0]) * t; cG = a[1] + (b[1] - a[1]) * t; cB = a[2] + (b[2] - a[2]) * t; }

const TMP = [0, 0];
function edgeSteer(x, y, m, topFrac, floorPad) {
  const W = Aq.W, top = Aq.H * topFrac, bot = floorAt(x) - floorPad;
  let dx = 0, dy = 0;
  if (x < m) dx += (m - x) / m; else if (x > W - m) dx -= (x - (W - m)) / m;
  if (y < top + m) dy += (top + m - y) / m; else if (y > bot - m) dy -= (y - (bot - m)) / m;
  TMP[0] = dx; TMP[1] = dy; return TMP;
}

/* =====================================================================
   SQUID — jet-propelled, with jointed arms that inherit past heading
   ===================================================================== */
const HN = 96, CT = .30, NSA = 10, NST = 16;
const SQUID_PAL = [
  { mA:[42,92,245], mB:[150,195,255], mSpeck:[225,240,255], mSpeckA:.42, mAlo:.17, mAhi:.15,
    finA:[70,130,255], finB:[25,70,215], finAlo:.10, finAhi:.17, head:[95,155,255], headA:.21,
    iris:[205,230,255], eyeHi:[255,255,255], eyeAlo:.30, eyeAhi:.55,
    armA:[60,115,250], armB:[165,205,255], sucker:[240,248,255], suckerA:.34, armAl:.22,
    tenA:[80,140,255], tenB:[35,85,230], club:[228,240,255], clubA:.42, tenAlo:.26, tenAhi:.36 },
  { mA:[255,70,150], mB:[195,110,120], mSpeck:[255,238,248], mSpeckA:.40, mAlo:.15, mAhi:.13,
    finA:[255,120,130], finB:[255,80,70], finAlo:.09, finAhi:.15, head:[255,120,150], headA:.19,
    iris:[130,180,255], eyeHi:[255,255,255], eyeAlo:.30, eyeAhi:.50,
    armA:[255,105,60], armB:[255,155,60], sucker:[255,225,190], suckerA:.34, armAl:.20,
    tenA:[255,130,125], tenB:[255,70,35], club:[255,232,210], clubA:.40, tenAlo:.26, tenAhi:.34 },
  { mA:[40,235,190], mB:[150,255,225], mSpeck:[235,255,250], mSpeckA:.38, mAlo:.15, mAhi:.14,
    finA:[60,220,200], finB:[20,150,190], finAlo:.10, finAhi:.16, head:[90,240,205], headA:.20,
    iris:[200,255,240], eyeHi:[255,255,255], eyeAlo:.28, eyeAhi:.52,
    armA:[70,230,150], armB:[190,255,120], sucker:[240,255,225], suckerA:.32, armAl:.20,
    tenA:[80,235,185], tenB:[30,170,200], club:[225,255,245], clubA:.40, tenAlo:.25, tenAhi:.34 }
];

class Squid {
  constructor(x, y) {
    const S = Aq.S;
    this.x = x; this.y = y; this.vx = 0; this.vy = 0; this.av = 0;
    this.ang = this.angC = rand() * TAU;
    this.ph = rand(); this.per = 1.45 + rand() * 1.15; this.sz = (40 + rand() * 24) * S;
    this.w1 = rand() * TAU; this.w2 = .55 + rand(); this.fin = rand() * TAU;
    this.fill = 0; this.thr = 0; this.sp = 0; this.startle = 0;
    this.s1 = rand(); this.s2 = rand(); this.s3 = rand();
    this.pal = SQUID_PAL[(rand() * SQUID_PAL.length) | 0];
    this.hx = new Float32Array(HN); this.hy = new Float32Array(HN); this.ha = new Float32Array(HN);
    this.hi = 0; this.warm = 0;
    this.aX = new Float64Array(8 * (NSA + 1)); this.aY = new Float64Array(8 * (NSA + 1)); this.aA = new Float64Array(8 * (NSA + 1));
    this.tX = new Float64Array(2 * (NST + 1)); this.tY = new Float64Array(2 * (NST + 1)); this.tA = new Float64Array(2 * (NST + 1));
    this.pb = new Float64Array(3);
  }
  get r() { return this.sz * 1.1; }
  info() { return { name: 'Bigfin Reef Squid', latin: 'Sepioteuthis lessoniana',
    note: 'Jets by squeezing its mantle; arms trail and whip behind the turn.' }; }
  scare(mx, my) {
    if (hyp(this.x - mx, this.y - my) < 260 * Aq.S) {
      this.startle = 1.1; this.ph = 1 - CT + .02; this.angC = atan2(this.y - my, this.x - mx); this.av = 0;
    }
  }
  update(dt, list) {
    const S = Aq.S, POW = 900 * S, LIN = 1.25, QUAD = .0052 / S;
    const hunting = Aq.eco && this.E !== undefined && this.E < .6 && !this.dying;
    const per = this.startle > 0 ? this.per * .45 : hunting ? this.per * .75 : this.per;
    const phPrev = this.ph;
    this.ph += dt / per; if (this.ph >= 1) this.ph -= 1;
    if (phPrev < 1 - CT && this.ph >= 1 - CT) emit({ t: 'jet', x: this.x, y: this.y, s: this.sz });
    if (this.ph < 1 - CT) { const p = this.ph / (1 - CT); this.fill = .5 - .5 * cos(PI * p); this.thr = 0; }
    else { const u = (this.ph - (1 - CT)) / CT; this.fill = .5 + .5 * cos(PI * u); this.thr = pow(sin(PI * u), .6) * (this.startle > 0 ? 2.4 : 1); }
    if (this.startle > 0) this.startle -= dt;

    let dx = cos(Aq.T * .23 * this.w2 + this.w1), dy = sin(Aq.T * .19 * this.w2 + this.w1 * 1.7);
    const e = edgeSteer(this.x, this.y, 170 * S, .07, 30 * S); dx += e[0] * 5.5; dy += e[1] * 5.5;
    let ax = 0, ay = 0, n = 0;
    for (const o of list) {
      if (o === this) continue;
      const ox = o.x - this.x, oy = o.y - this.y, dd = hyp(ox, oy);
      if (dd < 170 * S && dd > .001) {
        ax += cos(o.ang); ay += sin(o.ang); n++;
        if (dd < 85 * S) { dx -= ox / dd * 1.5; dy -= oy / dd * 1.5; }
      }
    }
    if (n) { dx += ax / n * .55; dy += ay / n * .55; }
    const p = Aq.ptr;
    if (p.in) { const ox = p.x - this.x, oy = p.y - this.y, dd = hyp(ox, oy);
      if (dd < 140 * S && dd > 1) { dx -= ox / dd * 2.5; dy -= oy / dd * 2.5; } }
    if (hunting) {
      let prey = null, bd = 280 * S;
      for (const f of Aq.pop.fish) { if (f.dying || f.eaten) continue; const d = hyp(f.x - this.x, f.y - this.y); if (d < bd) { bd = d; prey = f; } }
      if (prey) {
        dx += (prey.x - this.x) / (bd + 1) * 4; dy += (prey.y - this.y) / (bd + 1) * 4;
        if (bd < this.sz * .5) { prey.eaten = true; this.E = min(1, this.E + .35); emit({ t: 'catch', x: this.x, y: this.y }); }
      }
    }

    const da = wrapA(atan2(dy, dx) - this.ang);
    this.av += da * 9.5 * dt; this.av *= pow(.89, dt * 60); this.av = clamp(this.av, -3.4, 3.4);
    this.angC += this.av * dt; this.ang = this.angC;

    this.vx += cos(this.ang) * POW * this.thr * dt; this.vy += sin(this.ang) * POW * this.thr * dt;
    const sp = hyp(this.vx, this.vy), dr = max(0, 1 - (LIN + QUAD * sp) * dt);
    this.vx *= dr; this.vy *= dr;
    const W = Aq.W, fl = floorAt(this.x);
    if (this.x < 20 && this.vx < 0) this.vx *= -.35; if (this.x > W - 20 && this.vx > 0) this.vx *= -.35;
    if (this.y < 20 && this.vy < 0) this.vy *= -.35; if (this.y > fl - 20 && this.vy > 0) this.vy *= -.35;
    this.x += (this.vx + Aq.cur.x * .5) * dt; this.y += (this.vy + Aq.cur.y * .5) * dt; this.sp = sp;
    this.fin += dt * (2.2 + 6 * min(1, sp / (260 * S)));

    if (!this.warm) { for (let i = 0; i < HN; i++) { this.hx[i] = this.x; this.hy[i] = this.y; this.ha[i] = this.angC; } this.warm = 1; }
    this.hx[this.hi] = this.x; this.hy[this.hi] = this.y; this.ha[this.hi] = this.angC; this.hi = (this.hi + 1) % HN;
  }
  past(f, o) {
    f = max(0, min(HN - 2, f));
    const i0 = flr(f), fr = f - i0;
    const a = (this.hi - 1 - i0 + HN * 2) % HN, b = (this.hi - 2 - i0 + HN * 2) % HN;
    o[0] = this.hx[a] + (this.hx[b] - this.hx[a]) * fr;
    o[1] = this.hy[a] + (this.hy[b] - this.hy[a]) * fr;
    o[2] = this.ha[a] + (this.ha[b] - this.ha[a]) * fr;
  }
  chain(bx, by, a0, segLen, nseg, lagTot, wAmp, wFreq, wPh, OX, OY, OA, off) {
    const pb = this.pb; OX[off] = bx; OY[off] = by;
    for (let j = 0; j < nseg; j++) {
      const f = j / nseg; this.past(f * lagTot, pb);
      const ang = pb[2] + PI + a0 * (1 - .18 * f) + wAmp * sin(wFreq * f - wPh);
      OA[off + j] = ang;
      OX[off + j + 1] = OX[off + j] + cos(ang) * segLen;
      OY[off + j + 1] = OY[off + j] + sin(ang) * segLen;
    }
    OA[off + nseg] = OA[off + nseg - 1];
  }
  draw() {
    const C = this.pal, sz = this.sz, fill = this.fill, S = Aq.S;
    const spN = min(1, this.sp / (260 * S)), turn = clamp(this.av / 2.2, -1, 1);
    const drawA = this.angC + PI, ca = cos(drawA), sa = sin(drawA);
    const hx = this.x + ca * sz * .36, hy = this.y + sa * sz * .36;
    const openA = .45 + .55 * fill * (1 - .5 * spN);
    const aX = this.aX, aY = this.aY, aA = this.aA, tX = this.tX, tY = this.tY, tA = this.tA;
    for (let k = 0; k < 8; k++) {
      const a0 = ((k - 3.5) / 3.5) * 1.25 * openA + .10 * sin(k * 4.1);
      const AL = .68 * (.80 + .30 * sin(k * 2.3)) * sz;
      this.chain(hx, hy, a0, AL / NSA, NSA, 14, .16 + .30 * spN, 3.4, this.fin * 1.6 - k * 1.9, aX, aY, aA, k * (NSA + 1));
    }
    for (let q = 0; q < 2; q++) {
      const side = q ? 1 : -1, a0 = side * (.34 + .30 * openA) * (1 - .6 * spN), TL = 1.75 * sz;
      this.chain(hx, hy, a0, TL / NST, NST, 30, .20 + .34 * spN, 2.4, this.fin * 1.3 - side * 1.1, tX, tY, tA, q * (NST + 1));
    }
    const per = max(1000, (2600 * Aq.detail * sz / (52 * S)) | 0);
    const s1 = this.s1, s2 = this.s2, s3 = this.s3, x0 = this.x, y0 = this.y;
    for (let n = 0; n < per; n++) {
      const u = fract((n + 1) * G1 + s1), v = fract((n + 1) * G2 + s2), w = fract((n + 1) * G3 + s3);
      const bucket = n % 1000;
      let X, Y, R, G, B, A;
      if (bucket < 450) {                                   // mantle
        const r = u, sv = 2 * v - 1, wm = .86 + .40 * fill, lm = 1.08 - .16 * fill;
        const hw = .31 * pow(r, .42) * (1 - .30 * r * r) * wm;
        const lx = (-.95 + 1.13 * r) * lm * sz;
        const ly = (Math.sign(sv) * pow(abs(sv), .62) * hw + .05 * turn * (1 - r)) * sz;
        X = x0 + lx * ca - ly * sa; Y = y0 + lx * sa + ly * ca;
        if (fract(u * 137.5 + v * 61.83) < .15) { R = C.mSpeck[0]; G = C.mSpeck[1]; B = C.mSpeck[2]; A = C.mSpeckA; }
        else { mix(C.mA, C.mB, r); R = cR; G = cG; B = cB; A = C.mAlo + C.mAhi * pow(abs(sv), 3); }
      } else if (bucket < 560) {                            // fins
        const r = u * .60, fr = u, side = v < .5 ? -1 : 1, tf = pow(v < .5 ? v * 2 : (v - .5) * 2, .8);
        const wm = .86 + .40 * fill, hw = .31 * pow(r, .42) * (1 - .30 * r * r) * wm;
        const undul = (1 - spN) * .55 * sin(6.5 * fr - this.fin * 1.9 + side * .6);
        const ext = .21 * pow(sin(PI * pow(fr, .85)), .9) * (1 + undul) * (1 - .35 * spN);
        const lx = (-.95 + 1.13 * r) * (1.08 - .16 * fill) * sz + .05 * tf * sin(7 * fr - this.fin * 1.9) * sz * (1 - spN);
        const ly = side * (hw + tf * ext) * sz;
        X = x0 + lx * ca - ly * sa; Y = y0 + lx * sa + ly * ca;
        mix(C.finA, C.finB, tf); R = cR; G = cG; B = cB; A = C.finAlo + C.finAhi * tf * tf;
      } else if (bucket < 610) {                            // head
        const lx = (.16 + .26 * u) * sz, ly = (2 * v - 1) * .21 * (1 - .22 * u) * sz;
        X = x0 + lx * ca - ly * sa; Y = y0 + lx * sa + ly * ca;
        R = C.head[0]; G = C.head[1]; B = C.head[2]; A = C.headA;
      } else if (bucket < 665) {                            // eyes
        const side = v < .5 ? -1 : 1, ang = u * TAU, rad = (.048 + .042 * w) * sz;
        const lx = .245 * sz + rad * cos(ang), ly = side * .185 * sz + rad * sin(ang);
        X = x0 + lx * ca - ly * sa; Y = y0 + lx * sa + ly * ca;
        const h = pow(max(0, sin(ang + 2.2)), 6);
        mix(C.iris, C.eyeHi, h); R = cR; G = cG; B = cB; A = C.eyeAlo + C.eyeAhi * h;
      } else if (bucket < 855) {                            // 8 arms
        const k = n % 8, r = u, o = k * (NSA + 1);
        const fp = r * NSA, j = min(NSA - 1, flr(fp)), fr = fp - j;
        const cx = aX[o + j] + (aX[o + j + 1] - aX[o + j]) * fr, cy = aY[o + j] + (aY[o + j + 1] - aY[o + j]) * fr;
        const na = aA[o + j], sv = 2 * v - 1, th = .042 * (1 - .75 * r) * sz;
        X = cx - sin(na) * sv * th; Y = cy + cos(na) * sv * th;
        if (fract(r * 16) < .22 && abs(sv) > .45) { R = C.sucker[0]; G = C.sucker[1]; B = C.sucker[2]; A = C.suckerA; }
        else { mix(C.armA, C.armB, r); R = cR; G = cG; B = cB; A = C.armAl; }
      } else {                                              // 2 feeding tentacles
        const q = n % 2, o = q * (NST + 1);
        const r = w < .42 ? .80 + .20 * u : u * .80;
        const fp = r * NST, j = min(NST - 1, flr(fp)), fr = fp - j;
        const cx = tX[o + j] + (tX[o + j + 1] - tX[o + j]) * fr, cy = tY[o + j] + (tY[o + j + 1] - tY[o + j]) * fr;
        const na = tA[o + j], cl = r > .78 ? pow(sin(PI * min(1, (r - .78) / .22)), .7) : 0;
        const sv = 2 * v - 1, th = (.016 + .085 * cl) * sz;
        X = cx - sin(na) * sv * th; Y = cy + cos(na) * sv * th;
        if (cl > .25 && fract(r * 46 + v * 13) < .30) { R = C.club[0]; G = C.club[1]; B = C.club[2]; A = C.clubA; }
        else { mix(C.tenA, C.tenB, cl); R = cR; G = cG; B = cB; A = C.tenAlo + C.tenAhi * cl; }
      }
      plot(X, Y, R, G, B, A);
    }
  }
}

/* =====================================================================
   JELLYFISH — pulsing bell, follow-the-leader tentacles & oral arms
   ===================================================================== */
const JELLY_PAL = [
  { name:'Moon Jelly', latin:'Aurelia aurita', note:'Four glowing gonads ring its bell like a clover leaf.',
    bell:[140,195,255], rim:[220,240,255], gon:[255,160,230], ten:[150,205,255], arm:[190,220,255] },
  { name:'Pacific Sea Nettle', latin:'Chrysaora fuscescens', note:'Trails long amber tentacles and frilled oral arms.',
    bell:[255,150,70], rim:[255,225,170], gon:[255,110,60], ten:[255,170,90], arm:[255,205,150] },
  { name:'Crystal Jelly', latin:'Aequorea victoria', note:'Its rim glows green — the source of fluorescent protein GFP.',
    bell:[110,240,220], rim:[200,255,240], gon:[140,255,170], ten:[120,235,215], arm:[180,255,230] },
  { name:'Flower Hat Jelly', latin:'Olindias formosus', note:'Neon-tipped tentacles curl from all over its bell.',
    bell:[210,120,255], rim:[255,210,250], gon:[255,140,120], ten:[255,130,200], arm:[230,170,255] }
];

class Jelly {
  constructor(x, y) {
    const S = Aq.S;
    this.x = x; this.y = y; this.vx = 0; this.vy = 0; this.tilt = 0; this.kick = 0;
    this.R = (22 + rand() * 22) * S; this.ph = rand(); this.per = 2.2 + rand() * 1.6; this.c = 0;
    this.s1 = rand(); this.s2 = rand(); this.s3 = rand(); this.boost = 0;
    this.pal = JELLY_PAL[(rand() * JELLY_PAL.length) | 0];
    this.nt = 9 + ((rand() * 6) | 0); this.nn = 20;
    this.tlen = this.R * (2.4 + rand() * 2.2);
    this.tx = new Float32Array(this.nt * this.nn); this.ty = new Float32Array(this.nt * this.nn);
    this.na = 4; this.an = 14; this.alen = this.R * (1.2 + rand() * .9);
    this.ax = new Float32Array(this.na * this.an); this.ay = new Float32Array(this.na * this.an);
    this.warm = false;
  }
  get r() { return this.R * 1.3; }
  info() { return this.pal; }
  scare(mx, my) {
    if (hyp(this.x - mx, this.y - my) < 240 * Aq.S) {
      this.boost = 1.6; this.ph = 0; this.c = 0; this.kick = clamp((this.x - mx) / (120 * Aq.S), -1, 1) * .8;
    }
  }
  anchors(wB, hB, ct, st, i, n, outIdx, OX, OY) {
    const xn = -1 + 2 * (i + .5) / n, lx = xn * wB * .95, ly = -.10 * hB * (1 - xn * xn);
    OX[outIdx] = this.x + lx * ct - ly * st; OY[outIdx] = this.y + lx * st + ly * ct;
  }
  shift(dx) {
    this.x += dx;
    for (let i = 0; i < this.tx.length; i++) this.tx[i] += dx;
    for (let i = 0; i < this.ax.length; i++) this.ax[i] += dx;
  }
  update(dt) {
    const S = Aq.S, W = Aq.W, H = Aq.H, R = this.R;
    const per = this.per * (this.boost > 0 ? .5 : 1);
    this.ph += dt / per; if (this.ph >= 1) { this.ph -= 1; emit({ t: 'jelly', x: this.x, y: this.y, R: this.R }); }
    const cPrev = this.c, ph = this.ph;
    this.c = ph < .25 ? sin(ph / .25 * PI / 2) : pow(cos((ph - .25) / .75 * PI / 2), 2);

    // tire of swimming near the surface, swim harder near the floor
    const top = H * .1;
    let amp = clamp((this.y - top) / (H * .18), 0, 1);
    if (this.y > floorAt(this.x) - R * 4) amp = 1.4;
    if (this.boost > 0) amp = max(amp, 1);

    let tgt = .35 * sin(Aq.T * .11 + this.s1 * 30) + this.kick;
    if (this.x < 100 * S) tgt += .5; if (this.x > W - 100 * S) tgt -= .5;
    const p = Aq.ptr;
    if (p.in) { const d = hyp(this.x - p.x, this.y - p.y); if (d < 120 * S) tgt += (this.x > p.x ? .5 : -.5) * (1 - d / (120 * S)); }
    this.tilt += (clamp(tgt, -.9, .9) - this.tilt) * min(1, dt * .8);
    this.kick *= 1 - min(1, dt * .6);

    const dir = -PI / 2 + this.tilt, dc = this.c - cPrev;
    if (dc > 0) { const imp = dc * R * 3.4 * amp * (this.boost > 0 ? 1.8 : 1); this.vx += cos(dir) * imp; this.vy += sin(dir) * imp; }
    this.vy += 5 * S * dt;
    const dr = max(0, 1 - 1.4 * dt); this.vx *= dr; this.vy *= dr;
    const fl = floorAt(this.x) - R * 1.5; if (this.y > fl) this.vy -= (this.y - fl) * 2 * dt;
    this.x += (this.vx + Aq.cur.x * .8) * dt; this.y += (this.vy + Aq.cur.y * .5) * dt;
    this.boost -= dt;

    // drift through the tank edges with the current
    const margin = R * 4;
    if (this.x < -margin) this.shift(W + margin * 1.8); else if (this.x > W + margin) this.shift(-(W + margin * 1.8));

    // tentacles
    const c = this.c, wB = R * (1 - .24 * c), hB = R * (.6 + .3 * c), ct = cos(this.tilt), st = sin(this.tilt);
    const nn = this.nn, seg = this.tlen / (nn - 1), TX = this.tx, TY = this.ty, T = Aq.T;
    const driftX = Aq.cur.x * .35, driftY = 24 * S;
    for (let i = 0; i < this.nt; i++) {
      const b = i * nn;
      this.anchors(wB, hB, ct, st, i, this.nt, b, TX, TY);
      if (!this.warm) for (let j = 1; j < nn; j++) { TX[b + j] = TX[b]; TY[b + j] = TY[b] + j * seg; }
      for (let j = 1; j < nn; j++) {
        const k = b + j;
        TX[k] += (driftX + sin(T * 1.3 + j * .35 + i * 1.7) * 12 * S) * dt;
        TY[k] += driftY * dt;
        const dx = TX[k] - TX[k - 1], dy = TY[k] - TY[k - 1], d = hyp(dx, dy) || 1;
        TX[k] = TX[k - 1] + dx / d * seg; TY[k] = TY[k - 1] + dy / d * seg;
      }
    }
    const an = this.an, aseg = this.alen / (an - 1), AX = this.ax, AY = this.ay;
    for (let i = 0; i < this.na; i++) {
      const b = i * an, lx = (i - 1.5) * .09 * wB, ly = -.06 * hB;
      AX[b] = this.x + lx * ct - ly * st; AY[b] = this.y + lx * st + ly * ct;
      if (!this.warm) for (let j = 1; j < an; j++) { AX[b + j] = AX[b]; AY[b + j] = AY[b] + j * aseg; }
      for (let j = 1; j < an; j++) {
        const k = b + j;
        AX[k] += (driftX * .6 + sin(T * .9 + j * .25 + i * 2.1) * 7 * S) * dt;
        AY[k] += driftY * .8 * dt;
        const dx = AX[k] - AX[k - 1], dy = AY[k] - AY[k - 1], d = hyp(dx, dy) || 1;
        AX[k] = AX[k - 1] + dx / d * aseg; AY[k] = AY[k - 1] + dy / d * aseg;
      }
    }
    this.warm = true;
  }
  draw() {
    const P = this.pal, R = this.R, c = this.c, S = Aq.S, T = Aq.T;
    const wB = R * (1 - .24 * c), hB = R * (.6 + .3 * c), ct = cos(this.tilt), st = sin(this.tilt);
    const per = clamp((2600 * Aq.detail * R / (34 * S)) | 0, 700, 4200);
    const s1 = this.s1, s2 = this.s2, s3 = this.s3, nn = this.nn, an = this.an;
    const glow = .85 + .35 * c;
    for (let n = 0; n < per; n++) {
      const u = fract((n + 1) * G1 + s1), v = fract((n + 1) * G2 + s2), w = fract((n + 1) * G3 + s3);
      let lx, ly, A;
      if (w < .46) {                                      // bell
        const a = u * PI, rr = sqrt(v), sa = sin(a);
        lx = cos(a) * wB * rr * (1 + .07 * pow(rr, 8) * (1 - c));
        ly = -pow(sa, .8) * hB * rr + .05 * R * pow(rr, 6) * (1 - c);
        const canal = fract(a / PI * 8) < .05;
        mix(P.bell, P.rim, pow(rr, 4));
        A = (.045 + .22 * pow(rr, 7) + (canal ? .07 : 0)) * glow;
      } else if (w < .54) {                               // gonads
        const gi = flr(u * 4), a = (u * 4 - gi) * TAU, rad = R * .1 * (.7 + .3 * v);
        lx = (gi - 1.5) * .26 * wB + cos(a) * rad; ly = -.32 * hB + sin(a) * rad * .7;
        cR = P.gon[0]; cG = P.gon[1]; cB = P.gon[2]; A = .22 * glow;
      } else if (w < .59) {                               // velum / rim beads
        const xn = 2 * u - 1;
        lx = xn * wB * .98; ly = -.10 * hB * (1 - xn * xn) + (v - .5) * 1.5;
        cR = P.rim[0]; cG = P.rim[1]; cB = P.rim[2]; A = (fract(u * 40) < .3 ? .45 : .18) * glow;
      } else if (w < .84) {                               // tentacles (world space)
        const i = n % this.nt, idx = u * (nn - 1), j = min(nn - 2, flr(idx)), fr = idx - j, k = i * nn + j;
        const X = this.tx[k] + (this.tx[k + 1] - this.tx[k]) * fr + (2 * v - 1) * .7;
        const Y = this.ty[k] + (this.ty[k + 1] - this.ty[k]) * fr;
        const bead = fract(u * 30 + i * .37) < .12;
        plot(X, Y, P.ten[0], P.ten[1], P.ten[2], (bead ? .34 : .2) * (1 - .65 * u));
        continue;
      } else {                                            // oral arms (frilly ribbons)
        const i = n % this.na, idx = u * (an - 1), j = min(an - 2, flr(idx)), fr = idx - j, k = i * an + j;
        const cx = this.ax[k] + (this.ax[k + 1] - this.ax[k]) * fr, cy = this.ay[k] + (this.ay[k + 1] - this.ay[k]) * fr;
        const na = atan2(this.ay[k + 1] - this.ay[k], this.ax[k + 1] - this.ax[k]);
        const wd = R * .11 * (1 - .7 * u) * (.5 + .5 * sin(u * 22 - T * 2 + i)), sv = 2 * v - 1;
        plot(cx - sin(na) * sv * wd, cy + cos(na) * sv * wd, P.arm[0], P.arm[1], P.arm[2], .12 + .12 * abs(sv));
        continue;
      }
      plot(this.x + lx * ct - ly * st, this.y + lx * st + ly * ct, cR, cG, cB, A);
    }
  }
}

/* =====================================================================
   SCHOOLING FISH — boids
   ===================================================================== */
const FISH_SCHOOLS = [
  { name:'Golden Sweeper', latin:'Parapriacanthus ransonneti', note:'Schools in tight, glittering clouds beneath reef overhangs.',
    body:[255,190,85], belly:[255,238,185], stripe:[255,130,55], fin:[255,170,80], eye:[255,250,230], size:1, speed:62 },
  { name:'Silver Sprat', latin:'Spratelloides gracilis', note:'Darts as one body and scatters at the slightest shadow.',
    body:[110,200,255], belly:[225,245,255], stripe:[60,140,255], fin:[140,210,255], eye:[240,250,255], size:.78, speed:84 }
];

class Fish {
  constructor(x, y, school) {
    const S = Aq.S;
    this.school = school || FISH_SCHOOLS[Aq.pop.fish.length % 2];
    const a = rand() < .5 ? 0 : PI;
    this.x = x; this.y = y; this.vx = cos(a) * 50 * S; this.vy = (rand() - .5) * 20 * S;
    this.len = (14 + rand() * 7) * S * this.school.size;
    this.ph = rand() * TAU; this.flee = 0; this.spd = .85 + rand() * .3;
    this.s1 = rand(); this.s2 = rand(); this.s3 = rand();
  }
  get r() { return max(this.len * 1.4, 16 * Aq.S); }
  info() { return this.school; }
  scare(mx, my) {
    const dx = this.x - mx, dy = this.y - my, d = hyp(dx, dy);
    if (d < 280 * Aq.S && d > .1) { this.flee = 1.4; const k = 220 * Aq.S * (1 - d / (280 * Aq.S)); this.vx += dx / d * k; this.vy += dy / d * k; }
  }
  update(dt, list) {
    const S = Aq.S, sc = this.school, R = 85 * S, R2 = R * R, sep = this.len * 1.6;
    let fx = 0, fy = 0, n = 0, ax = 0, ay = 0, cx = 0, cy = 0;
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (o === this || o.school !== sc) continue;
      const dx = o.x - this.x, dy = o.y - this.y, d2 = dx * dx + dy * dy;
      if (d2 > R2) continue;
      n++; ax += o.vx; ay += o.vy; cx += dx; cy += dy;
      if (d2 < sep * sep) { const d = sqrt(d2) + .01, k = (sep - d) / sep; fx -= dx / d * k * 3.2; fy -= dy / d * k * 3.2; }
    }
    if (n) { const m = hyp(ax, ay) + 1e-6; fx += ax / m * .9; fy += ay / m * .9; fx += cx / n / R * 1.3; fy += cy / n / R * 1.3; }
    fx += .35 * cos(Aq.T * .21 + this.s1 * 40); fy += .22 * sin(Aq.T * .17 + this.s2 * 40);
    const e = edgeSteer(this.x, this.y, 130 * S, .07, 34 * S); fx += e[0] * 4; fy += e[1] * 4;

    const p = Aq.ptr;
    if (p.in) { const dx = this.x - p.x, dy = this.y - p.y, d = hyp(dx, dy), rr = 150 * S;
      if (d < rr && d > .1) { const k = 1 - d / rr; fx += dx / d * k * 6; fy += dy / d * k * 6; } }
    for (const q of Aq.pop.squid) { const dx = this.x - q.x, dy = this.y - q.y, d = hyp(dx, dy), rr = q.sz * 1.7;
      if (d < rr && d > .1) { const k = 1 - d / rr; fx += dx / d * k * 5; fy += dy / d * k * 5; } }

    let best = null, bd = 280 * S;
    for (const f of Aq.food) { if (f.life <= 0) continue; const d = hyp(f.x - this.x, f.y - this.y); if (d < bd) { bd = d; best = f; } }
    if (best) { fx += (best.x - this.x) / (bd + 1) * 3; fy += (best.y - this.y) / (bd + 1) * 3; if (bd < this.len * .6) { best.life = 0; this.E = min(1, (this.E === undefined ? .6 : this.E) + .25); emit({ t: 'food', x: this.x, y: this.y }); } }

    const acc = 160 * S; this.vx += fx * acc * dt; this.vy += fy * acc * dt;
    this.vy *= 1 - min(1, dt * .6);
    const sp = hyp(this.vx, this.vy) + 1e-6, tgt = sc.speed * S * this.spd * (1 + this.flee * 1.8) * (best ? 1.35 : 1);
    const k = 1 + (tgt / sp - 1) * min(1, dt * 2.5); this.vx *= k; this.vy *= k;
    this.x += (this.vx + Aq.cur.x * .5) * dt; this.y += (this.vy + Aq.cur.y * .5) * dt;
    this.x = clamp(this.x, -30, Aq.W + 30); this.y = clamp(this.y, Aq.H * .03, floorAt(this.x) - 10 * S);
    this.ph += dt * (5 + hyp(this.vx, this.vy) / (5 * S));
    if (this.flee > 0) this.flee -= dt * .8;
    const a = atan2(this.vy, this.vx);
    if (this.pa !== undefined && abs(wrapA(a - this.pa)) / max(dt, 1e-3) > 3.2) emit({ t: 'fish', s: sc === FISH_SCHOOLS[0] ? 0 : 1, x: this.x, y: this.y });
    this.pa = a;
  }
  draw() {
    const L = this.len, sc = this.school, ang = atan2(this.vy, this.vx), ca = cos(ang), sa = sin(ang);
    const up = ca >= 0 ? -1 : 1, ph = this.ph, wag = L * (.08 + .07 * max(0, this.flee));
    const per = max(70, (170 * Aq.detail * L / (16 * Aq.S)) | 0);
    const s1 = this.s1, s2 = this.s2, s3 = this.s3, x0 = this.x, y0 = this.y;
    const tailWag = wag * sin(ph);
    for (let n = 0; n < per; n++) {
      const u = fract((n + 1) * G1 + s1), v = fract((n + 1) * G2 + s2), w = fract((n + 1) * G3 + s3);
      let lx, ly, A;
      if (w < .7) {                                       // body
        const q = u, hw = L * .2 * pow(sin(PI * (.06 + .94 * pow(q, .85))), .9), sv = 2 * v - 1;
        lx = (q - .62) * L; ly = sv * hw + wag * sin(ph - q * 3.4) * pow(1 - q, 1.6);
        mix(sc.body, sc.belly, .5 - .5 * sv * up);
        if (fract(q * 4 + .15) < .1 && q > .2 && q < .85) { cR = sc.stripe[0]; cG = sc.stripe[1]; cB = sc.stripe[2]; }
        A = .13 + .22 * pow(abs(sv), 5);
      } else if (w < .88) {                               // forked tail
        const t = u, sv = 2 * v - 1;
        lx = -.62 * L - t * .34 * L; ly = sv * (.04 + .3 * pow(t, .9)) * L + tailWag * (1 + t * .7);
        cR = sc.fin[0]; cG = sc.fin[1]; cB = sc.fin[2];
        A = (.08 + .14 * t) * (t > .7 && abs(sv) < .35 ? .25 : 1);
      } else if (w < .95) {                               // dorsal fin
        const q = .35 + .3 * u, hw = L * .2 * pow(sin(PI * (.06 + .94 * pow(q, .85))), .9);
        lx = (q - .62) * L; ly = up * (hw + L * .12 * sin(PI * (q - .35) / .3) * v) + wag * sin(ph - q * 3.4) * pow(1 - q, 1.6);
        cR = sc.fin[0]; cG = sc.fin[1]; cB = sc.fin[2]; A = .1;
      } else {                                            // eye
        const a = u * TAU, rr = L * .042 * sqrt(v);
        lx = .25 * L + cos(a) * rr; ly = up * L * .035 + sin(a) * rr;
        cR = sc.eye[0]; cG = sc.eye[1]; cB = sc.eye[2]; A = .5;
      }
      plot(x0 + lx * ca - ly * sa, y0 + lx * sa + ly * ca, cR, cG, cB, A);
    }
  }
}

/* =====================================================================
   MANTA RAY — slow, flapping glider seen from above
   ===================================================================== */
const MANTA_COL = { back:[60,110,205], edge:[170,215,255], spot:[235,245,255] };
class Manta {
  constructor(x, y) {
    const S = Aq.S;
    this.x = x; this.y = y; this.span = (150 + rand() * 70) * S;
    this.ang = rand() < .5 ? 0 : PI; this.av = 0; this.spd = 30 * S;
    this.ph = rand() * TAU; this.per = 3.6 + rand() * 1.2; this.flee = 0;
    this.s1 = rand(); this.s2 = rand(); this.s3 = rand();
  }
  get r() { return this.span * .45; }
  info() { return { name:'Reef Manta Ray', latin:'Mobula alfredi', note:'Glides on three-metre wings, sieving plankton from the current.' }; }
  scare(mx, my) { if (hyp(this.x - mx, this.y - my) < 300 * Aq.S) { this.flee = 2.5; this.fleeA = atan2(this.y - my, this.x - mx); } }
  update(dt) {
    const S = Aq.S, W = Aq.W, H = Aq.H;
    this.ph += dt * TAU / this.per * (this.flee > 0 ? 1.8 : 1);
    let dx = cos(this.ang) * 1.5 + .6 * cos(Aq.T * .05 + this.s1 * 9), dy = sin(this.ang) * 1.5 + .5 * sin(Aq.T * .07 + this.s2 * 9);
    const m = this.span * .9;
    if (this.x < m) dx += 3 * (m - this.x) / m; if (this.x > W - m) dx -= 3 * (this.x - (W - m)) / m;
    if (this.y < H * .14) dy += 2; if (this.y > H * .58) dy -= 2;
    if (this.flee > 0) { dx += cos(this.fleeA) * 3; dy += sin(this.fleeA) * 3; this.flee -= dt; }
    const da = wrapA(atan2(dy, dx) - this.ang);
    this.av += (clamp(da, -1, 1) * .7 - this.av) * min(1, dt * 1.5);
    this.ang += this.av * dt;
    const stroke = .7 + .3 * max(0, sin(this.ph));
    const tgt = 34 * S * stroke * (this.flee > 0 ? 2.6 : 1);
    this.spd += (tgt - this.spd) * min(1, dt * 1.2);
    this.x += (cos(this.ang) * this.spd + Aq.cur.x * .3) * dt; this.y += (sin(this.ang) * this.spd + Aq.cur.y * .3) * dt;
  }
  draw() {
    const C = MANTA_COL, L = this.span * .5, bl = this.span * .42, ph = this.ph, ca = cos(this.ang), sa = sin(this.ang);
    const bank = clamp(this.av * 1.2, -.35, .35);
    const per = (5200 * Aq.detail * this.span / (180 * Aq.S)) | 0;
    const s1 = this.s1, s2 = this.s2, s3 = this.s3, x0 = this.x, y0 = this.y, T = Aq.T;
    for (let n = 0; n < per; n++) {
      const u = fract((n + 1) * G1 + s1), v = fract((n + 1) * G2 + s2), w = fract((n + 1) * G3 + s3);
      let lx, ly, A;
      if (w < .86) {                                      // wings + body
        const s = 2 * v - 1, as = abs(s);
        const le = bl * (.42 - .62 * pow(as, 1.25)), te = bl * (-.38 + .18 * pow(as, 1.4));
        lx = te + (le - te) * u + bl * .16 * sin(ph - as * 1.5) * as * as;
        ly = s * L * (1 - .17 * (1 - cos(ph - as * 1.2)) * as * as) * (1 + bank * Math.sign(s));
        mix(C.back, C.edge, pow(as, 2.5));
        A = .06 + .11 * pow(as, 3) + (u > .92 ? .12 : 0) + (as < .1 ? .07 : 0);
        if (hyp((as - .3) / .1, (u - .62) / .18) < 1) { cR = C.spot[0]; cG = C.spot[1]; cB = C.spot[2]; A += .06; }
      } else if (w < .93) {                               // cephalic fins
        const side = v < .5 ? -1 : 1, t = u;
        lx = bl * (.40 + .14 * t); ly = side * bl * (.13 - .07 * t * t + .02 * sin(T * 2 + side));
        cR = C.edge[0]; cG = C.edge[1]; cB = C.edge[2]; A = .2;
      } else {                                            // whip tail
        const t = u;
        lx = bl * (-.36 - .95 * t); ly = bl * .05 * sin(t * 6 - ph * .8) * t + (2 * v - 1) * .8;
        cR = C.edge[0]; cG = C.edge[1]; cB = C.edge[2]; A = .24 * (1 - t);
      }
      plot(x0 + lx * ca - ly * sa, y0 + lx * sa + ly * ca, cR, cG, cB, A);
    }
  }
}

/* =====================================================================
   NAUTILUS — logarithmic spiral shell, swims backwards by jet
   ===================================================================== */
const NAUT = { cream:[255,232,200], stripe:[215,100,50], tent:[255,215,190], hood:[230,140,115], eye:[255,225,160], pearl:[210,235,255] };
class Nautilus {
  constructor(x, y) {
    const S = Aq.S;
    this.x = x; this.y = y; this.vx = 0; this.vy = 0; this.Rs = (24 + rand() * 10) * S;
    this.face = rand() < .5 ? 1 : -1; this.sx = this.face; this.rot = 0;
    this.ph = rand(); this.per = 1.6 + rand() * .8; this.flee = 0;
    this.s1 = rand(); this.s2 = rand(); this.s3 = rand();
  }
  get r() { return this.Rs * 1.6; }
  info() { return { name:'Chambered Nautilus', latin:'Nautilus pompilius', note:'A 500-million-year-old design: jets shell-first, trimming buoyancy with gas chambers.' }; }
  scare(mx, my) {
    if (hyp(this.x - mx, this.y - my) < 220 * Aq.S) { this.face = this.x > mx ? -1 : 1; this.flee = 1.6; this.ph = 0; }
  }
  update(dt) {
    const S = Aq.S, W = Aq.W, H = Aq.H;
    this.ph += dt / this.per * (this.flee > 0 ? 2 : 1); if (this.ph >= 1) this.ph -= 1;
    const jet = this.ph < .22 ? sin(this.ph / .22 * PI) : 0;
    this.vx += -this.face * jet * 60 * S * dt * (this.flee > 0 ? 2.5 : 1);
    const m = 110 * S;
    if (this.x < m && this.face === 1) this.face = -1;
    if (this.x > W - m && this.face === -1) this.face = 1;
    if (rand() < dt * .015) this.face = -this.face;
    const ty = H * (.3 + .35 * (.5 + .5 * sin(Aq.T * .04 + this.s1 * 20)));
    this.vy += (ty - this.y) * .12 * dt;
    const p = Aq.ptr;
    if (p.in) { const d = hyp(this.x - p.x, this.y - p.y); if (d < 120 * S && d > 1) { this.vy += (this.y - p.y) / d * 30 * S * dt; } }
    this.vx *= max(0, 1 - 1.1 * dt); this.vy *= max(0, 1 - .9 * dt);
    this.x += (this.vx + Aq.cur.x * .6) * dt; this.y += (this.vy + Aq.cur.y * .4) * dt;
    this.y = min(this.y, floorAt(this.x) - this.Rs * 1.4);
    this.sx += (this.face - this.sx) * min(1, dt * 1.8);
    this.rot = .1 * jet * -this.face + .06 * sin(Aq.T * .7 + this.s1 * 9);
    if (this.flee > 0) this.flee -= dt;
  }
  draw() {
    const Rs = this.Rs, b = .17, rmin = exp(-TAU * b), C = NAUT, T = Aq.T;
    const sx = this.sx, cr = cos(this.rot), sr = sin(this.rot);
    const jet = this.ph < .22 ? sin(this.ph / .22 * PI) : 0, ext = 1 - .35 * jet;
    const per = (2600 * Aq.detail * Rs / (24 * Aq.S)) | 0;
    const s1 = this.s1, s2 = this.s2, s3 = this.s3, x0 = this.x, y0 = this.y;
    for (let n = 0; n < per; n++) {
      const u = fract((n + 1) * G1 + s1), v = fract((n + 1) * G2 + s2), w = fract((n + 1) * G3 + s3);
      let lx, ly, A;
      if (w < .62) {                                      // shell
        const th = -u * TAU, ro = Rs * exp(b * th), ri = ro * rmin, vv = pow(v, .9), rr = ri + (ro - ri) * vv;
        lx = rr * cos(th); ly = rr * sin(th);
        const fadeIn = clamp((u - .28) / .25, 0, 1);
        const stripe = sin(-th * 6.5 + vv * 2.4 + .6 * sin(vv * 5)) > .2 && fract(u * 91.7 + v * 37.3) < fadeIn && vv > .15;
        if (stripe) { cR = C.stripe[0]; cG = C.stripe[1]; cB = C.stripe[2]; A = .2; }
        else { cR = C.cream[0]; cG = C.cream[1]; cB = C.cream[2]; A = .09 + .16 * pow(vv, 7); }
        if (u < .06) { cR = C.pearl[0]; cG = C.pearl[1]; cB = C.pearl[2]; A += .06; }
      } else if (w < .88) {                               // tentacles
        const k = n % 22, a0 = (k / 21 - .5) * 1.5, len = Rs * (.55 + .4 * fract(k * .618)) * ext, t = u;
        const dir = a0 + .28 * sin(T * 2.2 + k * 1.3 + t * 3) * t;
        lx = Rs * .64 + cos(dir) * len * t; ly = Rs * .06 + sin(dir) * len * t + (v - .5) * 1.2;
        cR = C.tent[0]; cG = C.tent[1]; cB = C.tent[2]; A = .2 * (1 - .5 * t);
      } else if (w < .95) {                               // hood
        lx = Rs * (.42 + .5 * u); ly = -Rs * (.04 + .26 * sin(PI * u) * v);
        const sp = fract(u * 53 + v * 17) < .12;
        cR = sp ? 255 : C.hood[0]; cG = sp ? 240 : C.hood[1]; cB = sp ? 225 : C.hood[2]; A = sp ? .22 : .1;
      } else {                                            // eye
        const a = u * TAU, rr = Rs * .075 * sqrt(v);
        lx = Rs * .6 + cos(a) * rr; ly = -Rs * .1 + sin(a) * rr;
        cR = C.eye[0]; cG = C.eye[1]; cB = C.eye[2]; A = .35;
      }
      lx *= sx;
      plot(x0 + lx * cr - ly * sr, y0 + lx * sr + ly * cr, cR, cG, cB, A);
    }
  }
}

/* =====================================================================
   SEAHORSE — upright, fluttering dorsal fin, curled prehensile tail
   ===================================================================== */
const SH = (() => {
  const N = 90, X = new Float32Array(N), Y = new Float32Array(N), NX = new Float32Array(N), NY = new Float32Array(N), WD = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const s = i / (N - 1);
    if (s < .6) { const q = s / .6; X[i] = .15 * sin(PI * q) - .05 * q; Y[i] = -.6 + q * 1.1; WD[i] = .05 + .09 * sin(PI * pow(q, .7)); }
    else { const q = (s - .6) / .4, r0 = .16, phi = q * 2.1 * PI, rho = r0 * (1 - .7 * q);
      X[i] = (-.05 + r0) - rho * cos(phi); Y[i] = .5 + rho * sin(phi); WD[i] = .05 * (1 - .75 * q) + .01; }
  }
  for (let i = 0; i < N; i++) {
    const a = max(0, i - 1), b = min(N - 1, i + 1), dx = X[b] - X[a], dy = Y[b] - Y[a], l = hyp(dx, dy) || 1;
    NX[i] = dy / l; NY[i] = -dx / l;
  }
  return { N, X, Y, NX, NY, WD };
})();
const SH_PAL = [
  { body:[255,175,70], hi:[255,232,165], fin:[255,215,140], eye:[255,250,220] },
  { body:[255,115,140], hi:[255,215,205], fin:[255,180,190], eye:[255,245,240] },
  { body:[240,210,110], hi:[255,248,200], fin:[230,240,170], eye:[255,255,230] }
];
class Seahorse {
  constructor(x, y) {
    const S = Aq.S;
    this.h = (44 + rand() * 18) * S; this.x = x; this.y = y; this.vx = 0; this.vy = 0;
    const K = Aq.kelp;
    this.home = K.length ? K[(rand() * K.length) | 0].x : x;
    this.tx = x; this.ty = y; this.re = 0; this.face = rand() < .5 ? 1 : -1; this.sx = this.face; this.rot = 0; this.t = rand() * 10;
    this.flee = 0; this.pal = SH_PAL[(rand() * SH_PAL.length) | 0];
    this.s1 = rand(); this.s2 = rand(); this.s3 = rand();
  }
  get r() { return this.h * .7; }
  info() { return { name:'Lined Seahorse', latin:'Hippocampus erectus', note:'The males carry the young; it anchors to kelp with a curling tail.' }; }
  scare(mx, my) {
    if (hyp(this.x - mx, this.y - my) < 200 * Aq.S) { this.tx = this.x + (this.x > mx ? 1 : -1) * 140 * Aq.S; this.flee = 2; this.re = 3; }
  }
  update(dt) {
    const S = Aq.S; this.t += dt; this.re -= dt;
    if (this.re <= 0) {
      this.tx = clamp(this.home + (rand() - .5) * 240 * S, 60 * S, Aq.W - 60 * S);
      this.ty = floorAt(this.tx) - (80 + rand() * 170) * S; this.re = 4 + rand() * 7;
    }
    const k = this.flee > 0 ? 4 : 1;
    this.vx += (clamp((this.tx - this.x) * .35, -16 * S * k, 16 * S * k) - this.vx) * min(1, dt * .9 * k);
    this.vy += (clamp((this.ty - this.y) * .3, -12 * S, 12 * S) - this.vy) * min(1, dt * .7);
    this.x += (this.vx + Aq.cur.x * .15) * dt;
    this.y += (this.vy + sin(this.t * 1.3 + this.s1 * 9) * 4 * S) * dt;
    this.y = min(this.y, floorAt(this.x) - this.h * .45);
    if (abs(this.vx) > 3 * S) this.face = this.vx > 0 ? 1 : -1;
    this.sx += (this.face - this.sx) * min(1, dt * 2);
    this.rot = clamp(this.vx / (60 * S), -.25, .25) + .05 * sin(this.t * .7);
    if (this.flee > 0) this.flee -= dt;
  }
  draw() {
    const P = this.pal, h = this.h, sx = this.sx, cr = cos(this.rot), sr = sin(this.rot), T = this.t;
    const per = (1500 * Aq.detail * h / (50 * Aq.S)) | 0, N = SH.N;
    const s1 = this.s1, s2 = this.s2, s3 = this.s3, x0 = this.x, y0 = this.y;
    const flutter = 14 + (this.flee > 0 ? 10 : 0);
    for (let n = 0; n < per; n++) {
      const u = fract((n + 1) * G1 + s1), v = fract((n + 1) * G2 + s2), w = fract((n + 1) * G3 + s3);
      let lx, ly, A;
      if (w < .5) {                                       // trunk + tail
        const i = min(N - 1, (u * (N - 1)) | 0), sv = 2 * v - 1, wd = SH.WD[i];
        lx = SH.X[i] + SH.NX[i] * sv * wd; ly = SH.Y[i] + SH.NY[i] * sv * wd;
        const ridge = pow(abs(sin(u * PI * 34)), 10);
        mix(P.body, P.hi, ridge * .8 + .3 * pow(abs(sv), 4));
        A = .12 + .14 * ridge + .12 * pow(abs(sv), 6);
      } else if (w < .66) {                               // head
        const a = u * TAU, rr = sqrt(v);
        lx = .03 + cos(a) * .095 * rr; ly = -.71 + sin(a) * .072 * rr;
        cR = P.body[0]; cG = P.body[1]; cB = P.body[2]; A = .13 + .12 * pow(rr, 6);
      } else if (w < .76) {                               // snout
        const t = u, sv = 2 * v - 1, wd = .022 + .014 * pow(t, 6);
        lx = .1 + .24 * t - .316 * sv * wd; ly = -.69 + .08 * t + .949 * sv * wd;
        mix(P.body, P.hi, .3); A = .15;
      } else if (w < .9) {                                // dorsal fin
        const q = u, s = .22 + .17 * q, i = min(N - 1, (s * (N - 1)) | 0);
        const fl = .12 * sin(PI * q) * (.7 + .3 * sin(T * flutter - q * 10)), wd = SH.WD[i];
        lx = SH.X[i] - SH.NX[i] * (wd + fl * v); ly = SH.Y[i] - SH.NY[i] * (wd + fl * v);
        cR = P.fin[0]; cG = P.fin[1]; cB = P.fin[2]; A = fract(q * 12) < .35 ? .2 : .07;
      } else if (w < .95) {                               // coronet
        lx = -.01 + (u - .5) * .08; ly = -.78 - .06 * v * (1 - abs(u - .5) * 2);
        mix(P.body, P.hi, .5); A = .16;
      } else {                                            // eye
        const a = u * TAU, rr = .024 * sqrt(v);
        lx = .06 + cos(a) * rr; ly = -.725 + sin(a) * rr;
        cR = P.eye[0]; cG = P.eye[1]; cB = P.eye[2]; A = .45;
      }
      lx *= h * sx; ly *= h;
      plot(x0 + lx * cr - ly * sr, y0 + lx * sr + ly * cr, cR, cG, cB, A);
    }
  }
}

/* =====================================================================
   KELP — swaying stipe with alternating blades
   ===================================================================== */
class Kelp {
  constructor(x) {
    const S = Aq.S;
    this.x = x; this.by = floorAt(x) + 6 * S; this.len = Aq.H * (.22 + rand() * .3);
    this.n = 26; this.ph = rand() * TAU; this.s1 = rand(); this.s2 = rand(); this.s3 = rand();
    this.px = new Float32Array(this.n + 1); this.py = new Float32Array(this.n + 1); this.pa = new Float32Array(this.n + 1);
    this.tone = rand();
  }
  update() {
    const n = this.n, seg = this.len / n, T = Aq.T, p = Aq.ptr, S = Aq.S;
    this.px[0] = this.x; this.py[0] = this.by;
    for (let j = 1; j <= n; j++) {
      const q = j / n;
      let a = -PI / 2 + (sin(T * .6 + this.ph - q * 2.2) * .13 + Aq.cur.x * .006 / S) * (.3 + q);
      if (p.in) { const dx = this.px[j - 1] - p.x, dy = this.py[j - 1] - p.y, d = hyp(dx, dy);
        if (d < 90 * S) a += (dx > 0 ? .5 : -.5) * (1 - d / (90 * S)) * q; }
      this.pa[j - 1] = a;
      this.px[j] = this.px[j - 1] + cos(a) * seg; this.py[j] = this.py[j - 1] + sin(a) * seg;
    }
    this.pa[n] = this.pa[n - 1];
  }
  draw() {
    const n = this.n, per = (420 * Aq.detail * this.len / (Aq.H * .35)) | 0, T = Aq.T;
    const st = [60 + 30 * this.tone, 150, 110], bl = [110 + 40 * this.tone, 215, 150 - 30 * this.tone];
    const s1 = this.s1, s2 = this.s2, s3 = this.s3, nb = (n / 2) | 0;
    for (let k = 0; k < per; k++) {
      const u = fract((k + 1) * G1 + s1), v = fract((k + 1) * G2 + s2), w = fract((k + 1) * G3 + s3);
      if (w < .3) {
        const f = u * n, j = min(n - 1, flr(f)), fr = f - j;
        plot(this.px[j] + (this.px[j + 1] - this.px[j]) * fr + (v - .5) * 2, this.py[j] + (this.py[j + 1] - this.py[j]) * fr, st[0], st[1], st[2], .14);
      } else {
        const b = k % nb, j = 2 + b * 2 > n ? n : 1 + b * 2, side = b % 2 ? 1 : -1;
        const blen = this.len * .14 * (1 - .45 * j / n), t = u;
        const da = this.pa[j] + side * (.9 + .2 * sin(T * 1.1 + j)), wd = blen * .2 * sin(PI * t) * (2 * v - 1);
        const x = this.px[j] + cos(da) * blen * t - sin(da) * wd, y = this.py[j] + sin(da) * blen * t + cos(da) * wd;
        plot(x, y, bl[0], bl[1], bl[2], .07 + .07 * (1 - abs(2 * v - 1)));
      }
    }
  }
}

/* =====================================================================
   ENVIRONMENT — marine snow, bubbles, food, ripples
   ===================================================================== */
function drawSnow() {
  const W = Aq.W, H = Aq.H, T = Aq.T, dX = Aq.driftX, N = Aq.night;
  const n = (650 * Aq.detail * (.3 + .7 * Aq.plankton)) | 0, lum = 1 + 1.4 * N;
  const r = 150 - 40 * N, g = 200 + 55 * N, b = 255 - 25 * N;
  for (let i = 0; i < n; i++) {
    const a = fract(i * G1), b = fract(i * G2), c = fract(i * G3);
    const x = fract(a + dX * (.5 + c) + T * .002 * (c - .5)) * W + sin(T * .5 + i) * 3;
    const y = fract(b + T * .006 * (.3 + c)) * H;
    plot(x, y, r, g, b, lum * (.05 + .1 * c) * (.6 + .4 * sin(i + T * (1.5 + 2 * N))));
  }
}

function spawnBubble(x, y, r) {
  Aq.bubbles.push({ x, y, r: r * Aq.S, vy: 0, ph: rand() * TAU });
}
function updateBubbles(dt) {
  const S = Aq.S, T = Aq.T, B = Aq.bubbles;
  for (let i = B.length - 1; i >= 0; i--) {
    const b = B[i];
    b.vy = min(b.vy + 60 * S * dt, (26 + b.r * 9 / S) * S);
    b.y -= b.vy * dt; b.x += (sin(T * 3 + b.ph) * 12 * S + Aq.cur.x) * dt;
    if (b.y < -10) { B.splice(i, 1); continue; }
    const m = max(8, (b.r * 4) | 0);
    for (let k = 0; k < m; k++) { const a = k / m * TAU; plot(b.x + cos(a) * b.r, b.y + sin(a) * b.r * .92, 180, 225, 255, .3); }
    plot(b.x - b.r * .35, b.y - b.r * .4, 255, 255, 255, .7);
  }
  if (B.length > 600) B.splice(0, B.length - 600);
}

function dropFood(x, y) {
  const S = Aq.S;
  for (let i = 0; i < 16; i++) Aq.food.push({ x: x + (rand() - .5) * 60 * S, y: y + (rand() - .5) * 30 * S, vy: 10 * S + rand() * 18 * S, life: 14, ph: rand() * TAU });
  if (Aq.food.length > 160) Aq.food.splice(0, Aq.food.length - 160);
}
function updateFood(dt) {
  const F = Aq.food, T = Aq.T, S = Aq.S;
  for (let i = F.length - 1; i >= 0; i--) {
    const f = F[i];
    f.life -= dt;
    if (f.life <= 0) { F.splice(i, 1); continue; }
    const fl = floorAt(f.x) - 2;
    if (f.y < fl) { f.y += f.vy * dt; f.x += (sin(T * 2 + f.ph) * 8 * S + Aq.cur.x * .6) * dt; }
    const a = min(1, f.life / 3);
    plot(f.x, f.y, 255, 205, 130, .7 * a); plot(f.x + 1, f.y, 255, 170, 90, .4 * a);
    plot(f.x, f.y + 1, 255, 170, 90, .4 * a); plot(f.x - 1, f.y, 255, 190, 110, .3 * a);
  }
}

function addRipple(x, y) { Aq.ripples.push({ x, y, t: 0 }); }
function updateRipples(dt) {
  const R = Aq.ripples, S = Aq.S;
  for (let i = R.length - 1; i >= 0; i--) {
    const r = R[i]; r.t += dt;
    if (r.t > .8) { R.splice(i, 1); continue; }
    const rad = 20 * S + r.t * 220 * S, a = .4 * (1 - r.t / .8), m = (rad * .9) | 0;
    for (let k = 0; k < m; k++) { const t = k / m * TAU; plot(r.x + cos(t) * rad, r.y + sin(t) * rad, 160, 220, 255, a); }
  }
}

function scareAll(x, y) {
  for (const k in Aq.pop) for (const c of Aq.pop[k]) if (c.scare) c.scare(x, y);
  addRipple(x, y);
}
