// Particles, rain, light trails and tyre marks, and the final camera look.
class Particles {
  constructor(scene, cap = isTouch ? 700 : 1500) {
    this.cap = cap; this.p = [];
    const g = this.g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(cap * 3), 3); this.col = new THREE.BufferAttribute(new Float32Array(cap * 4), 4); this.siz = new THREE.BufferAttribute(new Float32Array(cap * 2), 2);
    g.setAttribute('position', this.pos); g.setAttribute('aCol', this.col); g.setAttribute('aS', this.siz);
    this.m = new THREE.ShaderMaterial({
      uniforms: { uH: { value: 800 }, tNoise: { value: null } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'attribute vec4 aCol; attribute vec2 aS; uniform float uH; varying vec4 c; varying float sd; void main(){ c=aCol; sd=aS.y; vec4 v=viewMatrix*vec4(position,1.); c*=smoothstep(1.5,8.,-v.z); gl_Position=projectionMatrix*v; gl_PointSize=min(aS.x*uH*projectionMatrix[1][1]*.5/max(-v.z,.1),420.); }',
      fragmentShader: 'varying vec4 c; varying float sd; uniform sampler2D tNoise; void main(){ vec2 q=gl_PointCoord-.5; float d=length(q)*2.; float a=smoothstep(1.,0.,d); a*=a; if(c.a>.0005){ float s=sin(sd*6.3),k=cos(sd*6.3); float n=texture2D(tNoise,mat2(k,-s,s,k)*q*.34+sd*7.).r; a=smoothstep(1.,.35,d)*smoothstep(.30,.72,n+(1.-d)*.34); } gl_FragColor=vec4(c.rgb*a,c.a*a); }',
    });
    this.pts = new THREE.Points(g, this.m); this.pts.frustumCulled = false; this.pts.layers.set(1); this.pts.renderOrder = 5; scene.add(this.pts);
    this.n = 0;
  }
  // add = 1 glows, add = 0 is smoke
  emit(x, y, z, vx, vy, vz, life, size, r, g, b, add = 1, grow = 0, grav = 0, drag = 1) {
    if (this.p.length >= this.cap - 120) this.p.shift();
    this.p.push({ x, y, z, vx, vy, vz, life, t: 0, size, r, g, b, add, grow, grav, drag, sd: rand() });
  }
  glow(x, y, z, size, r, g, b) { if (this.n < this.cap) this.write(x, y, z, size, r, g, b, 0, 0); }
  write(x, y, z, s, r, g, b, a, sd) { const n = this.n++; this.pos.setXYZ(n, x, y, z); this.col.setXYZW(n, r, g, b, a); this.siz.setXY(n, s, sd); }
  update(dt) {
    this.n = 0;
    this.p = this.p.filter(p => (p.t += dt) < p.life);
    for (const p of this.p) {
      const f = Math.exp(-p.drag * dt); p.vx *= f; p.vz *= f; p.vy = p.vy * f - p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < .05) { p.y = .05; p.vy *= -.4; }
      const k = 1 - p.t / p.life, a = p.add ? k : k * Math.min(1, p.t * 8) * .34;
      if (this.n < this.cap) this.write(p.x, p.y, p.z, p.size + p.grow * p.t, p.r * a, p.g * a, p.b * a, p.add ? 0 : a, p.sd);
    }
  }
  flush() { this.g.setDrawRange(0, this.n); this.pos.needsUpdate = this.col.needsUpdate = this.siz.needsUpdate = true; }
  sparks(x, y, z, vx, vz, n) { for (let i = 0; i < n; i++) this.emit(x, y, z, vx * rand(.2, .8) + rand(-7, 7), rand(1, 8), vz * rand(.2, .8) + rand(-7, 7), rand(.2, .7), rand(.08, .2), 6, rand(2, 4), .7, 1, 0, 18, .5); }
  smoke(x, y, z, vx, vz, l = .25, size = .9) { const C = U.uLC.value[0], L = U.uL.value[0], q = l * .10 * Math.max(0, 1 - Math.hypot(L.x - x, L.z - z) / 26); this.emit(x, y, z, vx + rand(-1, 1), rand(.4, 1.6), vz + rand(-1, 1), rand(.6, 1.3), size, l + C.r * q * 3, l * .98 + C.g * q * 3, l * 1.08 + C.b * q * 3, 0, 3.2, 0, 1.6); }
  boom(x, y, z) {
    for (let i = 0; i < 34; i++) this.emit(x + rand(-1, 1), y + rand(1), z + rand(-1, 1), rand(-9, 9), rand(2, 11), rand(-9, 9), rand(.35, .9), rand(.9, 2.0), rand(3, 6), rand(.8, 1.8), .18, 1, 1.8, 0, 2.6);
    for (let i = 0; i < 18; i++) this.emit(x, y + 1, z, rand(-5, 5), rand(2, 7), rand(-5, 5), rand(1.4, 2.6), rand(1.5, 3), .05, .045, .05, 0, 3.4, -.5, 1.5);
    this.sparks(x, y + .5, z, 0, 0, 30);
  }
}

