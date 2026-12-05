'use strict';
/* =====================================================================
   FATHOM — sound (p5.sound)
   Creatures announce what they do through Aq.events; this turns those
   events into notes on a D minor pentatonic, panned to where they
   happened, over a slow drone that deepens at night.
   ===================================================================== */

const Sound = (() => {
  const SCALE = [0, 3, 5, 7, 10], ROOT = 146.83;   // D3
  let p5i = null, ready = false, on = false, vol = .6;
  let voices = [], vi = 0, reverb, drone = [], noise, noiseEnv, noiseFilt;
  const cool = { fish0: 0, fish1: 0, jet: 0, food: 0, birth: 0, death: 0 };

  const note = (deg, oct) => { const i = ((deg % 5) + 5) % 5, o = Math.floor(deg / 5) + oct; return ROOT * 2 ** (o + SCALE[i] / 12); };
  const panOf = x => clamp(x / Aq.W * 2 - 1, -.85, .85);

  function build() {
    reverb = new p5.Reverb();
    reverb.drywet(.55);
    for (let i = 0; i < 12; i++) {
      const o = new p5.Oscillator('sine'); o.amp(0); o.start();
      reverb.process(o, 5, 2.2);
      voices.push({ o, env: new p5.Envelope() });
    }
    for (const f of [ROOT / 2, ROOT / 2 * 1.4983 + .6]) {          // D2 and a slightly detuned A2
      const o = new p5.Oscillator(f, 'sine'); o.amp(0); o.start(); drone.push(o);
    }
    noise = new p5.Noise('pink'); noise.amp(0); noise.start();
    noiseFilt = new p5.BandPass(); noise.disconnect(); noise.connect(noiseFilt); noiseFilt.res(4);
    noiseEnv = new p5.Envelope();
    ready = true;
  }

  function play(freq, o) {
    const v = voices[vi++ % voices.length];
    v.o.setType(o.type || 'sine'); v.o.freq(freq); v.o.pan(o.pan || 0);
    v.env.setADSR(o.a ?? .01, o.d ?? .3, o.s ?? 0, o.r ?? .8);
    v.env.setRange(o.vol, 0);
    v.env.play(v.o, o.at || 0, o.hold || 0);
  }

  function handle(e) {
    const N = Aq.night, pan = panOf(e.x), T = Aq.T;
    switch (e.t) {
      case 'jelly': {                                         // a hum on every pulse; big bells sing low
        const deg = clamp(Math.round(9 - (e.R / Aq.S - 22) / 5), 0, 9);
        play(note(deg, 0), { type: 'sine', vol: .07 * (1 + .8 * N), a: .35, d: .9, s: .25, r: 2.6, hold: .5, pan });
        break;
      }
      case 'fish': {                                          // a school turning shimmers, rate-limited per school
        const key = 'fish' + e.s; if (T < cool[key]) return; cool[key] = T + .45;
        const base = e.s ? 10 : 7;
        for (let k = 0; k < 3; k++) play(note(base + k * 2 + (Math.random() < .5 ? 0 : 1), 1), { type: 'triangle', vol: .025 * (1 - .5 * N), a: .005, d: .12, r: .35, at: k * .045, pan });
        break;
      }
      case 'jet': {                                           // a breath of filtered noise
        if (T < cool.jet) return; cool.jet = T + .12;
        noiseFilt.freq(500 + Math.random() * 900);
        noise.pan(pan);
        noiseEnv.setADSR(.02, .25, 0, .3); noiseEnv.setRange(.05, 0); noiseEnv.play(noise);
        break;
      }
      case 'catch': play(note(0, 0), { type: 'triangle', vol: .16, a: .004, d: .22, r: .6, pan }); break;
      case 'food':
        if (T < cool.food) return; cool.food = T + .08;
        play(note(5 + ((Math.random() * 5) | 0), 2), { vol: .04, a: .003, d: .08, r: .3, pan }); break;
      case 'birth':
        if (T < cool.birth) return; cool.birth = T + .3;
        play(note(7 + ((Math.random() * 5) | 0), 2), { vol: .06, a: .01, d: .4, r: 1.6, pan }); break;
      case 'death':
        if (T < cool.death) return; cool.death = T + .6;
        play(note(2, 0), { vol: .06, a: .4, d: 1, s: .1, r: 2.2, hold: .3, pan }); break;
      case 'drop':
        for (let k = 0; k < 4; k++) play(note(10 + k, 1), { vol: .035, a: .004, d: .09, r: .4, at: k * .06, pan }); break;
      case 'bubbles':
        for (let k = 0; k < 5; k++) play(note(8 + ((Math.random() * 7) | 0), 2), { type: 'sine', vol: .03, a: .002, d: .05, r: .15, at: k * .07 + Math.random() * .03, pan }); break;
      case 'startle':
        play(note(0, -1), { type: 'triangle', vol: .12, a: .005, d: .5, r: 1.2, pan }); break;
    }
  }

  return {
    get on() { return on; },
    init(p) {
      p5i = p;
      document.addEventListener('visibilitychange', () => { if (ready) p5i.outputVolume(on && !document.hidden ? vol : 0, .3); });
    },
    async toggle() {
      if (!on) {
        await p5i.userStartAudio();
        if (!ready) build();
        on = true; Aq.listen = true;
        p5i.outputVolume(vol, .3);
      } else {
        on = false; Aq.listen = false; Aq.events.length = 0;
        drone.forEach(o => o.amp(0, .6));
      }
      return on;
    },
    setVolume(v) { vol = v; if (ready && on) p5i.outputVolume(vol, .1); },
    cue(e) { if (on) handle(e); },
    update(paused) {
      if (!on || !ready) { Aq.events.length = 0; return; }
      const N = Aq.night;
      const level = paused ? 0 : .035 + .045 * N;            // the drone deepens after dark
      drone[0].amp(level, 1.5); drone[1].amp(level * .6, 1.5);
      const ev = Aq.events; let n = 0;
      for (const e of ev) { if (n++ > 6) break; handle(e); }
      ev.length = 0;
    }
  };
})();
