// Every car is sculpted here in code: smooth surfaces swept along the car, then lights, glass and trim laid on top.

// Smooth curve through [z, value] points
function curve(pts) {
  const n = pts.length, m = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; return (b[1] - a[1]) / (b[0] - a[0]); });
  return z => {
    if (z <= pts[0][0]) return pts[0][1]; if (z >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0; while (z > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0], t = (z - pts[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * pts[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * pts[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}
const gauss = (x, w) => Math.exp(-(x * x) / (w * w));

// Turn a surface function S(i, j) -> [x, y, z] into a smooth mesh
function sheet(S, nu, nv, flip) {
  const pos = [], ix = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) pos.push(...S(i / nu, j / nv));
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + 1, c = a + nv + 1, d = c + 1; flip ? ix.push(a, b, c, b, d, c) : ix.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}

function buildCar(o) {
  const P = new Parts(), [zf, zr] = o.wheels, zF = o.front, zB = o.back, round = o.round ?? .2, N = 2 / (o.box ?? 3.2);
  const top = curve(o.top), mid = curve(o.mid), plan = curve(o.plan), bot = o.bottom ?? .2;
  const bulge = o.bulge ?? .05, hump = o.hump ?? .05, detail = o.lite ? (isTouch ? .55 : .8) : isTouch ? 1 : 1.6;
  // The body: v runs from the left sill, over the top, to the right sill
  const section = (z, v) => {
    const s = v < .5 ? -1 : 1, q0 = 1 - Math.abs(v - .5) * 2, q = (q0 - .12) / .88, w = plan(z) + bulge * (gauss(z - zf, .52) + gauss(z - zr, .56)), ym = mid(z), yt = top(z); let x, y;
    if (q < 0) { y = bot; x = w * .925 * q0 / .12; }                       // underside, so the bumpers close properly
    else if (q < .4) { const k = q / .4; y = lerp(bot, ym, k); x = w * (1 - .075 * (1 - k) ** 2 - (o.scoop ?? .022) * Math.sin(Math.PI * k) ** 2 * (1 - gauss(z - zf, .6) - gauss(z - zr, .6))); }
    else { const a = (q - .4) / .6 * Math.PI / 2; x = w * Math.cos(a) ** N; y = ym + (yt - ym) * Math.sin(a) ** N; const f = x / w; y += hump * (gauss(z - zf, .62) + gauss(z - zr, .7) * (o.haunch ?? 1.1)) * gauss(f - .76, .20); }
    return [x * s, y];
  };
  const L = zF - zB, sweepF = o.sweepF ?? .28, sweepB = o.sweepB ?? .12;
  const body = (u, v) => {
    const e = .08; let z, k = 1, dz = 0;
    if (u < e) { const t = 1 - u / e; z = zB; k = (1 - t ** 6) ** (1 / 6); dz = -round * .7 * t; } else if (u > 1 - e) { const t = 1 - (1 - u) / e; z = zF; k = (1 - t ** 6) ** (1 / 6); dz = round * t; } else z = zB + (u - e) / (1 - 2 * e) * L;
    let [x, y] = section(z, v); const yc = lerp(bot, top(z), .42); x *= k; y = yc + (y - yc) * k;
    const f = x / (o.w / 2); dz -= sweepF * f * f * smooth(zF - 1.1, zF, z) - sweepB * f * f * smooth(zB + .9, zB, z);
    if (o.rake) dz -= o.rake * (y - bot) * smooth(zF - .5, zF, z);
    return [x, y, z + dz];
  };
  const bodyGeo = sheet(body, Math.round(56 * detail), Math.round(28 * detail));
  P.add(bodyGeo.clone(), o.color ?? '#ffffff', { paint: 1, crease: 0 });
  P.box(o.w * .68, .3, L - .2, 0, bot + .12, (zF + zB) / 2, '#040507');

  // The cabin: dark glass, with painted roof and pillars following the same curves
  if (o.roof) {
    const rf = curve(o.roof), z0 = o.roof[0][0], z1 = o.roof[o.roof.length - 1][0], cw = o.cabin ?? .8, tum = o.tumble ?? .24, CN = 2 / (o.cabinBox ?? 2.7);
    const cab = off => (u, v) => {
      const z = lerp(z0, z1, u), s = v < .5 ? -1 : 1, a = (1 - Math.abs(v - .5) * 2) * Math.PI / 2, yb = Math.min(top(z), mid(z) + .1) - .05, H = Math.max(.002, rf(z) - yb);
      const w = cw * (1 - .20 * smooth(z1 - .9, z1, z) - (o.pinch ?? .16) * smooth(z0 + 1.2, z0, z)), sn = Math.sin(a) ** CN; let x = w * Math.cos(a) ** CN; x *= 1 - tum * sn * Math.min(1, H / .4);
      return [s * (x + off * Math.cos(a)), yb + H * sn + off * Math.sin(a), z];
    };
    const roofC = o.roofColor ?? o.color ?? '#ffffff', rp = o.roofColor ? 0 : 1;
    P.add(sheet(cab(0), Math.round(26 * detail), Math.round(18 * detail)), '#05080d', { paint: .92, crease: 0 });
    const patch = (off, u0, u1, v0, v1, nu, nv, c, op) => P.add(sheet((u, v) => cab(off)(lerp(u0, u1, u), lerp(v0, v1, v)), nu, nv), c, { crease: 0, ...op });
    const inv = z => (z - z0) / (z1 - z0), [r0, r1] = o.roofPanel;
    for (const m of [0, 1]) { const V = a => m ? 1 - a : a, pr = (a, b) => m ? [V(b), V(a)] : [a, b]; patch(.014, .015, .985, ...pr(.262, .318), 34, 2, roofC, { paint: rp }); if (o.pillar) for (const z of o.pillar) patch(.010, inv(z) - .016, inv(z) + .016, ...pr(.03, .28), 1, 8, '#030406', { paint: .5 }); }
    patch(.012, inv(r0), inv(r1), .30, .70, 10, 14, roofC, { paint: rp });
  }

  // Shapes laid onto the body by projecting them against it
  const mesh = new THREE.Mesh(bodyGeo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), ray = new THREE.Raycaster(); bodyGeo.computeBoundingSphere();
  const lay = (from, quad, color, op = {}) => {                       // quad: 4 corners, in (x,y) for front/back, (z,y) for side, (x,z) for top
    const nx = op.nx ?? 8, ny = op.ny ?? 2, off = op.off ?? .012, D = { front: [0, 0, -1], back: [0, 0, 1], side: [-1, 0, 0], left: [1, 0, 0], top: [0, -1, 0] }[from], pos = [], ix = []; let last = null;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const s = i / nx, t = j / ny, q = k => lerp(lerp(quad[0][k], quad[1][k], s), lerp(quad[3][k], quad[2][k], s), t), a = q(0), b = q(1);
      const org = from === 'front' ? [a, b, 5] : from === 'back' ? [a, b, -5] : from === 'side' ? [4, b, a] : from === 'left' ? [-4, b, a] : [a, 4, b];
      ray.set(new THREE.Vector3(...org), new THREE.Vector3(...D)); let h = ray.intersectObject(mesh)[0];
      for (let n = 1; !h && n < 14; n++) { const y = lerp(org[1], .5, n * .05), x = org[0] * (1 - n * .02); ray.ray.origin.set(from === 'side' || from === 'left' ? org[0] : x, from === 'top' ? 4 : y, org[2]); h = ray.intersectObject(mesh)[0]; }   // slide inwards if the shape hangs off the edge
      if (h) last = [h.point.x - D[0] * off, h.point.y - D[1] * off, h.point.z - D[2] * off]; pos.push(...(last || org));
    }
    const flip = (quad[1][0] - quad[0][0]) * (quad[3][1] - quad[0][1]) - (quad[1][1] - quad[0][1]) * (quad[3][0] - quad[0][0]) < 0, away = from === 'back' || from === 'side' || from === 'top';
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; flip !== away ? ix.push(a, c, b, b, c, d) : ix.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); P.add(g, color, { crease: 0, ...op });
  };
  const both = (from, q, c, op) => { if (from === 'side') { lay('side', q, c, op); lay('left', q, c, op); } else { lay(from, q, c, op); lay(from, q.map(([x, y]) => [-x, y]), c, op); } };
  const K = { P, lay, both, zF, zB, box: (...a) => P.box(...a) };
  o.trim?.(K);
  for (const s of [-1, 1]) if (o.mirror) {                            // mirrors on little arms
    const [mz, my, mx] = o.mirror, g = new THREE.SphereGeometry(1, 10, 8); g.scale(.12, .07, .09); P.add(g, o.color ?? '#ffffff', { paint: 1, crease: 0, at: [s * mx, my, mz] }); P.box(.14, .025, .05, s * (mx - .12), my - .04, mz, '#06070a');
  }
  const geo = P.build(); geo.userData = { arch: [zf, zr, o.archR ?? .43, o.w * .40], wheel: [zf, zr, o.track ?? o.w / 2 - .165, o.wheelR ?? .35] }; return geo;
}
const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const WHITE = '#e6f1ff', RED = '#ff1420', DARK = '#06070a';
const CHROME = '#c4cad4';
// Grille: horizontal bars, or n upright ones, over a dark opening
const slats = (K, x, y0, y1, h, c = '#8a919d', v = 0) => { K.lay('front', [[-x, y0], [x, y0], [x, y1], [-x, y1]], DARK, { nx: 10, ny: 4 }); for (let i = 0; i < h; i++) { const y = lerp(y0 + .02, y1 - .03, h > 1 ? i / (h - 1) : .5); K.lay('front', [[-x, y], [x, y], [x, y + .014], [-x, y + .014]], c, { nx: 10, ny: 1, off: .024, paint: .6 }); } for (let i = 0; i < v; i++) { const a = lerp(-x + .01, x - .03, i / (v - 1)); K.lay('front', [[a, y0], [a + .022, y0], [a + .022, y1], [a, y1]], c, { nx: 1, ny: 4, off: .026, paint: .7 }); } };
const chromeLine = (K, z0, z1, y) => K.both('side', [[z0, y], [z1, y], [z1, y + .016], [z0, y + .016]], CHROME, { nx: 18, ny: 1, off: .010, paint: .7 });
const doorLines = (K, z0, z1, y0, y1) => { for (const z of [z0, z1]) K.both('side', [[z - .008, y0], [z + .008, y0], [z + .008, y1], [z - .008, y1]], '#020203', { nx: 1, ny: 6, off: .006 }); K.both('side', [[z0 + .22, y1 - .11], [z0 + .42, y1 - .11], [z0 + .42, y1 - .085], [z0 + .22, y1 - .085]], '#020203', { nx: 2, ny: 1, off: .008 }); };
const plate = (K, y) => K.lay('back', [[-.24, y], [.24, y], [.24, y + .12], [-.24, y + .12]], '#cfcbb8', { nx: 2, ny: 1, off: .02, glow: .18 });
const pipes = (K, xs, y, r = .055) => { for (const x of xs) for (const s of [-1, 1]) K.P.add(new THREE.CylinderGeometry(r, r, .16, 14), '#8b9099', { rot: [Math.PI / 2, 0, 0], at: [s * x, y, K.zB - .09] }); };

const MODELS = {
  // ---- Cars you can own ----
  ember: {                                                             // light sports coupe
    w: 1.94, front: 2.1, back: -2.05, wheels: [1.34, -1.32], round: .22, sweepF: .34, hump: .075, bulge: .06, rake: .22,
    top: [[-2.05, .86], [-1.4, .93], [-.4, .86], [.8, .80], [1.5, .72], [2.1, .56]], mid: [[-2.05, .66], [-.5, .60], [1, .58], [2.1, .46]], plan: [[-2.05, .84], [-1.3, .90], [0, .87], [1.3, .89], [2.1, .76]],
    roof: [[-1.75, .90], [-1.25, 1.06], [-.55, 1.21], [-.05, 1.235], [.35, 1.16], [1.12, .80]], roofPanel: [-.62, .30], cabin: .79, mirror: [.60, .93, .95],
    trim(K) {
      K.both('front', [[.42, .555], [.80, .60], [.78, .645], [.46, .60]], WHITE, { glow: 3.2 }); K.both('front', [[.52, .33], [.80, .35], [.78, .49], [.58, .46]], DARK, { ny: 3 });
      K.lay('front', [[-.42, .28], [.42, .28], [.50, .44], [-.50, .44]], DARK, { nx: 10, ny: 3 }); K.lay('back', [[-.80, .70], [.80, .70], [.80, .745], [-.80, .745]], RED, { nx: 18, glow: 4.5 }); K.lay('back', [[-.62, .24], [.62, .24], [.70, .42], [-.70, .42]], DARK, { nx: 10, ny: 3 });
      plate(K, .47); pipes(K, [.40], .33); doorLines(K, -.62, .72, .36, .82); K.both('side', [[-1.02, .52], [-.72, .46], [-.72, .66], [-.90, .68]], DARK, { nx: 3, ny: 3 });
      K.box(1.5, .03, .26, 0, 1.06, -2.02, DARK, { rot: [.16, 0, 0] }); for (const s of [-1, 1]) K.box(.035, .16, .16, s * .52, .98, -2.0, DARK); K.box(1.62, .03, .3, 0, .20, 2.12, DARK);
    },
  },
  brick: {                                                             // boxy rally hatch
    w: 1.92, front: 1.98, back: -1.95, wheels: [1.28, -1.28], round: .12, sweepF: .14, sweepB: .05, hump: .03, bulge: .085, box: 5, scoop: .03, bottom: .26, archR: .46, wheelR: .37,
    top: [[-1.95, .98], [-1, 1.0], [.7, .98], [1.5, .92], [1.98, .82]], mid: [[-1.95, .82], [0, .82], [1.98, .68]], plan: [[-1.95, .84], [0, .86], [1.98, .80]],
    roof: [[-1.92, .98], [-1.84, 1.30], [-1.5, 1.45], [-.5, 1.50], [.25, 1.45], [1.0, .96]], roofPanel: [-1.55, .30], cabin: .81, cabinBox: 4.4, tumble: .16, pinch: .05, pillar: [-.35, -1.25], mirror: [.62, 1.06, .97],
    trim(K) {
      for (const [x, r] of [[.60, .11], [.34, .085]]) for (const s of [-1, 1]) K.P.add(new THREE.CylinderGeometry(r, r, .06, 20), WHITE, { rot: [Math.PI / 2, 0, 0], at: [s * x, .68, K.zF + .085 - x * .05], glow: 2.6 });
      K.lay('front', [[-.76, .55], [.76, .55], [.76, .80], [-.76, .80]], DARK, { nx: 12, ny: 3 }); K.lay('front', [[-.62, .30], [.62, .30], [.66, .46], [-.66, .46]], DARK, { nx: 10, ny: 3 });
      K.both('back', [[.58, .66], [.79, .66], [.79, .90], [.58, .90]], RED, { nx: 4, ny: 4, glow: 3 }); plate(K, .62); pipes(K, [.55], .36, .07); doorLines(K, -.40, .70, .42, .92);
      K.box(1.5, .04, .40, 0, 1.53, -1.92, DARK, { rot: [-.12, 0, 0] }); K.box(.5, .09, .42, 0, 1.0, 1.0, DARK); K.box(1.7, .06, .22, 0, .27, 2.02, DARK); for (const s of [-1, 1]) K.box(.10, .30, .02, s * .72, .24, -1.72, '#c21a1a');
    },
  },
  mako: {                                                              // long-nose muscle car
    w: 2.02, front: 2.42, back: -2.25, wheels: [1.52, -1.40], round: .15, sweepF: .16, hump: .07, bulge: .075, haunch: 1.5, box: 3.8, bottom: .22, wheelR: .37, archR: .455,
    top: [[-2.25, .95], [-1.4, 1.0], [-.4, .96], [.6, .94], [1.7, .90], [2.42, .78]], mid: [[-2.25, .74], [-.5, .70], [1.4, .72], [2.42, .62]], plan: [[-2.25, .86], [-1.3, .92], [0, .87], [1.5, .90], [2.42, .85]],
    roof: [[-2.05, .98], [-1.4, 1.14], [-.75, 1.30], [-.25, 1.33], [.10, 1.27], [.80, .94]], roofPanel: [-.85, .06], cabin: .80, mirror: [.36, 1.04, .98],
    trim(K) {
      K.lay('front', [[-.86, .53], [.86, .53], [.86, .74], [-.86, .74]], DARK, { nx: 14, ny: 3 }); for (const s of [-1, 1]) for (const x of [.66, .44]) K.P.add(new THREE.TorusGeometry(.075, .016, 8, 22), WHITE, { at: [s * x, .635, K.zF + .13 - x * .12], glow: 5 });
      K.lay('front', [[-.7, .27], [.7, .27], [.74, .42], [-.74, .42]], DARK, { nx: 10, ny: 3 }); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) K.lay('back', [[s * (.34 + i * .18), .70], [s * (.48 + i * .18), .70], [s * (.48 + i * .18), .84], [s * (.34 + i * .18), .84]], RED, { nx: 2, ny: 2, glow: 3.6 });
      plate(K, .48); pipes(K, [.62, .48], .33, .06); doorLines(K, -.80, .55, .38, .90); for (const s of [-1, 1]) K.lay('top', [[s * .10, -2.1], [s * .34, -2.1], [s * .34, 2.35], [s * .10, 2.35]], '#0a0b0e', { nx: 3, ny: 40, off: .009, paint: .8 });
      K.box(.62, .10, .75, 0, .97, 1.32, DARK); K.box(1.7, .035, .24, 0, 1.03, -2.2, DARK, { rot: [.1, 0, 0] });
    },
  },
  vanta: {                                                             // low wedge supercar
    w: 2.06, front: 2.28, back: -2.2, wheels: [1.42, -1.40], round: .16, sweepF: .42, sweepB: .16, hump: .085, bulge: .085, haunch: 1.7, box: 3, rake: .35, bottom: .17, scoop: .05, wheelR: .365, archR: .45,
    top: [[-2.2, .88], [-1.5, .95], [-.6, .86], [.6, .74], [1.5, .65], [2.28, .53]], mid: [[-2.2, .70], [-.8, .62], [.8, .52], [2.28, .42]], plan: [[-2.2, .92], [-1.3, .95], [0, .86], [1.3, .90], [2.28, .74]],
    roof: [[-2.0, .92], [-1.3, 1.02], [-.5, 1.12], [.10, 1.135], [.50, 1.04], [1.45, .64]], roofPanel: [-.55, .42], cabin: .76, tumble: .32, pinch: .34, mirror: [.92, .84, .97],
    trim(K) {
      K.both('front', [[.46, .47], [.83, .54], [.82, .565], [.44, .495]], WHITE, { glow: 5 }); K.both('front', [[.44, .20], [.84, .23], [.80, .37], [.56, .33]], DARK, { ny: 3 }); K.lay('front', [[-.36, .19], [.36, .19], [.30, .28], [-.30, .28]], DARK, { ny: 2 });
      for (const s of [-1, 1]) { K.lay('back', [[s * .30, .70], [s * .86, .74], [s * .86, .765], [s * .30, .725]], RED, { nx: 8, ny: 1, glow: 6 }); K.lay('back', [[s * .84, .52], [s * .87, .52], [s * .87, .76], [s * .84, .76]], RED, { nx: 1, ny: 5, glow: 6 }); }
      K.lay('back', [[-.82, .22], [.82, .22], [.80, .60], [-.80, .60]], DARK, { nx: 12, ny: 5, off: .008 }); K.P.add(new THREE.CylinderGeometry(.09, .09, .16, 18), '#9ba1ab', { rot: [Math.PI / 2, 0, 0], at: [0, .50, K.zB - .12] });
      for (let i = -3; i <= 3; i++) K.box(.025, .17, .34, i * .2, .22, -2.18, DARK); K.both('side', [[-1.05, .46], [-.38, .40], [-.42, .62], [-.92, .72]], DARK, { nx: 5, ny: 4 }); doorLines(K, -.30, .92, .30, .66);
      K.box(1.86, .035, .34, 0, 1.16, -2.08, DARK, { rot: [.10, 0, 0] }); for (const s of [-1, 1]) { K.box(.03, .27, .20, s * .62, 1.02, -2.05, DARK); K.box(.03, .16, .40, s * .93, 1.15, -2.08, DARK); } K.box(1.8, .03, .34, 0, .16, 2.22, DARK);
      for (let i = 0; i < 4; i++) K.box(.80, .02, .11, 0, .985 - i * .013, -1.05 - i * .2, DARK);
    },
  },
  halo: {                                                              // electric concept car
    w: 2.02, front: 2.2, back: -2.15, wheels: [1.48, -1.46], round: .30, sweepF: .36, sweepB: .26, hump: .05, bulge: .06, box: 2.6, bottom: .18, scoop: .045, wheelR: .385, archR: .45,
    top: [[-2.15, .80], [-1.3, .92], [0, .84], [1.2, .74], [2.2, .56]], mid: [[-2.15, .62], [0, .54], [2.2, .44]], plan: [[-2.15, .82], [-1.4, .93], [0, .88], [1.4, .92], [2.2, .78]],
    roof: [[-2.0, .84], [-1.1, 1.08], [-.2, 1.20], [.45, 1.17], [1.0, 1.0], [1.75, .70]], roofPanel: [-.2, .1], cabin: .78, tumble: .28, pinch: .30,
    trim(K) {
      K.lay('front', [[-.84, .50], [.84, .50], [.84, .525], [-.84, .525]], '#bfeaff', { nx: 24, ny: 1, glow: 7 }); K.both('front', [[.60, .26], [.84, .28], [.84, .505], [.815, .505]], '#bfeaff', { nx: 1, ny: 6, glow: 2 }); K.lay('front', [[-.5, .23], [.5, .23], [.42, .33], [-.42, .33]], DARK, { nx: 8 });
      K.lay('back', [[-.86, .66], [.86, .66], [.86, .69], [-.86, .69]], RED, { nx: 24, ny: 1, glow: 7 }); K.lay('back', [[-.66, .22], [.66, .22], [.72, .40], [-.72, .40]], DARK, { nx: 10, ny: 3 });
      K.both('side', [[-1.0, .27], [1.0, .27], [1.0, .287], [-1.0, .287]], '#66d8ff', { nx: 10, ny: 1, glow: 5 }); doorLines(K, -.75, .80, .34, .74);
    },
  },
  // ---- Luxury ----
  regent: {                                                            // tall, clean luxury SUV with a floating roof
    w: 2.08, front: 2.36, back: -2.40, wheels: [1.52, -1.46], round: .16, sweepF: .24, sweepB: .12, hump: .02, bulge: .05, box: 4.6, bottom: .32, scoop: .03, archR: .48, wheelR: .42,
    top: [[-2.4, 1.10], [-1.2, 1.12], [.6, 1.12], [1.5, 1.08], [2.36, .94]], mid: [[-2.4, .92], [0, .90], [2.36, .78]], plan: [[-2.4, .90], [-1, .95], [1.4, .94], [2.36, .85]],
    roof: [[-2.36, 1.12], [-2.22, 1.48], [-1.8, 1.68], [-.6, 1.75], [.3, 1.70], [1.38, 1.06]], roofPanel: [-1.95, .34], roofColor: '#0b0d12', cabin: .90, cabinBox: 4, tumble: .17, pinch: .08, pillar: [-.05, -1.15], mirror: [.80, 1.22, 1.05],
    trim(K) {
      K.both('front', [[.52, .84], [.92, .86], [.92, .895], [.52, .875]], WHITE, { glow: 4.5 }); K.both('front', [[.60, .77], [.90, .79], [.90, .815], [.60, .795]], WHITE, { glow: 1.6 }); slats(K, .46, .72, .90, 5); K.lay('front', [[-.78, .40], [.78, .40], [.70, .58], [-.70, .58]], DARK, { nx: 12, ny: 3 });
      K.lay('back', [[-.90, .90], [.90, .90], [.90, .925], [-.90, .925]], RED, { nx: 18, ny: 1, glow: 5 }); K.both('back', [[.66, .82], [.92, .82], [.92, .93], [.66, .93]], '#b00d18', { ny: 2, glow: 1.6 }); plate(K, .66); K.lay('back', [[-.8, .36], [.8, .36], [.74, .52], [-.74, .52]], DARK, { nx: 10, ny: 2 });
      doorLines(K, -.05, 1.0, .46, 1.06); doorLines(K, -1.12, -.06, .46, 1.06); chromeLine(K, -2.0, 1.2, 1.045); K.both('side', [[-1.05, .40], [1.05, .40], [1.05, .455], [-1.05, .455]], '#aeb6c2', { nx: 10, ny: 1, paint: .5 }); pipes(K, [.62], .42, .06);
    },
  },
  sovereign: {                                                         // enormous chauffeur SUV
    w: 2.18, front: 2.72, back: -2.75, wheels: [1.80, -1.66], round: .11, sweepF: .14, sweepB: .05, hump: .015, bulge: .04, box: 6, bottom: .34, archR: .51, wheelR: .45,
    top: [[-2.75, 1.22], [0, 1.24], [1.7, 1.22], [2.72, 1.12]], mid: [[-2.75, 1.0], [0, 1.0], [2.72, .92]], plan: [[-2.75, .98], [0, 1.0], [2.72, .93]],
    roof: [[-2.72, 1.22], [-2.64, 1.70], [-2.3, 1.88], [-.6, 1.93], [.6, 1.88], [1.50, 1.20]], roofPanel: [-2.35, .62], cabin: .96, cabinBox: 5.5, tumble: .11, pinch: .03, pillar: [.12, -.98, -2.05], mirror: [.98, 1.34, 1.13],
    trim(K) {
      slats(K, .62, .66, 1.06, 9, CHROME); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) K.lay('front', [[s * .74, .74 + i * .115], [s * .90, .74 + i * .115], [s * .90, .815 + i * .115], [s * .74, .815 + i * .115]], WHITE, { nx: 3, ny: 1, glow: 3.6 - i * .5 }); K.lay('front', [[-.86, .42], [.86, .42], [.86, .56], [-.86, .56]], DARK, { nx: 12, ny: 2 });
      for (const s of [-1, 1]) for (let i = 0; i < 5; i++) K.lay('back', [[s * .86, .70 + i * .10], [s * .93, .70 + i * .10], [s * .93, .775 + i * .10], [s * .86, .775 + i * .10]], RED, { nx: 2, ny: 1, glow: 3.4 }); plate(K, .72); K.lay('back', [[-.72, 1.02], [.72, 1.02], [.72, 1.055], [-.72, 1.055]], CHROME, { nx: 10, ny: 1, paint: .6 });
      doorLines(K, .10, 1.20, .50, 1.16); doorLines(K, -1.0, .09, .50, 1.16); chromeLine(K, -2.4, 1.3, 1.15); chromeLine(K, -1.3, 1.3, .50); for (const s of [-1, 1]) { K.box(.05, .05, 2.6, s * .74, 1.96, -.85, '#8f96a2', { paint: .5 }); K.box(.22, .05, 2.0, s * 1.04, .40, .05, '#23262d'); }
    },
  },
  monarch: {                                                           // long two-tone limousine
    w: 2.02, front: 2.70, back: -2.62, wheels: [1.82, -1.62], round: .14, sweepF: .16, sweepB: .10, hump: .03, bulge: .035, haunch: 1.4, box: 4, bottom: .25, wheelR: .40, archR: .455,
    top: [[-2.62, .94], [-1.9, 1.04], [-.4, 1.04], [1.0, 1.03], [2.1, 1.0], [2.70, .92]], mid: [[-2.62, .78], [0, .78], [2.70, .74]], plan: [[-2.62, .82], [-1.3, .92], [1.6, .92], [2.70, .83]],
    roof: [[-2.05, 1.03], [-1.55, 1.26], [-.85, 1.46], [.10, 1.49], [.55, 1.42], [1.22, 1.02]], roofPanel: [-1.05, .42], roofColor: '#b9bfca', cabin: .84, cabinBox: 3.2, tumble: .2, pinch: .10, pillar: [-.30], mirror: [.84, 1.14, .98],
    trim(K) {
      K.lay('top', [[-.60, 1.25], [.60, 1.25], [.50, 2.66], [-.50, 2.66]], '#b9bfca', { nx: 8, ny: 16, off: .010, paint: .85 }); slats(K, .46, .58, .90, 7, CHROME); K.both('front', [[.52, .76], [.84, .76], [.84, .86], [.52, .86]], WHITE, { ny: 2, glow: 3.4 }); K.lay('front', [[-.78, .34], [.78, .34], [.78, .42], [-.78, .42]], CHROME, { nx: 12, ny: 1, paint: .6 });
      K.both('back', [[.66, .66], [.80, .66], [.80, .88], [.66, .88]], RED, { nx: 2, ny: 4, glow: 3 }); plate(K, .56); K.lay('back', [[-.80, .36], [.80, .36], [.80, .43], [-.80, .43]], CHROME, { nx: 12, ny: 1, paint: .6 }); pipes(K, [.5], .31, .05);
      doorLines(K, -.28, .98, .36, .98); doorLines(K, -1.50, -.29, .36, .98); chromeLine(K, -2.1, 2.4, .86); chromeLine(K, -1.15, 1.3, .33);
    },
  },
  aurelia: {                                                           // front-engined grand tourer
    w: 2.0, front: 2.42, back: -2.12, wheels: [1.52, -1.34], round: .24, sweepF: .36, sweepB: .20, hump: .075, bulge: .075, haunch: 1.8, box: 2.8, rake: -.08, bottom: .20, scoop: .045, wheelR: .385, archR: .45,
    top: [[-2.12, .88], [-1.45, .97], [-.7, .92], [.5, .88], [1.6, .84], [2.42, .66]], mid: [[-2.12, .70], [-.7, .62], [1.4, .66], [2.42, .50]], plan: [[-2.12, .84], [-1.3, .93], [-.1, .84], [1.5, .90], [2.42, .74]],
    roof: [[-1.95, .90], [-1.3, 1.10], [-.75, 1.23], [-.30, 1.26], [.05, 1.20], [.82, .88]], roofPanel: [-.85, .0], cabin: .76, tumble: .28, pinch: .24, mirror: [.38, 1.0, .96],
    trim(K) {
      K.lay('front', [[-.50, .32], [.50, .32], [.44, .60], [-.44, .60]], DARK, { nx: 12, ny: 4 }); for (let i = 0; i < 7; i++) K.lay('front', [[-.42 + i * .13, .34], [-.405 + i * .13, .34], [-.405 + i * .13, .58], [-.42 + i * .13, .58]], CHROME, { nx: 1, ny: 3, off: .025, paint: .6 });
      K.both('front', [[.56, .60], [.80, .70], [.79, .735], [.55, .64]], WHITE, { glow: 4.5 }); K.both('back', [[.42, .72], [.80, .76], [.80, .80], [.42, .76]], RED, { ny: 1, glow: 5 }); K.lay('back', [[-.72, .22], [.72, .22], [.66, .42], [-.66, .42]], DARK, { nx: 10, ny: 3 }); plate(K, .50); pipes(K, [.54, .40], .34, .055);
      doorLines(K, -.62, .56, .36, .86); K.both('side', [[.72, .62], [1.0, .60], [1.0, .74], [.78, .72]], DARK, { nx: 3, ny: 2 }); chromeLine(K, .70, 1.02, .67); for (const s of [-1, 1]) K.lay('top', [[s * .24, .95], [s * .40, .95], [s * .34, 1.5], [s * .26, 1.5]], DARK, { nx: 2, ny: 5, off: .01 });
    },
  },
  duchess: {                                                           // sixties fastback, all chrome and curves
    w: 1.78, front: 2.16, back: -2.12, wheels: [1.30, -1.26], round: .24, sweepF: .22, sweepB: .16, hump: .07, bulge: .055, haunch: 1.4, box: 2.4, bottom: .26, wheelR: .345, archR: .40,
    top: [[-2.12, .74], [-1.4, .92], [-.4, .92], [.6, .92], [1.4, .90], [2.16, .74]], mid: [[-2.12, .62], [0, .66], [2.16, .60]], plan: [[-2.12, .66], [-1.2, .82], [0, .80], [1.3, .80], [2.16, .62]],
    roof: [[-1.85, .86], [-1.3, 1.08], [-.75, 1.23], [-.25, 1.28], [.08, 1.22], [.58, .92]], roofPanel: [-.85, .0], cabin: .69, tumble: .26, pinch: .24, mirror: [.42, 1.02, .82],
    trim(K) {
      for (const s of [-1, 1]) { K.P.add(new THREE.SphereGeometry(.105, 16, 10), WHITE, { at: [s * .50, .70, K.zF + .06], glow: 1.7, crease: 0 }); K.P.add(new THREE.TorusGeometry(.115, .02, 8, 22), CHROME, { at: [s * .50, .70, K.zF + .11], paint: .7 }); K.P.add(new THREE.SphereGeometry(.06, 12, 8), RED, { at: [s * .46, .60, K.zB - .15], glow: 3, crease: 0 }); K.box(.05, .16, .05, s * .30, .42, K.zF + .28, CHROME, { paint: .7 }); K.box(.05, .16, .05, s * .30, .44, K.zB - .25, CHROME, { paint: .7 }); }
      const g = new THREE.SphereGeometry(.26, 18, 8); g.scale(1, .42, .22); K.P.add(g, DARK, { at: [0, .56, K.zF + .16], crease: 0 }); K.box(.44, .012, .03, 0, .56, K.zF + .22, CHROME, { paint: .7 }); K.box(1.24, .06, .07, 0, .40, K.zF + .24, CHROME, { paint: .7 }); K.box(1.20, .06, .07, 0, .42, K.zB - .21, CHROME, { paint: .7 });
      plate(K, .50); pipes(K, [.30], .28, .035); doorLines(K, -.52, .50, .36, .88); chromeLine(K, -1.5, 1.5, .58); chromeLine(K, -.86, .86, .29);
    },
  },
  // ---- Rough stuff ----
  bastion: {                                                           // square-cut off-roader
    w: 2.02, front: 2.12, back: -2.10, wheels: [1.36, -1.32], round: .06, sweepF: .04, sweepB: .02, hump: 0, bulge: .02, box: 10, bottom: .46, scoop: .01, archR: .54, wheelR: .47,
    top: [[-2.10, 1.24], [.7, 1.24], [2.12, 1.20]], mid: [[-2.10, 1.10], [2.12, 1.08]], plan: [[-2.10, .90], [2.12, .88]],
    roof: [[-2.08, 1.24], [-2.05, 1.86], [-1.95, 1.94], [-.6, 1.96], [.52, 1.93], [.98, 1.22]], roofPanel: [-1.95, .54], cabin: .89, cabinBox: 9, tumble: .06, pinch: 0, pillar: [-.22, -1.15], mirror: [.72, 1.36, 1.04],
    trim(K) {
      K.lay('front', [[-.80, .84], [.80, .84], [.80, 1.12], [-.80, 1.12]], DARK, { nx: 12, ny: 3 }); for (const s of [-1, 1]) { K.box(.24, .20, .05, s * .62, .98, K.zF + .08, WHITE, { glow: 2.4 }); K.box(.05, .26, .16, s * .84, .98, K.zB - .03, RED, { glow: 2.6 }); for (const z of [1.36, -1.32]) K.box(.13, .05, 1.16, s * .98, .985, z, '#15171c'); K.box(.16, .06, 1.7, s * 1.02, .46, .02, '#15171c'); K.box(.04, .04, 2.4, s * .72, 2.05, -.75, '#15171c'); }
      for (let i = 0; i < 5; i++) K.box(1.44, .03, .05, 0, 2.05, .3 - i * .52, '#15171c'); K.box(1.5, .10, .08, 0, 2.06, .58, '#fff1cf', { glow: 3 }); K.box(1.95, .20, .16, 0, .56, K.zF + .10, '#15171c'); K.box(1.95, .18, .12, 0, .58, K.zB - .08, '#15171c');
      K.P.add(new THREE.CylinderGeometry(.40, .40, .24, 24), '#101216', { rot: [Math.PI / 2, 0, 0], at: [.12, 1.18, K.zB - .20] }).add(new THREE.CylinderGeometry(.24, .24, .26, 24), '#5a606b', { rot: [Math.PI / 2, 0, 0], at: [.12, 1.18, K.zB - .20], paint: .3 }); K.box(.34, .12, .03, -.62, .72, K.zB - .06, '#cfcbb8', { glow: .18 }); doorLines(K, -.20, .82, .62, 1.18); doorLines(K, -1.12, -.21, .62, 1.18); K.box(.10, .9, .10, .92, 1.75, .75, '#15171c');
    },
  },
  drover: {                                                            // full-size pickup
    w: 2.12, front: 2.70, back: -2.75, wheels: [1.78, -1.66], round: .08, sweepF: .08, sweepB: .02, hump: .01, bulge: .05, box: 7, bottom: .42, archR: .53, wheelR: .46,
    top: [[-2.75, 1.16], [0, 1.18], [1.5, 1.20], [2.70, 1.12]], mid: [[-2.75, 1.0], [0, 1.0], [2.70, .94]], plan: [[-2.75, .94], [0, .95], [2.70, .90]],
    roof: [[-.92, 1.16], [-.86, 1.60], [-.66, 1.82], [.0, 1.87], [.66, 1.82], [1.40, 1.18]], roofPanel: [-.70, .68], cabin: .91, cabinBox: 5, tumble: .13, pinch: .02, pillar: [.22], mirror: [.98, 1.32, 1.12],
    trim(K) {
      K.lay('top', [[-.84, -2.64], [.84, -2.64], [.84, -1.02], [-.84, -1.02]], '#0a0b0e', { nx: 8, ny: 10, off: .012 }); slats(K, .56, .66, 1.02, 3, CHROME); K.both('front', [[.62, .74], [.92, .74], [.92, 1.02], [.62, 1.02]], WHITE, { nx: 3, ny: 3, glow: 2.4 }); K.box(1.9, .17, .14, 0, .56, K.zF + .10, CHROME, { paint: .6 }); K.box(1.9, .15, .16, 0, .56, K.zB - .10, CHROME, { paint: .6 });
      K.both('back', [[.76, .74], [.89, .74], [.89, 1.10], [.76, 1.10]], RED, { nx: 2, ny: 4, glow: 2.8 }); plate(K, .66); doorLines(K, .24, 1.22, .56, 1.12); doorLines(K, -.80, .23, .56, 1.12); for (const s of [-1, 1]) { K.box(.07, .07, 1.4, s * .66, 1.92, -.02, '#15171c'); K.box(.06, .62, .06, s * .74, 1.48, -1.06, CHROME, { paint: .5 }); } K.box(1.54, .06, .06, 0, 1.80, -1.06, CHROME, { paint: .5 }); for (const x of [-.5, 0, .5]) K.box(.22, .12, .10, x, 1.92, -1.02, '#fff1cf', { glow: 2 });
    },
  },
  // ---- Exotic and legend ----
  kestrel: {                                                           // track-only hypercar
    w: 2.06, front: 2.34, back: -2.30, wheels: [1.46, -1.42], round: .18, sweepF: .46, sweepB: .22, hump: .13, bulge: .10, haunch: 1.35, box: 2.6, rake: .20, bottom: .13, scoop: .09, wheelR: .37, archR: .435,
    top: [[-2.30, .74], [-1.5, .82], [-.5, .76], [.6, .66], [1.5, .56], [2.34, .44]], mid: [[-2.30, .56], [-.6, .46], [1, .44], [2.34, .34]], plan: [[-2.30, .86], [-1.4, .93], [-.1, .72], [1.45, .88], [2.34, .72]],
    roof: [[-2.05, .76], [-1.2, .96], [-.4, 1.09], [.15, 1.11], [.55, 1.01], [1.42, .58]], roofPanel: [-.40, .35], cabin: .60, tumble: .34, pinch: .40, mirror: [.92, .90, .84],
    trim(K) {
      K.both('front', [[.50, .42], [.72, .47], [.70, .515], [.52, .465]], WHITE, { glow: 5.5 }); K.lay('front', [[-.40, .17], [.40, .17], [.30, .30], [-.30, .30]], DARK, { nx: 8 }); K.box(1.98, .03, .46, 0, .11, 2.32, DARK); for (const s of [-1, 1]) { K.box(.03, .20, .46, s * .98, .20, 2.30, DARK); K.box(.05, .42, .5, s * .52, .95, -2.05, DARK); K.box(.04, .26, .52, s * .98, 1.15, -2.24, DARK); for (let i = 0; i < 4; i++) K.lay('back', [[s * (.50 + i * .10), .60], [s * (.57 + i * .10), .60], [s * (.57 + i * .10), .69], [s * (.50 + i * .10), .69]], RED, { nx: 1, ny: 1, glow: 6 }); }
      K.box(1.96, .04, .46, 0, 1.20, -2.24, DARK, { rot: [.12, 0, 0] }); K.box(.05, .34, 1.5, 0, .98, -1.45, DARK); K.lay('back', [[-.80, .18], [.80, .18], [.76, .52], [-.76, .52]], DARK, { nx: 12, ny: 4 }); for (let i = -4; i <= 4; i++) K.box(.02, .20, .42, i * .18, .20, -2.32, DARK); for (const s of [-1, 1]) K.P.add(new THREE.CylinderGeometry(.07, .07, .16, 16), '#b98a52', { rot: [Math.PI / 2, 0, 0], at: [s * .10, .56, K.zB - .14], paint: .4 });
      K.both('side', [[-.95, .26], [-.05, .22], [-.10, .52], [-.80, .58]], DARK, { nx: 6, ny: 4 });
    },
  },
  nocturne: {                                                          // the one nobody has seen in daylight
    w: 2.08, front: 2.38, back: -2.28, wheels: [1.56, -1.50], round: .10, sweepF: .20, sweepB: .10, hump: .02, bulge: .03, box: 2.1, rake: .30, bottom: .16, scoop: .10, wheelR: .40, archR: .455,
    top: [[-2.28, .92], [-1.2, .94], [0, .82], [2.38, .50]], mid: [[-2.28, .62], [0, .56], [2.38, .44]], plan: [[-2.28, .92], [0, .94], [2.38, .80]],
    roof: [[-2.2, .92], [-1.2, 1.12], [-.15, 1.20], [.1, 1.19], [.4, 1.12], [1.85, .58]], roofPanel: [-1.3, -.15], cabin: .78, cabinBox: 2.1, tumble: .40, pinch: .22,
    trim(K) {
      K.lay('front', [[-.92, .45], [.92, .45], [.92, .465], [-.92, .465]], '#c99cff', { nx: 26, ny: 1, glow: 9 }); K.lay('back', [[-.94, .74], [.94, .74], [.94, .757], [-.94, .757]], '#ff2a6a', { nx: 26, ny: 1, glow: 9 }); K.both('side', [[-1.05, .30], [1.05, .30], [1.05, .315], [-1.05, .315]], '#9a5cff', { nx: 12, ny: 1, glow: 7 });
      K.lay('back', [[-.80, .20], [.80, .20], [.88, .60], [-.88, .60]], DARK, { nx: 12, ny: 4 }); K.lay('front', [[-.70, .18], [.70, .18], [.80, .34], [-.80, .34]], DARK, { nx: 12, ny: 2 }); for (let i = 0; i < 6; i++) K.lay('back', [[-.42 + i * .15, .30], [-.33 + i * .15, .30], [-.33 + i * .15, .40], [-.42 + i * .15, .40]], '#9a5cff', { nx: 1, ny: 1, off: .02, glow: 3 });
    },
  },
  pixel: {                                                             // tiny electric city car
    w: 1.58, front: 1.32, back: -1.28, wheels: [.92, -.90], round: .22, sweepF: .22, sweepB: .14, hump: .02, bulge: .05, box: 3, bottom: .24, wheelR: .31, archR: .365,
    top: [[-1.28, .96], [0, .94], [.8, .90], [1.32, .76]], mid: [[-1.28, .74], [1.32, .58]], plan: [[-1.28, .70], [0, .74], [1.32, .64]],
    roof: [[-1.28, .96], [-1.16, 1.32], [-.8, 1.50], [-.1, 1.55], [.35, 1.46], [1.02, .88]], roofPanel: [-.85, .30], roofColor: '#eef2f6', cabin: .71, cabinBox: 3.4, pinch: .05, tumble: .16, pillar: [-.55], mirror: [.62, 1.06, .82],
    trim(K) { for (const s of [-1, 1]) { K.P.add(new THREE.TorusGeometry(.10, .022, 8, 22), WHITE, { at: [s * .46, .66, K.zF + .10], glow: 4 }); K.P.add(new THREE.TorusGeometry(.085, .02, 8, 20), RED, { at: [s * .50, .78, K.zB - .10], glow: 4 }); } K.lay('front', [[-.34, .32], [.34, .32], [.30, .42], [-.30, .42]], DARK, { nx: 8 }); plate(K, .50); doorLines(K, -.50, .62, .38, .90); },
  },
  // ---- Police ----
  cop: {
    lite: 1, w: 1.92, front: 2.26, back: -2.25, wheels: [1.42, -1.42], round: .16, sweepF: .22, hump: .04, bulge: .05, box: 3.6, bottom: .23, color: '#0a0d14', roofColor: '#aab1bb',
    top: [[-2.25, .96], [-1.4, 1.02], [0, .97], [1.0, .93], [1.8, .86], [2.26, .72]], mid: [[-2.25, .78], [0, .72], [2.26, .56]], plan: [[-2.25, .82], [0, .86], [1.4, .87], [2.26, .77]],
    roof: [[-1.75, 1.0], [-1.25, 1.24], [-.6, 1.42], [0, 1.43], [.4, 1.36], [1.12, .92]], roofPanel: [-.75, .30], cabin: .80, pillar: [-.15], mirror: [.70, 1.04, .94],
    trim(K) {
      K.both('front', [[.42, .62], [.80, .64], [.78, .745], [.48, .715]], WHITE, { glow: 2.6 }); K.lay('front', [[-.60, .30], [.60, .30], [.62, .52], [-.62, .52]], DARK, { nx: 10, ny: 3 }); K.both('back', [[.40, .74], [.78, .74], [.78, .85], [.40, .85]], RED, { ny: 2, glow: 3 }); plate(K, .55);
      K.both('side', [[-.95, .30], [.78, .30], [.80, .90], [-.95, .93]], '#aab1bb', { nx: 12, ny: 7, off: .009, paint: 0 }); K.both('side', [[-.95, .60], [.79, .60], [.79, .68], [-.95, .68]], '#2f6dff', { nx: 10, ny: 1, off: .016, glow: .8 }); doorLines(K, -.12, .74, .34, .90);
      K.box(1.20, .05, .30, 0, 1.45, -.15, '#101318'); for (const s of [-1, 1]) { K.box(.52, .12, .26, s * .32, 1.52, -.15, s < 0 ? '#ff1028' : '#1a56ff', { glow: 6, flash: s < 0 ? 1 : 2 }); K.box(.16, .05, .05, s * .24, .60, K.zF + .16, s < 0 ? '#ff1028' : '#1a56ff', { glow: 5, flash: s < 0 ? 2 : 1 }); K.box(.05, .42, .06, s * .38, .56, K.zF + .24, '#14171c'); }
      for (const y of [.40, .74]) K.box(1.05, .06, .06, 0, y, K.zF + .24, '#14171c');
    },
  },
  suv: {
    lite: 1, w: 2.12, front: 2.42, back: -2.45, wheels: [1.55, -1.52], round: .10, sweepF: .12, sweepB: .04, hump: .02, bulge: .06, box: 5.5, bottom: .34, archR: .50, wheelR: .42, color: '#090b10', roofColor: '#090b10',
    top: [[-2.45, 1.20], [0, 1.20], [1.4, 1.17], [2.42, 1.04]], mid: [[-2.45, 1.0], [0, .98], [2.42, .84]], plan: [[-2.45, .96], [0, .96], [2.42, .90]],
    roof: [[-2.42, 1.2], [-2.34, 1.66], [-2.0, 1.82], [-.6, 1.86], [.5, 1.80], [1.30, 1.16]], roofPanel: [-2.0, .5], cabin: .92, cabinBox: 5, tumble: .12, pinch: .03, pillar: [-.1, -1.3], mirror: [.85, 1.28, 1.07],
    trim(K) {
      K.both('front', [[.54, .84], [.86, .84], [.86, .98], [.54, .98]], WHITE, { ny: 2, glow: 2.8 }); K.lay('front', [[-.48, .60], [.48, .60], [.48, .98], [-.48, .98]], '#0d0f13', { ny: 4 }); K.both('back', [[.68, .78], [.90, .78], [.90, 1.08], [.68, 1.08]], RED, { nx: 3, ny: 4, glow: 3 });
      K.both('side', [[-2.0, .90], [1.9, .88], [1.9, .97], [-2.0, .99]], '#dfe5ee', { nx: 20, ny: 1, off: .012 });
      for (const s of [-1, 1]) { K.box(.55, .13, .28, s * .36, 1.96, .1, s < 0 ? '#ff1028' : '#1a56ff', { glow: 6, flash: s < 0 ? 1 : 2 }); K.box(.07, .74, .07, s * .55, .78, 2.66, '#191c22'); K.box(.03, .05, 3, s * .8, 1.92, -.9, '#191c22'); } for (const y of [.52, .82, 1.12]) K.box(1.7, .08, .08, 0, y, 2.66, '#191c22');
    },
  },
  // ---- Traffic ----
  sedan: {
    lite: 1, w: 1.86, front: 2.2, back: -2.2, wheels: [1.38, -1.38], round: .18, sweepF: .24, hump: .035, bulge: .035, box: 3.2, bottom: .24,
    top: [[-2.2, .98], [-1.4, 1.02], [0, .96], [1.0, .92], [2.2, .70]], mid: [[-2.2, .76], [0, .72], [2.2, .55]], plan: [[-2.2, .80], [0, .85], [1.4, .85], [2.2, .74]],
    roof: [[-1.9, 1.0], [-1.2, 1.28], [-.5, 1.42], [.05, 1.42], [.45, 1.33], [1.2, .90]], roofPanel: [-.65, .30], cabin: .79, pillar: [-.15], mirror: [.74, 1.03, .92],
    trim(K) { K.both('front', [[.42, .60], [.79, .66], [.78, .74], [.46, .69]], WHITE, { glow: 2.6 }); K.lay('front', [[-.55, .32], [.55, .32], [.42, .56], [-.42, .56]], DARK, { ny: 3 }); K.lay('back', [[-.78, .76], [.78, .76], [.78, .84], [-.78, .84]], RED, { nx: 14, glow: 2.4 }); plate(K, .55); doorLines(K, -.12, .74, .34, .90); },
  },
  hatch: {
    lite: 1, w: 1.80, front: 1.85, back: -1.85, wheels: [1.20, -1.20], round: .22, sweepF: .28, hump: .03, bulge: .04, box: 2.8, bottom: .26,
    top: [[-1.85, 1.0], [0, 1.0], [.9, .96], [1.85, .74]], mid: [[-1.85, .80], [0, .76], [1.85, .58]], plan: [[-1.85, .78], [0, .82], [1.85, .70]],
    roof: [[-1.88, 1.0], [-1.72, 1.30], [-1.2, 1.46], [-.4, 1.52], [.3, 1.44], [1.15, .92]], roofPanel: [-1.25, .30], cabin: .77, cabinBox: 3.2, pinch: .06, pillar: [-.3], mirror: [.72, 1.06, .90],
    trim(K) { K.both('front', [[.42, .60], [.74, .66], [.70, .80], [.44, .72]], WHITE, { ny: 3, glow: 2.2 }); K.lay('front', [[-.5, .32], [.5, .32], [.46, .50], [-.46, .50]], DARK, { ny: 3 }); K.both('back', [[.56, .72], [.74, .72], [.74, .96], [.60, .96]], RED, { nx: 3, ny: 4, glow: 2.4 }); plate(K, .60); doorLines(K, -.34, .72, .38, .94); },
  },
  van: {
    lite: 1, w: 2.04, front: 2.4, back: -2.5, wheels: [1.60, -1.58], round: .10, sweepF: .14, sweepB: .02, hump: 0, bulge: .03, box: 7, bottom: .30, archR: .46, wheelR: .37,
    top: [[-2.5, 2.10], [.7, 2.12], [1.15, 2.02], [1.72, 1.28], [2.0, 1.12], [2.4, .96]], mid: [[-2.5, 1.7], [.7, 1.7], [1.72, 1.0], [2.4, .74]], plan: [[-2.5, .95], [0, .97], [2.4, .86]], mirror: [1.35, 1.36, 1.10],
    trim(K) {
      K.lay('top', [[-.74, 1.16], [.74, 1.16], [.80, 1.72], [-.80, 1.72]], '#05080d', { nx: 10, ny: 8, paint: .9 }); K.both('side', [[.55, 1.16], [1.42, 1.16], [1.10, 1.76], [.55, 1.76]], '#05080d', { nx: 5, ny: 5, paint: .9 }); K.both('front', [[.52, .74], [.82, .74], [.82, .90], [.52, .90]], WHITE, { ny: 2, glow: 2.4 });
      K.lay('front', [[-.44, .42], [.44, .42], [.44, .82], [-.44, .82]], DARK, { ny: 3 }); K.both('back', [[.78, .8], [.90, .8], [.90, 1.2], [.78, 1.2]], RED, { nx: 1, ny: 4, glow: 2.6 }); K.lay('back', [[-.01, .5], [.01, .5], [.01, 1.95], [-.01, 1.95]], '#020203', { nx: 1, ny: 6 }); plate(K, .56); doorLines(K, .40, 1.46, .5, 1.6);
    },
  },
  truck: {                                                             // the cash truck
    lite: 1, w: 2.30, front: 2.9, back: -2.95, wheels: [1.95, -1.75], round: .08, sweepF: .08, sweepB: 0, hump: 0, bulge: .02, box: 9, bottom: .40, archR: .56, wheelR: .47, color: '#3f4a3c',
    top: [[-2.95, 2.55], [1.0, 2.55], [1.05, 2.30], [1.9, 2.22], [2.15, 1.50], [2.9, 1.34]], mid: [[-2.95, 2.1], [1.0, 2.1], [1.9, 1.8], [2.9, 1.0]], plan: [[-2.95, 1.10], [2.9, 1.02]], mirror: [1.95, 1.7, 1.25],
    trim(K) {
      K.lay('top', [[-.8, 1.88], [.8, 1.88], [.86, 2.14], [-.86, 2.14]], '#05080d', { nx: 8, ny: 6, paint: .9 }); K.both('side', [[1.2, 1.5], [1.85, 1.5], [1.75, 2.0], [1.2, 2.0]], '#05080d', { nx: 4, ny: 4, paint: .9 }); K.both('front', [[.62, .96], [.92, .96], [.92, 1.16], [.62, 1.16]], WHITE, { ny: 2, glow: 3 }); K.lay('front', [[-.5, .7], [.5, .7], [.5, 1.2], [-.5, 1.2]], DARK, { ny: 4 });
      K.both('side', [[-2.8, 1.12], [.9, 1.12], [.9, 1.42], [-2.8, 1.42]], '#ffd166', { nx: 18, ny: 1, glow: .9 }); K.both('back', [[.84, .8], [1.0, .8], [1.0, 1.2], [.84, 1.2]], RED, { nx: 1, ny: 3, glow: 3 }); K.lay('back', [[-.62, .9], [.62, .9], [.62, 2.2], [-.62, 2.2]], '#59634f', { nx: 4, ny: 5, off: .02 }); K.P.add(new THREE.TorusGeometry(.2, .035, 8, 22), '#c9ced6', { at: [0, 1.55, K.zB - .14] });
      K.box(2.2, .14, .14, 0, .62, 3.06, '#20242b'); for (const x of [-.7, 0, .7]) K.box(.16, .10, .10, x, 2.62, .9, '#ffb020', { glow: 5 });
    },
  },
};
MODELS.taxi = { ...MODELS.sedan, trim(K) { MODELS.sedan.trim(K); K.box(.66, .17, .24, 0, 1.52, -.2, '#ffdd88', { glow: 2.6 }); K.both('side', [[-1.2, .70], [1.0, .70], [1.0, .76], [-1.2, .76]], '#0b0c10', { nx: 14, ny: 1 }); } };

