// Everything between runs: saved progress, garage, jobs, the daily challenge and scores.
const CLASS = { Street: '#aeb6c4', Police: '#4f8dff', Sport: '#39d5ff', Rough: '#8fd06a', Luxury: '#ffd166', Exotic: '#ff5ad1', Legend: '#b58bff' };
// price 0 = yours from the start, null = can only be stolen
const CARS = [
  ['ember', 'Ember', 'Sport', 'Light, quick and easy to slide. Yours from the start.', 0, 40, 1.15, 6.5, 100, 1, 1.25, 1, '#a9b4c6'],
  ['pixel', 'Pixel', 'Street', 'Tiny electric city car. Slips through gaps nobody else can.', 15000, 37.5, 1.6, 8.2, 70, 1.2, .8, 1, '#e8729a'],
  ['sedan', 'Civil', 'Street', 'Nobody looks twice at it. That is the point.', 8000, 38, 1.05, 6.2, 95, .9, 1.2, 1, '#5c6470'],
  ['hatch', 'Biscuit', 'Street', 'Shopping on Saturday, armed robbery on Sunday.', 8000, 37.5, 1.2, 7, 85, .9, 1.05, 1, '#7a1f24'],
  ['taxi', 'Fare', 'Street', 'Meter is running.', 12000, 38.5, 1.1, 6.4, 105, .95, 1.25, 1, '#ffb400'],
  ['van', 'Parcel', 'Street', 'Slow to turn, hard to stop.', 10000, 36.5, .95, 5.6, 150, .9, 1.9, 1, '#d9d2c0'],
  ['brick', 'Brick', 'Rough', 'Rally hatch. Turns on a coin and shrugs off snow.', 40000, 39.5, 1.35, 7.6, 120, 1, 1.3, 1.3, '#2b57c9'],
  ['drover', 'Drover', 'Rough', 'A pickup the size of a small house.', 70000, 39, 1.15, 5.8, 175, 1, 2.3, 1.5, '#20406e'],
  ['duchess', 'Duchess', 'Sport', 'Sixties fastback. All chrome, no airbags.', 90000, 41.5, 1.2, 5.7, 85, 1, 1.1, 1.6, '#8fb3c4'],
  ['mako', 'Mako', 'Sport', 'Heavy muscle. Drifts for days and hits like a truck.', 130000, 43, 1.25, 5.4, 150, 1.05, 1.9, 1.8, '#1c2f8a'],
  ['bastion', 'Bastion', 'Rough', 'Square, stubborn, almost impossible to kill.', 160000, 39.5, 1.2, 6.2, 210, 1, 2.6, 1.9, '#5b6650'],
  ['regent', 'Regent', 'Luxury', 'A penthouse on wheels. Calm at any speed.', 180000, 42, 1.35, 6.7, 170, 1.1, 2.2, 2, '#2c4a3e'],
  ['aurelia', 'Aurelia', 'Luxury', 'Long nose, hand-built, impossible to forget.', 260000, 45, 1.4, 6.8, 115, 1.15, 1.45, 2.2, '#7f1020'],
  ['monarch', 'Monarch', 'Luxury', 'The kind of car with its own umbrella.', 320000, 42.5, 1.25, 6.1, 180, 1.2, 2.4, 2.3, '#3a0f1c'],
  ['sovereign', 'Sovereign', 'Luxury', 'Three tonnes of presence. Traffic moves for it.', 380000, 41.5, 1.3, 5.9, 230, 1.1, 3.2, 2.4, '#14171d'],
  ['vanta', 'Vanta', 'Exotic', 'Brutally fast, with paper-thin doors.', 450000, 47.5, 1.5, 7.3, 90, 1.15, 1.3, 2.6, '#c8102e'],
  ['kestrel', 'Kestrel', 'Exotic', 'Built for a track that no longer lets it in.', 900000, 49, 1.65, 8.4, 80, 1.1, 1.1, 3.2, '#e8c21a'],
  ['halo', 'Halo', 'Exotic', 'Silent, electric and almost all boost.', 1200000, 46, 1.9, 7.8, 115, 1.6, 1.45, 3.6, '#dfe8ef'],
  ['cop', 'Interceptor', 'Police', 'Steal one and they lose track of you for a while.', null, 43, 1.4, 6.6, 130, 1, 1.4, 2, '#ffffff'],
  ['suv', 'Enforcer', 'Police', 'Their heaviest car. Now it is yours.', null, 41, 1.2, 5.9, 220, 1, 2.8, 2.4, '#ffffff'],
  ['nocturne', 'Nocturne', 'Legend', 'No plates, no maker, no record of it anywhere.', null, 51, 1.8, 7.9, 120, 1.7, 1.5, 4, '#0c0c12'],
].map(([id, name, cls, about, price, top, accel, grip, hp, nitro, mass, tier, col]) => ({ id, name, cls, about, price, top, accel, grip, hp, nitro, mass, tier, col }));
const carById = id => CARS.find(c => c.id === id) || CARS[0];
const UPGRADES = [
  { id: 'eng', name: 'Engine', tip: 'Speed and pull' }, { id: 'arm', name: 'Armour', tip: 'Survive more hits' },
  { id: 'nit', name: 'Nitro', tip: 'Longer boost' }, { id: 'tyr', name: 'Tyres', tip: 'Grip and drift power' },
];
const UP_COST = [4000, 9000, 18000, 34000, 60000];
const PAINTS = [['#a9b4c6', 0], ['#eef1f5', 0], ['#14161c', 0], ['#1b4fd8', 4000], ['#e8b21a', 4000], ['#0c8f6a', 4000], ['#b3123a', 8000], ['#6a2bd9', 8000], ['#ff5aa0', 8000], ['#3fd0c9', 12000], ['#c9ff2e', 12000], ['#8a6a3a', 12000], ['#ff4a0c', 4000]];

