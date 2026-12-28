// Shared constants, small helpers, and the lighting code every material uses.
const PITCH = 110;        // metres between street centres
const ROAD = 26;          // street width
const LAMP = PITCH / 4;   // street lamp spacing
const RAIL_EVERY = 5, RAIL_AT = 2; // every 5th avenue has the elevated train

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const wrapPi = a => { a = (a + Math.PI) % (2 * Math.PI); return a < 0 ? a + Math.PI : a - Math.PI; };
const mod = (a, n) => ((a % n) + n) % n;
const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const money = n => '$' + Math.round(n).toLocaleString('en-US');

// Repeatable random numbers, so a street looks the same when you come back to it
let CITY_SEED = 0;          // changes the whole city: a new one each run, the same one for everybody in the daily
function seeded(a, b, c = 0) {
  let s = (Math.imul(CITY_SEED + 11, 2654435761) ^ Math.imul(a + 1013, 374761393) ^ Math.imul(b + 7919, 668265263) ^ Math.imul(c + 31, 1274126177)) >>> 0;
  const f = (x = 1, y) => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const r = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    return y === undefined ? r * x : x + r * (y - x);
  };
  f(); return f;
}

const isTouch = matchMedia('(pointer:coarse)').matches || new URLSearchParams(location.search).has('touch');

const FOG = new THREE.Color(0.012, 0.015, 0.038);

// One set of uniforms shared by the road, buildings, cars and props
const U = {
  uTime: { value: 0 },
  uFlash: { value: 0 },                                   // lightning
  uL: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, -99, 0, 1)) }, // moving lights: xyz, range
  uLC: { value: Array.from({ length: 6 }, () => new THREE.Color(0, 0, 0)) },
  uHead: { value: new THREE.Vector4(0, 0, 0, 1) },        // player headlights: xz position, xz direction
  uSpot: { value: new THREE.Vector4(0, 0, 0, 0) },        // helicopter spotlight: xz, radius, strength
  uFog: { value: FOG },
  uEye: { value: new THREE.Vector3() },
  uMood: { value: new THREE.Vector4(1, 0, 1.25e-5, 0) },  // how wet, how snowy, fog thickness, sunset
  uHaze: { value: new THREE.Color(.030, .012, .024) },
};

