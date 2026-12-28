// All sound is generated live: engine, tyres, sirens, rain, hits and the soundtrack.
class Sound {
  constructor() { this.on = false; this.muted = false; try { this.muted = localStorage.getItem('getaway.mute') === '1'; } catch { } }
  start() {
    if (this.ac) { this.ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const a = this.ac = new AC(); this.on = true;
    const comp = a.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.connect(a.destination);
    this.out = this.gain(this.muted ? 0 : .8, comp); this.sfx = this.gain(.9, this.out); this.mus = this.gain(.0, this.out);
    const nb = this.noise = a.createBuffer(1, a.sampleRate * 2, a.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // Engine: two detuned saws and a sub through a filter that opens with revs
    this.eg = this.gain(0, this.sfx); this.ef = this.filter('lowpass', 500, 3, this.eg);
    this.eo = [['sawtooth', 1, .5], ['sawtooth', 1.007, .4], ['square', .5, .45]].map(([t, r, g]) => { const o = a.createOscillator(); o.type = t; o.r = r; o.connect(this.gain(g, this.ef)); o.start(); return o; });
    this.skid = this.loop('bandpass', 1500, 3.5); this.wind = this.loop('lowpass', 500, .5); this.rain = this.loop('highpass', 3800, .3); this.rain.g.gain.value = .022;
    this.boost = this.loop('bandpass', 700, .8);
    this.sg = this.gain(0, this.sfx); this.pan = a.createStereoPanner ? a.createStereoPanner() : this.gain(1, this.sg); if (a.createStereoPanner) this.pan.connect(this.sg);
    this.so = a.createOscillator(); this.so.type = 'square'; this.so.connect(this.filter('bandpass', 1100, 1.4, this.pan)); this.so.start();
    this.heli = this.gain(0, this.sfx); this.blade = this.gain(.5, this.heli); this.src(this.filter('lowpass', 170, 1, this.blade));
    const am = a.createOscillator(); am.frequency.value = 11; am.connect(this.gain(.5, this.blade.gain)); am.start();   // chopped noise = rotor blades
    if (this.wx) this.weather(this.wx); this.step = 0; this.next = a.currentTime + .1; this.level = 0;
  }
  gain(v, to) { const g = this.ac.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }
  filter(t, f, q, to) { const b = this.ac.createBiquadFilter(); b.type = t; b.frequency.value = f; b.Q.value = q; if (to) b.connect(to); return b; }
  src(to) { const s = this.ac.createBufferSource(); s.buffer = this.noise; s.loop = true; s.connect(to); s.start(0, Math.random()); return s; }
  loop(t, f, q) { const g = this.gain(0, this.sfx), b = this.filter(t, f, q, g); this.src(b); return { g, b }; }
  set(p, v, k = .05) { p.setTargetAtTime(v, this.ac.currentTime, k); }
  weather(m) { this.wx = m; if (this.ac) this.set(this.rain.g.gain, .022 * m.rain + (m.snow ? .004 : 0), .5); }
  mute(m) { this.muted = m; try { localStorage.setItem('getaway.mute', m ? '1' : '0'); } catch { } if (this.ac) this.set(this.out.gain, m ? 0 : .8); }
  hold(p) { if (this.ac) p ? this.ac.suspend() : this.ac.resume(); }

  frame(s) { // s: speed 0-1, slip 0-1, boost, siren volume and pan, heat, playing, heli
    if (!this.ac) return;
    const g = s.speed * 4.6, gear = Math.min(4, Math.floor(g)), rev = .42 + (g - gear) * .5 + gear * .055 + (s.boost ? .22 : 0), hz = 52 + rev * 92;
    for (const o of this.eo) this.set(o.frequency, hz * o.r, .04);
    this.set(this.ef.frequency, 260 + rev * 1500 + (s.boost ? 1100 : 0)); this.set(this.eg.gain, s.playing ? .10 : .025);
    this.set(this.skid.g.gain, s.playing ? s.slip * .16 : 0, .04); this.set(this.skid.b.frequency, 1150 + s.speed * 700);
    this.set(this.wind.g.gain, s.speed ** 2 * .16); this.set(this.boost.g.gain, s.boost ? .22 : 0, .08); this.set(this.boost.b.frequency, s.boost ? 1500 : 500, .3);
    const t = this.ac.currentTime, wail = s.siren > .6 ? 5 : 1.1;
    this.so.frequency.setTargetAtTime(880 + 380 * Math.sin(t * wail * 2), t, .02); this.set(this.sg.gain, s.playing ? s.siren * .055 : 0, .15); if (this.pan.pan) this.set(this.pan.pan, clamp(s.pan, -1, 1), .1);
    this.set(this.heli.gain, s.heli * .5, .3);
    this.level = s.playing ? s.heat : 0; this.set(this.mus.gain, s.playing ? .5 : .34, .4);
    if (this.next < t - .3) this.next = t + .05;
    while (this.next < t + .16) { this.beat(this.step++, this.next); this.next += 60 / 126 / 4; }
  }
  tone(type, f, t, len, vol, to, f2, cut) {
    const o = this.ac.createOscillator(), g = this.gain(0); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + len);
    o.connect(cut ? this.filter('lowpass', cut, 5, g) : g); g.connect(to); o.start(t); o.stop(t + len + .02);
  }
  hiss(t, len, vol, type, f, to = this.sfx, q = .8) {
    const s = this.ac.createBufferSource(), g = this.gain(0, to); s.buffer = this.noise; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + len);
    s.connect(this.filter(type, f, q, g)); s.start(t, Math.random()); s.stop(t + len + .02);
  }
  // The track adds a layer each time the heat goes up
  beat(n, t) {
    const L = this.level, s = n % 16, bar = Math.floor(n / 16), root = [45, 45, 41, 43, 45, 48, 41, 40][bar % 8], hz = m => 440 * 2 ** ((m - 69) / 12), M = this.mus;
    const bass = [1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 1][s];
    if (bass) this.tone('sawtooth', hz(root - 12 + (s === 7 || s === 15 ? 12 : 0)), t, .16, .30, M, null, 320 + L * 170);
    if (s === 0 && bar % 2 === 0) for (const k of [0, 7, 12, bar % 8 === 2 ? 16 : 15]) this.tone('sawtooth', hz(root + 12 + k), t, 3.4, .035, M, null, 900);
    if (L >= 1 && s % 4 === 0) this.tone('sine', 150, t, .17, .8, M, 42);
    if (L >= 1 && s % 8 === 4) { this.hiss(t, .17, .34, 'bandpass', 1900, M); this.tone('triangle', 210, t, .09, .22, M, 130); }
    if (L >= 2 && s % 2 === 0) this.hiss(t, s % 4 === 2 ? .08 : .03, .12, 'highpass', 8000, M);
    if (L >= 2) this.tone('square', hz(root + 24 + [0, 7, 12, 15, 12, 7, 19, 15][(n * 3) % 8]), t, .1, .035, M, null, 1100 + L * 420);
    if (L >= 4 && s % 4 === 2) this.tone('sawtooth', hz(root + 36 + [12, 10, 7, 3][(bar + (s >> 2)) % 4]), t, .24, .05, M, null, 2600);
    if (L >= 5 && s % 2) this.hiss(t, .03, .09, 'highpass', 9500, M);
  }
  play(k, a = 1) {
    if (!this.ac) return; const t = this.ac.currentTime, S = this.sfx;
    if (k === 'cash') { const f = 780 * 2 ** (Math.min(a, 12) / 12); this.tone('triangle', f, t, .1, .22, S); this.tone('triangle', f * 1.5, t + .05, .16, .2, S); }
    if (k === 'near') { this.hiss(t, .32, .4, 'bandpass', 900 + a * 200, S, 1.6); this.tone('triangle', 520, t, .14, .14, S, 1040); }
    if (k === 'hit') { this.hiss(t, .25, .75 * a, 'lowpass', 1300); this.tone('sine', 120, t, .22, .8 * a, S, 38); this.tone('square', 240, t, .06, .15 * a, S, 90); }
    if (k === 'smash') { this.hiss(t, .15, .28, 'bandpass', 2400); this.tone('triangle', 300, t, .08, .18, S, 120); }
    if (k === 'boom') { this.hiss(t, 1.1, 1, 'lowpass', 700); this.tone('sine', 90, t, .8, 1, S, 26); this.hiss(t, .3, .4, 'highpass', 2500); }
    if (k === 'heat') { this.tone('sawtooth', 220, t, .5, .16, S, 660, 1800); this.tone('sawtooth', 330, t + .16, .5, .14, S, 880, 2200); }
    if (k === 'kit') [523, 659, 784].forEach((f, i) => this.tone('triangle', f, t + i * .07, .2, .22, S));
    if (k === 'best') [523, 659, 784, 1047].forEach((f, i) => this.tone('square', f, t + i * .09, .28, .1, S, null, 2600));
    if (k === 'end') { this.tone('sawtooth', 220, t, 1.2, .25, S, 55, 800); }
    if (k === 'thunder') { this.hiss(t + .3, 2.8, .5, 'lowpass', 180); }
    if (k === 'leap') { this.hiss(t, .55, .5, 'bandpass', 700, S, 1.2); this.tone('sine', 220, t, .5, .22, S, 880); }
    if (k === 'door') { this.hiss(t, .12, .8, 'lowpass', 900); this.tone('sine', 95, t, .16, .7, S, 45); this.hiss(t + .1, .06, .3, 'highpass', 3000); }
    if (k === 'spot') [660, 990, 1320].forEach((f, i) => this.tone('sine', f, t + i * .09, .35, .16, S));
    if (k === 'radio') { this.hiss(t, .09, .22, 'bandpass', 2300, S, 2); this.tone('square', 1250, t + .09, .05, .05, S, null, 2400); this.hiss(t + .16, .5, .045, 'bandpass', 1700, S, 1.5); }
    if (k === 'alarm') for (let i = 0; i < 5; i++) this.tone('square', i % 2 ? 740 : 980, t + i * .17, .16, .09, S, null, 2600);
    if (k === 'tick') this.tone('triangle', 880, t, .05, .12, S);
    if (k === 'emp') { this.tone('sine', 1400, t, .7, .4, S, 60); this.hiss(t, .5, .5, 'bandpass', 3000); this.tone('square', 60, t, .5, .2, S, 30, 400); }
    if (k === 'boost') this.hiss(t, .4, .4, 'bandpass', 1400);
  }
}