// Ribbon left behind by a moving point: tyre marks and tail-light streaks
class Trail {
  constructor(scene, max, width, glow, color) {
    this.max = max; this.w = width; this.pts = []; this.glow = glow;
    const g = this.g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(max * 6), 3); this.a = new THREE.BufferAttribute(new Float32Array(max * 2), 1);
    const ix = []; for (let i = 0; i < max - 1; i++) { const k = i * 2; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    g.setIndex(ix); g.setAttribute('position', this.pos); g.setAttribute('aA', this.a);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color(...color) } },
      blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'attribute float aA; varying float a; void main(){ a=aA; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform vec3 c; varying float a; void main(){ gl_FragColor=vec4(c,a); }',
    }));
    this.mesh.frustumCulled = false; this.mesh.layers.set(1); this.mesh.renderOrder = 1; scene.add(this.mesh);
  }
  push(x, y, z, a) {
    const l = this.pts[this.pts.length - 1];
    if (l && Math.hypot(l.x - x, l.z - z) < .35) { l.a = Math.max(l.a, a); return; }
    this.pts.push({ x, y, z, a }); if (this.pts.length > this.max) this.pts.shift();
  }
  clear() { this.pts.length = 0; }
  update(dt) {
    const P = this.pts, n = P.length;
    for (let i = 0; i < n; i++) {
      const p = P[i], q = P[Math.min(i + 1, n - 1)], o = P[Math.max(i - 1, 0)];
      if (this.glow) p.a *= Math.exp(-3.2 * dt);
      if (this.glow) { this.pos.setXYZ(i * 2, p.x, p.y - this.w, p.z); this.pos.setXYZ(i * 2 + 1, p.x, p.y + this.w, p.z); }
      else { let dx = q.x - o.x, dz = q.z - o.z; const l = Math.hypot(dx, dz) || 1; dx = dx / l * this.w; dz = dz / l * this.w; this.pos.setXYZ(i * 2, p.x + dz, p.y, p.z - dx); this.pos.setXYZ(i * 2 + 1, p.x - dz, p.y, p.z + dx); }
      const a = p.a * Math.min(1, i / 12); this.a.setX(i * 2, a); this.a.setX(i * 2 + 1, a);
    }
    this.g.setDrawRange(0, Math.max(0, (n - 1) * 6)); this.pos.needsUpdate = this.a.needsUpdate = true;
  }
}

function makeRain(scene) {
  const N = isTouch ? 1100 : 2600, g = new THREE.BufferGeometry(), a = new Float32Array(N * 6), e = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) { const x = rand(), y = rand(), z = rand(); a.set([x, y, z, x, y, z], i * 6); e[i * 2 + 1] = 1; }
  g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('aE', new THREE.BufferAttribute(e, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime, uEye: U.uEye, uV: { value: new THREE.Vector3() }, uA: { value: 1 } },
    vertexShader: `attribute float aE; uniform float uTime; uniform vec3 uEye,uV; varying float a;
      void main(){ vec3 B=vec3(46.,24.,46.), v=vec3(1.5,-26.,.8); vec3 p=position*B; p.y-=uTime*26.*(.85+.3*position.x); p.xz+=uTime*v.xz;
        p=mod(p-uEye+B*.5,B)-B*.5+uEye; vec3 s=(v-uV*.55)*.026; p+=s*aE; a=(1.-aE)*.20+.02; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); if(p.y<0.) a=0.; }`,
    fragmentShader: 'varying float a; uniform float uA; void main(){ gl_FragColor=vec4(vec3(.62,.72,.95)*a*uA,1.); }',
  });
  const l = new THREE.LineSegments(g, m); l.frustumCulled = false; l.layers.set(1); l.renderOrder = 6; scene.add(l); return m;
}