function wheelGeo() {
  const P = new Parts(), q = [0, 0, Math.PI / 2];
  const pr = [[.62, -.125], [.90, -.128], [.975, -.10], [1, -.06], [1, .06], [.975, .10], [.90, .128], [.62, .125]].map(([r, y]) => new THREE.Vector2(r, y));
  P.add(new THREE.LatheGeometry(pr, isTouch ? 16 : 26), '#08080a', { rot: q, crease: .7 });
  for (const s of [-1, 1]) {
    P.add(new THREE.CylinderGeometry(.66, .66, .01, 26), '#0c0d10', { rot: q, at: [s * .070, 0, 0] });
    P.add(new THREE.CylinderGeometry(.44, .44, .02, 24), '#6b6f78', { rot: q, at: [s * .078, 0, 0], paint: .3 });                    // brake disc
    P.add(new THREE.TorusGeometry(.655, .035, 5, isTouch ? 14 : 24), '#565b66', { rot: [0, Math.PI / 2, 0], at: [s * .118, 0, 0], paint: .4 });
    P.add(new THREE.CylinderGeometry(.11, .13, .03, 14), '#565b66', { rot: q, at: [s * .122, 0, 0], paint: .4 });
    for (let i = 0; i < 5; i++) for (const w of [-.13, .13]) { const g = new THREE.BoxGeometry(.028, .56, .055); g.translate(s * .116, .36, 0); g.rotateX(i * Math.PI * .4 + w); P.add(g, '#565b66', { crease: 0, paint: .4 }); }
  }
  return P.build();
}