const GLSL_LIGHT = /* glsl */`
uniform float uTime, uFlash;
uniform vec4 uL[6]; uniform vec3 uLC[6];
uniform vec4 uHead, uSpot, uMood; uniform vec3 uFog, uEye, uHaze;
const float PITCH=${PITCH.toFixed(1)}, ROAD=${ROAD.toFixed(1)}, LAMP=${LAMP.toFixed(3)};
float h21(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*57.31); }
// Street lamps sit on a regular grid, so their light can be worked out from position alone
float lampRow(vec2 q, float y, vec3 n){
  float dx=q.x-PITCH*floor(q.x/PITCH+.5), j=floor(q.y/LAMP+.5);
  if(mod(j,4.)<.5) return 0.;
  float dz=q.y-j*LAMP, e=clamp(1.-dz*dz/(LAMP*LAMP*.25),0.,1.), s=0.;
  for(int k=0;k<2;k++){
    vec3 d=vec3((k==0?-1.:1.)*(ROAD*.5-2.2)-dx, 8.-y, -dz);
    float r2=dot(d,d); d*=inversesqrt(r2);
    s+=max(dot(n,d),0.)*(.25+.75*max(d.y,0.))/(1.+r2*.028);
  }
  return s*e*e;
}
vec3 cityLight(vec3 p, vec3 n){
  vec3 c=vec3(1.,.56,.24)*(lampRow(p.xz,p.y,n)+lampRow(p.zx,p.y,n.zyx))*5.2;
  vec3 m=vec3(0.);
  for(int i=0;i<6;i++){
    vec3 d=uL[i].xyz-p; float r=length(d), f=clamp(1.-r/uL[i].w,0.,1.);
    m+=uLC[i]*f*f*smoothstep(-1.,5.,r)*(.25+.75*max(dot(n,d/max(r,.01)),0.));
  }
  c+=m/(1.+.4*m);                                  // several police cars together should not wash everything white
  vec2 h=p.xz-uHead.xy; float a=dot(h,uHead.zw), r=length(h);
  float cone=smoothstep(.80,.985,a/max(r,.01))*smoothstep(1.,9.,a)*exp(-a*.026)*smoothstep(9.,0.,p.y-a*.05);
  c+=vec3(1.,.93,.80)*cone*(.6+.5*max(dot(n,-normalize(vec3(h.x,.0,h.y)+.001)),0.))*2.3;
  float sp=length(p.xz-uSpot.xy);
  c+=vec3(.75,.9,1.)*uSpot.w*smoothstep(uSpot.z,uSpot.z*.72,sp)*(.4+.6*max(n.y,0.));
  c+=(vec3(.045,.06,.13)+uHaze*.55*uMood.w)*(.55+.45*n.y)*3. + vec3(.6,.7,1.)*uFlash*(.4+.6*max(n.y,0.));
  return c;
}
// What a shiny surface sees across the street: shopfronts, windows and neon sliding past
vec3 streetMirror(vec3 p, vec3 r){
  vec3 q=p-vec3(PITCH*floor(p.x/PITCH+.5),0.,PITCH*floor(p.z/PITCH+.5)); float W=ROAD*.5+4.5;
  bool alongZ=abs(q.x)<abs(q.z)||abs(q.z)>W; float a=alongZ?q.x:q.z, d=alongZ?r.x:r.z, e=alongZ?r.z:r.x, w=alongZ?p.z:p.x;
  float t=(W*sign(d)-a)/(abs(d)<.02?.02*sign(d+.001):d); float y=p.y+r.y*t, s=w+e*t; if(t<0.||t>160.) return vec3(0.);
  vec2 id=vec2(floor(s/6.2),floor(y/3.6)+sign(d)*7.); float h=h21(id*1.31+3.7), on=step(.45,h); vec3 c=vec3(0.);
  if(y>.4&&y<3.6) c=(h<.6?vec3(1.,.55,.22):h<.8?vec3(.3,.75,1.):vec3(1.,.18,.42))*on*.9;
  else if(y>4.7&&y<5.4) c=vec3(1.,.15,.45)*step(.3,h21(vec2(floor(s/34.),2.)))*1.6;
  else if(y>5.4&&y<60.) c=mix(vec3(1.,.62,.28),vec3(.5,.76,1.),step(.7,h))*step(.62,h21(floor(vec2(s/2.6,y/3.4))+.5))*.20;
  return c*exp(-t*.02);
}
vec3 fogged(vec3 c, vec3 p){
  if(!(c.r+c.g+c.b<4000.)) c=vec3(0.);            // one bad pixel would spread through the glow and black out the screen
  float d=length(p-uEye), f=1.-exp(-d*d*uMood.z);
  // The haze glows a little warmer near street level
  vec3 g=uFog+uHaze*exp(-max(p.y,0.)*.035)+vec3(.25,.3,.45)*uFlash*.25;
  return mix(c,g,f);
}`;