function makeSnow(scene) {
  const N = isTouch ? 900 : 2200, g = new THREE.BufferGeometry(), a = new Float32Array(N * 3); for (let i = 0; i < N * 3; i++) a[i] = rand(); g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: U.uTime, uEye: U.uEye }, vertexShader: `uniform float uTime; uniform vec3 uEye; varying float a; void main(){ vec3 B=vec3(44.,22.,44.), p=position*B; p.y-=uTime*(2.6+2.*position.x); p.x+=uTime*1.6+sin(uTime*.9+position.z*40.)*.5; p.z+=uTime*.8; p=mod(p-uEye+B*.5,B)-B*.5+uEye; vec4 v=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; float d=-v.z; gl_PointSize=min(26./max(d,.6),22.)*(1.+position.y); a=smoothstep(.8,3.,d)*smoothstep(23.,12.,d)*step(0.,p.y); }`, fragmentShader: 'varying float a; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vec3(.62,.68,.82),smoothstep(1.,.2,d)*a*.8); }' });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.layers.set(1); pts.renderOrder = 6; pts.visible = false; scene.add(pts); return { pts };
}

const FINAL = {
  uniforms: { tDiffuse: { value: null }, uTime: U.uTime, uSpeed: { value: 0 }, uHit: { value: 0 }, uFade: { value: 0 }, uDrop: { value: 0 }, tNoise: { value: null } },
  vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }',
  fragmentShader: /* glsl */`
    precision highp float; uniform sampler2D tDiffuse; uniform float uTime,uSpeed,uHit,uFade,uDrop; uniform sampler2D tNoise; varying vec2 u;
    float r(vec2 p){ return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5); }
    // Raindrops on the lens bend the picture behind them
    vec2 lens(vec2 p, float sc, float sp){ p*=sc; p.y+=uTime*sp*(.6+.8*r(vec2(floor(p.x),3.))); vec2 i=floor(p), f=fract(p)-.5; float h=r(i+sc), life=fract(uTime*.13+h*9.); if(h<.86) return vec2(0.); vec2 o=f-(vec2(r(i+7.),r(i+13.))-.5)*.55; o.y*=.82; float R=.04+.09*fract(h*31.), l=length(o); return l<R?-o*(1.-l/R)*smoothstep(0.,.12,life)*smoothstep(1.,.6,life):vec2(0.); }
    void main(){
      vec2 asp=vec2(dFdy(u.y)/dFdx(u.x),1.), w=(lens(u*asp,7.,.05)+lens(u*asp+3.7,12.,.10)*.7)*uDrop*.42*smoothstep(.10,.55,length(u-.5)); vec2 u=u+w/asp;
      vec2 c=u-vec2(.5,.52); float d=length(c); vec3 col=vec3(0.);
      float amt=(uSpeed*.055+uHit*.03)*smoothstep(.12,.75,d), j=r(gl_FragCoord.xy+uTime);
      for(int i=0;i<6;i++){ float t=(float(i)+j)/6.; col+=texture2D(tDiffuse,u-c*amt*t).rgb; } col/=6.;
      float ca=(.0010+uHit*.007+uSpeed*.0012)*d*2.; col.r=mix(col.r,texture2D(tDiffuse,u+c*ca).r,.7); col.b=mix(col.b,texture2D(tDiffuse,u-c*ca).b,.7);
      col*=.95; col=(col*(2.51*col+.03))/(col*(2.43*col+.59)+.14);
      col=mix(vec3(dot(col,vec3(.3,.59,.11))),col,1.10);
      col=pow(clamp(col,0.,1.),vec3(1./2.2)); col=mix(col,col*col*(3.-2.*col),.22);
      col*=1.-.42*smoothstep(.35,.95,d); col+=(j-.5)*.022; col*=1.-uFade;
      gl_FragColor=vec4(col,1.);
    }`,
};

// A small neon room, blurred into a reflection map for the car paint
function paintReflections(renderer) {
  const s = new THREE.Scene(); s.background = new THREE.Color(.012, .014, .03);
  const add = (x, y, z, w, h, c, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  add(0, 9, 0, 4, 14, '#8fa8ff', 1.1); add(-9, 2.5, 0, 14, 1.4, '#ff3a7a', 5); add(9, 3, 1, 14, 1.2, '#22c8ff', 5);
  add(0, 2, 10, 9, 1.4, '#ffae55', 4); add(0, 2.4, -10, 9, 1.4, '#ff7a30', 3.5); add(-7, 5, 7, 3, 4, '#ffe0b0', 2.5); add(7, 5, -7, 3, 4, '#a0c0ff', 2.5);
  add(0, -6, 0, 30, 30, '#0a0b12', 1);
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, .02).texture; p.dispose(); return t;
}
