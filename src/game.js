// The chase itself: driving, police, traffic, scoring, camera and screens.
const $ = id => document.getElementById(id);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('getaway.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('getaway.' + k, JSON.stringify(v)); } catch { } } };

// ---- Tuning. Change these to change how the game feels. ----
const TUNE = {
  boostExtra: 20, turn: 1.75, driftTurn: 2.7,
  kickAt: [.8, 1.8], kickTime: [.6, 1.0], kickSpeed: [9, 15],   // let go of a long drift and it fires you forward
  driftGrip: 1.5,
  boostDrain: .46, boostFromDrift: .20, boostFromNear: .13, boostFromSmash: .015, boostFromTakedown: .16, boostFromCash: .02,
  heatAt: [0, 20, 48, 82, 125],              // seconds at which each heat level starts
  cops: [2, 3, 4, 6, 7], suvs: [0, 0, 0, 1, 2],
  copSpeed: [36, 38, 40.5, 42.5, 44], bustTime: 2.1, comboTime: 4.5,
  stealReach: 26, stealTime: .5, stealWait: 2.2, keepIfCaught: .4,   // stealing cars, and how much you keep if they get you
  rareEvery: [20, 30], safeFirst: 42, safeEvery: 48,
  rareSpeed: { Sport: 27, Rough: 25, Luxury: 28, Exotic: 35, Legend: 39 },   // rare cars know you are coming
  truckEvery: 40, truckHits: 3, truckPay: 3000,
};
const COAT = ['#20242e', '#3b4a63', '#7a2b35', '#c9b48a', '#2f5a4c', '#b9bfca', '#8a4a7a', '#d08a2e'].map(c => new THREE.Color(c));
const PAINT = { traffic: ['#c9ced6', '#2a3f63', '#7a1f24', '#5c6470', '#d9d2c0', '#244a43', '#15171c'].map(c => new THREE.Color(c)), taxi: new THREE.Color('#ffb400') };

class Game {
  async start() {
    try { await Promise.race([document.fonts.load('italic 900 60px "Barlow Condensed"'), new Promise(r => setTimeout(r, 2500))]); } catch { }
    const R = this.renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' });
    R.toneMapping = THREE.NoToneMapping; R.info.autoReset = false;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(64, 1, .3, 1000); this.cam.layers.enable(1);
    this.scene.add(new THREE.HemisphereLight(0x33406e, 0x140c10, 1.0));
    const env = paintReflections(R), noise = noiseTexture();
    this.city = new City(this.scene, noise); this.fleet = new Fleet(this.scene, env);
    this.fx = new Particles(this.scene); this.rain = makeRain(this.scene); this.snow = makeSnow(this.scene);
    this.marks = [0, 1].map(() => new Trail(this.scene, 220, .13, false, [.004, .004, .006]));
    this.tails = [0, 1].map(() => new Trail(this.scene, 60, .05, true, [4, .15, .1]));
    this.makeHeli(); this.makeExtras();
    this.composer = new THREE.EffectComposer(R, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: isTouch ? 2 : 4 }));
    this.composer.addPass(new THREE.RenderPass(this.scene, this.cam));
    this.bloom = new THREE.UnrealBloomPass(new THREE.Vector2(4, 4), .36, .55, 1.0); this.composer.addPass(this.bloom);
    this.final = new THREE.ShaderPass(FINAL); this.composer.addPass(this.final);
    // The final pass uniforms were copied, so share the clock again
    this.final.uniforms.uTime = U.uTime; this.final.uniforms.tNoise.value = noise; this.fx.m.uniforms.tNoise.value = noise;

    Meta.load(); this.sound = new Sound(); this.keys = {}; this.touch = new Map(); this.best = store.get('best', 0); this.runs = store.get('runs', 0);
    this.scale = isTouch ? .8 : 1; this.slowFrames = 0; this.time = 0; this.box = [];
    if (isTouch) document.body.classList.add('touch');
    this.input(); this.resize(); addEventListener('resize', () => this.resize());
    this.mode = { kind: 'run', seed: 77, mood: 'rain' }; this.applyMood('rain'); this.city.reseed(77); this.reset(); this.show('title'); UI.init(); Online.start();
    this.frame(1 / 60); R.compile(this.scene, this.cam);
    $('load').classList.add('off');
    let last = performance.now();
    const loop = now => { requestAnimationFrame(loop); if (this.manual) return; const dt = clamp((now - last) / 1000, 0, .05); this.adapt(now - last); last = now; if (!this.pausedNow) this.frame(dt); };
    requestAnimationFrame(loop);
  }

  // Keep it smooth: lower the resolution if the device struggles
  adapt(ms) {
    if (ms > 200 || document.hidden) return;
    this.avg = lerp(this.avg ?? 16, ms, .05); this.slowFrames++;
    if (this.slowFrames < 90) return;
    if (this.avg > 21 && this.scale > .45) { this.scale *= .84; this.slowFrames = 0; this.resize(); }
    else if (this.avg < 12 && this.scale < 1) { this.scale = Math.min(1, this.scale * 1.08); this.slowFrames = -240; this.resize(); }
  }
  resize() {
    const w = innerWidth, h = innerHeight, pr = Math.min(devicePixelRatio || 1, isTouch ? 1.6 : 1.5) * this.scale;
    this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h, false); this.composer.setPixelRatio(pr); this.composer.setSize(w, h);
    this.bloom.setSize(w * pr * .5, h * pr * .5);
    const k = isTouch ? .4 : .5; this.city.ref.setSize(Math.max(2, w * pr * k | 0), Math.max(2, h * pr * k | 0));
    this.cam.aspect = w / h; this.fx.m.uniforms.uH.value = h * pr; this.portrait = h > w;
  }

  input() {
    const K = this.keys, go = () => { this.sound.start(); };
    addEventListener('keydown', e => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (e.repeat) return; K[e.code] = 1;
      if (e.code === 'Escape' || e.code === 'KeyP') this.pause(!this.pausedNow);
      if (e.code === 'KeyM') $('muteBtn').click();
      if (e.code === 'Escape' && UI.view) UI.open('');
      if ((e.code === 'Enter' || e.code === 'Space') && document.activeElement?.tagName !== 'BUTTON') { if (this.pausedNow) this.pause(false); else if (this.state !== 'play' && !UI.view) { e.preventDefault(); this.press(); } }
      if ((e.code === 'KeyF' || e.code === 'KeyE') && this.state === 'play' && !this.pausedNow) this.steal();
      if (this.holding && (e.code === 'Digit1' || e.code === 'Digit2')) this.choose(e.code === 'Digit2');
      if (e.code === 'KeyR' && this.state === 'play' && !this.pausedNow) this.begin(this.mode);
    });
    addEventListener('keyup', e => { K[e.code] = 0; });
    addEventListener('blur', () => { for (const k in K) K[k] = 0; this.touch.clear(); this.boostHeld = false; });
    const cv = $('view');
    cv.addEventListener('pointerdown', e => { e.preventDefault(); if (this.state === 'play') this.touch.set(e.pointerId, e.clientX < innerWidth / 2 ? 'L' : 'R'); });
    const up = e => this.touch.delete(e.pointerId); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    const B = $('boostBtn'); B.addEventListener('pointerdown', e => { e.preventDefault(); this.boostHeld = true; B.setPointerCapture?.(e.pointerId); });
    $('takeBtn').addEventListener('pointerdown', e => { e.preventDefault(); this.steal(); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) B.addEventListener(n, () => { this.boostHeld = false; });
    addEventListener('contextmenu', e => e.preventDefault());
    $('play').onclick = $('again').onclick = () => this.press();
    $('resume').onclick = () => this.pause(false); $('pauseBtn').onclick = () => this.pause(true);
    const lab = () => { $('muteBtn').textContent = this.sound.muted ? 'Sound off' : 'Sound on'; }; lab();
    $('muteBtn').onclick = e => { go(); this.sound.mute(!this.sound.muted); lab(); e.currentTarget?.blur(); };
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'play') this.pause(true); else if (document.hidden) this.sound.hold(true); else if (!this.pausedNow) this.sound.hold(false); });
  }
  press() { this.sound.start(); if (this.state === 'title' || (this.state === 'over' && this.overT > .45)) this.begin(this.state === 'over' ? this.mode : { kind: 'run' }); }
  controls() {
    const K = this.keys; let L = K.ArrowLeft || K.KeyA, R = K.ArrowRight || K.KeyD, d = K.Space, b = K.ShiftLeft || K.ShiftRight || K.ArrowUp || K.KeyW || this.boostHeld, s = K.ArrowDown || K.KeyS;
    for (const v of this.touch.values()) v === 'L' ? L = 1 : R = 1;
    const pad = navigator.getGamepads?.()[0]; let ax = 0;
    if (pad) { ax = Math.abs(pad.axes[0]) > .15 ? pad.axes[0] : 0; d ||= pad.buttons[0]?.pressed; if (pad.buttons[3]?.pressed && !this.padY) this.steal(); this.padY = pad.buttons[3]?.pressed; b ||= pad.buttons[7]?.pressed || pad.buttons[2]?.pressed; s ||= pad.buttons[6]?.pressed; }
    if (L && R) d = 1; else this.first = L ? 1 : R ? -1 : 0;                 // holding both keeps turning the way you started, and drifts
    return { steer: ax ? -ax : this.first || 0, drift: !!d, boost: !!b, brake: !!s };
  }

  makeHeli() {
    const P = new Parts(), g = new THREE.SphereGeometry(1.5, 16, 12); g.scale(.8, .85, 1.5);
    P.add(g, '#11151d', { paint: .8 }).box(.4, .5, 5, 0, .4, -4, '#11151d').box(.12, 1.6, .8, 0, 1, -6.3, '#11151d').box(.3, .3, .3, 0, -1.2, 1, '#e8f4ff', { glow: 14 });
    P.box(.25, .25, .25, .7, -.9, -.6, '#ff1028', { glow: 12, flash: 1 }).box(.25, .25, .25, -.7, -.9, -.6, '#1a56ff', { glow: 12, flash: 2 });
    this.heli = new Swarm(this.scene, P.build(), cityMaterial({ roughness: .5 }), 1);
    const rot = new Parts(); rot.box(11, .05, .28, 0, 1.6, 0, '#2a2f3a').box(.28, .05, 11, 0, 1.6, 0, '#2a2f3a'); this.rotor = new Swarm(this.scene, rot.build(), cityMaterial({ roughness: .5 }), 1);
    const c = new THREE.CylinderGeometry(.35, 1, 1, 28, 1, true); c.translate(0, .5, 0);
    this.beam = new THREE.Mesh(c, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { a: { value: 0 } },
      vertexShader: 'varying float y; varying vec3 n,v; void main(){ y=position.y; vec4 p=modelViewMatrix*vec4(position,1.); v=-normalize(p.xyz); n=normalize(normalMatrix*normal); gl_Position=projectionMatrix*p; }',
      fragmentShader: 'uniform float a; varying float y; varying vec3 n,v; void main(){ float e=pow(abs(dot(normalize(n),normalize(v))),2.); gl_FragColor=vec4(vec3(.7,.85,1.)*a*e*(.04+.16*y),1.); }' }));
    this.beam.frustumCulled = false; this.beam.layers.set(1); this.beam.visible = false; this.scene.add(this.beam);
    this.H = { x: 0, z: 0, sx: 0, sz: 0, h: 0, a: 0 };
  }

  makeExtras() {
    const sp = new Parts(); sp.box(5, .05, .55, 0, .03, 0, '#17191f'); for (let i = 0; i < 20; i++) for (const z of [-.14, .14]) sp.add(new THREE.ConeGeometry(.04, .17, 5), '#c9ced6', { at: [-2.4 + i * .253, .12, z], crease: 0 }); for (const x of [-2.4, -.8, .8, 2.4]) sp.box(.14, .08, .6, x, .05, 0, '#ff2030', { glow: 4 });
    this.spikeS = new Swarm(this.scene, sp.build(), cityMaterial({ roughness: .5 }), 12);
    const man = (coat, extra) => { const P = new Parts(); for (const x of [-.1, .1]) P.box(.13, .82, .16, x, .41, x * .8, '#15171d'); const t = new THREE.CylinderGeometry(.17, .22, .68, 9); t.scale(1, 1, .68); P.add(t, coat, { at: [0, 1.13, 0], paint: 1, crease: .9 }); for (const x of [-.25, .25]) P.box(.09, .60, .11, x, 1.12, 0, coat, { paint: 1 }); P.add(new THREE.SphereGeometry(.135, 10, 8), extra ? '#eef2f6' : '#8a5f47', { at: [0, 1.62, 0], crease: 0 }); if (extra) P.box(.42, .46, .24, 0, 1.2, -.26, '#d8a93a', { glow: .25 }).box(.2, .06, .05, 0, 1.63, .12, '#0a0b0e'); return P.build(); };
    this.folk = new Swarm(this.scene, man('#ffffff'), cityMaterial({ roughness: .9 }), 260); this.rider = new Swarm(this.scene, man('#1b1f29', true), cityMaterial({ roughness: .7 }), 1);
    const um = new Parts(), dome = new THREE.SphereGeometry(.62, 10, 5, 0, Math.PI * 2, 0, 1.15); dome.scale(1, .7, 1); um.add(dome, '#ffffff', { at: [.12, 1.62, 0], paint: 1, crease: 0 }).box(.025, .95, .025, .12, 1.55, 0, '#111'); this.brolly = new Swarm(this.scene, um.build(), cityMaterial({ roughness: .5, side: THREE.DoubleSide }), 260);
    // Safehouse: a gate of light across the street, with a beam you can see from far away
    const G = new Parts(), GC = '#3dff9a'; for (const x of [-12.6, 12.6]) G.box(.5, 6.6, .5, x, 3.3, 0, '#12161f').box(.14, 6.4, .56, x * .985, 3.3, 0, GC, { glow: 4 }); G.box(25.7, .8, .6, 0, 6.8, 0, '#12161f').box(25, .16, .66, 0, 6.38, 0, GC, { glow: 4 }); for (let i = 0; i < 9; i++) for (const s of [-1, 1]) { const g = new THREE.BoxGeometry(.9, .05, .2); g.rotateY(s * .7); G.add(g, GC, { at: [s * .3 , .05, -9 + i * 2.2], glow: 2.4, crease: 0 }); }
    this.gate = new THREE.Group(); const gs = this.gateS = new Swarm(this.scene, G.build(), cityMaterial({ roughness: .5 }), 1); void gs;
    const bc = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true); bc.translate(0, .5, 0); this.pillar = new THREE.Mesh(bc, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime }, vertexShader: 'varying float y; varying vec3 n,v; void main(){ y=position.y; vec4 q=modelViewMatrix*vec4(position,1.); v=-normalize(q.xyz); n=normalize(normalMatrix*normal); gl_Position=projectionMatrix*q; }', fragmentShader: 'uniform float uTime; varying float y; varying vec3 n,v; void main(){ float e=pow(abs(dot(normalize(n),normalize(v))),1.6); gl_FragColor=vec4(vec3(.10,1.,.45)*e*(1.-y)*(.30+.08*sin(uTime*5.-y*60.)),1.); }' })); this.pillar.frustumCulled = false; this.pillar.visible = false; this.scene.add(this.pillar);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(.93, 1, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); this.ring.layers.set(1); this.ring.visible = false; this.scene.add(this.ring);
  }
  applyMood(k) {
    const m = MOODS[k]; this.mood = m; U.uMood.value.set(m.wet, m.snow, m.dens, m.sun); U.uFog.value.setRGB(...m.fog); U.uHaze.value.setRGB(...m.haze); this.rain.uniforms.uA.value = m.rain; this.snow.pts.visible = m.snow > 0; this.final.uniforms.uDrop.value = Math.min(1, m.rain) * (isTouch ? .6 : 1); this.sound?.weather?.(m);
  }
  // Swap the car on the title screen and in the garage
  showcase(id) { if (this.state === 'play') return; const s = this.spec = Meta.spec(id), p = this.p; p.kind = id; p.color = s.color; this.fleet.make(id); }
  home() { this.mode = { ...this.mode, kind: 'run', day: null }; this.reset(); this.show('title'); UI.home(); }

  car(kind, x, z, h, mode) { return { kind, x, z, y: 0, vy: 0, vx: 0, vz: 0, h, w: 0, mode, color: PAINT.traffic[0], pitch: 0, roll: 0, hp: 1, m: MASS[kind] ?? carById(kind).mass, t: 0, vf: 0, vl: 0, phase: rand() }; }
  reset() {
    this.city.reset(); const daily = this.mode.day, sp = this.spec = daily ? Meta.spec(daily.car, true) : Meta.spec(Meta.d.car); if (daily?.hp) sp.hp *= daily.hp;
    const p = this.p = this.car(sp.id, -3.4, 14, 0, 'player'); p.color = sp.color; p.hp = p.maxHp = sp.hp; p.m = sp.mass; p.vz = 24; this.spikes = []; Meta.swap = null;
    this.cars = [p]; this.cops = 0; this.traffic = 0; this.fx.p.length = 0; [...this.marks, ...this.tails].forEach(t => t.clear());
    Object.assign(this, { cash: 0, shown: 0, mult: 1, combo: 0, comboT: 0, boost: .5, heat: 1, runT: 0, bust: 0, slow: 0, shake: 0, hit: 0, driftT: 0, driftCash: 0, airT: 0, spawnT: 0, blockT: 6, overT: 0, boosting: false, sayT: 0, hintT: 0, beaten: false, cashRow: 0, cashRowT: 0, safe: 0, extra: 0, kick: 0, flat: 0, truckT: 24, jobT: 0, charge: 0, empT: 9, parkT: 0, leap: null, leapCd: 0, hideT: 0, decoy: null, hot: null, rareT: this.runs < 3 ? 8 : 14, sh: null, shT: TUNE.safeFirst, stage: 0, payMul: 1, holding: false, hoppers: [], got: [], radioT: 0 }); this.say?.('');
    this.startKind = sp.id; this.stat = { downs: 0, near: 0, drift: 0, top: 0, truck: 0, jumps: 0, kicks: 0, mult: 1, time: 0, cash: 0, swaps: 0, safe: 0, bombs: 0, kept: 0 }; this.booms = [];
    this.H.a = 0; this.camH = p.h; this.camP = this.camP || new THREE.Vector3(0, 4, 0); this.city.update(0, p.x, p.z, this.time);
  }
  begin(m = { kind: 'run' }) {
    m = { ...m }; if (m.kind === 'daily') { m.day = Meta.today(); m.seed = m.day.seed; m.mood = m.day.mood; } else if (m.kind === 'run') { m.seed = Math.floor(rand(1, 900000)); m.mood = this.runs < 1 ? 'rain' : pick(['rain', 'rain', 'storm', 'dusk', 'dusk', 'snow']); }
    this.mode = m; this.city.reseed(m.seed); this.applyMood(m.mood); UI.open(''); this.reset(); this.show('play'); if (m.day?.heat) this.runT0 = TUNE.heatAt[m.day.heat - 1]; else this.runT0 = 0; this.runs++; store.set('runs', this.runs); this.fade = 1; this.safe = 1.5;
    for (const [x, z] of [[-6, -4], [3, -9]]) { const c = this.car('cop', x, z, 0, 'cop'); c.vz = 26; c.hp = 30; this.cars.push(c); }
    document.activeElement?.blur?.(); this.toast(m.kind === 'daily' ? m.day.name : m.kind === 'dare' ? `Beat ${money(m.target)}` : 'Lose them');
    this.camP.set(this.p.x, 4, this.p.z - 11); this.camLook = null; this.hud(true); this.sound.play('alarm'); this.say(pick(['Alarm at Central Bank. One vehicle leaving at speed.', 'All units, bank robbery in progress. Suspect is driving.', 'Silent alarm downtown. Suspect vehicle heading out now.']));
  }
  show(s) { this.state = s; document.body.classList.remove('title', 'play', 'over'); document.body.classList.add(s); }
  pause(v) { if (v && (this.state !== 'play' || this.holding)) return; this.pausedNow = v; document.body.classList.toggle('paused', v); this.sound.hold(v); if (!v) document.activeElement?.blur?.(); }
  toast(t) { const e = $('toast'); e.textContent = t; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); }
  pop(t, amt, big) {
    const e = document.createElement('div'); e.textContent = t; if (big) e.className = 'big';
    if (amt) { const s = document.createElement('small'); s.textContent = '+' + money(amt); e.append(s); }
    this.popN = ((this.popN || 0) + 1) % 3; e.style.top = this.popN * 44 + 'px'; $('pops').append(e); setTimeout(() => e.remove(), 950);
  }
  // Every trick pays out and pushes the multiplier up
  score(label, base, step = .5, big = false) {
    this.mult = Math.min(10, this.mult + step); this.stat.mult = Math.max(this.stat.mult, Math.floor(this.mult)); this.comboT = TUNE.comboTime; base *= (this.mode.day?.cash || 1) * this.payMul;
    const amt = Math.round(base * Math.floor(this.mult)); this.cash += amt; if (label) this.pop(label, amt, big);
    const s = $('score'); s.animate?.([{ transform: 'scale(1.16)' }, { transform: 'scale(1)' }], 180);
  }
  addBoost(v) { this.boost = Math.min(1, this.boost + v / this.spec.nitro ** .5); }

  // ---- Driving model shared by the player and the police ----
  drive(c, steer, dt, o) {
    const sp = Math.hypot(c.vx, c.vz), air = c.y > c.gy + .15, d = o.drift && sp > 9;
    const want = steer * (d ? TUNE.driftTurn : o.turn) * Math.min(1, sp / 9) * (air ? .25 : 1) * (1 - .22 * clamp((sp - 30) / 30, 0, 1));
    c.w = damp(c.w, want, d ? 7 : 9, dt); c.h += c.w * dt;
    const s = Math.sin(c.h), k = Math.cos(c.h); let vf = c.vx * s + c.vz * k, vl = c.vx * k - c.vz * s;
    if (!air) {
      const before = Math.hypot(vf, vl);
      vl *= Math.exp(-(d ? TUNE.driftGrip : o.grip) * (c === this.p && this.flat > 0 ? .55 : 1) * (1 - .25 * U.uMood.value.y * (c.kind === 'brick' ? .3 : 1)) * dt);
      const after = Math.hypot(vf, vl); vf += Math.sign(vf || 1) * (before - after) * .72;          // sliding keeps most of your speed
      if (o.brake) vf -= (vf > 0 ? 34 : 9) * dt * (vf > -9 ? 1 : 0);
      else vf += (o.max - vf) * (vf > o.max ? .9 : o.accel) * dt * (d ? .75 : 1);
    }
    // Springs: the nose lifts when you pull away and dives when you brake or hit something
    const pull = clamp((vf - (c.vf || 0)) / Math.max(dt, .001), -60, 40); c.sv = (c.sv || 0) + ((-pull * .0016 - (c.squat || 0)) * 170 - (c.sv || 0) * 13) * dt; c.squat = clamp((c.squat || 0) + c.sv * dt, -.07, .07);
    c.bv = (c.bv || 0) + ((.006 * Math.sin((c.x + c.z) * 1.7) * Math.min(1, sp / 20) - (c.bob || 0)) * 220 - (c.bv || 0) * 14) * dt; c.bob = clamp((c.bob || 0) + c.bv * dt, -.11, .10);
    c.vx = vf * s + vl * k; c.vz = vf * k - vl * s; c.vf = vf; c.vl = vl;
    c.steerVis = damp(c.steerVis || 0, d ? -Math.sign(vl) * .5 : steer, 10, dt);
    c.roll = damp(c.roll, air ? c.roll : clamp(-c.w * sp * .0022, -.12, .12), 8, dt);
  }
  fall(c, dt) {                                                        // ramps, jumps and landings
    const g = this.city.height(c.x, c.z), pg = c.gy || 0; c.gy = g;
    if (g < pg - .3 && c.y >= pg - .1) { c.vy = (c.up || 0) * 1.1; c.y += c.vy * dt; }                 // drove off the end of a ramp: take off
    else if (c.y <= g + .02 && c.vy <= 0 || c.y < g) {
      if (g > pg && g - pg < .9) { c.up = clamp((g - pg) / Math.max(dt, .001), 0, 13); c.y = g; c.vy = 0; }
      else { const v = c.vy; c.y = g; c.vy = 0; if (v < -5) { c.bv = v * .35; return -v; } }
    } else { c.vy -= 21 * dt; c.y += c.vy * dt; }
    const f = this.city.height(c.x + Math.sin(c.h) * 1.4, c.z + Math.cos(c.h) * 1.4), b = this.city.height(c.x - Math.sin(c.h) * 1.4, c.z - Math.cos(c.h) * 1.4);
    c.pitch = damp(c.pitch, c.y > g + .15 ? -c.vy * .028 : -Math.atan2(f - b, 2.8), 12, dt);
    return 0;
  }
  // Push a car out of buildings. Returns how hard it hit.
  walls(c, dt) {
    let hard = 0; if (c.y > 3) return 0;
    for (const e of [1.3, -1.3]) {
      const px = c.x + Math.sin(c.h) * e, pz = c.z + Math.cos(c.h) * e, r = .98;
      for (const s of this.city.solids(px, pz, this.box)) {
        const qx = clamp(px, s.x0, s.x1), qz = clamp(pz, s.z0, s.z1); let dx = px - qx, dz = pz - qz, d = Math.hypot(dx, dz);
        if (d >= r) continue;
        if (d < 1e-4) { const a = [px - s.x0, s.x1 - px, pz - s.z0, s.z1 - pz], m = Math.min(...a), i = a.indexOf(m); dx = [-1, 1, 0, 0][i]; dz = [0, 0, -1, 1][i]; d = -m; } else { dx /= d; dz /= d; }
        c.x += dx * (r - d); c.z += dz * (r - d);
        const vn = c.vx * dx + c.vz * dz; if (vn < 0) { hard = Math.max(hard, -vn); c.vx -= dx * vn * 1.22; c.vz -= dz * vn * 1.22; c.vx *= .985; c.vz *= .985; c.cx = qx; c.cz = qz; }
        // Swing the nose along the wall so you are never stuck facing it
        let tx = -dz, tz = dx; const dir = Math.sin(c.h) * tx + Math.cos(c.h) * tz + (c.w || 0) * .3 * (Math.sin(c.h) * dx + Math.cos(c.h) * dz < 0 ? 1 : -1); if (dir < 0) { tx = -tx; tz = -tz; }
        if (e > 0) c.h += clamp(wrapPi(Math.atan2(tx, tz) - c.h), -1, 1) * Math.min(1, 5.5 * dt);
      }
    }
    return hard;
  }

  hurt(v) {
    if (this.safe > 0 || this.state !== 'play') return; v = Math.min(v, 34) * (this.runT < 15 && !this.mode.day?.heat ? .6 : 1 + (this.extra || 0) * .09);   // a little mercy at the start
    if (v < .5) return;
    this.p.hp -= v; this.hit = Math.min(1, this.hit + v / 22); this.shake = Math.min(1.3, this.shake + v / 24);
    if (v > 7) { this.mult = Math.max(1, this.mult - 1); navigator.vibrate?.(40); }
    if (this.p.hp <= 0) this.finish('Wrecked');
  }
  wreck(c, by) {
    if (c.mode === 'wreck') return; const cop = c.mode === 'cop' || c.mode === 'block'; c.mode = 'wreck'; c.t = 0; c.w = rand(-7, 7); c.vy = Math.max(c.vy, rand(4, 7)); c.wr = rand(-5, 5); c.lift = .7; c.y += .7; c.color = c.color.clone().multiplyScalar(.35);
    this.fx.boom(c.x, c.y + .4, c.z); this.booms.push({ x: c.x, z: c.z, t: 0 });
    const d = Math.hypot(c.x - this.p.x, c.z - this.p.z); if (d < 90) { this.sound.play('boom'); this.shake = Math.min(1.3, this.shake + 12 / (d + 10)); }
    if (c.kind === 'truck') return;
    if (cop && this.state === 'play' && d < 75) { this.stat.downs++; this.addBoost(TUNE.boostFromTakedown); this.score(by || 'Cop wrecked', 400, 1, true); if (d < 22) this.slow = .42; }
  }
  finish(why) {
    if (this.state !== 'play') return; const away = why === 'Got away', kept = away ? this.cash : this.cash * TUNE.keepIfCaught, lost = this.cash - kept;
    this.jobCheck(); this.show('over'); this.overT = 0; this.boosting = false; this.holding = false; this.leap = null; this.sound.play(away ? 'best' : 'end');
    if (why === 'Wrecked') { this.fx.boom(this.p.x, 1, this.p.z); this.booms.push({ x: this.p.x, z: this.p.z, t: 0 }); this.sound.play('boom'); this.p.vy = 7; this.p.y += .7; this.p.lift = .7; this.p.wr = 4; this.p.w = 4; this.p.mode = 'wreck'; }
    this.slow = why === 'Gave up' || away ? 0 : .9; const m = this.mode, daily = m.kind === 'daily', D = Meta.d.daily, prev = daily ? (D.day === m.day.day ? D.best : 0) : this.best, rec = kept > prev, gap = prev - kept; this.kept = kept;
    this.stat.kept = away ? kept : 0; for (const j of Meta.checkJobs(this.stat)) this.got.push(`Job done: ${money(j.pay)}`);
    const prize = Meta.endRun(kept, m); if (rec && !daily) { this.best = Math.round(kept); store.set('best', this.best); } Online.submit(kept, m);
    $('why').textContent = why; $('why').classList.toggle('good', away); $('final').textContent = money(kept); $('line').textContent = away ? 'You kept every dollar.' : lost > 1 ? `You dropped ${money(lost)} when they caught you. Reach a safehouse to keep it all.` : 'They got you early.';
    $('record').textContent = m.kind === 'dare' ? (kept > m.target ? `Challenge beaten by ${money(kept - m.target)}. Send one back` : `${money(m.target - kept)} short of the challenge`) : prize ? `Daily done. Bonus ${money(prize)}` : daily && !D.done ? `${money(Math.max(0, m.day.goal - kept))} short of today's goal` : rec ? (prev ? `New best, up ${money(kept - prev)}` : 'First score on the board') : gap < prev * .35 ? `So close. ${money(gap)} short of your best` : `Best run ${money(prev)}`;
    $('got').textContent = this.got.join('. ') + (!away && this.hot && !Meta.d.own[this.hot] ? `${this.got.length ? '. ' : ''}The ${carById(this.hot).name} got away from you` : '');
    const st = [[`${Math.floor(this.runT / 60)}:${String(Math.floor(this.runT % 60)).padStart(2, '0')}`, 'on the run'], [this.stat.swaps, 'cars stolen'], [this.stat.safe, 'safehouses'], [this.stat.downs, 'police wrecked'], [this.stat.near, 'near misses'], [Math.round(this.stat.top * 3.6), 'top km/h']];
    $('stats').innerHTML = st.map(([a, b]) => `<li><b>${a}</b>${b}</li>`).join(''); $('banked').textContent = `${money(Meta.d.bank)} in the bank`; const next = CARS.filter(c => !Meta.d.own[c.id] && c.price).sort((a, b) => a.price - b.price).filter(c => c.price > 15000)[0]; $('nextCarLine').textContent = next ? (Meta.d.bank >= next.price ? `You can afford the ${next.name}` : `${money(next.price - Meta.d.bank)} until the ${next.name}`) : '';
    $('share').textContent = 'Challenge a friend'; $('shareCode').textContent = '';
  }
  jobCheck() { this.stat.time = this.runT; this.stat.cash = this.cash; for (const j of Meta.checkJobs(this.stat)) { this.toast('Job done'); this.pop(j.text, j.pay, true); this.sound.play('kit'); } }

  // ---- One frame ----
  frame(real) {
    this.time += real; const slowOn = this.slow > 0; this.slow -= real; const dt = this.holding ? 0 : real * (slowOn ? .28 : this.leap ? .42 : 1);
    if (this.state === 'over') this.overT += real;
    this.target_ = this.target(); const n = Math.ceil(dt / .0125); for (let i = 0; i < n && !this.holding; i++) this.step(dt / n);
    this.fxFrame(dt, real); this.people(); this.city.update(dt, this.p.x, this.p.z, this.time);
    this.camera(real); this.lights(real); this.fleet.dt = dt; this.fleet.draw(this.cars, this.p.x, this.p.z); this.fx.flush();
    this.hud(); this.render();
  }
  render() {
    this.renderer.info.reset(); this.city.renderReflection(this.renderer, this.scene, this.cam); this.composer.render();
  }

  step(dt) {
    const p = this.p, play = this.state === 'play', C = this.city;
    let c = { steer: 0, drift: false, boost: false, brake: false };
    if (play) { c = this.controls(); this.auto?.(c); this.leapCd -= dt; this.hideT -= dt; for (const h of this.hoppers) h.t += dt; if (this.leap) { c = { steer: 0, drift: false, boost: false, brake: false }; this.leaping(dt); } this.runT += dt; this.safe -= dt; }
    // Player
    if (p.mode === 'player') {
      const sp = Math.hypot(p.vx, p.vz); this.steer = damp(this.steer || 0, c.steer, 13, dt);
      if (this.state === 'title') this.steer = 0;
      const was = this.boosting; this.boosting = c.boost && this.boost > (was ? 0 : .08) && play;
      if (this.boosting) { this.boost = Math.max(0, this.boost - (this.mode.day?.boost ? 0 : TUNE.boostDrain / this.spec.nitro) * dt); if (!was) { this.sound.play('boost'); this.shake = Math.max(this.shake, .3); } }
      const max = this.state === 'title' ? 22 : this.state === 'over' ? 0 : (this.spec.top + (this.boosting ? TUNE.boostExtra : 0) + (this.kick > 0 ? this.kickV : 0)) * (this.flat > 0 ? .72 : 1); this.kick -= dt; this.flat -= dt;
      this.drive(p, this.steer, dt, { drift: c.drift && c.steer !== 0, turn: TUNE.turn * (.86 + this.spec.grip * .021), grip: this.spec.grip, max, accel: this.kick > 0 ? 3.4 : this.boosting ? 2.2 : this.spec.accel, brake: c.brake });
      if (!c.steer && sp > 8) {                                       // gently line up with the street when you let go
        const a = Math.round(p.h / (Math.PI / 2)) * (Math.PI / 2), df = wrapPi(a - p.h); if (Math.abs(df) < .42) p.h += df * Math.min(1, 2.6 * dt);
      }
      const airborne = p.y > (p.gy || 0) + .3; if (airborne) this.airT += dt;
      p.x += p.vx * dt; p.z += p.vz * dt; const land = this.state === 'title' ? (p.y = 0) : this.fall(p, dt);
      if (land) { this.shake = Math.min(1, this.shake + land * .05); this.sound.play('hit', .5); if (this.airT > .45 && play) { this.stat.jumps++; this.score('Air time', 150 * this.airT * 2, 1); } for (let i = 0; i < 10; i++) this.fx.smoke(p.x + rand(-1, 1), .2, p.z + rand(-1, 1), rand(-3, 3), rand(-3, 3), .2); }
      if (p.y <= (p.gy || 0) + .01 && !p.vy) this.airT = 0;
      const h = this.walls(p, dt);
      if (h > 2 && play) { this.fx.sparks(p.cx, .6 + p.y, p.cz, p.vx, p.vz, Math.min(26, 3 + h | 0)); if (h > 6) { this.sound.play('hit', clamp(h / 24, .25, 1)); this.hurt((h - 6) * 1.05); } }
      if (play) this.tricks(dt, c, sp);
    } else this.tumble(p, dt);

    for (const o of [...this.cars]) if (o !== p) {
      o.t += dt;
      if (o.mode === 'cop') this.cop(o, dt);
      else if (o.mode === 'traffic') this.cruise(o, dt);
      else if (o.mode === 'block' || o.mode === 'parked') o.y = 0;
      else if (o.mode === 'truck') this.haul(o, dt);
      else if (o.mode === 'ghost') this.ghost(o, dt);
      else this.tumble(o, dt);
    }
    this.crashes(play);
    if (play) { this.pickups(); this.director(dt); if ((this.jobT -= dt) < 0) { this.jobT = .5; this.jobCheck(); } }
    this.kerbs(dt);
    this.smashProps(play);
    // Forget cars left far behind
    this.cars = this.cars.filter(o => { if (o === p) return true; const d = Math.hypot(o.x - p.x, o.z - p.z); if (o.slot && o.mode === 'parked' && d > 190) { o.slot.made = false; return false; } return !(d > 260 || o.mode === 'wreck' && o.t > 7 && d > 30 || o.mode === 'loose' && d > 130); });
  }

  tumble(o, dt) {
    o.x += o.vx * dt; o.z += o.vz * dt; o.h += (o.w || 0) * dt; o.vy -= 22 * dt; o.y += o.vy * dt; o.roll += (o.wr || 0) * dt; const g = o.lift || 0;
    if (o.y < g) { o.y = g; if (o.vy < -4) { o.vy *= -.32; if (o.mode === 'wreck') this.fx.sparks(o.x, .3, o.z, o.vx, o.vz, 6); } else o.vy = 0; const f = Math.exp(-2.2 * dt); o.vx *= f; o.vz *= f; o.w *= f; o.wr = (o.wr || 0) * Math.exp(-5 * dt); if (Math.abs(o.wr) < .8) o.roll = damp(o.roll, Math.round(o.roll / Math.PI) * Math.PI, 6, dt); }
    o.vf = o.mode === 'loose' ? o.vx * Math.sin(o.h) + o.vz * Math.cos(o.h) : 0; this.walls(o, 0);
  }

  tricks(dt, c, sp) {
    const p = this.p, slip = sp > 11 ? Math.abs(Math.atan2(p.vl, Math.abs(p.vf))) : 0, sliding = slip > .20 && p.y < .3 + p.gy; this.slip = slip; this.stat.top = Math.max(this.stat.top, sp);
    if (sliding) {
      this.driftT += dt; this.driftGap = 0; this.driftCash += dt * sp * 7 * Math.min(1.5, slip * 2); this.addBoost(TUNE.boostFromDrift * this.spec.slide * dt * Math.min(1.6, slip * 2.4)); this.comboT = Math.max(this.comboT, 1.5);
    } else if (this.driftT > 0 && (this.driftGap = (this.driftGap || 0) + dt) > .22) {
      if (this.driftT > .55) { this.stat.drift = Math.max(this.stat.drift, this.driftT); this.score(this.driftT > 2.2 ? 'Huge drift' : 'Drift', this.driftCash, .5, this.driftT > 2.2); this.sound.play('near', this.driftT); }
      const K = this.driftT > TUNE.kickAt[1] ? 1 : this.driftT > TUNE.kickAt[0] ? 0 : -1;
      if (K >= 0) { this.kick = TUNE.kickTime[K] * this.spec.slide; this.kickV = TUNE.kickSpeed[K]; this.stat.kicks++; const kv = this.kickV * .7; p.vx += Math.sin(p.h) * kv; p.vz += Math.cos(p.h) * kv; this.sound.play('boost'); this.shake = Math.min(1, this.shake + .25 + K * .2); }
      this.driftT = this.driftCash = 0;
    }
    if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0) this.mult = 1; }
    this.cash += sp * dt * .4 * Math.floor(this.mult) * this.payMul; if ((this.cashRowT -= dt) < 0) this.cashRow = 0;
    // Near misses: something fast slid past without touching
    for (const o of this.cars) {
      if (o === p || o.mode === 'wreck' || o.mode === 'loose' || o.mode === 'parked' || o.mode === 'ghost' || this.leap) continue;
      const d = Math.hypot(o.x - p.x, o.z - p.z), rel = Math.hypot(o.vx - p.vx, o.vz - p.vz);
      if (d < 3.9 && rel > 13 && p.y < 1.5) { o.near = Math.min(o.near ?? 9, d); }
      else if (o.near && d > 5.5) { if ((o.touch ?? -9) < this.runT - .8) { this.stat.near++; const close = o.near < 2.7; this.addBoost(TUNE.boostFromNear); this.score(close ? 'Inches away' : 'Near miss', (close ? 180 : 100) * (this.mode.day?.near || 1)); this.sound.play('near', close ? 3 : 1); if (close && rel > 40) this.slow = .16; } o.near = 0; }
    }
    // Boxed in
    let around = 0; for (const o of this.cars) if ((o.mode === 'cop' && !(o.emp > 0) || o.mode === 'block') && Math.hypot(o.x - p.x, o.z - p.z) < 8.5) around++;
    this.bust = sp < 7 && around ? this.bust + dt / TUNE.bustTime * (around > 1 ? 1.25 : .8) : Math.max(0, this.bust - dt * 1.4);
    if (this.bust >= 1) this.finish('Busted');
  }

  pickups() {
    const p = this.p, i0 = Math.floor(p.x / PITCH), j0 = Math.floor(p.z / PITCH);
    for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) {
      const b = this.city.block(i, j);
      for (const c of b.cash) if (!c.gone && Math.abs(c[0] - p.x) < 3 && Math.abs(c[1] - p.z) < 3 && Math.abs(c[2] - p.y - .6) < 2.4) {
        c.gone = true; this.cashRow++; this.cashRowT = 1.2; this.sound.play('cash', this.cashRow); this.addBoost(TUNE.boostFromCash); this.score(this.cashRow % 5 === 0 ? 'Clean sweep' : '', this.cashRow % 5 === 0 ? 150 : 50, .1);
        for (let k = 0; k < 7; k++) this.fx.emit(c[0], c[2] + .4, c[1], p.vx * .7 + rand(-4, 4), rand(2, 6), p.vz * .7 + rand(-4, 4), .5, .22, .4, 3, 1, 1, 0, 9);
      }
      for (const c of b.kits) if (!c.gone && Math.hypot(c[0] - p.x, c[1] - p.z) < 3.2) { c.gone = true; const k = c[3]; if (k === 'emp') this.emp(); else if (k === 'nit') { this.boost = 1; this.kick = .8; this.kickV = 14; this.pop('Full boost', 0); this.sound.play('boost'); } else { p.hp = Math.min(p.maxHp, p.hp + p.maxHp * .4); this.flat = 0; this.pop('Repaired', 0); this.sound.play('kit'); } }
    }
  }

  // Knocks out every police car nearby
  emp() {
    const p = this.p; let n = 0; this.ringT = 0; this.ringX = p.x; this.ringZ = p.z; this.sound.play('emp'); this.shake = Math.min(1, this.shake + .5);
    for (const c of this.cars) if (c.mode === 'cop' && Math.hypot(c.x - p.x, c.z - p.z) < 55) { c.emp = 5; c.near = 0; n++; this.fx.sparks(c.x, 1.2, c.z, c.vx, c.vz, 14); } this.score(n ? `${n} knocked out` : 'Pulse', 150 * Math.max(1, n), .5, n > 1);
  }
  // Parked cars appear and disappear with the streets around you
  kerbs(dt) {
    if ((this.parkT -= dt) > 0) return; this.parkT = .3; const p = this.p, i0 = Math.floor(p.x / PITCH), j0 = Math.floor(p.z / PITCH), far = isTouch ? 105 : 160;
    for (let j = j0 - 1; j <= j0 + 2; j++) for (let i = i0 - 1; i <= i0 + 2; i++) for (const q of this.city.block(i, j).parked) { if (q.made || Math.hypot(q.x - p.x, q.z - p.z) > far) continue; q.made = true; const o = this.car(q.k, q.x, q.z, q.h, 'parked'); o.color = PAINT.traffic[Math.floor(q.c * PAINT.traffic.length)]; o.slot = q; this.cars.push(o); }
  }
  // ---- Steal any car, mid-chase ----
  target() {                                                           // the best car to jump into right now
    const p = this.p, s = Math.sin(p.h), k = Math.cos(p.h); let best = null, bs = 1e9; if (this.leap || this.leapCd > 0 || this.state !== 'play' || this.holding) return null;
    for (const o of this.cars) { if (o === p || !(o.mode === 'traffic' || o.mode === 'parked' || o.mode === 'cop' || o.mode === 'loose' && o.t < 3 && !o.lift) || Math.abs(o.y - p.y) > 2.5) continue; const dx = o.x - p.x, dz = o.z - p.z, f = dx * s + dz * k, l = Math.abs(dx * k - dz * s); if (f < -8 || f > TUNE.stealReach || l > 8.5) continue; const q = Math.abs(f - 5) + l * 1.6 - (o.rare ? 40 : 0) + (o.mode === 'cop' ? 5 : 0); if (q < bs) { bs = q; best = o; } }
    return best;
  }
  steal() {
    const o = this.target(); if (!o) return; const p = this.p; this.leap = { t: 0, o, x: p.x, y: p.y + 1.1, z: p.z, h: p.h, vx: p.vx, vz: p.vz }; this.boosting = false; this.driftT = this.driftCash = 0; this.safe = Math.max(this.safe, 1.2); this.sound.play('leap');
  }
  leaping(dt) {
    const L = this.leap, o = L.o, p = this.p; L.t += dt / TUNE.stealTime; if (o.mode === 'wreck' || o.mode === 'gone') { this.leap = null; this.leapCd = .5; return; }
    if (L.t < 1) return; this.leap = null; this.leapCd = Math.min(9, TUNE.stealWait + this.stat.swaps * .7); const sp = Math.hypot(p.vx, p.vz), police = o.kind === 'cop' || o.kind === 'suv', hd = sp > 5 ? Math.atan2(p.vx, p.vz) : p.h;
    const g = { ...p, mode: 'ghost', t: 0 }; this.cars.push(g); this.cars = this.cars.filter(c => c !== o);                                       // the car you left keeps going, and goes off
    const turn = Math.abs(wrapPi(o.h - hd)); p.kind = o.kind; p.x = o.x; p.z = o.z; p.y = o.y; p.gy = o.gy || 0; p.vy = 0; p.h = turn < 1.2 ? o.h : hd; const v = Math.max(27, sp * .95); p.vx = Math.sin(p.h) * v; p.vz = Math.cos(p.h) * v; p.w = 0; p.roll = p.pitch = p.squat = p.bob = 0; p.lift = 0; p.spin = 0;
    this.spec = Meta.spec(o.kind); p.color = o.color; p.maxHp = this.spec.hp; p.hp = p.maxHp * (this.stat.swaps < 3 ? 1 : .7); p.m = this.spec.mass; this.flat = 0; this.kick = .5; this.kickV = 8; this.addBoost(.18); this.safe = 1.5; this.hideT = police ? 7 : Math.max(.8, 3 - this.heat * .4); this.decoy = g; this.shake = .55; this.stat.swaps++; for (const m of this.marks) m.clear();
    this.hoppers.push({ x: o.x, z: o.z, t: 0, s: rand() < .5 ? -1 : 1, h: p.h, c: PAINT.traffic[Math.floor(rand(5))] }); this.sound.play('door'); this.sound.play('near', 3); const c = carById(o.kind), fresh = !Meta.d.own[o.kind] && c.cls !== 'Street';
    if (fresh) { this.hot = o.kind; this.toast(`${c.name} stolen. Get it to a safehouse`); this.runT0 += 9; if (!this.sh) this.shT = clamp(this.shT, 0, 9); } else this.hot = !Meta.d.own[o.kind] ? o.kind : null;
    this.score(police ? 'Stole a police car' : o.rare ? `${c.name} stolen` : 'Car swap', police ? 800 : o.rare ? 700 : 300, 1, police || o.rare); this.say(police ? 'Officer down a vehicle. Suspect is in one of ours. Repeat, one of ours.' : pick([`Suspect has switched vehicles. Now in a ${c.name}.`, 'They just jumped cars. How did they do that?', `Lost visual. Look for a ${c.name}.`]));
  }
  ghost(o, dt) {                                                       // an empty car on its way into somebody
    const dr = Math.exp(-.75 * dt); o.vx *= dr; o.vz *= dr; o.x += o.vx * dt; o.z += o.vz * dt; o.vf = Math.hypot(o.vx, o.vz); this.fall(o, dt); const h = this.walls(o, dt); if (rand() < dt * 40) this.fx.emit(o.x, .8 + o.y, o.z, o.vx * .6, 2, o.vz * .6, .35, .9, 5, 1.6, .3, 1, 1);
    let hit = o.boom || h > 5 || o.t > 2.5; if (!hit && o.t > .35) for (const c of this.cars) if (c.mode === 'cop' && Math.hypot(c.x - o.x, c.z - o.z) < 4.6) hit = true; if (!hit) return;
    this.wreck(o); let n = 0; for (const c of [...this.cars]) { const d = Math.hypot(c.x - o.x, c.z - o.z); if (c === o || c === this.p || d > 16) continue; if (c.mode === 'cop' || c.mode === 'block') { this.wreck(c, 'Left them a present'); n++; } else if (c.mode === 'traffic' || c.mode === 'parked') { c.mode = 'loose'; c.vx += (c.x - o.x) / (d + 1) * 12; c.vz += (c.z - o.z) / (d + 1) * 12; c.vy = 5; c.y += .1; } } this.stat.bombs += n;
  }
  // A car worth keeping, somewhere up ahead
  addRare() {
    const w = { Sport: 5, Rough: 5, Luxury: this.stage ? 5 : .35, Exotic: this.stage * 1.6, Legend: this.stage > 1 ? this.stage * .4 : 0 }   // the best ones only come out if you push on
     , all = CARS.filter(c => w[c.cls] && c.id !== this.p.kind), un = all.filter(c => !Meta.d.own[c.id]), from = un.length && rand() < .85 ? un : all; let t = rand(from.reduce((a, c) => a + w[c.cls], 0)), c = from[0]; for (const q of from) { t -= w[q.cls]; if (t <= 0) { c = q; break; } }
    const p = this.p, z = Math.abs(p.vz) > Math.abs(p.vx), dir = Math.sign(z ? p.vz : p.vx) || 1, st = Math.round((z ? p.x : p.z) / PITCH) * PITCH, lane = st + (z ? -dir : dir) * 3.4, al = (z ? p.z : p.x) + dir * 120, X = z ? lane : al, Z = z ? al : lane; if (Math.hypot(p.vx, p.vz) < 15) return false;
    this.cars = this.cars.filter(o => !(o.mode === 'traffic' && Math.hypot(o.x - X, o.z - Z) < 16)); const o = this.car(c.id, X, Z, z ? (dir > 0 ? 0 : Math.PI) : dir * Math.PI / 2, 'traffic'); Object.assign(o, { dx: z ? 0 : dir, dz: z ? dir : 0, v: 17, rare: c, color: new THREE.Color(c.col) }); this.cars.push(o); this.fleet.make(c.id);
    this.toast(`${c.name} spotted`); this.sound.play('spot'); return true;
  }
  // ---- Safehouses ----
  addSafe() {
    const p = this.p, z = Math.abs(p.vz) > Math.abs(p.vx), dir = Math.sign(z ? p.vz : p.vx) || 1; let st = Math.round((z ? p.x : p.z) / PITCH) + (this.stage && rand() < .5 ? pick([-1, 1]) : 0); if (z && mod(st, RAIL_EVERY) === RAIL_AT) st++;
    const al = (Math.floor((z ? p.z : p.x) / PITCH) + dir * (4 + Math.min(2, this.stage)) + .5) * PITCH; this.sh = { x: z ? st * PITCH : al, z: z ? al : st * PITCH, z0: z, t: 0 }; const b = this.city.block(Math.floor(this.sh.x / PITCH), Math.floor(this.sh.z / PITCH)); void b; this.toast('Safehouse open'); this.say('Crew: Doors are open. Follow the green light.'); this.sound.play('kit');
  }
  arrive() {
    if (this.holding) return;
    const p = this.p; this.holding = true; this.stat.safe++; this.boosting = false; this.sound.play('best'); const kind = p.kind, c = carById(kind); let line = '';
    if (!Meta.d.own[kind]) { Meta.d.own[kind] = { paint: 0 }; Meta.save(); line = `The ${c.name} is yours. ${Object.keys(Meta.d.own).length} of ${CARS.length} cars collected.`; this.got.push(`New car: ${c.name}`); } else if (this.hot === null && kind !== this.startKind && c.price) { const v = Math.round(c.price * .04 / 100) * 100; if (v) { this.cash += v; line = `You already own a ${c.name}, so the crew bought this one for ${money(v)}.`; } }
    this.hot = null; this.jobCheck(); $('sCash').textContent = money(this.cash); $('sCar').textContent = line; $('sRisk').textContent = `Push on and everything pays x${(this.payMul + .5).toFixed(1)}. Get caught and you keep only ${money(this.cash * TUNE.keepIfCaught)}.`; document.body.classList.add('safe'); $('push').blur();
  }
  choose(on) {
    if (!this.holding) return; document.body.classList.remove('safe'); this.holding = false; if (!on) { this.finish('Got away'); return; }
    const p = this.p; this.stage++; this.payMul += .5; this.runT0 += 14; p.hp = p.maxHp; this.flat = 0; this.boost = 1; this.safe = 2.5; this.hideT = 3; this.decoy = { x: p.x, z: p.z }; this.startKind = p.kind; this.sh = null; this.shT = TUNE.safeEvery; this.rareT = 5; this.camH = p.h; const v = this.spec.top; p.vx = Math.sin(p.h) * v; p.vz = Math.cos(p.h) * v;
    this.cars = this.cars.filter(c => c === p || c.mode !== 'cop'); this.toast(`Everything pays x${this.payMul.toFixed(1)}`); this.say('Suspect is back on the street. Everybody out. Everybody.'); document.activeElement?.blur?.();
  }
  say(t) { const e = $('radio'); this.radioT = t ? 4 : 0; e.textContent = t; e.style.opacity = t ? 1 : 0; if (t) this.sound?.play('radio'); }
  // People on the pavements. They always jump clear.
  people() {
    const S = this.folk, B = this.brolly, p = this.p, t = this.time, i0 = Math.floor(p.x / PITCH), j0 = Math.floor(p.z / PITCH), wet = this.mood.rain > 0, fast = this.cars.filter(c => (c === p || c.mode === 'cop' || c.mode === 'ghost') && c.vx * c.vx + c.vz * c.vz > 60); S.begin(); B.begin(); this.rider.begin();
    for (let j = j0 - 1; j <= j0 + 1 + 1; j++) for (let i = i0 - 1; i <= i0 + 2; i++) for (let v = 0; v < 2; v++) for (let q = 0; q < (isTouch ? 3 : 6); q++) {
      const h = Math.abs(Math.sin(i * 12.9 + j * 78.2 + v * 37.7 + q * 9.17) * 43758.5) % 1, g = (h * 37) % 1, k = (h * 91) % 1, side = q % 2 ? 1 : -1, dir = g < .5 ? 1 : -1, al = mod(h * PITCH + dir * t * (1.1 + k * .7), PITCH); let lat = side * (14.6 + k * 1.6), x = v ? i * PITCH + al : i * PITCH + lat, z = v ? j * PITCH + lat : j * PITCH + al, y = 0; if (Math.abs(x - p.x) + Math.abs(z - p.z) > 150) continue;
      for (const c of fast) { const dx = x - c.x - c.vx * .12, dz = z - c.z - c.vz * .12, d = Math.hypot(dx, dz); if (d < 6.5) { const e = (6.5 - d) / 6.5; y = Math.max(y, Math.sin(Math.min(1, e * 1.3) * Math.PI / 2) * 2.3); x += dx / (d + .1) * e * 2; z += dz / (d + .1) * e * 2; } }
      const ry = v ? (dir > 0 ? Math.PI / 2 : -Math.PI / 2) : dir > 0 ? 0 : Math.PI, st = t * 8 + h * 20, sc = .92 + g * .16; S.put(place(x, y + Math.abs(Math.sin(st)) * .05, z, ry, y > .1 ? -.5 : 0, Math.sin(st) * .05, sc), COAT[Math.floor(k * COAT.length)]); if (wet && k > .25) B.put(place(x, y + (y > .1 ? .7 : 0), z, h * 6, 0, .08, sc), COAT[Math.floor(g * COAT.length)]);
    }
    this.hoppers = this.hoppers.filter(o => o.t < 6); for (const o of this.hoppers) { const e = Math.min(1, o.t / .8), k = Math.cos(o.h), s = Math.sin(o.h); S.put(place(o.x + k * o.s * e * 7, Math.sin(e * Math.PI) * 3, o.z - s * o.s * e * 7, o.h, e < 1 ? e * 6.28 : 0, e < 1 ? 0 : Math.sin(t * 14) * .12, 1), o.c); }
    if (this.leap) { const v = this.eye(); this.rider.put(place(v.x, v.y + .2, v.z, v.h, 1.1 + this.leap.t * 6.28, 0, 1.25)); }
    S.end(); B.end(); this.rider.end();
  }
  // What the camera follows: the car, or the driver in mid-air
  eye() { const L = this.leap; if (!L) return this.p; const e = clamp(L.t, 0, 1), o = L.o, p = this.p, x = lerp(p.x, o.x, e), z = lerp(p.z, o.z, e); return { ...p, x, z, y: lerp(p.y + 1.2, o.y + .8, e) + Math.sin(e * Math.PI) * 3.2, h: L.h, w: 0, vx: lerp(p.vx, o.vx, e), vz: lerp(p.vz, o.vz, e) }; }
  radar() {
    const c = $('radar'), W = c.width, x = c.getContext('2d'), p = this.p, R = 150, k = W / 2 / R, s = Math.sin(this.camH), q = Math.cos(this.camH), at = (X, Z) => { const dx = X - p.x, dz = Z - p.z; return [W / 2 - (dx * q - dz * s) * k, W / 2 - (dx * s + dz * q) * k]; };
    x.clearRect(0, 0, W, W); x.save(); x.beginPath(); x.arc(W / 2, W / 2, W / 2 - 2, 0, 7); x.fillStyle = '#060a16cc'; x.fill(); x.clip(); x.strokeStyle = '#6b7690'; x.lineWidth = ROAD * k * .55; const i0 = Math.round(p.x / PITCH), j0 = Math.round(p.z / PITCH);
    x.beginPath(); for (let i = -2; i <= 2; i++) { let a = at((i0 + i) * PITCH, p.z - 260), b = at((i0 + i) * PITCH, p.z + 260); x.moveTo(...a); x.lineTo(...b); a = at(p.x - 260, (j0 + i) * PITCH); b = at(p.x + 260, (j0 + i) * PITCH); x.moveTo(...a); x.lineTo(...b); } x.globalAlpha = .45; x.stroke(); x.globalAlpha = 1; x.restore();
    const dot = (X, Z, r, col, edge) => { let [a, b] = at(X, Z); const d = Math.hypot(a - W / 2, b - W / 2), m = W / 2 - r - 3; if (d > m) { if (!edge) return; a = W / 2 + (a - W / 2) / d * m; b = W / 2 + (b - W / 2) / d * m; } x.fillStyle = col; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); }, u = W / 130, fl = this.time * 4 % 1 < .5;
    for (const o of this.cars) { if (o.mode === 'cop') dot(o.x, o.z, 4 * u, o.emp > 0 ? '#667' : fl ? '#ff3048' : '#3f86ff'); else if (o.mode === 'block') dot(o.x, o.z, 3 * u, '#ff3048'); else if (o.mode === 'truck') dot(o.x, o.z, 6 * u, '#ffd166', 1); else if (o.rare) dot(o.x, o.z, 6 * u, CLASS[o.rare.cls], 1); }
    if (this.sh) dot(this.sh.x, this.sh.z, 7 * u, '#3dff9a', 1); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(W / 2, W / 2 - 8 * u); x.lineTo(W / 2 + 5.5 * u, W / 2 + 6 * u); x.lineTo(W / 2 - 5.5 * u, W / 2 + 6 * u); x.fill();
  }
  // Floating pointer for something in the world, pinned to the screen edge when it is out of view
  mark(id, o, y, text, col) {
    const e = $(id); if (!o || this.state !== 'play' || this.holding) { e.style.opacity = 0; return; } const v = _p.set(o.x, y, o.z).project(this.cam), back = v.z > 1, x = clamp((back ? -v.x : v.x) * .5 + .5, .07, .93), Y = clamp(back ? .78 : -v.y * .5 + .5, .2, .76);
    e.style.transform = `translate(${x * innerWidth}px,${Y * innerHeight}px)`; e.style.color = col; e.lastElementChild.textContent = text; e.style.opacity = 1;
  }

  // The cash truck: fast, heavy, and full of money
  haul(o, dt) {
    const v = o.scared ? 33 : 23; o.cv = damp(o.cv ?? 20, v, 1, dt); o.vx = damp(o.vx, o.dx * o.cv, 3, dt); o.vz = damp(o.vz, o.dz * o.cv, 3, dt); const off = o.dz ? o.lane - o.x : o.lane - o.z; if (o.dz) o.vx += off * 4 * dt; else o.vz += off * 4 * dt;
    o.x += o.vx * dt; o.z += o.vz * dt; o.vf = o.cv; o.w = damp(o.w, 0, 6, dt); o.h += o.w * dt; o.h += wrapPi(Math.atan2(o.dx, o.dz) - o.h) * Math.min(1, 4 * dt); this.walls(o, 0);
  }
  addTruck() {
    const p = this.p, z = Math.abs(p.vz) > Math.abs(p.vx), dir = Math.sign(z ? p.vz : p.vx) || 1, st = Math.round((z ? p.x : p.z) / PITCH) * PITCH, lane = st + (z ? -dir : dir) * 3.6, al = (z ? p.z : p.x) + dir * 95;
    const o = this.car('truck', z ? lane : al, z ? al : lane, z ? (dir > 0 ? 0 : Math.PI) : dir * Math.PI / 2, 'truck'); Object.assign(o, { dx: z ? 0 : dir, dz: z ? dir : 0, lane, hits: TUNE.truckHits, color: new THREE.Color('#ffffff'), cv: 20 }); o.vx = o.dx * 20; o.vz = o.dz * 20; this.cars.push(o); this.toast('Cash truck ahead. Ram it'); this.say('Armoured transport, be advised, suspect is right behind you.');
  }
  hitTruck(o, hard) {
    if (hard < 3.5 || this.runT - (o.last ?? -9) < .45) return; o.last = this.runT; o.scared = true; o.hits -= this.boosting ? 2 : 1; this.sound.play('cash', 8); this.shake = Math.min(1, this.shake + .3);
    for (let k = 0; k < 40; k++) this.fx.emit(o.x - o.dx * 2.6, 1.8, o.z - o.dz * 2.6, o.vx * .5 + rand(-7, 7), rand(3, 10), o.vz * .5 + rand(-7, 7), rand(.6, 1.3), .26, .4, 3, 1, 1, 0, 9);
    if (o.hits > 0) this.score('Cash truck hit', 500, .5, true);
    else { this.stat.truck++; this.wreck(o); this.score('Truck cracked', TUNE.truckPay, 1, true); this.slow = .6; this.addBoost(.5); const b = this.city.block(Math.floor(o.x / PITCH), Math.floor(o.z / PITCH)); for (let k = 0; k < 10; k++) { const a = o.dx ? 0 : 1, l = 6 + k * 3.4, w = (k % 3 - 1) * 2.4; b.cash.push([o.x + (a ? w : o.dx * l), o.z + (a ? o.dz * l : w), .8]); } }
  }

  smashProps(play) {
    for (const c of this.cars) {
      if (c.mode === 'block' || c.mode === 'traffic' || c.mode === 'parked' || c.mode === 'truck' || c.y > 2) continue; const sp = Math.hypot(c.vx, c.vz); if (sp < 4) continue;
      const i0 = Math.floor(c.x / PITCH), j0 = Math.floor(c.z / PITCH), me = c === this.p;
      for (let j = j0; j <= j0 + 1; j++) for (let i = i0; i <= i0 + 1; i++) for (const q of this.city.block(i, j).props) {
        if (q.gone) continue; const dx = q[1] - c.x, dz = q[2] - c.z; if (dx * dx + dz * dz > 12) continue;
        const f = dx * Math.sin(c.h) + dz * Math.cos(c.h), l = dx * Math.cos(c.h) - dz * Math.sin(c.h), r = q[0] === 'stall' ? 1.1 : .35;
        if (Math.abs(f) < 2.3 + r && Math.abs(l) < .95 + r) {
          this.city.smash(q, c.vx, c.vz); const heavy = q[0] === 'lamp' || q[0] === 'tree' || q[0] === 'signal'; if (heavy) { c.vx *= .93; c.vz *= .93; this.fx.sparks(q[1], 1, q[2], c.vx, c.vz, 12); }
          if (me && play) { this.sound.play('smash'); this.shake = Math.min(1, this.shake + (heavy ? .3 : .12)); this.addBoost(TUNE.boostFromSmash); this.score('', 25, .1); }
        }
      }
    }
  }

  // Cars hitting cars: each one is two circles, front and back
  crashes(play) {
    const A = this.cars, p = this.p;
    for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) {
      const a = A[i], b = A[j]; if (Math.abs(a.x - b.x) > 6 || Math.abs(a.z - b.z) > 6 || Math.abs(a.y - b.y) > 1.3) continue;
      const still = m => m === 'traffic' || m === 'parked' || m === 'block'; if (still(a.mode) && still(b.mode) || this.state === 'title' || (a.mode === 'truck' || b.mode === 'truck') && a !== p && b !== p && still(a.mode) + still(b.mode) > 0 && a.mode !== 'parked' && b.mode !== 'parked' && a.mode !== 'traffic' && b.mode !== 'traffic') continue;
      if ((a.mode === 'ghost' || b.mode === 'ghost') && (a === p || b === p)) continue;
      let best = 0, bx, bz, ea, eb;
      for (const e of [1.15, -1.15]) for (const g of [1.15, -1.15]) {
        const dx = b.x + Math.sin(b.h) * g - a.x - Math.sin(a.h) * e, dz = b.z + Math.cos(b.h) * g - a.z - Math.cos(a.h) * e, d = Math.hypot(dx, dz) || .01, o = 2.12 - d;
        if (o > best) { best = o; bx = dx / d; bz = dz / d; ea = e; eb = g; }
      }
      if (!best) continue;
      if (a.mode === 'ghost' || b.mode === 'ghost') { const g = a.mode === 'ghost' ? a : b; if (g.t > .2) g.boom = true; continue; }
      const me = a === p || b === p, o = a === p ? b : a, ram = me && this.boosting, ma = a.m * (a === p && ram ? 5 : 1), mb = b.m * (b === p && ram ? 5 : 1), t = ma + mb;
      a.x -= bx * best * mb / t; a.z -= bz * best * mb / t; b.x += bx * best * ma / t; b.z += bz * best * ma / t;
      const vn = (b.vx - a.vx) * bx + (b.vz - a.vz) * bz; if (me) o.touch = this.runT; if (vn >= 0) continue;
      const J = -vn * 1.32 / (1 / ma + 1 / mb), hard = -vn;
      a.vx -= bx * J / ma; a.vz -= bz * J / ma; b.vx += bx * J / mb; b.vz += bz * J / mb;
      const tw = (c, e, s) => { c.w += (e * (Math.sin(c.h) * bz - Math.cos(c.h) * bx)) * -s * hard * .045 / c.m; }; tw(a, ea, 1); tw(b, eb, -1);
      for (const c of [a, b]) if (c.mode === 'traffic' || c.mode === 'parked' || c.mode === 'block' && hard > 5) { c.wasBlock = c.mode === 'block'; if (hard > 3) c.mode = 'loose'; }
      const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
      if (hard > 4) { this.fx.sparks(x, .7 + a.y, z, (a.vx + b.vx) / 2, (a.vz + b.vz) / 2, Math.min(24, hard | 0)); const d = Math.hypot(x - p.x, z - p.z); if (d < 50) this.sound.play('hit', clamp(hard / 22, .15, 1) * (1 - d / 60)); }
      if (me && play) {
        const police = o.mode === 'cop' || o.wasBlock;
        if (o.mode === 'truck') { this.hitTruck(o, hard); this.hurt((hard - 9) * .5); continue; }
        if (ram && hard > 5) {
          this.shake = Math.min(1.3, this.shake + .5); o.vy = rand(5, 9); o.y += .1;
          if (police) this.wreck(o, 'Takedown'); else if (o.mode === 'loose' && !o.paid) { o.paid = 1; o.wr = rand(-6, 6); o.lift = .7; o.y += .7; this.score('Smashed through', 120); }
        } else { this.hurt((hard - 5) * (police ? .85 : .95)); if (o.mode === 'cop') { o.hp -= hard * .9; if (o.hp <= 0) this.wreck(o); } }
      } else if (hard > 9) for (const c of [a, b]) if (c.mode === 'cop') { c.hp -= hard; if (c.hp <= 0) this.wreck(c); }
    }
  }

  // ---- Police ----
  cop(c, dt) {
    const hid = this.hideT > 0 && this.decoy, p = hid ? { ...this.p, x: this.decoy.x, z: this.decoy.z, vx: 0, vz: 0 } : this.p, dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), H = ROAD / 2 + 2; let tx, tz;   // after a swap they chase the empty car
    if (this.state !== 'play') { this.drive(c, 0, dt, { turn: 2, grip: 6, max: d < 14 ? 0 : 12, accel: 2 }); c.x += c.vx * dt; c.z += c.vz * dt; this.walls(c, dt); return; }
    const kx = Math.round(c.x / PITCH) * PITCH, kz = Math.round(c.z / PITCH) * PITCH;
    const same = Math.abs(c.x - kx) < H && Math.abs(p.x - kx) < H || Math.abs(c.z - kz) < H && Math.abs(p.z - kz) < H;
    if (same || d < 26) { const lead = clamp(d / 45, 0, .9); tx = p.x + p.vx * lead; tz = p.z + p.vz * lead; if (!c.side) c.side = rand(-3.2, 3.2); if (d > 14) { tx += Math.cos(p.h) * c.side; tz -= Math.sin(p.h) * c.side; } c.goal = null; }
    else {                                                             // drive the grid towards the player, corner by corner
      const px = p.x + p.vx, pz = p.z + p.vz;
      if (!c.goal || Math.hypot(c.goal[0] - c.x, c.goal[1] - c.z) < 12) {
        const i = Math.round(c.x / PITCH), j = Math.round(c.z / PITCH), on = Math.hypot(i * PITCH - c.x, j * PITCH - c.z) < 14; let best = 1e9;
        for (const [a, b] of on ? [[1, 0], [-1, 0], [0, 1], [0, -1]] : [[0, 0]]) { const X = (i + a) * PITCH, Z = (j + b) * PITCH, q = Math.abs(X - px) + Math.abs(Z - pz) - (a * Math.sin(c.h) + b * Math.cos(c.h)) * 18; if (q < best) { best = q; c.goal = [X, Z]; } }
      }
      [tx, tz] = c.goal;
    }
    // Each car plays a part: chase from behind, come alongside and spin you, or cut across in front
    if (d < 30 && !(c.emp > 0)) {
      const fx = Math.sin(p.h), fz = Math.cos(p.h), sd = c.side >= 0 ? 1 : -1, along = (c.x - p.x) * fx + (c.z - p.z) * fz;
      if (c.role === 'flank') { const shove = along > -2.2 && along < 2.6; tx = p.x + fx * (shove ? 5 : 3) + fz * sd * (shove ? 0 : 3.6); tz = p.z + fz * (shove ? 5 : 3) - fx * sd * (shove ? 0 : 3.6); }
      if (c.role === 'cut' && along > -4) { tx = p.x + fx * 11 + p.vx * .25; tz = p.z + fz * 11 + p.vz * .25; }
    }
    // Steer round railway pillars
    let a = wrapPi(Math.atan2(tx - c.x, tz - c.z) - c.h);
    const fx = c.x + Math.sin(c.h) * 13, fz = c.z + Math.cos(c.h) * 13; for (const s of this.city.solids(fx, fz, this.box)) if (s.pillar && Math.abs(fx - (s.x0 + .8)) < 2.4) a += fx > s.x0 + .8 ? .5 : -.5;
    const L = this.heat - 1; let max = (TUNE.copSpeed[L] + (this.extra || 0) * .7 + (this.spec.top - 40) * .8) * (c.kind === 'suv' ? .97 : 1); const psp = Math.hypot(p.vx, p.vz);
    max = d > 70 ? max * 1.38 : d > 32 ? max * 1.14 : d < 11 ? Math.min(max, psp + 5 + L) : max; if (Math.abs(a) > .7) max *= .55; if (psp < 8 && d < 16) max = 15; if (hid) max = Math.min(max, d < 12 ? 16 : 40);
    if ((c.emp -= dt) > 0) { max = 0; a = Math.sin(c.phase * 40) * .4; if (rand() < dt * 9) this.fx.sparks(c.x, 1.1, c.z, 0, 0, 3); }
    this.drive(c, clamp(a * 2.6, -1, 1), dt, { turn: 2.15, grip: 5.5, max, accel: 1.5, drift: Math.abs(a) > .8 });
    c.x += c.vx * dt; c.z += c.vz * dt; this.fall(c, dt); const h = this.walls(c, dt);
    if (h > 15) { c.hp -= h * .8; this.fx.sparks(c.cx, .7, c.cz, c.vx, c.vz, 10); if (c.hp <= 0) this.wreck(c); }
    c.stuck = Math.abs(c.vf) < 2.5 && d > 14 ? (c.stuck || 0) + dt : 0; if (c.stuck > 1.6) { c.h += Math.PI * .6; c.stuck = 0; c.goal = null; }
    if (Math.hypot(this.p.x - c.x, this.p.z - c.z) > 185) c.mode = 'gone', c.x += 9999;
  }

  // ---- Everyday traffic ----
  cruise(o, dt) {
    let v = o.v; if (o.rare && this.state === 'play') { const f = (o.x - this.p.x) * o.dx + (o.z - this.p.z) * o.dz; if (f > 0 && f < 75) v = TUNE.rareSpeed[o.rare.cls]; } for (const q of this.cars) { if (q === o || Math.abs(q.x - o.x) + Math.abs(q.z - o.z) > 16) continue; const f = (q.x - o.x) * o.dx + (q.z - o.z) * o.dz, l = Math.abs((q.x - o.x) * o.dz - (q.z - o.z) * o.dx); if (f > 0 && f < 13 && l < 1.8 && q !== this.p) v = 0; }
    o.cv = damp(o.cv ?? o.v, v, 2, dt); o.vx = o.dx * o.cv; o.vz = o.dz * o.cv; o.vf = o.cv; o.x += o.vx * dt; o.z += o.vz * dt;
  }
  addTraffic() {
    const p = this.p, ahead = rand() < .72, sp = Math.hypot(p.vx, p.vz) || 1, vx = p.vx / sp, vz = p.vz / sp, alongZ = rand() < (Math.abs(vz) > .7 ? .72 : .28);
    const i = Math.round(p.x / PITCH) + (alongZ && rand() < .6 ? 0 : Math.round(rand(-2, 2))), j = Math.round(p.z / PITCH) + (!alongZ && rand() < .6 ? 0 : Math.round(rand(-2, 2)));
    const dir = rand() < .5 ? 1 : -1, lane = pick([3.4, 9]), off = rand(110, 215) * (ahead ? 1 : -1);
    let x, z, dx = 0, dz = 0; if (alongZ) { dz = dir; x = i * PITCH - dir * lane; z = p.z + off * Math.sign(vz || 1); } else { dx = dir; z = j * PITCH + dir * lane; x = p.x + off * Math.sign(vx || 1); }
    for (const c of this.cars) if (Math.hypot(c.x - x, c.z - z) < 14) return;
    const kind = pick(['sedan', 'hatch', 'taxi', 'van', 'taxi', 'sedan', 'hatch']), o = this.car(kind, x, z, Math.atan2(dx, dz), 'traffic');
    Object.assign(o, { dx, dz, v: rand(10, 16), color: kind === 'taxi' ? PAINT.taxi : pick(PAINT.traffic) }); this.cars.push(o);
  }

  // Decides what to throw at the player next
  director(dt) {
    const p = this.p; let lvl = 1; TUNE.heatAt.forEach((t, i) => { if (this.runT + this.runT0 >= t) lvl = i + 1; });
    if (lvl > this.heat) { this.heat = lvl; this.sound.play('heat'); this.toast([, , 'More units on you', 'Roadblocks ahead', 'Helicopter inbound', 'Everyone wants you'][lvl]); this.say([, , 'Requesting backup. This one can drive.', 'Set up roadblocks. Box them in.', 'Air support is up. We have eyes on the suspect.', 'All units. I do not care what it costs.'][lvl]); this.flashNow = 1; }
    let cops = 0, suv = 0, tr = 0; for (const c of this.cars) { if (c.mode === 'cop') { cops++; if (c.kind === 'suv') suv++; } if (c.mode === 'traffic') tr++; }
    this.spawnT -= dt; const L = this.heat - 1;
    this.extra = clamp((this.runT + this.runT0 - TUNE.heatAt[4]) / 13, 0, 11);       // it never stops getting harder
    if (cops < TUNE.cops[L] + Math.floor(this.extra) && this.spawnT < 0 && this.runT > 4) { this.spawnT = [3, 2.4, 2, 1.6, 1.2][L]; this.addCop(suv < TUNE.suvs[L] ? 'suv' : 'cop'); }
    if (tr < (isTouch ? 13 : 17) && rand() < dt * 9) this.addTraffic();
    if (!this.cars.some(c => c.mode === 'truck') && (this.truckT -= dt) < 0) { this.truckT = this.mode.day?.truck || TUNE.truckEvery; this.addTruck(); }
    this.radioT -= dt; if (this.radioT < 0 && this.radioT > -1) { $('radio').style.opacity = 0; this.radioT = -2; }
    if (!this.cars.some(c => c.rare && c.mode === 'traffic') && (this.rareT -= dt) < 0) this.rareT = this.addRare() ? rand(...TUNE.rareEvery) : 1;
    if (!this.sh) { if ((this.shT -= dt) < 0) this.addSafe(); } else { const q = this.sh; q.t += dt; const al = Math.abs(q.z0 ? p.z - q.z : p.x - q.x), la = Math.abs(q.z0 ? p.x - q.x : p.z - q.z); if (al < 3 && la < 12.8 && p.y < 5 && !this.leap) { this.arrive(); return; } if (Math.hypot(p.x - q.x, p.z - q.z) > 850) { this.sh = null; this.shT = 2; } }
    for (const k of this.spikes) if (!k.hit && p.y < .4 && Math.abs(k.z ? p.z - k.pz : p.x - k.px) < 1.6 && Math.abs(k.z ? p.x - k.px : p.z - k.pz) < 3.1) { k.hit = true; this.flat = 6; this.toast('Tyres shredded'); this.sound.play('smash'); this.sound.play('hit', .6); this.hurt(8); }
    this.spikes = this.spikes.filter(k => Math.hypot(k.px - p.x, k.pz - p.z) < 240);
    if (this.heat >= 3 && (this.blockT -= dt) < 0) this.blockT = this.roadblock() ? [0, 0, 15, 12, 9][L] : .5;
  }
  addCop(kind) {
    const p = this.p, s = Math.hypot(p.vx, p.vz) || 1, fx = p.vx / s, fz = p.vz / s, z = Math.abs(fz) > Math.abs(fx); let x0, z0;
    if (rand() < .5) { x0 = z ? Math.round(p.x / PITCH) * PITCH + rand(-6, 6) : p.x - Math.sign(fx) * 85; z0 = z ? p.z - Math.sign(fz) * 85 : Math.round(p.z / PITCH) * PITCH + rand(-6, 6); }      // from behind
    else { const side = rand() < .5 ? 1 : -1, n = z ? (Math.floor(p.z / PITCH) + (fz > 0 ? 2 : -1)) : (Math.floor(p.x / PITCH) + (fx > 0 ? 2 : -1)); if (z) { z0 = n * PITCH + rand(-5, 5); x0 = Math.round(p.x / PITCH) * PITCH + side * 62; } else { x0 = n * PITCH + rand(-5, 5); z0 = Math.round(p.z / PITCH) * PITCH + side * 62; } } // out of a side street
    if (this.city.inside(x0, z0, 2)) return; const c = this.car(kind, x0, z0, Math.atan2(p.x - x0, p.z - z0), 'cop'); c.role = kind === 'suv' ? 'cut' : this.heat < 2 ? 'chase' : pick(['chase', 'flank', 'flank', 'cut']); c.side = rand(-3.2, 3.2) || 1; c.h = Math.round(c.h / (Math.PI / 2)) * Math.PI / 2; c.hp = kind === 'suv' ? 75 : 30; const v = 30; c.vx = Math.sin(c.h) * v; c.vz = Math.cos(c.h) * v; this.cars.push(c);
  }
  roadblock() {
    const p = this.p, sp = Math.hypot(p.vx, p.vz); if (sp < 20) return false; const z = Math.abs(p.vz) > Math.abs(p.vx) * 3, x = Math.abs(p.vx) > Math.abs(p.vz) * 3; if (!z && !x) return false;
    const dir = Math.sign(z ? p.vz : p.vx), street = Math.round((z ? p.x : p.z) / PITCH) * PITCH; if (Math.abs((z ? p.x : p.z) - street) > ROAD / 2) return false;
    const al = (z ? p.z : p.x) + dir * 165, gap = Math.floor(rand(5)); if (Math.abs(al - Math.round(al / PITCH) * PITCH) < 20) return false;
    for (let k = 0; k < 5; k++) {
      const o = -10.4 + k * 5.2; const X = z ? street + o : al, Z = z ? al : street + o; if (k === gap) { if (this.heat >= 4 && rand() < .6) this.spikes.push({ px: z ? X : X - dir * 7, pz: z ? Z - dir * 7 : Z, z }); continue; }
      if (z && mod(Math.round(street / PITCH), RAIL_EVERY) === RAIL_AT && k === 2) continue;
      const c = this.car('cop', X, Z, z ? Math.PI / 2 : 0, 'block'); c.h += rand(-.12, .12); c.hp = 8; this.cars.push(c);
      const b = this.city.block(Math.floor(X / PITCH), Math.floor(Z / PITCH)); b.props.push(['cone', X - (z ? rand(-2, 2) : dir * 4), Z - (z ? dir * 4 : rand(-2, 2)), 0]); this.city.dirty = true;
    }
    this.toast('Roadblock'); return true;
  }

  // ---- Looks ----
  fxFrame(dt, real) {
    const p = this.p, s = Math.sin(p.h), k = Math.cos(p.h), sp = Math.hypot(p.vx, p.vz), F = this.fx; F.update(dt);
    const at = (f, l) => [p.x + s * f + k * l, p.z + k * f - s * l], ground = p.y < (p.gy || 0) + .2 && p.mode === 'player';
    const slide = ground && (this.slip > .18) && this.state === 'play';
    [-.84, .84].forEach((l, i) => {
      const [x, z] = at(-1.38, l); this.marks[i].push(x, .025 + (p.gy || 0), z, slide ? .75 : 0);
      if (slide && rand() < dt * 55) F.smoke(x, .25 + p.y, z, p.vx * .25, p.vz * .25, .30, 1.0);
      if (ground && sp > 14 && rand() < dt * sp * .7) F.emit(x, .15 + p.y, z, p.vx * .35 + rand(-2, 2), rand(1, 3.4), p.vz * .35 + rand(-2, 2), rand(.25, .5), rand(.25, .55), .26, .28, .34, 0, 2.2, 7, .8);
      const [tx, tz] = at(-2.2, l * .75); this.tails[i].push(tx, p.y + .78, tz, this.boosting ? .8 : sp > 30 ? .16 : 0);
      if (this.boosting) { const [ex, ez] = at(-2.35, l * .5); F.glow(ex, p.y + .36, ez, rand(.9, 1.5), 1.2, 3.2, 7); F.emit(ex, p.y + .36, ez, p.vx * .72, rand(-.5, .5), p.vz * .72, .16, .5, .7, 2, 6, 1, -1); }
    });
    [...this.marks, ...this.tails].forEach(t => t.update(dt));
    if (slide && this.driftT > TUNE.kickAt[0]) { const hot = this.driftT > TUNE.kickAt[1]; for (const l of [-.84, .84]) { const [x, z] = at(-1.5, l); for (let q = 0; q < 2; q++) if (rand() < dt * 60) F.emit(x, .12 + p.y, z, p.vx * .5 + rand(-4, 4), rand(1.5, 5), p.vz * .5 + rand(-4, 4), rand(.15, .4), rand(.12, .24), hot ? 6 : 1, hot ? 2 : 3, hot ? .4 : 7, 1, 0, 14, .5); F.glow(x, .2 + p.y, z, 1.4, hot ? 2.4 : .3, hot ? .8 : 1.1, hot ? .1 : 2.6); } }
    if (this.kick > 0 && p.mode === 'player') for (const l of [-.4, .4]) { const [x, z] = at(-2.3, l); F.emit(x, .36 + p.y, z, p.vx * .7, 0, p.vz * .7, .14, .6, 5, 2, .4, 1, -1); }
    if (this.flat > 0 && ground && sp > 6) { const [x, z] = at(1.4, .8); F.sparks(x, .08, z, p.vx, p.vz, rand() < dt * 40 ? 3 : 0); }
    this.spikeS.begin(); for (const q of this.spikes) this.spikeS.put(place(q.px, 0, q.pz, q.z ? 0 : Math.PI / 2)); this.spikeS.end();
    this.ringT = (this.ringT ?? 9) + dt; this.ring.visible = this.ringT < .7; if (this.ring.visible) { const q = this.ringT / .7; this.ring.position.set(this.ringX, .5, this.ringZ); this.ring.scale.setScalar(3 + q * 55); this.ring.material.color.setRGB(.2 * (1 - q), 1.0 * (1 - q), 1.7 * (1 - q)); }
    this.gateS.begin(); this.pillar.visible = !!this.sh && this.state === 'play'; if (this.sh) { const q = this.sh; this.gateS.put(place(q.x, 0, q.z, q.z0 ? 0 : Math.PI / 2)); this.pillar.position.set(q.x, 0, q.z); const far = clamp(Math.hypot(q.x - p.x, q.z - p.z) / 60, .0, 1); this.pillar.scale.set(5, 260, 5); this.pillar.visible = this.pillar.visible && far > .35; } this.gateS.end();
    // Steam from the drains
    const sx = Math.floor((p.x - 1.9) / 37), sz = Math.floor(p.z / 37); if (rand() < dt * 14) { const a = sx + Math.floor(rand(-1, 3)), b = sz + Math.floor(rand(-2, 4)), X = (a + .5) * 37 + 1.9, Z = (b + .5) * 37; if (seeded(a, b, 77)() < .5 && !this.city.inside(X, Z, .5)) F.emit(X + rand(-.2, .2), .1, Z + rand(-.2, .2), rand(-.3, .3), rand(1.2, 2.2), rand(-.3, .3), rand(1.6, 2.8), .5, .20, .19, .22, 0, 1.5, 0, .2); }
    if (p.hp < p.maxHp * .4 && p.mode === 'player' && rand() < dt * 22) { const [x, z] = at(1.6, 0); F.smoke(x, .9 + p.y, z, p.vx * .6, p.vz * .6, p.hp < p.maxHp * .2 ? .06 : .2, .8); if (p.hp < p.maxHp * .2) F.emit(x, .9, z, p.vx * .85, 2, p.vz * .85, .3, .7, 5, 1.6, .3, 1, 1); }
    for (const c of this.cars) {
      const fl = (this.time * 2.6 + c.phase) % 1 < .5, sn = Math.sin(c.h), cs = Math.cos(c.h);
      if (c.mode === 'cop' && !(c.emp > 0) || c.mode === 'block' || c === p && (p.kind === 'cop' || p.kind === 'suv')) { const y = c.kind === 'suv' ? 1.95 : 1.52, o = c.kind === 'suv' ? .3 : -.2, l = fl ? -.32 : .32; F.glow(c.x + sn * o + cs * l, c.y + y, c.z + cs * o - sn * l, 2, fl ? 1.1 : .06, .04, fl ? .06 : 1.3); }
      if (c.mode !== 'wreck' && c !== p && c.mode !== 'block' && c.mode !== 'parked' && c.mode !== 'loose' && !(c.emp > 0)) for (const l of [-.62, .62]) { F.glow(c.x + sn * 2.4 + cs * l, c.y + .72, c.z + cs * 2.4 - sn * l, .8, .26, .29, .32); }
      if (c.mode === 'wreck' && c.t < 6) { if (rand() < dt * 26) F.emit(c.x + rand(-.8, .8), .8, c.z + rand(-.8, .8), 0, rand(1.5, 3.5), 0, .55, rand(.9, 1.7), 4.5, 1.4, .2, 1, .6, -1); if (rand() < dt * 12) F.smoke(c.x, 1.4, c.z, 0, 0, .05, 1.6); }
      if (c.mode === 'cop' && Math.abs(c.vl) > 7 && rand() < dt * 20) F.smoke(c.x - sn * 1.4, .25, c.z - cs * 1.4, c.vx * .3, c.vz * .3, .24, 1);
    }
    // Helicopter
    const H = this.H, on = this.heat >= 4 && this.state !== 'title'; H.a = damp(H.a, on ? 1 : 0, .8, real);
    H.sx = damp(H.sx, p.x + p.vx * .35 + Math.sin(this.time * .9) * 4, 2.6, dt); H.sz = damp(H.sz, p.z + p.vz * .35 + Math.cos(this.time * .7) * 4, 2.6, dt);
    const hx = p.x + p.vx * .5 + Math.sin(this.time * .23) * 22, hz = p.z + p.vz * .5 + Math.cos(this.time * .23) * 22; const ox = H.x; H.x = damp(H.x, hx, 1.6, dt); H.z = damp(H.z, hz, 1.6, dt); if (Math.hypot(H.x - p.x, H.z - p.z) > 200) { H.x = hx; H.z = hz; H.sx = p.x; H.sz = p.z; }
    this.heli.begin(); this.rotor.begin(); const vis = H.a > .02, y = 34 + (1 - H.a) * 60;
    if (vis) { const a = Math.atan2(p.x + p.vx - H.x, p.z + p.vz - H.z); this.heli.put(place(H.x, y, H.z, a, .18, clamp((ox - H.x) * .2, -.3, .3))); this.rotor.put(place(H.x, y, H.z, this.time * 31, 0, 0)); F.glow(H.x, y - 1, H.z, 5, 1.6, 2, 2.6); }
    this.heli.end(); this.rotor.end(); this.beam.visible = vis;
    if (vis) { const v = new THREE.Vector3(H.x - H.sx, y - 1, H.z - H.sz), l = v.length(); this.beam.position.set(H.sx, 0, H.sz); this.beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()); this.beam.scale.set(7, l, 7); this.beam.material.uniforms.a.value = H.a; }
    U.uSpot.value.set(H.sx, H.sz, 7.5, H.a * 1.15);
    // Lightning now and then
    this.boltT = (this.boltT ?? 9) - real; if (this.mood.bolt && (this.boltT < 0 || this.flashNow)) { this.flashNow = 0; this.boltT = this.mood.bolt > 1 ? rand(3, 8) : rand(12, 26); this.bolt = .55; this.sound.play('thunder'); } this.bolt = Math.max(0, (this.bolt || 0) - real); U.uFlash.value = this.bolt > 0 ? this.bolt * (.5 + .5 * Math.sin(this.time * 70)) * .45 : 0;
    // Sound follows the scene
    let near = 1e9, nc; for (const c of this.cars) if (c.mode === 'cop') { const d = Math.hypot(c.x - p.x, c.z - p.z); if (d < near) near = d, nc = c; }
    this.sound.frame({ speed: clamp(sp / 60, 0, 1), slip: slide ? clamp(this.slip * 1.6, 0, 1) : 0, boost: this.boosting, siren: Math.max(nc ? clamp(1.15 - near / 110, 0, 1) : 0, this.state === 'play' && (p.kind === 'cop' || p.kind === 'suv') ? .55 : 0), pan: nc ? -((nc.x - p.x) * k - (nc.z - p.z) * s) / 30 : 0, heat: this.heat, playing: this.state === 'play', heli: H.a });
  }

  lights() {
    const p = this.p, L = U.uL.value, C = U.uLC.value; U.uTime.value = this.time % 1000; U.uEye.value.copy(this.cam.position); U.uHead.value.set(p.x + Math.sin(p.h) * 1.6, p.z + Math.cos(p.h) * 1.6, Math.sin(p.h), Math.cos(p.h));
    const cs = this.cars.filter(c => c.mode === 'cop' && !(c.emp > 0) || c.mode === 'block').sort((a, b) => (a.x - p.x) ** 2 + (a.z - p.z) ** 2 - (b.x - p.x) ** 2 - (b.z - p.z) ** 2);
    for (let i = 0; i < 3; i++) { const c = cs[i]; if (!c) { C[i].setRGB(0, 0, 0); continue; } const r = (this.time * 2.6 + c.phase) % 1 < .5; L[i].set(c.x, 1.9, c.z, 20); C[i].setRGB(r ? 3 : .05, .07, r ? .1 : 4); }
    this.booms = this.booms.filter(b => b.t < .8); for (let i = 0; i < 2; i++) { const b = this.booms[this.booms.length - 1 - i]; if (!b) { C[3 + i].setRGB(0, 0, 0); continue; } b.t += 1 / 60; const f = (1 - b.t / .8) ** 2 * 16; L[3 + i].set(b.x, 2.5, b.z, 42); C[3 + i].setRGB(f, f * .45, f * .12); }
    L[5].set(p.x - Math.sin(p.h) * (this.boosting ? 3 : 0), .5 + p.y, p.z - Math.cos(p.h) * (this.boosting ? 3 : 0), this.boosting ? 12 : 5); this.boosting ? C[5].setRGB(1.2, 3.4, 7) : C[5].setRGB(p.color.r * 2.2 + .1, p.color.g * 2.2 + .1, p.color.b * 2.2 + .15);
  }

  camera(dt) {
    const p = this.eye(), sp = Math.hypot(p.vx, p.vz), cam = this.cam, P = this.camP;
    if (this.state === 'title') {
      const gar = UI.view === 'garage', a = gar ? this.time * .32 : Math.sin(this.time * .11) * .35 + .62, r = this.portrait ? (gar ? 9.6 : 8.2) : gar ? 8.3 : 6.8; const tx = p.x + Math.sin(p.h + a) * r, tz = p.z + Math.cos(p.h + a) * r;
      P.set(tx, (gar ? 1.7 : 1.15) + .35 * Math.sin(this.time * .17), tz); cam.position.copy(P); const sh = this.portrait ? 0 : gar ? 2.2 : 2.3;
      const lx = p.x - p.vx * 0, lz = p.z, dx = lx - tx, dz = lz - tz, l = Math.hypot(dx, dz); cam.up.set(0, 1, 0); cam.lookAt(lx + dz / l * sh, this.portrait ? (gar ? -3.0 : -.9) : gar ? .55 : .95, lz - dx / l * sh); cam.fov = this.portrait ? 66 : 48;
    } else {
      const over = this.state === 'over'; if (over) this.camH += dt * .35; else { const mv = sp > 6 ? Math.atan2(p.vx, p.vz) : p.h; const aim = p.h + clamp(wrapPi(mv - p.h), -.9, .9) * .45; this.camH += wrapPi(aim - this.camH) * (1 - Math.exp(-5.2 * dt)); }
      const back = (this.portrait ? 9.6 : 7.6) + sp * .022 + (this.boosting ? 1.0 : 0), up = (this.portrait ? 4.6 : 3.1) + sp * .008; this.back = damp(this.back || back, back, 3, dt);
      const open = this.state === 'play' ? 1 - smooth(.1, 1.7, this.runT) : 0, hs = this.camH; if (open) { this.camH += open * 2.7; this.back = lerp(this.back, 5.2, open); } if (this.holding) this.camH += Math.sin(this.time * .3) * .4;
      let r = this.back; for (; r > 2.5; r -= .5) if (!this.city.inside(p.x - Math.sin(this.camH) * r, p.z - Math.cos(this.camH) * r, .5)) break;
      this.rb = Math.min(damp(this.rb || r, r, 4, dt), r);
      P.set(p.x - Math.sin(this.camH) * this.rb, up * (1 - open * .68) + p.y * .75, p.z - Math.cos(this.camH) * this.rb); cam.position.copy(P);
      const q = this.shake * this.shake * .5 + (this.boosting ? .035 : 0); cam.position.x += rand(-q, q); cam.position.y += rand(-q, q) * .7; cam.position.z += rand(-q, q);
      cam.up.set(0, 1, 0); cam.lookAt(p.x + Math.sin(this.camH) * 7 * (1 - open), 1.25 - open * .5 + p.y * .8, p.z + Math.cos(this.camH) * 7 * (1 - open)); this.camH = hs; cam.rotateZ(clamp((p.w || 0) * .022, -.06, .06));
      const f = (this.portrait ? 74 : 60) + sp * .24 + (this.boosting ? 9 : 0); cam.fov = damp(cam.fov, f, 5, dt);
    }
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    this.shake = Math.max(0, this.shake - dt * 2.4); this.hit = Math.max(0, this.hit - dt * 1.9); this.fade = Math.max(0, (this.fade || 0) - dt * 2.6);
    const u = this.final.uniforms; u.uSpeed.value = damp(u.uSpeed.value, this.state === 'play' ? (this.boosting ? 1 : clamp((sp - 28) / 60, 0, .3)) : 0, 6, dt); u.uHit.value = this.hit; u.uFade.value = this.fade; this.rain.uniforms.uV.value.set(p.vx, p.vy, p.vz);
  }

  hud(force) {
    if (this.state === 'title') return; const p = this.p, set = (id, v) => { const k = '_' + id; if (this[k] !== v) { this[k] = v; return true; } };
    this.shown = force ? 0 : this.shown + (this.cash - this.shown) * .2; const sc = money(this.shown); if (set('sc', sc)) $('score').textContent = sc;
    const M = this.mode, goal = M.kind === 'daily' ? (this.cash < M.day.goal ? M.day.goal : 0) : M.kind === 'dare' ? M.target : this.best, left = goal - this.cash, ch = M.kind === 'daily' ? (goal ? `${money(Math.ceil(left / 50) * 50)} to win the daily` : 'Daily done') : M.kind === 'dare' ? (left > 0 ? `${money(Math.ceil(left / 50) * 50)} to beat the challenge` : 'Challenge beaten') : !this.best ? '' : left > 0 ? `${money(Math.ceil(left / 50) * 50)} to beat your best` : 'New best run'; if (set('ch', ch)) $('chase').textContent = ch;
    if (goal && left <= 0 && !this.beaten && this.state === 'play' || M.kind === 'daily' && !goal && !this.beaten && this.state === 'play') { this.beaten = true; this.toast(M.kind === 'daily' ? 'Daily done' : M.kind === 'dare' ? 'Challenge beaten' : 'New best run'); this.sound.play('best'); }
    if (set('ht', this.heat)) [...$('heat').children].forEach((e, i) => e.classList.toggle('on', i < this.heat));
    const m = Math.floor(this.mult); $('combo').classList.toggle('on', m > 1); if (set('mu', m)) $('combo').firstElementChild.textContent = 'x' + m; $('combo').lastElementChild.style.transform = `scaleX(${clamp(this.comboT / TUNE.comboTime, 0, 1)})`;
    const hp = clamp(p.hp / p.maxHp, 0, 1); $('hp').style.transform = `scaleX(${hp})`; $('hp').style.background = hp < .35 ? '#ff2b45' : ''; $('bo').style.transform = `scaleX(${this.boost})`; $('bo').classList.toggle('full', this.boost > .97); $('boostBtn').classList.toggle('ready', this.boost > .3);
    const v = Math.round(Math.hypot(p.vx, p.vz) * 3.6); if (set('sp', v)) $('speed').firstElementChild.textContent = v;
    $('hurt').style.opacity = this.state === 'play' ? Math.max(this.hit * .8, hp < .25 ? .3 + .15 * Math.sin(this.time * 8) : 0) : 0;
    $('bust').style.opacity = this.bust > .12 && this.state === 'play' ? 1 : 0; $('bust').querySelector('em').style.transform = `scaleX(${clamp(this.bust, 0, 1)})`;
    // Red and blue markers along the bottom edge: police behind you, bigger as they close in
    const E = $('behind').children, sn = Math.sin(this.camH), cs = Math.cos(this.camH); let q = 0;
    if (this.state === 'play') for (const c of this.cars) { if (c.mode !== 'cop' || q >= E.length) continue; const dx = c.x - p.x, dz = c.z - p.z, f = dx * sn + dz * cs, l = dx * cs - dz * sn, d = Math.hypot(dx, dz); if (f > -3 || d > 75) continue; const e = E[q++]; e.style.opacity = clamp(1.25 - d / 75, .25, 1); e.style.transform = `translateX(${clamp(-l / 16, -1, 1) * innerWidth * .4}px) scale(${clamp(1.7 - d / 45, .5, 1.6)})`; }
    for (; q < E.length; q++) E[q].style.opacity = 0;
    const dist = o => Math.round(Math.hypot(o.x - p.x, o.z - p.z)) + ' m', tr = this.cars.find(c => c.mode === 'truck'), ra = this.cars.find(c => c.rare && c.mode === 'traffic'), tg = this.target_;
    this.mark('mark', tr, 4.6, tr ? 'Cash ' + dist(tr) : '', '#ffd166'); this.mark('mark2', ra, 3.1, ra ? `${ra.rare.name} ${dist(ra)}` : '', ra ? CLASS[ra.rare.cls] : ''); this.mark('mark3', this.sh, 8.5, this.sh ? 'Safehouse ' + dist(this.sh) : '', '#3dff9a');
    const T = $('take'); if (tg && !force) { const v = _p.set(tg.x, 1, tg.z).project(this.cam); T.style.transform = `translate(${clamp(v.x * .5 + .5, .05, .95) * innerWidth}px,${clamp(-v.y * .5 + .5, .1, .9) * innerHeight}px)`; T.style.opacity = v.z < 1 ? 1 : 0; const n = carById(tg.kind).name; if (set('tk', n)) T.lastElementChild.textContent = isTouch ? n : `F  ${n}`; } else T.style.opacity = 0; $('takeBtn').classList.toggle('ready', !!tg);
    if ((this.radN = (this.radN || 0) + 1) % 4 === 0) this.radar(); const hd = this.state === 'play' && this.hideT > 0 ? 'They lost you' : ''; if (set('hd', hd)) $('hidden').textContent = hd;
    $('charge').style.opacity = this.driftT > .3 && this.state === 'play' ? 1 : 0; const qk = this.driftT > TUNE.kickAt[1] ? 2 : this.driftT > TUNE.kickAt[0] ? 1 : 0; $('charge').dataset.k = qk; $('charge').firstElementChild.style.transform = `scaleX(${clamp(this.driftT / TUNE.kickAt[1], 0, 1)})`;
    let h = ''; if (this.runs <= 3 && this.state === 'play') { const t = this.runT; h = t < 1.8 ? '' : t < 6 ? (isTouch ? 'Hold the left or right side to steer' : 'Steer with the arrow keys or A and D') : t < 13 ? (isTouch ? 'Hold one side, then add the other to drift. Let go for a kick' : 'Hold Space while turning to drift. Let go for a kick') : t < 21 ? (isTouch ? 'Get close to another car and press Take to steal it' : 'Get close to another car and press F to steal it') : t < 27 ? (isTouch ? 'Press Boost to ram police off the road' : 'Hold Shift to boost and ram police off the road') : ''; } if (set('hi', h)) $('hint').textContent = h;
  }
}

const game = window.game = new Game();
game.start().catch(e => { console.error(e); $('load').textContent = 'This device could not start the 3D view. Try another browser.'; });