const MOODS = {
  rain: { name: 'Rain', wet: 1, snow: 0, dens: 1.25e-5, sun: 0, fog: [.012, .015, .038], haze: [.030, .012, .024], rain: 1, bolt: 1 },
  storm: { name: 'Storm', wet: 1.35, snow: 0, dens: 2.1e-5, sun: 0, fog: [.008, .020, .030], haze: [.008, .024, .032], rain: 1.7, bolt: 3 },
  dusk: { name: 'Sunset', wet: .72, snow: 0, dens: .9e-5, sun: 1, fog: [.045, .026, .060], haze: [.26, .085, .050], rain: 0, bolt: 0 },
  snow: { name: 'Snow', wet: .6, snow: 1, dens: 2.0e-5, sun: 0, fog: [.030, .036, .062], haze: [.022, .024, .036], rain: 0, bolt: 0 },
};

const JOBS = [
  { k: 'downs', t: n => `Wreck ${n} police in one run`, n: [3, 6, 10, 16, 25] }, { k: 'near', t: n => `Get ${n} near misses in one run`, n: [5, 10, 18, 28, 40] },
  { k: 'drift', t: n => `Hold a drift for ${n} seconds`, n: [1.5, 2.2, 3, 4, 5] }, { k: 'truck', t: n => n > 1 ? `Crack ${n} cash trucks in one run` : 'Crack a cash truck', n: [1, 2, 3, 4, 6] },
  { k: 'time', t: n => `Survive ${n} seconds`, n: [60, 90, 130, 180, 240] }, { k: 'jumps', t: n => `Land ${n} jumps in one run`, n: [2, 4, 6, 9, 12] },
  { k: 'cash', t: n => `Steal ${money(n)} in one run`, n: [10000, 25000, 60000, 120000, 200000] }, { k: 'mult', t: n => `Reach a x${n} multiplier`, n: [4, 6, 8, 9, 10] },
  { k: 'kicks', t: n => `Fire ${n} drift kicks in one run`, n: [3, 6, 10, 15, 20] },
  { k: 'swaps', t: n => `Steal ${n} cars in one run`, n: [2, 4, 6, 9, 12] }, { k: 'safe', t: n => n > 1 ? `Reach ${n} safehouses in one run` : 'Reach a safehouse', n: [1, 2, 3, 4, 5] },
  { k: 'kept', t: n => `Get away with ${money(n)}`, n: [8000, 25000, 60000, 120000, 250000] }, { k: 'bombs', t: n => `Take out ${n} police with cars you left behind`, n: [1, 3, 5, 8, 12] },
];
const JOB_PAY = [3000, 7000, 15000, 30000, 60000];