const MASS = { cop: 1, suv: 2.1, sedan: .85, hatch: .75, taxi: .85, van: 1.3, truck: 4.5 };
const COUNT = { cop: 24, suv: 10, sedan: 40, hatch: 40, taxi: 16, van: 26, truck: 2 };

// Draws every car on screen in a handful of draw calls
class Fleet {
  constructor(scene, env) {
    this.scene = scene; this.kinds = {}; this.dims = {}; this.env = env;
    for (const k in COUNT) this.make(k);
    this.wheels = new Swarm(scene, wheelGeo(), this.mat(null), 640);
    const sg = new THREE.PlaneGeometry(2.9, 5.3); sg.rotateX(-Math.PI / 2);
    this.shadow = new THREE.InstancedMesh(sg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);}',
      fragmentShader: 'varying vec2 u;void main(){vec2 a=abs(u);float d=smoothstep(1.,.42,a.x)*smoothstep(1.,.66,a.y);gl_FragColor=vec4(0.,0.,.01,d*.93);}',
    }), 150);
    this.shadow.frustumCulled = false; this.shadow.layers.set(1); this.shadow.renderOrder = 2; scene.add(this.shadow);
    this.base = new THREE.Matrix4(); this.tmp = new THREE.Matrix4(); this.bodyM = new THREE.Matrix4();
  }
  mat(arch) { return cityMaterial({ roughness: .5, metalness: .25, envMap: this.env, envMapIntensity: 1.0 }, { gloss: true, arch }); }
  make(k) { if (this.kinds[k]) return; const g = buildCar(MODELS[k]); this.dims[k] = g.userData.wheel; this.kinds[k] = new Swarm(this.scene, g, this.mat(g.userData.arch), COUNT[k] || 7); }
  draw(cars, px, pz) {
    for (const k in this.kinds) this.kinds[k].begin();
    this.wheels.begin(); let sh = 0;
    for (const c of cars) {
      if (c.hidden) continue; const far = Math.abs(c.x - px) + Math.abs(c.z - pz); if (far > 330) continue;
      this.make(c.kind);
      this.base.copy(place(c.x, c.y, c.z, c.h, c.pitch || 0, c.lift ? c.roll : (c.roll || 0) * .25));
      if (c.lift) this.base.multiply(this.tmp.makeTranslation(0, -c.lift, 0));               // tumble around the middle, not the tyres
      this.bodyM.copy(this.base); if (!c.lift) this.bodyM.multiply(place(0, c.bob || 0, 0, 0, c.squat || 0, (c.roll || 0) * .9)); // the body leans on its springs, the wheels stay planted
      this.kinds[c.kind].put(this.bodyM, c.color);
      const [z1, z2, wx, wr] = this.dims[c.kind]; c.spin = (c.spin || 0) + (c.vf || 0) * (this.dt || 0) / wr;
      if (far < (isTouch ? 55 : 120)) for (let i = 0; i < 4; i++) {
        const f = i < 2, s = i % 2 ? 1 : -1; const m = place(s * wx, wr, f ? z1 : z2, f ? (c.steerVis || 0) * .5 : 0, 0, 0, 1, wr, wr);
        this.tmp.copy(this.base).multiply(m).multiply(_m.makeRotationX(c.spin)); this.wheels.put(this.tmp);
      }
      if (sh < 150 && far < 170) this.shadow.setMatrixAt(sh++, place(c.x, .03 + (c.gy || 0), c.z, c.h, 0, 0, 1 + c.y * .1));
    }
    for (const k in this.kinds) this.kinds[k].end();
    this.wheels.end(); this.shadow.count = sh; this.shadow.instanceMatrix.needsUpdate = true;
  }
}