// Adds the city lighting, per-part colours and glow to a standard Three.js material
function cityMaterial(opts, { gloss = false, arch = null, instanced = true } = {}) {
  const m = new THREE.MeshStandardMaterial(opts);
  m.customProgramCacheKey = () => `${gloss}|${!!arch}|${instanced}`;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, { uArch: { value: new THREE.Vector4(...(arch || [0, 0, 0, 9])) } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aC, aM; ${instanced ? 'attribute vec3 aTint;' : 'uniform vec3 aTint;'}
        varying vec3 vC, vWP, vO; varying vec3 vM; varying float vPh;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wp0=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          wp0=instanceMatrix*wp0; vPh=float(gl_InstanceID)*.37;
        #else
          vPh=0.;
        #endif
        vWP=(modelMatrix*wp0).xyz; vM=aM; vO=position; vC=aC*mix(vec3(1.),aTint,aM.x);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vC, vWP, vO; varying vec3 vM; varying float vPh; uniform vec4 uArch; ${GLSL_LIGHT}`)
      .replace('#include <color_fragment>', `diffuseColor.rgb*=vC;
        ${arch ? `if(abs(vO.x)>uArch.w){ float ar=min(length(vec2(vO.z-uArch.x,vO.y-.36)),length(vec2(vO.z-uArch.y,vO.y-.36))); if(ar<uArch.z) discard; if(ar<uArch.z+.022) diffuseColor.rgb*=.12; }` : ''}`)
      .replace('#include <roughnessmap_fragment>', gloss ? 'float roughnessFactor=mix(roughness,.13,vM.x);' : 'float roughnessFactor=roughness;')
      .replace('#include <metalnessmap_fragment>', gloss ? 'float metalnessFactor=mix(metalness,.42,vM.x);' : 'float metalnessFactor=metalness;')
      .replace('#include <emissivemap_fragment>', `
        float em=vM.y, fl=fract(uTime*2.6+vPh);
        if(vM.z>.5&&vM.z<1.5) em*=step(fl,.5)*step(.3,fract(fl*6.));
        if(vM.z>1.5&&vM.z<2.5) em*=step(.5,fl)*step(.3,fract(fl*6.));
        totalEmissiveRadiance+=vC*em;`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        vec3 wn=inverseTransformDirection(normal,viewMatrix), wv=normalize(uEye-vWP);
        reflectedLight.directDiffuse+=cityLight(vWP,wn)*diffuseColor.rgb;
        ${gloss ? `// Highlights from the lamps slide over the paint as you drive under them
        vec3 rr=reflect(-wv,wn);
        float t=(8.-vWP.y)/max(rr.y,.02); vec3 hp=vWP+rr*t;
        vec2 lq=vec2(abs(hp.x-PITCH*floor(hp.x/PITCH+.5))-(ROAD*.5-2.2), hp.z-LAMP*floor(hp.z/LAMP+.5));
        vec2 lw=vec2(abs(hp.z-PITCH*floor(hp.z/PITCH+.5))-(ROAD*.5-2.2), hp.x-LAMP*floor(hp.x/LAMP+.5));
        float hl=exp(-dot(lq,lq)*.35)+exp(-dot(lw,lw)*.35);
        reflectedLight.directSpecular+=vec3(1.,.68,.38)*hl*step(.02,rr.y)*exp(-t*.03)*mix(.1,2.6,vM.x);
        reflectedLight.directSpecular+=streetMirror(vWP,rr)*vM.x*(.10+.90*pow(1.-max(dot(wn,wv),0.),3.));` : ''}`)
      .replace('#include <opaque_fragment>', `outgoingLight=fogged(outgoingLight,vWP);
        #include <opaque_fragment>`);
  };
  return m;
}

// Collects simple shapes into one mesh. m = [takes paint colour, glow, flash type]
class Parts {
  constructor() { this.g = []; }
  add(geo, color, { paint = 0, glow = 0, flash = 0, at, rot, crease = 0.6 } = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (rot) g.rotateX(rot[0]).rotateY(rot[1]).rotateZ(rot[2]);
    if (at) g.translate(...at);
    if (crease) g = THREE.toCreasedNormals(g, crease);
    const n = g.attributes.position.count, c = new THREE.Color(color), C = new Float32Array(n * 3), M = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { C.set([c.r, c.g, c.b], i * 3); M.set([paint, glow, flash], i * 3); }
    const o = new THREE.BufferGeometry();
    o.setAttribute('position', g.attributes.position); o.setAttribute('normal', g.attributes.normal);
    o.setAttribute('aC', new THREE.BufferAttribute(C, 3)); o.setAttribute('aM', new THREE.BufferAttribute(M, 3));
    this.g.push(o); return this;
  }
  box(w, h, d, x, y, z, color, o = {}) { return this.add(new THREE.BoxGeometry(w, h, d), color, { at: [x, y, z], crease: 0, ...o }); }
  build() { return THREE.mergeGeometries(this.g); }
}

// A pool of identical objects drawn in a single call
class Swarm {
  constructor(scene, geo, mat, cap, layer = 0) {
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    geo.setAttribute('aTint', this.tint);
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.cap = cap; this.mesh.layers.set(layer);
    scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  put(matrix, color) {
    if (this.n >= this.cap) return -1;
    this.mesh.setMatrixAt(this.n, matrix);
    if (color) this.tint.setXYZ(this.n, color.r, color.g, color.b); else this.tint.setXYZ(this.n, 1, 1, 1);
    return this.n++;
  }
  end() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; this.tint.needsUpdate = true; }
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _p = new THREE.Vector3(), _s = new THREE.Vector3();
function place(x, y, z, ry = 0, rx = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  return _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
}