const DAILY = [
  { name: 'Snowed in', text: 'Heavy snow. Drive the Brick.', mood: 'snow', car: 'brick', goal: 20000 },
  { name: 'Glass car', text: 'Half armour, double cash. Drive the Vanta.', mood: 'rain', car: 'vanta', goal: 30000, hp: .5, cash: 2 },
  { name: 'Red alert', text: 'They start angry: heat 3 from the first second. Drive the Mako.', mood: 'storm', car: 'mako', goal: 25000, heat: 3 },
  { name: 'Payday', text: 'Cash trucks everywhere. Drive the Mako.', mood: 'dusk', car: 'mako', goal: 35000, truck: 13 },
  { name: 'Overcharged', text: 'Your boost never runs dry. Drive the Halo.', mood: 'rain', car: 'halo', goal: 45000, boost: 1 },
  { name: 'Golden hour', text: 'Near misses pay triple. Drive the Ember.', mood: 'dusk', car: 'ember', goal: 22000, near: 3 },
  { name: 'Black storm', text: 'You can hardly see. Drive the Vanta.', mood: 'storm', car: 'vanta', goal: 25000 },
];

const Meta = {
  load() {
    this.d = Object.assign({ bank: 0, car: 'ember', own: { ember: { paint: 0 } }, jobs: null, jobTier: {}, daily: { day: '', best: 0, done: false, streak: 0, last: '' }, top: [] }, store.get('save', {}));
    if (!this.d.jobs) { this.d.jobs = [9, 10, 2]; this.d.nextJob = 0; }
  },
  save() { store.set('save', this.d); },
  day(off = 0) { const t = new Date(Date.now() + off * 864e5); return t.getFullYear() * 10000 + (t.getMonth() + 1) * 100 + t.getDate(); },
  today() { const d = this.day(), r = Math.imul(d, 2654435761) >>> 0; return { ...DAILY[r % DAILY.length], seed: (r >>> 7) % 900000 + 1, day: d }; },
  // Numbers the driving code uses: the car plus its upgrades
  spec(id, stock) {
    const c = carById(id), u = stock ? {} : this.d.own[id] || {}, e = u.eng || 0, t = u.tyr || 0;
    return { ...c, top: c.top + e * 1.1, accel: c.accel + e * .06, hp: c.hp + (u.arm || 0) * 15, nitro: c.nitro * (1 + (u.nit || 0) * .13), grip: c.grip + t * .3, slide: 1 + t * .09, color: new THREE.Color(u.paint ? PAINTS[u.paint][0] : c.col) };
  },
  cost(id, up) { const n = this.d.own[id]?.[up] || 0; return n >= 5 ? 0 : Math.round(UP_COST[n] * carById(id).tier / 500) * 500; },

  job(i) { const j = JOBS[this.d.jobs[i]], t = Math.min(4, this.d.jobTier[j.k] || 0); return { ...j, goal: j.n[t], pay: JOB_PAY[t], text: j.t(j.n[t]) }; },
  // Called during a run. Returns the jobs that were just finished
  checkJobs(stats) {
    const out = [];
    for (let i = 0; i < 3; i++) { const j = this.job(i); if ((stats[j.k] || 0) >= j.goal && !this.swap?.includes(i)) { (this.swap ??= []).push(i); this.d.bank += j.pay; out.push(j); } }
    if (out.length) this.save(); return out;
  },
  endRun(cash, mode) {
    const d = this.d; d.bank += Math.round(cash);
    for (const i of this.swap || []) { const k = JOBS[d.jobs[i]].k; d.jobTier[k] = Math.min(4, (d.jobTier[k] || 0) + 1); do d.nextJob = (d.nextJob + 1) % JOBS.length; while (d.jobs.includes(d.nextJob)); d.jobs[i] = d.nextJob; }
    this.swap = null; let prize = 0;
    if (mode.kind === 'daily') {
      const t = this.today(), y = this.day(-1); if (d.daily.day !== t.day) d.daily = { ...d.daily, day: t.day, best: 0, done: false }; d.daily.best = Math.max(d.daily.best, Math.round(cash));
      if (!d.daily.done && cash >= t.goal) { d.daily.done = true; d.daily.streak = d.daily.last === y ? d.daily.streak + 1 : 1; d.daily.last = t.day; prize = 15000 + 5000 * Math.min(7, d.daily.streak); d.bank += prize; }
    }
    d.top = [...d.top, { s: Math.round(cash), c: game.spec.id, d: this.day() }].sort((a, b) => b.s - a.s).slice(0, 10); this.save(); return prize;
  },
  // A short code that holds the city and the score to beat, so a friend can race the same streets
  code(seed, cash, mood) { const n = Object.keys(MOODS).indexOf(mood), a = (seed * 4 + n).toString(36), b = Math.round(cash).toString(36); let c = 7; for (const ch of a + b) c = (c * 31 + ch.charCodeAt(0)) % 36; return `${a}-${b}${c.toString(36)}`.toUpperCase(); },
  decode(t) {
    const m = /([0-9a-z]+)-([0-9a-z]+)([0-9a-z])\s*$/i.exec(t.trim()); if (!m) return null; const [, a, b, k] = m.map(x => x.toLowerCase()); let c = 7; for (const ch of a + b) c = (c * 31 + ch.charCodeAt(0)) % 36; if (c.toString(36) !== k) return null;
    const v = parseInt(a, 36); return { kind: 'dare', seed: v >> 2, mood: Object.keys(MOODS)[v & 3], target: parseInt(b, 36) };
  },
};

