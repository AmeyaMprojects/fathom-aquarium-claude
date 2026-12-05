'use strict';
/* =====================================================================
   FATHOM — food web
   Plankton is one shared field (0..1) that regrows, faster by day.
   Grazers turn plankton into energy; squid hunt fish; pellets feed
   anyone who reaches them. Fed creatures breed, starved ones fade out.
   A lone wanderer drifts in now and then so no species stays extinct.
   ===================================================================== */

const ECO = {
  //           burn/s  graze  eats-plankton  breed at  mature s  births/s  cost  cap  arrivals/s
  fish:     { meta: .017, graze: .05,  eat: .0007, breedE: .72, mature: 20, rate: .03,  cost: .32, cap: 140, immig: .04,  min: 8 },
  squid:    { meta: .013, graze: 0,    eat: 0,     breedE: .82, mature: 45, rate: .02,  cost: .45, cap: 6,   immig: .012, min: 1 },
  jelly:    { meta: .0094, graze: .026, eat: .0028, breedE: .82, mature: 40, rate: .008, cost: .4, cap: 10,  immig: .02,  min: 1 },
  manta:    { meta: .005, graze: .016, eat: .004,  breedE: .9,  mature: 90, rate: .003, cost: .5,  cap: 3,   immig: .006, min: 1 },
  seahorse: { meta: .007, graze: .021, eat: .0008, breedE: .86, mature: 55, rate: .006, cost: .4,  cap: 8,   immig: .01,  min: 1 },
  nautilus: { meta: .003, graze: .01,  eat: .0004, breedE: .9,  mature: 100, rate: .003, cost: .5, cap: 5,   immig: .008, min: 1 }
};
const ECO_KEYS = Object.keys(ECO);
const CLASSES = { fish: Fish, squid: Squid, jelly: Jelly, manta: Manta, seahorse: Seahorse, nautilus: Nautilus };

const Eco = {
  hist: { plankton: [] }, histMax: 150, clock: 0,

  init(c, born) {
    if (c.E !== undefined) return;
    const p = ECO[c.kind];
    c.E = born ? .5 : .55 + rand() * .35;
    c.age = born ? 0 : rand() * p.mature * 1.6;
    c.fade = born ? 0 : 1;
    c.dying = false;
    c.mk = .75 + rand() * .5;                          // each animal burns at its own rate
  },

  spawn(key, x, y, parent) {
    const c = key === 'fish' ? new Fish(x, y, parent ? parent.school : undefined) : new CLASSES[key](x, y);
    c.kind = key;
    if (parent && parent.pal) c.pal = parent.pal;
    this.init(c, true);
    Aq.pop[key].push(c);
    return c;
  },

  condition(c) {
    if (c.E === undefined) return '';
    if (c.dying) return 'Starving · fading';
    if (c.age < 8) return 'Newborn';
    if (c.E > .7) return 'Well fed';
    if (c.E > .35) return 'Foraging';
    return 'Hungry';
  },

  step(dt) {
    const P = Aq.plankton, light = 1 - Aq.night;

    // plankton: logistic regrowth (faster in daylight) minus grazing
    let grazing = 0;
    for (const k of ECO_KEYS) grazing += ECO[k].eat * Aq.pop[k].length;
    const growth = (.08 + .04 * light) * P * (1 - P) + .003;
    Aq.plankton = clamp(P + (growth - (Aq.eco ? grazing * P : 0)) * dt, .02, 1);

    for (const k of ECO_KEYS) {
      const L = Aq.pop[k], p = ECO[k];
      for (let i = L.length - 1; i >= 0; i--) {
        const c = L[i];
        c.kind = k; this.init(c, false);

        // eaten by a squid: gone at once, in a puff of bubbles
        if (c.eaten) {
          for (let b = 0; b < 6; b++) spawnBubble(c.x + (rand() - .5) * 8, c.y, 1 + rand() * 2);
          L.splice(i, 1); continue;
        }
        if (c.dying) {
          c.fade -= dt / 2.5;
          if (c.fade <= 0) L.splice(i, 1);
          continue;
        }
        if (c.fade < 1) c.fade = min(1, c.fade + dt / 1.5);
        c.age += dt;
        if (!Aq.eco) continue;

        // metabolism and grazing
        c.E = clamp(c.E + (p.graze * Aq.plankton - p.meta * c.mk) * dt, 0, 1);

        // anyone but fish (who chase pellets themselves) eats a pellet they touch
        if (k !== 'fish') for (const f of Aq.food) {
          if (f.life > 0 && hyp(f.x - c.x, f.y - c.y) < c.r * .6) { f.life = 0; c.E = min(1, c.E + .25); emit({ t: 'food', x: c.x, y: c.y }); }
        }

        if (c.E <= 0) { c.dying = true; emit({ t: 'death', x: c.x, y: c.y, k }); continue; }

        if (c.E > p.breedE && c.age > p.mature && L.length < p.cap && rand() < p.rate * dt) {
          const ox = (rand() - .5) * 40 * Aq.S, oy = (rand() - .5) * 30 * Aq.S;
          this.spawn(k, c.x + ox, c.y + oy, c);
          c.E -= p.cost;
          emit({ t: 'birth', x: c.x, y: c.y, k });
        }
      }
      // a wanderer arrives when a species runs low
      if (Aq.eco && L.filter(c => !c.dying).length < p.min && rand() < p.immig * dt) {
        const [x, y] = waterPos(k); const c = this.spawn(k, x, y); c.E = .7; c.age = p.mature;
      }
    }

    // sample history for the log's sparklines
    this.clock += dt;
    if (this.clock >= 2) {
      this.clock = 0;
      const H = this.hist;
      for (const k of ECO_KEYS) (H[k] || (H[k] = [])).push(Aq.pop[k].filter(c => !c.dying).length);
      H.plankton.push(Math.round(Aq.plankton * 100));
      for (const k in H) if (H[k].length > this.histMax) H[k].shift();
      UI.counts();
    }
  }
};