// Place for a shared online leaderboard. Until a database is connected, the scores screen shows your own runs.
const Online = {
  ready: false,
  async start() { },
  async submit(cash, mode) { },
  async list(daily) { return []; },   // rows look like { name, s: score, me: true if it is you }
};

// ---- Menus ----
const UI = {
  sel: 0, tab: 'all',
  init() {
    const on = (id, f) => { $(id).onclick = e => { game.sound.start(); game.sound.play('tick'); f(e); }; };
    on('openGarage', () => this.open('garage')); on('openScores', () => this.open('scores')); on('daily', () => game.begin({ kind: 'daily' }));
    for (const b of document.querySelectorAll('.back')) b.onclick = () => this.open('');
    on('overGarage', () => { game.home(); this.open('garage'); }); on('overHome', () => { game.home(); this.open(''); }); on('quit', () => { game.pause(false); game.finish('Gave up'); });
    on('leave', () => game.choose(false)); on('push', () => game.choose(true));
    on('prevCar', () => this.pickCar(-1)); on('nextCar', () => this.pickCar(1)); on('buy', () => this.buy());
    on('tabAll', () => { this.tab = 'all'; this.scores(); }); on('tabDay', () => { this.tab = 'day'; this.scores(); });
    on('share', () => this.share()); on('dareGo', () => { const m = Meta.decode($('dareIn').value); if (m) game.begin(m); else $('dareMsg').textContent = 'That code does not look right. Check it and try again.'; });
    $('dareIn').onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') $('dareGo').click(); };
    this.home();
  },
  open(v) { document.body.classList.remove('garage', 'scores'); if (v) document.body.classList.add(v); this.view = v; if (v === 'garage') { this.sel = CARS.findIndex(c => c.id === Meta.d.car); this.garage(); } else { game.showcase(Meta.d.car); this.home(); } if (v === 'scores') this.scores(); $('dareMsg').textContent = ''; },
  home() {
    $('bank').textContent = money(Meta.d.bank); $('best').textContent = game.best ? `Best run ${money(game.best)}` : 'Every car in this city is yours to take.'; $('count').textContent = `${Object.keys(Meta.d.own).length} of ${CARS.length} cars`;
    const t = Meta.today(), D = Meta.d.daily, done = D.day === t.day && D.done;
    $('daily').innerHTML = `<b></b><span></span><em></em>`; const [b, s, e] = $('daily').children; b.textContent = 'Daily: ' + t.name; s.textContent = t.text; const live = D.last === Meta.day() || D.last === Meta.day(-1);
    e.textContent = done ? `Done today. ${D.streak} day streak` : `Get away with ${money(t.goal)} to win ${money(15000 + 5000 * Math.min(7, live ? D.streak + 1 : 1))}`; $('daily').classList.toggle('done', done);
    $('jobs').innerHTML = ''; for (let i = 0; i < 3; i++) { const j = Meta.job(i), li = document.createElement('li'), sp = document.createElement('span'), p = document.createElement('b'); sp.textContent = j.text; p.textContent = money(j.pay); li.append(sp, p); $('jobs').append(li); }
  },
  pickCar(d) { this.sel = mod(this.sel + d, CARS.length); this.garage(); },
  garage() {
    const c = CARS[this.sel], own = Meta.d.own[c.id], s = Meta.spec(c.id); game.showcase(c.id); $('gBank').textContent = money(Meta.d.bank); $('gName').textContent = c.name; $('gAbout').textContent = c.about; $('gClass').textContent = c.cls; $('gClass').style.color = CLASS[c.cls]; $('gCount').textContent = `${Object.keys(Meta.d.own).length} of ${CARS.length} cars collected`;
    const G = $('gList'); G.innerHTML = ''; CARS.forEach((q, i) => { const b = document.createElement('button'); b.textContent = q.name; b.className = (i === this.sel ? 'on ' : '') + (Meta.d.own[q.id] ? 'own' : ''); b.style.setProperty('--c', CLASS[q.cls]); b.onclick = () => { this.sel = i; this.garage(); }; G.append(b); if (i === this.sel) G.scrollLeft = b.offsetLeft - G.clientWidth / 2 + b.offsetWidth / 2; });
    const bars = [['Speed', (s.top - 35) / 22], ['Pull', (s.accel - .9) / 1.4], ['Grip', (s.grip - 4.5) / 5.6], ['Armour', s.hp / 305], ['Boost', s.nitro / 2.7]];
    $('gStats').innerHTML = bars.map(([n, v]) => `<li><span>${n}</span><s><em style="transform:scaleX(${clamp(v, .05, 1)})"></em></s></li>`).join('');
    const B = $('buy'); B.disabled = !own && (c.price === null || Meta.d.bank < c.price); $('gSteal').textContent = own ? '' : c.price === null ? 'Not for sale. Steal one and reach a safehouse.' : 'Buy it, or steal one and reach a safehouse.'; B.textContent = !own && c.price === null ? 'Steal only' : own ? (Meta.d.car === c.id ? 'Drive it' : 'Choose') : Meta.d.bank < c.price ? `${money(c.price - Meta.d.bank)} short` : `Buy for ${money(c.price)}`;
    $('gUps').innerHTML = ''; $('gPaint').innerHTML = ''; $('gMods').hidden = !own; if (!own) return;
    for (const u of UPGRADES) { const n = own[u.id] || 0, k = Meta.cost(c.id, u.id), b = document.createElement('button'); b.innerHTML = `<b>${u.name}</b><span>${u.tip}</span><i>${'<u class="on"></u>'.repeat(n)}${'<u></u>'.repeat(5 - n)}</i><em>${n >= 5 ? 'Maxed' : money(k)}</em>`; b.disabled = n >= 5 || Meta.d.bank < k; b.onclick = () => { Meta.d.bank -= k; own[u.id] = n + 1; Meta.save(); game.sound.play('kit'); this.garage(); }; $('gUps').append(b); }
    PAINTS.forEach(([hex, k], i) => { const got = !k || (own.paints || []).includes(i), b = document.createElement('button'); b.style.background = i ? hex : c.col; b.className = own.paint === i || (!own.paint && !i) ? 'on' : ''; b.setAttribute('aria-label', `Paint ${i + 1}${got ? '' : ', ' + money(k)}`); if (!got) { b.textContent = k / 1000 + 'k'; b.disabled = Meta.d.bank < k; } b.onclick = () => { if (!got) { Meta.d.bank -= k; (own.paints ??= []).push(i); } own.paint = i; Meta.save(); game.sound.play('cash', 4); this.garage(); }; $('gPaint').append(b); });
  },
  buy() { const c = CARS[this.sel], own = Meta.d.own[c.id]; if (!own) { if (c.price === null || Meta.d.bank < c.price) return; Meta.d.bank -= c.price; Meta.d.own[c.id] = { paint: 0 }; Meta.d.car = c.id; Meta.save(); game.sound.play('best'); this.garage(); return; } if (Meta.d.car === c.id) { this.open(''); game.press(); return; } Meta.d.car = c.id; Meta.save(); this.garage(); },
  async scores() {
    if (this.view !== 'scores') return; const day = this.tab === 'day', L = $('sList'); $('tabAll').classList.toggle('on', !day); $('tabDay').classList.toggle('on', day); let rows, note;
    if (Online.ready) { $('sNote').textContent = 'Loading scores'; try { rows = await Promise.race([Online.list(day), new Promise((_, n) => setTimeout(n, 10000))]); note = rows.length ? '' : 'No scores yet. Go and set the first one.'; } catch { note = 'Could not load the shared scores. These are yours.'; } }
    else note = 'These are your own runs on this device.';
    if (!rows) rows = Meta.d.top.filter(t => !day || t.d === Meta.day()).map(t => ({ name: carById(t.c).name, s: t.s }));
    if (this.view !== 'scores') return; $('sNote').textContent = note; L.innerHTML = ''; rows.forEach((r, i) => { const li = document.createElement('li'); if (r.me) li.className = 'me'; for (const v of [i + 1, r.name, money(r.s)]) { const s = document.createElement('span'); s.textContent = v; li.append(s); } L.append(li); });
  },
  async share() {
    const c = Meta.code(game.mode.seed, game.cash, game.mode.mood), t = `Beat my ${money(game.cash)} in Getaway. Same city, same start. Challenge code: ${c}`; $('shareCode').textContent = 'Challenge code: ' + c;
    try { await navigator.clipboard.writeText(t); $('share').textContent = 'Copied. Send it to a friend'; } catch { $('share').textContent = 'Copy the code below'; }
  },
};
