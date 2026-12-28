// The endless city: blocks are made from seeded random numbers around the player and forgotten behind.
const VIEW = isTouch ? 3 : 4;                // how many blocks to draw in each direction
const NEON = ['#ff2d6f', '#19d3ff', '#ff7a1a', '#ffe04a', '#7bff6a', '#ff3b3b', '#b06bff', '#2f8bff'].map(c => new THREE.Color(c));

function noiseTexture() {                    // tileable cloud noise, reused by the road and sky
  const N = 256, d = new Uint8Array(N * N * 4), layers = [];
  for (let o = 0; o < 4; o++) {
    const r = seeded(o, 5, 9), n = 8 << o, g = Array.from({ length: n * n }, () => r());
    layers.push((x, y) => {
      x = x / N * n; y = y / N * n; const xi = x | 0, yi = y | 0; let fx = x - xi, fy = y - yi;
      fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
      const a = (i, j) => g[(j % n) * n + i % n];
      return lerp(lerp(a(xi, yi), a(xi + 1, yi), fx), lerp(a(xi, yi + 1), a(xi + 1, yi + 1), fx), fy);
    });
  }
  const r = seeded(3, 3);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4;
    d[i] = 255 * (layers[0](x, y) * .5 + layers[1](x, y) * .25 + layers[2](x, y) * .15 + layers[3](x, y) * .1);
    d[i + 1] = 255 * r(); d[i + 2] = 255 * layers[3](x, y); d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

const SIGNS_V = ['HOTEL', 'RAMEN', 'ARCADE', 'KARAOKE', 'BAR', 'VINYL', 'DINER', 'PAWN'];
const SIGNS_H = ['NIGHT MARKET', 'CLUB NINE', '24 HOURS', 'NOODLE HOUSE', 'LUCKY LOANS', 'PIZZA', 'TATTOO', 'BOWLING'];
function signAtlas() {
  const c = document.createElement('canvas'); c.width = c.height = 1024;
  const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 1024, 1024);
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  const tube = (t, px, py, size, col, max) => {
    x.font = `italic 900 ${size}px "Barlow Condensed","Arial Narrow",Arial`;
    x.shadowColor = col; x.shadowBlur = 22; x.strokeStyle = col; x.lineWidth = 7; x.strokeText(t, px, py, max);
    x.shadowBlur = 6; x.fillStyle = '#fff'; x.globalAlpha = .9; x.fillText(t, px, py, max); x.globalAlpha = 1; x.shadowBlur = 0;
  };
  SIGNS_V.forEach((t, i) => {
    const X = i * 128, col = '#' + NEON[i].getHexString();
    x.fillStyle = '#0a0b12'; x.fillRect(X + 4, 4, 120, 504);
    x.strokeStyle = col; x.lineWidth = 6; x.shadowColor = col; x.shadowBlur = 14; x.strokeRect(X + 13, 13, 102, 486); x.shadowBlur = 0;
    const st = 450 / t.length; [...t].forEach((ch, k) => tube(ch, X + 62, 34 + st * (k + .5), Math.min(92, st * 1.05), col));
  });
  SIGNS_H.forEach((t, i) => {
    const X = (i % 2) * 512, Y = 512 + (i >> 1) * 128, col = '#' + NEON[(i + 3) % 8].getHexString();
    x.fillStyle = '#0a0b12'; x.fillRect(X + 4, Y + 4, 504, 120);
    x.strokeStyle = col; x.lineWidth = 5; x.shadowColor = col; x.shadowBlur = 14; x.strokeRect(X + 12, Y + 12, 488, 104); x.shadowBlur = 0;
    tube(t, X + 252, Y + 68, 84, col, 450);
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

const BUILDING_FS = /* glsl */`
precision highp float;
${GLSL_LIGHT}
uniform sampler2D tNoise;
varying vec3 vP,vN,vL,vS; flat varying vec4 vI;
// Look into a box-shaped room behind the glass. p: point on the window (metres), r: view direction, s: room size
vec4 room(vec2 p, vec3 r, vec3 s){
  vec3 t=vec3(((r.x>0.?s.x:0.)-p.x)/r.x, ((r.y>0.?s.y:0.)-p.y)/r.y, s.z/max(r.z,.001));
  float m=min(t.x,min(t.y,t.z)); return vec4(p.x+r.x*m,p.y+r.y*m,r.z*m, m==t.z?0.:m==t.y?(r.y>0.?1.:2.):3.);
}
vec3 homeRoom(vec2 p, vec3 r, vec3 s, float h, vec3 tint){
  vec4 q=room(p,r,s); vec3 w=mix(vec3(.55,.42,.34),vec3(.34,.42,.52),step(.5,fract(h*7.3)))*(.7+.5*fract(h*19.));
  vec3 c=w; float lamp=1./(1.+dot(q.xy-vec2(s.x*.5,s.y),q.xy-vec2(s.x*.5,s.y))*.22+pow(q.z-s.z*.5,2.)*.2);
  if(q.w>.5&&q.w<1.5){ c=vec3(.7); vec2 l=abs(q.xz-s.xz*.5); if(max(l.x,l.y)<.38) return tint*3.2; }   // ceiling light
  else if(q.w>1.5&&q.w<2.5) c=w*.35;
  else if(q.w<.5){ vec2 u=q.xy/s.xy; float a=fract(h*37.);                                              // back wall: picture, shelf or doorway
    if(a<.4&&abs(u.x-.5)<.18&&abs(u.y-.55)<.14) c=mix(vec3(.8,.3,.2),vec3(.2,.5,.7),fract(h*51.)); else if(a>.7&&abs(u.x-.7)<.12&&u.y<.75) c*=.25; }
  float ph=.75+.5*fract(h*13.), px=fract(h*23.)*s.x;                                                     // furniture against the light
  float tt=(s.z*.55)/max(r.z,.001); vec2 f=p+r.xy*tt; if(f.x>0.&&f.x<s.x&&f.y>0.&&f.y<ph&&abs(f.x-px)<.8) c=w*.12;
  return c*tint*(.25+1.5*lamp);
}
vec3 shopRoom(vec2 p, vec3 r, vec3 s, float h, vec3 tint){
  vec4 q=room(p,r,s); vec3 c; vec2 g;
  float lights=.5+.5*step(.5,fract(q.z*.7+.25));
  if(q.w<.5||q.w>2.5){                                                                                   // shelves full of stock
    vec2 u=q.w<.5?q.xy:vec2(q.z,q.y); g=vec2(u.x/.34,u.y/.62); vec2 id=floor(g), f=fract(g); float k=h21(id+floor(h*90.));
    c=vec3(.42,.38,.36)*.5; if(fract(h*43.)<.55){ if(f.y>.12&&f.y<.35+.5*k&&f.x>.08&&f.x<.92) c=mix(vec3(.40),.42+.40*cos(6.283*(k*3.1+vec3(0.,.33,.67))),.62)*.85; if(f.y<.1) c=vec3(.55); }
    else { c=mix(vec3(.34,.20,.13),vec3(.16,.24,.26),step(.5,fract(h*61.)))*(.75+.25*step(.06,fract(u.x/.5))); vec2 b=vec2(fract(u.x/2.1),u.y); if(abs(b.x-.5)<.34&&abs(b.y-2.05)<.34) c=vec3(.05)+vec3(1.,.8,.5)*step(.55,h21(floor(vec2(b.x*16.,b.y*11.))))*.7; }   // cafes and bars get panelling and menu boards
    if(u.y>2.7) c=tint*.8;
  } else if(q.w<1.5) { c=vec3(.5); if(abs(fract(q.x/1.8)-.5)<.12) return tint*2.6; }
  else c=vec3(.30,.28,.27)*(.6+.4*step(.5,fract(floor(q.x/.6)*.5+floor(q.z/.6)*.5)));                     // checked floor
  for(int i=0;i<2;i++){                                                                                  // people and the counter
    float z=i==0?1.5:3.2, tt=z/max(r.z,.001); vec2 f=p+r.xy*tt; float hx=fract(h*(17.+float(i)*9.))*s.x;
    if(f.x<0.||f.x>s.x||f.y<0.||f.y>s.y) continue;
    if(i==1&&f.y<1.05&&abs(f.x-s.x*.5)<1.7){ c=tint*.16; continue; }
    if(fract(h*(5.+float(i)*3.))<.62){ vec2 b=f-vec2(hx,0.); float body=step(length(max(abs(b-vec2(0.,.78))-vec2(.13,.55),0.)),.11), head=step(length(b-vec2(0.,1.62)),.13); if(max(body,head)>.5) c=mix(vec3(.05),.18*cos(6.28*(fract(h*71.)+vec3(0.,.3,.6)))+.16,.8); }
  }
  return c*tint*(.55+.65*lights);
}
void main(){
  vec3 n=normalize(vN); vec3 col;
  float seed=vI.x, style=vI.y;
  vec3 neon=vI.z<.2?vec3(1.,.08,.3):vI.z<.4?vec3(.05,.65,1.):vI.z<.6?vec3(1.,.35,.06):vI.z<.8?vec3(1.,.72,.2):vec3(.45,.25,1.);
  if(abs(n.y)>.5){ col=mix(vec3(.012,.014,.022),vec3(.20,.23,.30),uMood.y); }
  else {
    vec3 T=abs(n.x)>.5?vec3(0.,0.,1.):vec3(1.,0.,0.); vec3 v=normalize(vP-uEye); float dist=length(vP-uEye);
    vec3 r=vec3(dot(v,T),v.y,dot(v,-n));
    float along=abs(n.x)>.5?vL.z:vL.x, w=abs(n.x)>.5?vS.z:vS.x, y=vL.y;
    float fh=style<.33?3.6:style<.66?3.1:4.2, bw=style<.33?2.4:style<.66?1.7:5.0;
    vec2 uv=vec2((along+w*.5)/bw,(y-5.2)/fh), id=floor(uv), f=fract(uv);
    vec2 fw=fwidth(uv); float far=clamp(max(fw.x,fw.y)*1.6-.25,0.,1.);
    vec2 m=style<.33?vec2(.16,.22):style<.66?vec2(.20,.14):vec2(.03,.20);
    vec2 a=smoothstep(m-fw,m+fw,f)*smoothstep(m-fw,m+fw,1.-f); float win=a.x*a.y;
    float side=floor(n.x*3.+.5)*17.+floor(n.z*3.+.5)*31.;
    float h=h21(id+seed*91.7+side), fr=h21(vec2(id.y,seed*53.)), lit=step(style<.66?.68:.60,h*.8+fr*.28);
    vec3 tint=mix(vec3(1.,.62,.30),vec3(.55,.78,1.),step(.72,h21(vec2(id.y*.5,seed*7.))));
    vec3 avg=tint*.17*(1.-m.x*2.)*(1.-m.y*2.);
    // Wall: brick, concrete or panels, with rain stains
    vec3 base=mix(vec3(.062,.052,.056),vec3(.038,.048,.064),fract(seed*3.7)); vec2 mw=vec2(along,y); float nz=texture2D(tNoise,mw*vec2(.11,.021)).r;
    vec3 wall=base*(.55+.85*nz); float close=exp(-dist*.035);
    if(style<.33){ vec2 b=mw/vec2(.52,.17); b.x+=.5*mod(floor(b.y),2.); vec2 bf=abs(fract(b)-.5); float mo=max(smoothstep(.44,.5,bf.x),smoothstep(.38,.5,bf.y)); wall=mix(wall*1.5*vec3(1.25,.85,.75)*(.75+.5*h21(floor(b))),wall*.55,mo*close); }
    else if(style>=.66){ vec2 b=abs(fract(mw/vec2(2.5,2.1))-.5); wall*=1.-.5*max(smoothstep(.485,.5,b.x),smoothstep(.485,.5,b.y))*close; }
    vec3 L=cityLight(vP,n); col=wall*L*1.7;
    // Recessed frames: shade under the lintel, light on the sill
    vec2 e=(f-m)/max(1.-2.*m,.01); col*=1.+.9*close*(smoothstep(-.10,-.02,e.y)*step(e.y,0.)-smoothstep(1.12,1.02,e.y)*step(1.,e.y))*step(0.,e.x)*step(e.x,1.);
    float fres=pow(clamp(1.-abs(dot(v,n)),0.,1.),3.); vec3 rv=reflect(v,n);
    vec3 sky=mix(uFog+uHaze,uFog,smoothstep(0.,.5,rv.y)); vec3 glass=vec3(.006,.010,.020)+fres*sky*2.2+streetMirror(vP+n*.1,rv)*(.04+.7*fres);
    vec3 inside=vec3(0.);
    if(lit>.5&&win>.01){
      float cur=fract(h*29.); vec2 inner=vec2(1.-2.*m.x,1.-2.*m.y);
      vec3 rc=dist<140.&&far<.9?homeRoom(f*vec2(bw,fh),r,vec3(bw,fh,3.4),h,tint):tint*.42*(.5+.9*h);
      if(cur<.34){ float fold=.8+.2*sin(along*26.); rc=mix(rc,tint*.55*fold*(.6+.5*e.y),step(cur<.17?.5:.0,abs(e.x-.5)*2.+(cur<.17?.12:1.))); } // curtains
      inside=rc*1.15;
    }
    float bar=style<.66?1.-.8*close*(1.-smoothstep(.0,.035,abs(e.x-.5)))-.8*close*(1.-smoothstep(.0,.03,abs(e.y-.62)))*step(style,.33):1.;
    vec3 up=mix(mix(col,(glass+inside)*max(bar,.1),win),col*.6+avg,far);
    // Street level: shops you can see into
    float bay=6.2; vec2 su=vec2((along+w*.5)/bay,y/4.6); float sid=floor(su.x); vec2 sf=vec2(fract(su.x),su.y); float sr=h21(vec2(sid*3.7,seed*31.+side));
    vec3 sc=sr<.30?vec3(1.,.64,.32):sr<.50?vec3(.50,.82,1.):sr<.62?vec3(1.,.34,.52):sr<.74?vec3(.62,1.,.72):vec3(1.,.85,.66); float open=step(sr,.86);
    vec2 sw=fwidth(su); float pane=smoothstep(.045-sw.x,.045+sw.x,sf.x)*smoothstep(.955+sw.x,.955-sw.x,sf.x)*smoothstep(.10-sw.y,.10+sw.y,sf.y)*smoothstep(.74+sw.y,.74-sw.y,sf.y);
    float mull=1.-.9*smoothstep(.012+sw.x,.012-sw.x,abs(abs(sf.x-.5)-.155)); vec3 shut=wall*L*(1.1+.5*sin(y*34.)*close);
    vec3 si=open>.5?(dist<150.?shopRoom(vec2(sf.x*bay,y-.42),r,vec3(bay,3.1,5.5),sr,sc):sc*.42):shut;
    si=mix(si,si*.5+glass,open*.55*fres+open*.12);
    float band=smoothstep(.78,.79,sf.y)*smoothstep(.97,.96,sf.y)*smoothstep(.04,.05,sf.x)*smoothstep(.96,.95,sf.x)*open;
    float txt=step(.42,h21(floor(vec2(sf.x*34.,sr*50.))))*smoothstep(.83,.84,sf.y)*smoothstep(.92,.91,sf.y)*step(.24,sf.x)*step(sf.x,.76);
    vec3 shop=col*.8; shop=mix(shop,si*mull,pane); shop=mix(shop,sc*(.22+1.5*txt),band);
    col=mix(up,shop,step(y,4.6)*step(3.,vS.y));
    // Neon trims
    float top=vS.y-y; float trim=smoothstep(.55,.35,abs(top-1.1))*step(.62,fract(seed*13.));
    float cor=smoothstep(.34,.16,w*.5-abs(along))*step(.84,fract(seed*29.))*step(5.,y);
    float buzz=.88+.12*sin(uTime*37.+seed*90.)*step(.8,fract(seed*41.));
    col+=neon*(trim*2.2+cor*1.7)*buzz;
    col=mix(col,col*.55,exp(-y*1.6)*.7);                                                                 // grime where the wall meets the pavement
  }
  gl_FragColor=vec4(fogged(col,vP),1.);
}`;

const GROUND_FS = /* glsl */`
precision highp float;
${GLSL_LIGHT}
uniform sampler2D tRef,tNoise,tBlock; uniform float uRef;
varying vec3 vP; varying vec4 vR;
float bandS(float x,float a,float w,float fw){ return smoothstep(w+fw,w-fw,abs(x-a)); }
void main(){
  vec2 p=vP.xz, k=floor(p/PITCH+.5), d=p-k*PITCH, ad=abs(d); float H=ROAD*.5;
  vec2 fw=fwidth(p)*.7+.004;
  float rx=smoothstep(H+fw.x,H-fw.x,ad.x), rz=smoothstep(H+fw.y,H-fw.y,ad.y), road=max(rx,rz);
  vec4 n1=texture2D(tNoise,p*.021), n2=texture2D(tNoise,p*.17), n3=texture2D(tNoise,p*.9);
  float dist=length(vP-uEye);
  // Asphalt with worn wheel paths and patches
  vec3 alb=vec3(.050,.052,.060)*(.72+.42*n1.r+.32*(n3.g-.5)*exp(-dist*.03));
  float patchy=step(.63,texture2D(tNoise,floor(p/vec2(5.5,8.))*.137).g); alb*=1.-.22*patchy;
  // Markings
  float mark=0., yel=0.;
  for(int i=0;i<2;i++){
    float x=i==0?d.x:d.y, z=i==0?d.y:d.x, s=i==0?p.y:p.x, r=i==0?rx:rz, f=i==0?fw.x:fw.y, g=i==0?fw.y:fw.x;
    float away=smoothstep(H+7.-g,H+7.+g,abs(z));
    yel=max(yel,r*away*(bandS(abs(x),.22,.07,f)));
    mark=max(mark,r*away*bandS(abs(x),6.3,.08,f)*smoothstep(.45+g*.1,.45-g*.1,abs(fract(s/9.)-.5)*2.));
    mark=max(mark,r*away*bandS(abs(x),H-.7,.07,f));
    float cw=smoothstep(2.+g,2.-g,abs(abs(z)-(H+3.2)));
    mark=max(mark,r*cw*smoothstep(.27+f*.6,.27-f*.6,abs(fract(x/1.3)-.5))*step(abs(x),H-1.));
    mark=max(mark,r*bandS(abs(z),H+6.4,.22,g)*step(abs(x),H-.6)*step(0.,x*z*(i==0?1.:-1.)));
  }
  float wear=.55+.45*smoothstep(.30,.62,n2.r+.25*n3.g);
  alb=mix(alb,vec3(.55,.56,.55),mark*wear*.85); alb=mix(alb,vec3(.62,.38,.06),yel*wear*.9);
  // Pavement and the inside of each block
  vec2 tile=abs(fract(p/1.6)-.5); vec2 tf=fwidth(p/1.6);
  float joint=1.-.35*max(smoothstep(.5-.02-tf.x,.5,tile.x),smoothstep(.5-.02-tf.y,.5,tile.y))*exp(-dist*.03);
  vec3 pave=vec3(.095,.092,.098)*(.7+.5*n1.r)*joint;
  float bt=texture2D(tBlock,(floor(p/PITCH)+.5)/64.).r*255.;
  vec2 c=abs(p-(floor(p/PITCH)+.5)*PITCH); float inner=max(c.x,c.y);
  if(bt>2.5&&bt<3.5){ float gr=smoothstep(36.,35.5,inner)*smoothstep(3.6,4.,min(c.x,c.y))*smoothstep(9.6,10.,length(c));
    pave=mix(pave,vec3(.020,.060,.030)*(.5+n2.r+.5*n3.g),gr); }
  float curb=max(bandS(max(ad.x,0.),H+.18,.18,fw.x)*(1.-rz)*step(H,ad.y),bandS(ad.y,H+.18,.18,fw.y)*(1.-rx)*step(H,ad.x));
  alb=mix(pave,alb,road); alb=mix(alb,vec3(.26,.25,.25),curb);
  // Snow settles on the pavement and the edges, and gets pushed off the driving lines
  float lane=min(rx>.5?min(abs(ad.x-3.4),abs(ad.x-8.6)):9.,rz>.5?min(abs(ad.y-3.4),abs(ad.y-8.6)):9.);
  float sn=uMood.y*mix(.95,smoothstep(.45,2.0,lane+(n2.r-.5)*2.6+(n1.r-.5)*1.6)*.8,road)*smoothstep(.18,.52,n1.r*.5+n2.r*.55+.10); alb=mix(alb,vec3(.55,.60,.70)*(.8+.35*n3.g),sn);
  // Manhole covers and oil stains
  vec2 mh=p-vec2(1.9,0.)-(floor((p-vec2(1.9,0.))/37.)+.5)*37.; float md=length(mh); alb*=1.-road*.55*smoothstep(.46,.43,md)*(.6+.4*step(.5,fract(md*9.)));
  // Wetness: thin film everywhere, deep puddles in the dips
  float pud=smoothstep(.50,.60,n1.r+.16*(n2.r-.5)+.05*road+(uMood.x-1.)*.22)*(1.-sn);
  vec2 rip=(texture2D(tNoise,p*.35+vec2(uTime*.35,uTime*.21)).rb-.5)+(texture2D(tNoise,p*.6-vec2(uTime*.4,-uTime*.3)).br-.5);
  if(dist<34.&&uMood.y<.5&&uMood.x>.9){                    // rings where the rain lands
    for(int k=0;k<2;k++){ vec2 g=p*1.15+float(k)*.5, ci=floor(g); float hh=h21(ci+float(k)*37.), ph=fract(uTime*1.3+hh*7.); vec2 o=fract(g)-.5-(vec2(hh,fract(hh*17.))-.5)*.5; float l=length(o); rip+=normalize(o+.0001)*sin((l-ph*.42)*48.)*smoothstep(.07,.0,abs(l-ph*.42))*(1.-ph)*2.6*(1.-dist/34.); }
  }
  vec2 grit=vec2(n3.g,texture2D(tNoise,p*1.7+.37).g)-.5;
  vec3 V=normalize(uEye-vP); float ndv=max(V.y,.02);
  float fres=.05+.95*pow(clamp(1.-ndv,0.,1.),4.2);
  vec2 base=vR.xy/vR.w; vec2 wob=mix(grit*.020,rip*.010,pud);
  vec3 ref=vec3(0.); float tw=0.; float spread=mix(.085,.014,pud);
  for(int i=0;i<REF_TAPS;i++){                         // smear upwards and downwards: the long streaks of wet asphalt
    float t=(float(i)+.5+(h21(gl_FragCoord.xy+fract(uTime)*7.)-.5)*.9)/float(REF_TAPS)*2.-1.;
    float w=1.-abs(t)*.75;
    ref+=min(texture2D(tRef,base+vec2(wob.x,wob.y+t*spread)).rgb,vec3(6.))*w; tw+=w;
  }
  ref/=tw;
  float wet=mix(road>.5?.62:.40,1.,pud)*min(uMood.x,1.)*(1.-.85*sn);
  vec3 L=cityLight(vP,vec3(0.,1.,0.));
  vec3 col=alb*L*mix(1.,.55,pud);
  col+=ref*fres*wet*uRef;
  col+=alb*vec3(.5,.35,.3)*.12;
  float wallD=max(0.,37.5-inner); if(bt<1.5&&wallD<=0.) col*=.62+.38*smoothstep(0.,1.6,inner-37.5);   // soft shadow at the foot of buildings
  gl_FragColor=vec4(fogged(col,vP),1.);
}`;

class City {
  constructor(scene, noise) {
    this.scene = scene; this.blocks = new Map(); this.cx = this.cz = null;
    this.noise = noise;
    const bt = new Uint8Array(64 * 64 * 4);
    for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) bt[(j * 64 + i) * 4] = this.type(i, j);
    this.tBlock = new THREE.DataTexture(bt, 64, 64); this.tBlock.wrapS = this.tBlock.wrapT = THREE.RepeatWrapping; this.tBlock.needsUpdate = true;

    // Buildings
    const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, .5, 0);
    this.cap = (VIEW * 2 + 1) ** 2 * 9;
    this.info = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 4), 4); g.setAttribute('aI', this.info);
    this.bmesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      uniforms: { ...U, tNoise: { value: noise } },
      vertexShader: `attribute vec4 aI; varying vec3 vP,vN,vL,vS; flat varying vec4 vI;
        void main(){ vS=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
          vL=position*vS; vI=aI; vN=normal; vec4 w=instanceMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: BUILDING_FS,
    }), this.cap);
    this.bmesh.frustumCulled = false; scene.add(this.bmesh);

    // Neon signs
    const sg = new THREE.PlaneGeometry(1, 1); this.scap = (VIEW * 2 + 1) ** 2 * 14;
    this.suv = new THREE.InstancedBufferAttribute(new Float32Array(this.scap * 4), 4); sg.setAttribute('aUV', this.suv);
    this.smesh = new THREE.InstancedMesh(sg, new THREE.ShaderMaterial({
      uniforms: { ...U, tS: { value: signAtlas() } }, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 aUV; varying vec2 vU; varying vec3 vP; varying float vF; varying vec4 vA;
        void main(){ vU=uv; vA=aUV; vF=fract(aUV.x*13.7+instanceMatrix[3].x*.137+instanceMatrix[3].z*.071); vec4 w=instanceMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `precision highp float; ${GLSL_LIGHT} uniform sampler2D tS; varying vec2 vU; varying vec3 vP; varying float vF; varying vec4 vA;
        void main(){ vec2 u=vA.xy+vec2(gl_FrontFacing?vU.x:1.-vU.x,vU.y)*vA.zw;   // the back of a sign reads the right way round too
          float b=1.; if(vF>.86) b=step(.18,fract(sin(floor(uTime*11.+vF*80.))*43.7)); 
          vec3 c=pow(texture2D(tS,u).rgb,vec3(1.15)); gl_FragColor=vec4(fogged(c*2.3*b+c*.1+.004,vP),1.); }`,
    }), this.scap);
    this.smesh.frustumCulled = false; scene.add(this.smesh);

    // Street furniture. Everything here can be driven through.
    const std = o => cityMaterial({ roughness: .8, metalness: 0, ...o });
    const lamp = new Parts();
    lamp.add(new THREE.CylinderGeometry(.07, .11, 8, 8), '#23262e', { at: [0, 4, 0] }).box(2.4, .09, .12, 1.15, 8, 0, '#23262e').box(1.0, .07, .3, 2.2, 7.93, 0, '#ffc27a', { glow: 9 });
    lamp.box(.34, .5, .34, 0, .25, 0, '#1a1c22');
    const bin = new Parts(); bin.add(new THREE.CylinderGeometry(.34, .28, 1, 12), '#1f4a3c', { at: [0, .5, 0] }).add(new THREE.CylinderGeometry(.37, .37, .1, 12), '#0f1715', { at: [0, 1.03, 0] });
    const cone = new Parts(); cone.add(new THREE.ConeGeometry(.24, .8, 12), '#ff4a10', { at: [0, .42, 0], glow: .25 }).add(new THREE.CylinderGeometry(.13, .18, .16, 12), '#fff2e0', { at: [0, .42, 0], glow: .5 }).box(.6, .06, .6, 0, .03, 0, '#ff4a10');
    const stall = new Parts(); stall.box(2.6, .9, 1.1, 0, .45, 0, '#3a2418').box(2.9, .1, 1.7, 0, 2.35, .1, '#ff3a56', { glow: .35, rot: [.14, 0, 0] });
    for (const x of [-1.2, 1.2]) stall.box(.07, 2.3, .07, x, 1.15, .4, '#777c86');
    for (let i = 0; i < 9; i++) stall.box(.24, .2, .28, -1.05 + (i % 5) * .5, 1.0, i < 5 ? .25 : -.25, ['#ff9b2f', '#d8e04a', '#e0402f'][i % 3], { glow: .5 });
    stall.box(2.3, .06, .06, 0, 2.15, .3, '#ffe2a8', { glow: 6 });
    const box = new Parts(); box.box(1, .8, 1, 0, .4, 0, '#8a6238').box(1.02, .06, .16, 0, .5, 0, '#c9a878').box(.16, .82, 1.02, 0, .41, 0, '#c9a878');
    const tree = new Parts(); tree.add(new THREE.CylinderGeometry(.13, .22, 3, 7), '#2a1c16', { at: [0, 1.5, 0] });
    for (const [x, y, z, r] of [[0, 4.2, 0, 1.7], [.9, 3.6, .5, 1.2], [-.9, 3.7, -.3, 1.25], [.1, 3.5, -1, 1.1], [-.2, 5.2, .3, 1.1]]) {
      const ig = new THREE.IcosahedronGeometry(r, isTouch ? 1 : 2), P = ig.attributes.position;
      for (let i = 0; i < P.count; i++) { const f = 1 + .16 * Math.sin(P.getX(i) * 5.1 + r) * Math.sin(P.getY(i) * 4.3) * Math.sin(P.getZ(i) * 4.7 + 1); P.setXYZ(i, P.getX(i) * f, P.getY(i) * f, P.getZ(i) * f); }
      tree.add(ig, '#d8607c', { at: [x, y, z], crease: .5 });
    }
    const sig = new Parts(); sig.add(new THREE.CylinderGeometry(.08, .11, 5.6, 8), '#1b1e25', { at: [0, 2.8, 0] }).box(5.2, .09, .09, 2.6, 5.55, 0, '#1b1e25');
    for (const x of [2.6, 5.0]) { sig.box(.36, 1.0, .26, x, 5.3, 0, '#0c0d11'); for (const [y, c, g] of [[5.62, '#ff2a2a', 4], [5.3, '#ffb020', .15], [4.98, '#2dff8a', .15]]) for (const s of [-1, 1]) sig.add(new THREE.CylinderGeometry(.11, .11, .04, 12), c, { rot: [Math.PI / 2, 0, 0], at: [x, y, s * .14], glow: g }); }
    const gar = new Parts(), W = ROAD + 9, sag = x => 9.2 + 2.2 * (2 * x / W) ** 2;
    for (let i = 0; i < 16; i++) { const a = -W / 2 + i * W / 16, b = a + W / 16, y0 = sag(a), y1 = sag(b), g = new THREE.BoxGeometry(Math.hypot(b - a, y1 - y0), .035, .035); g.rotateZ(Math.atan2(y1 - y0, b - a)); g.translate((a + b) / 2, (y0 + y1) / 2, 0); gar.add(g, '#0c0d11', { crease: 0 }); }
    for (let i = 1; i < 16; i++) { const x = -W / 2 + i * W / 16, g = new THREE.SphereGeometry(.34, 8, 5); g.scale(1, .82, 1); gar.add(g, '#ffffff', { at: [x, sag(x) - .42, 0], glow: 1.5, paint: 1 }); }
    const tank = new Parts(); tank.add(new THREE.CylinderGeometry(1.5, 1.5, 2.6, 16), '#3a2c26', { at: [0, 3.1, 0] }).add(new THREE.ConeGeometry(1.7, 1.1, 16), '#1d1715', { at: [0, 4.9, 0] }); for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) tank.box(.14, 1.9, .14, x, .95, z, '#15161a');
    const mast = new Parts(); mast.box(.16, 11, .16, 0, 5.5, 0, '#20232b').box(1.6, .08, .08, 0, 8, 0, '#20232b').box(.34, .34, .34, 0, 11.1, 0, '#ff2020', { glow: 7, flash: 1 });
    const n = (VIEW * 2 + 1) ** 2;
    const mk = (parts, cap, seen) => { const geo = parts.build(); return { s: new Swarm(scene, geo, std(), cap, seen || !isTouch ? 0 : 1), d: new Swarm(scene, geo.clone(), std(), 24) }; };
    this.props = { lamp: mk(lamp, n * 13, true), bin: mk(bin, n * 6), cone: mk(cone, n * 6 + 40), stall: mk(stall, n * 3), box: mk(box, n * 6), tree: mk(tree, n * 9), signal: mk(sig, n * 2) };
    this.trim = new Swarm(scene, new Parts().box(1, 1, 1, 0, 0, 0, '#ffffff', { paint: 1 }).build(), std(), n * 34); this.gar = new Swarm(scene, gar.build(), std(), n * 2); this.tank = new Swarm(scene, tank.build(), std(), n * 2); this.mast = new Swarm(scene, mast.build(), std(), n * 2);
    const cg0 = new THREE.CylinderGeometry(.35, 3.6, 7.8, 18, 1, true); cg0.translate(0, 3.9, 0);
    this.cones = new THREE.InstancedMesh(cg0, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: U,
      vertexShader: 'varying float y; varying vec3 n,v,w; void main(){ y=position.y/7.8; vec4 p=instanceMatrix*vec4(position,1.); w=p.xyz; vec4 q=viewMatrix*p; v=-normalize(q.xyz); n=normalize(mat3(viewMatrix)*mat3(instanceMatrix)*normal); gl_Position=projectionMatrix*q; }',
      fragmentShader: 'uniform vec3 uEye; uniform vec4 uMood; varying float y; varying vec3 n,v,w; void main(){ float e=pow(abs(dot(normalize(n),normalize(v))),2.5), d=length(w-uEye); gl_FragColor=vec4(vec3(1.,.60,.28)*e*y*y*.085*(1.+uMood.y)*smoothstep(3.,14.,d)*smoothstep(170.,60.,d),1.); }' }), isTouch ? 1 : n * 13);
    this.cones.frustumCulled = false; this.cones.layers.set(1); this.cones.renderOrder = 4; this.cones.count = 0; scene.add(this.cones);
    this.debris = [];

    // Elevated railway and train
    const rail = new Parts(); rail.box(7, .7, LAMP, 0, 9.6, 0, '#30343f').box(.2, 1, LAMP, 3.4, 10.4, 0, '#20232b').box(.2, 1, LAMP, -3.4, 10.4, 0, '#20232b').box(.06, .09, LAMP, 3.52, 9.4, 0, '#19d3ff', { glow: 2.4 }).box(.06, .09, LAMP, -3.52, 9.4, 0, '#19d3ff', { glow: 2.4 });
    const pil = new Parts(); pil.box(1.5, 9.3, 1.5, 0, 4.65, 0, '#3b3f4b').box(5.6, .9, 1.6, 0, 8.9, 0, '#3b3f4b').box(1.56, .5, 1.56, 0, 1.0, 0, '#ffb020', { glow: .5 }).box(1.56, .25, 1.56, 0, 1.0, 0, '#111');
    const tr = new Parts(); tr.box(2.9, 3.0, 17.2, 0, 12.0, 0, '#a9b0bd').box(2.94, .3, 17.2, 0, 10.9, 0, '#ff5a1f', { glow: .5 });
    for (let i = 0; i < 9; i++) tr.box(2.96, 1.05, 1.35, 0, 12.4, -7.2 + i * 1.8, '#ffe6bd', { glow: 2.4 });
    this.rail = new Swarm(scene, rail.build(), std(), 60); this.pil = new Swarm(scene, pil.build(), std(), 60); this.train = new Swarm(scene, tr.build(), std(), 8);

    // Ramps, cash and repair kits
    const rg = new Parts(), wedge = new THREE.Shape([new THREE.Vector2(-5, 0), new THREE.Vector2(5, 0), new THREE.Vector2(5, 2.3)]);
    const wg = new THREE.ExtrudeGeometry(wedge, { depth: 5.4, bevelEnabled: false }); wg.translate(0, 0, -2.7); wg.rotateY(-Math.PI / 2);
    rg.add(wg, '#2b2f39', { crease: 0 });
    const a = Math.atan2(2.3, 10);
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const z = -3.6 + i * 2.4; rg.box(1.5, .05, .42, 0, 0, 0, '#ffc21a', { glow: .8, rot: [0, s * .6, 0] }); const G = rg.g[rg.g.length - 1]; G.rotateX(-a); G.translate(s * .58, (z + 5) * .23 + .05, z); }
    for (const s of [-1, 1]) { rg.box(.12, .12, 10.2, 0, 0, 0, '#ff5a1f', { glow: 1.6 }); const G = rg.g[rg.g.length - 1]; G.rotateX(-a); G.translate(s * 2.7, 1.2, 0); }
    this.ramp = new Swarm(scene, rg.build(), std(), 60);
    const cg = new Parts(); cg.box(1.15, .42, .62, 0, 0, 0, '#3dff8b', { glow: .75 }).box(.26, .44, .64, 0, 0, 0, '#f4ffe9', { glow: 1.1 });
    this.cash = new Swarm(scene, cg.build(), std(), 260);
    const kg = new Parts(); kg.box(1.2, .9, .6, 0, 0, 0, '#ffffff', { glow: .25 }).box(.7, .2, .64, 0, 0, 0, '#ff2b45', { glow: 3 }).box(.2, .66, .64, 0, 0, 0, '#ff2b45', { glow: 3 });
    this.kit = new Swarm(scene, kg.build(), std(), 20);
    const eg = new Parts(); eg.add(new THREE.IcosahedronGeometry(.62, 0), '#19d3ff', { glow: 2.2, crease: 0 }).add(new THREE.TorusGeometry(.95, .05, 6, 26), '#bff3ff', { glow: 3, rot: [Math.PI / 2, 0, 0] });
    const ng = new Parts(); ng.add(new THREE.CylinderGeometry(.34, .34, 1.1, 16), '#2f6dff', { glow: .9 }).add(new THREE.SphereGeometry(.34, 14, 8), '#2f6dff', { glow: .9, at: [0, .55, 0] }).box(.2, .3, .2, 0, .98, 0, '#dfe8ff', { glow: 1 }).add(new THREE.CylinderGeometry(.36, .36, .2, 16), '#ffffff', { glow: 2 });
    this.emp = new Swarm(scene, eg.build(), std(), 20); this.nit = new Swarm(scene, ng.build(), std(), 20);

    // Road surface
    this.ref = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType });
    this.refM = new THREE.Matrix4(); this.refCam = new THREE.PerspectiveCamera();
    const gg = new THREE.PlaneGeometry(1400, 1400, 1, 1); gg.rotateX(-Math.PI / 2);
    this.ground = new THREE.Mesh(gg, new THREE.ShaderMaterial({
      defines: { REF_TAPS: isTouch ? 5 : 9 },
      uniforms: { ...U, tRef: { value: this.ref.texture }, tNoise: { value: noise }, tBlock: { value: this.tBlock }, uRef: { value: 1.5 }, uRM: { value: this.refM } },
      vertexShader: 'uniform mat4 uRM; varying vec3 vP; varying vec4 vR; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vR=uRM*w; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: GROUND_FS,
    }));
    this.ground.frustumCulled = false; this.ground.layers.set(1); scene.add(this.ground);

    // Sky
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: { ...U, tNoise: { value: noise } },
      vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); gl_Position=p.xyww; }',
      fragmentShader: `precision highp float; uniform sampler2D tNoise; uniform float uTime,uFlash; uniform vec3 uFog,uHaze; uniform vec4 uMood; varying vec3 vD;
        void main(){ vec3 d=normalize(vD); float h=max(d.y,0.);
          vec2 u=d.xz/(h+.18)*.10; float c=texture2D(tNoise,u+uTime*.002).r*.65+texture2D(tNoise,u*2.7-uTime*.003).r*.35;
          c=smoothstep(.34,.74,c);
          vec3 lo=uFog+uHaze, hi=mix(vec3(.006,.009,.024),vec3(.030,.030,.095),uMood.w)+uMood.y*vec3(.018,.02,.03);
          vec3 col=mix(lo,hi,smoothstep(0.,.45,h)); float sun=max(dot(d,normalize(vec3(.25,.04,1.))),0.); col+=uMood.w*(vec3(1.,.36,.10)*pow(sun,7.)*.55+vec3(1.,.62,.30)*pow(sun,220.)*2.5)*(1.-.6*c);
          col+=c*mix(vec3(.060,.024,.040)+uHaze*uMood.w*.8,vec3(.018,.022,.05),smoothstep(0.,.5,h));
          col+=uFlash*vec3(.55,.65,1.)*(.15+c*1.2); gl_FragColor=vec4(col,1.); }`,
    }));
    this.sky.frustumCulled = false; this.sky.renderOrder = -1; scene.add(this.sky);
  }

  // 0 four buildings with alleys, 1 two long buildings, 2 one tower in a plaza, 3 park, 4 market yard
  type(i, j) { const r = seeded(mod(i, 64), mod(j, 64), 1)(); return r < .42 ? 0 : r < .62 ? 1 : r < .76 ? 2 : r < .89 ? 3 : 4; }

  block(i, j) {
    const key = i + ',' + j; let b = this.blocks.get(key); if (b) return b;
    const r = seeded(i, j, 2), t = this.type(i, j), cx = (i + .5) * PITCH, cz = (j + .5) * PITCH, H = 37.5;
    b = { i, j, t, solid: [], build: [], signs: [], props: [], cash: [], ramps: [], kits: [], trims: [], gars: [], tanks: [], masts: [], parked: [] };
    const near = Math.hypot(i, j), tall = r() < .3 ? 1.7 : 1;
    const add = (x, z, w, d, h) => {
      b.solid.push({ x0: cx + x - w / 2, x1: cx + x + w / 2, z0: cz + z - d / 2, z1: cz + z + d / 2 });
      const s = r(), st = r(), hu = r();
      const setback = h > 34 && r() < .6;
      b.build.push([cx + x, 0, cz + z, w, setback ? h * .62 : h, d, s, st, hu]);
      const T = (X, Y, Z, sx, sy, sz, c, rz = 0, ry = 0) => b.trims.push([cx + x + X, Y, cz + z + Z, sx, sy, sz, c, ry, rz]), tone = st < .33 ? 0 : st < .66 ? 1 : 2, H1 = setback ? h * .62 : h;
      T(0, 4.85, 0, w + .7, .34, d + .7, tone); T(0, H1 + .1, 0, w + .8, .9, d + .8, tone); if (st < .33) T(0, H1 - 3.4, 0, w + .4, .3, d + .4, tone);
      if (setback) T(0, h, 0, w * .7 + .7, .8, d * .7 + .7, tone);
      if (!setback) for (let k = 0; k < 3; k++) T(r(-w * .3, w * .3), H1 + 1.4, r(-d * .3, d * .3), r(1.6, 4), r(1.4, 2.6), r(1.6, 4), 3);
      if (!setback && h < 40 && r() < .5) b.tanks.push([cx + x + r(-w * .25, w * .25), H1 + .4, cz + z + r(-d * .25, d * .25)]);
      if (h > 48) b.masts.push([cx + x, h, cz + z]);
      if (setback) b.build.push([cx + x, h * .62, cz + z, w * .7, h * .38, d * .7, r(), st, hu]);
      // Signs on the sides that face a street
      for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const faces = nx ? Math.abs(x + nx * w / 2) > H - 1 && Math.sign(x) === nx || Math.abs(x) < 1 : Math.abs(z + nz * d / 2) > H - 1 && Math.sign(z) === nz || Math.abs(z) < 1;
        if (!faces) continue;
        const half = (nx ? d : w) / 2, ex = cx + x + nx * w / 2, ez = cz + z + nz * d / 2;
        for (let k = 0; k < Math.floor(half * 2 / 6.2); k++) if (r() < .42) { const o = -half + (k + .5) * 6.2; b.trims.push([ex + nx * .85 + nz * o, 3.55, ez + nz * .85 + nx * o, 5.5, .10, 1.75, 4 + Math.floor(r(5)), Math.atan2(nx, nz), 0, .28]); }   // awnings
        if (r() < .75) {
          const o = r(-half + 2, half - 2), k = Math.floor(r(8)), sh = r(8, 13), sw = sh * .25;
          b.signs.push([ex + nx * (sw / 2 + .3) + nz * o, 6 + sh / 2 + r(4), ez + nz * (sw / 2 + .3) + nx * o, nx ? 0 : Math.PI / 2, sw, sh, k / 8, .5, .125, .5]);
        }
        if (r() < .5 && half > 6) {
          const k = Math.floor(r(8)), sw = Math.min(half * 1.5, r(10, 17));
          b.signs.push([ex + nx * .18, r(7, 13), ez + nz * .18, Math.atan2(nx, nz), sw, sw / 4, (k % 2) * .5, .375 - (k >> 1) * .125, .5, .125]);
        }
      }
    };
    const ht = () => (r() ** 2 * 62 + 13) * tall;
    if (t === 0) { const a = 5.2; for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(sx * (H + a) / 2, sz * (H + a) / 2, H - a, H - a, ht()); }
    if (t === 1) { const a = 6, v = r() < .5; for (const s of [-1, 1]) v ? add(s * (H + a) / 2, 0, H - a, H * 2, ht()) : add(0, s * (H + a) / 2, H * 2, H - a, ht()); }
    if (t === 2) { add(0, 0, 40, 40, 70 + r(70)); for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283 + .39; b.props.push(['tree', cx + Math.cos(a) * 32, cz + Math.sin(a) * 32, r(6)]); } }
    if (t === 3) for (let k = 0; k < 9; k++) { const x = r(12, 32) * (k % 2 ? 1 : -1), z = r(12, 32) * (k % 4 < 2 ? 1 : -1); b.props.push(['tree', cx + x, cz + z, r(6)]); }
    if (t === 4) {
      add(-26, -26, 20, 20, ht()); add(26, 26, 20, 20, ht());
      for (let k = 0; k < 3; k++) b.props.push(['stall', cx - 20 + k * 20, cz + (k - 1) * 9, r(6)]);
      for (let k = 0; k < 6; k++) b.props.push(['box', cx + r(-30, 30), cz + r(-10, 10) + (k % 2 ? 20 : -20) * 0, r(6)]);
    }
    // Lamps down the two streets this block owns
    for (let q = 1; q < 4; q++) for (const s of [-1, 1]) {
      const o = s * (ROAD / 2 + .5);
      b.props.push(['lamp', i * PITCH + o, j * PITCH + q * LAMP, s > 0 ? Math.PI : 0]);
      b.props.push(['lamp', i * PITCH + q * LAMP, j * PITCH + o, s > 0 ? Math.PI / 2 : -Math.PI / 2]);
    }
    if (mod(i, RAIL_EVERY) !== RAIL_AT && r() < .34) { const c = Math.floor(r(3)), o = r(20, 40); for (let k = 0; k < 3; k++) if (o + k * 17 < 92) b.gars.push([i * PITCH, j * PITCH + o + k * 17, 0, c]); }
    if (r() < .22) { const c = Math.floor(r(3)), o = r(20, 40); for (let k = 0; k < 3; k++) if (o + k * 17 < 92) b.gars.push([i * PITCH + o + k * 17, j * PITCH, Math.PI / 2, c]); }
    { const o = ROAD / 2 + .8; b.props.push(['signal', i * PITCH + o, j * PITCH + o, Math.PI], ['signal', i * PITCH - o, j * PITCH - o, 0]); }
    // Parked cars along the kerbs
    for (const v of [true, false]) for (const s of [-1, 1]) for (let k = 0; k < 6; k++) { const pr = r(), kd = r(), cl = r(); if (pr > .30) continue; const al = 26 + k * 11, o = s * 11.75; b.parked.push({ x: i * PITCH + (v ? o : al), z: j * PITCH + (v ? al : o), h: v ? (s > 0 ? Math.PI : 0) : (s > 0 ? Math.PI / 2 : -Math.PI / 2), k: kd < .4 ? 'sedan' : kd < .8 ? 'hatch' : 'van', c: cl }); }
    for (let k = 0; k < 5; k++) {
      const v = r() < .5, s = r() < .5 ? -1 : 1, al = r(20, 90), o = s * (ROAD / 2 + 2.4), kind = r() < .55 ? 'bin' : r() < .5 ? 'box' : 'stall';
      if (kind === 'stall' && r() < .4) continue;
      b.props.push(v ? [kind, i * PITCH + o, j * PITCH + al, s > 0 ? -Math.PI / 2 : Math.PI / 2] : [kind, i * PITCH + al, j * PITCH + o, s > 0 ? Math.PI : 0]);
    }
    // Something worth driving to on each street
    for (const v of [true, false]) {
      const railway = v && mod(i, RAIL_EVERY) === RAIL_AT, q = r(), lane = railway ? pick2(r, [-8, 8]) : pick2(r, [-8, -3.4, 3.4, 8]);
      const at = (o, al) => v ? [i * PITCH + o, j * PITCH + al] : [i * PITCH + al, j * PITCH + o];
      if (q < .46) for (let k = 0; k < 7; k++) { const w = r() < 2 ? Math.sin(k / 6 * Math.PI) * 0 : 0; b.cash.push([...at(lane + w, 34 + k * 7), .8]); }
      else if (q < .64) {
        const dir = r() < .5 ? 1 : -1, c = at(lane, 55), h = v ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? Math.PI / 2 : -Math.PI / 2);
        b.ramps.push({ x: c[0], z: c[1], h, s: Math.sin(h), c: Math.cos(h) });
        for (let k = 0; k < 4; k++) b.cash.push([...at(lane, 55 + dir * (11 + k * 6)), 3.6 + Math.sin((k + .6) / 4 * Math.PI) * 1.1]);
      } else if (q < .72) for (let k = 0; k < 5; k++) b.props.push(['cone', ...at(lane + (k % 2) * .8, 40 + k * 5), 0]);
      else if (q < .86) b.kits.push([...at(lane, 55), 1, q < .775 ? 'kit' : q < .82 ? 'emp' : 'nit']);
    }
    if (t === 0 || t === 4) for (let k = 0; k < 5; k++) b.cash.push([cx, cz - 24 + k * 12, .8]);     // cash in the alleys
    if (t === 3) for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; b.cash.push([cx + Math.cos(a) * 7, cz + Math.sin(a) * 7, .8]); }
    this.blocks.set(key, b); return b;
  }

  reseed(seed) { CITY_SEED = seed; const d = this.tBlock.image.data; for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) d[(j * 64 + i) * 4] = this.type(i, j); this.tBlock.needsUpdate = true; }
  reset() { this.blocks.clear(); this.cx = null; this.debris.length = 0; }

  each(fn) { for (let j = this.cz - VIEW - 1; j <= this.cz + VIEW; j++) for (let i = this.cx - VIEW - 1; i <= this.cx + VIEW; i++) fn(this.block(i, j)); }

  // Refill the draw lists when the player crosses into a new part of the grid
  rebuild() {
    let n = 0, s = 0; this.rail.begin(); this.pil.begin(); this.ramp.begin(); for (const k of ['trim', 'gar', 'tank', 'mast']) this[k].begin();
    this.each(b => {
      for (const q of b.build) if (n < this.cap) {
        this.bmesh.setMatrixAt(n, place(q[0], q[1], q[2], 0, 0, 0, q[3], q[4], q[5])); this.info.setXYZW(n++, q[6], q[7], q[8], 0);
      }
      for (const q of b.signs) if (s < this.scap) { this.smesh.setMatrixAt(s, place(q[0], q[1], q[2], q[3], 0, 0, q[4], q[5], 1)); this.suv.setXYZW(s++, q[6], q[7], q[8], q[9]); }
      for (const q of b.trims) this.trim.put(place(q[0], q[1], q[2], q[7], q[9] || 0, q[8], q[3], q[4], q[5]), TRIM[q[6]]);
      for (const q of b.gars) this.gar.put(place(q[0], 0, q[1], q[2]), LANTERN[q[3]]);
      for (const q of b.tanks) this.tank.put(place(q[0], q[1], q[2])); for (const q of b.masts) this.mast.put(place(q[0], q[1], q[2]));
      for (const q of b.ramps) this.ramp.put(place(q.x, 0, q.z, q.h));
      if (mod(b.i, RAIL_EVERY) === RAIL_AT) for (let k = 0; k < 4; k++) {
        this.rail.put(place(b.i * PITCH, 0, b.j * PITCH + (k + .5) * LAMP));
        if (k) this.pil.put(place(b.i * PITCH, 0, b.j * PITCH + k * LAMP));
      }
    });
    this.bmesh.count = n; this.bmesh.instanceMatrix.needsUpdate = this.info.needsUpdate = true;
    this.smesh.count = s; this.smesh.instanceMatrix.needsUpdate = this.suv.needsUpdate = true;
    this.rail.end(); this.pil.end(); this.ramp.end(); for (const k of ['trim', 'gar', 'tank', 'mast']) this[k].end(); this.refreshProps();
    if (this.blocks.size > 400) for (const [k, b] of this.blocks) if (Math.abs(b.i - this.cx) > VIEW + 3 || Math.abs(b.j - this.cz) > VIEW + 3) this.blocks.delete(k);
  }
  refreshProps() {
    for (const k in this.props) this.props[k].s.begin();
    this.each(b => { for (const p of b.props) if (!p.gone) this.props[p[0]].s.put(place(p[1], 0, p[2], p[3])); });
    for (const k in this.props) this.props[k].s.end();
    if (!isTouch) { let n = 0; this.each(b => { for (const p of b.props) if (p[0] === 'lamp' && !p.gone && n < this.cones.instanceMatrix.count) this.cones.setMatrixAt(n++, place(p[1] + Math.cos(p[3]) * 2.2, .05, p[2] - Math.sin(p[3]) * 2.2)); }); this.cones.count = n; this.cones.instanceMatrix.needsUpdate = true; }
  }

  // Knock a prop flying
  smash(p, vx, vz) {
    p.gone = true; this.dirty = true;
    const kick = p[0] === 'lamp' || p[0] === 'tree' ? .35 : .8;
    this.debris.push({ k: p[0], x: p[1], y: .1, z: p[2], ry: p[3], rx: 0, rz: 0, vx: vx * kick + rand(-3, 3), vz: vz * kick + rand(-3, 3), vy: rand(4, 8), wx: rand(-6, 6), wz: rand(-6, 6), t: 0 });
    if (this.debris.length > 60) this.debris.shift();
  }

  update(dt, x, z, time) {
    const cx = Math.floor(x / PITCH + .5), cz = Math.floor(z / PITCH + .5);
    if (cx !== this.cx || cz !== this.cz) { this.cx = cx; this.cz = cz; this.rebuild(); this.dirty = false; }
    if (this.dirty) { this.refreshProps(); this.dirty = false; }
    this.ground.position.set(x, 0, z); this.sky.position.set(x, 0, z);
    for (const k in this.props) this.props[k].d.begin();
    this.debris = this.debris.filter(d => (d.t += dt) < 5);
    for (const d of this.debris) {
      d.vy -= 22 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.rx += d.wx * dt; d.rz += d.wz * dt;
      if (d.y < .1) { d.y = .1; if (d.vy < 0) d.vy *= -.35; const f = Math.exp(-3 * dt); d.vx *= f; d.vz *= f; d.wx *= f * f; d.wz *= f * f; }
      this.props[d.k].d.put(place(d.x, d.y, d.z, d.ry, d.rx, d.rz, d.t > 4 ? 5 - d.t : 1));
    }
    for (const k in this.props) this.props[k].d.end();
    this.cash.begin(); this.kit.begin(); this.emp.begin(); this.nit.begin();
    for (let j = cz - 2; j <= cz + 1; j++) for (let i = cx - 2; i <= cx + 1; i++) {
      const b = this.block(i, j);
      for (const c of b.cash) if (!c.gone) this.cash.put(place(c[0], c[2] + Math.sin(time * 3 + c[0] + c[1]) * .12, c[1], time * 2.4 + c[1] * .2, 0, .15));
      for (const c of b.kits) if (!c.gone) this[c[3] || 'kit'].put(place(c[0], 1.2 + Math.sin(time * 3) * .15, c[1], time * 1.8));
    }
    this.cash.end(); this.kit.end(); this.emp.end(); this.nit.end();
    // A train every few seconds on the nearest line
    this.train.begin();
    const line = Math.round((cx - RAIL_AT) / RAIL_EVERY) * RAIL_EVERY + RAIL_AT;
    this.trainZ = mod(time * 30, 900) - 450;
    for (let k = 0; k < 6; k++) this.train.put(place(line * PITCH, 0, cz * PITCH + this.trainZ - k * 17.8));
    this.train.end();
  }

  // Mirror image of the city for the wet road
  renderReflection(renderer, scene, cam) {
    const r = this.refCam, V = _p.setFromMatrixPosition(cam.matrixWorld), pos = V.clone();
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    r.position.set(pos.x, -pos.y, pos.z); r.up.set(up.x, -up.y, up.z);
    r.lookAt(pos.x + fwd.x, -pos.y - fwd.y, pos.z + fwd.z);
    r.projectionMatrix.copy(cam.projectionMatrix); r.updateMatrixWorld(); r.layers.set(0);
    this.refM.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(r.projectionMatrix).multiply(r.matrixWorldInverse);
    const old = renderer.getRenderTarget();
    renderer.setRenderTarget(this.ref); renderer.clear(); renderer.render(scene, r); renderer.setRenderTarget(old);
  }

  // Solid boxes near a point: buildings in this block plus railway pillars
  solids(x, z, out) {
    out.length = 0;
    const i = Math.floor(x / PITCH), j = Math.floor(z / PITCH);
    for (const s of this.block(i, j).solid) out.push(s);
    const kx = Math.round(x / PITCH);
    if (mod(kx, RAIL_EVERY) === RAIL_AT) {
      const q = Math.round(z / LAMP);
      if (mod(q, 4)) { const px = kx * PITCH, pz = q * LAMP; out.push({ x0: px - .8, x1: px + .8, z0: pz - .8, z1: pz + .8, pillar: true }); }
    }
    return out;
  }
  inside(x, z, pad = 0) { for (const s of this.block(Math.floor(x / PITCH), Math.floor(z / PITCH)).solid) if (x > s.x0 - pad && x < s.x1 + pad && z > s.z0 - pad && z < s.z1 + pad) return true; return false; }

  // Height of the ground, counting ramps
  height(x, z) {
    let h = 0;
    for (const i of [Math.floor((x - 6) / PITCH), Math.floor((x + 6) / PITCH)]) for (const j of [Math.floor((z - 6) / PITCH), Math.floor((z + 6) / PITCH)])
      for (const r of this.block(i, j).ramps) {
        const dx = x - r.x, dz = z - r.z, f = dx * r.s + dz * r.c, l = dx * r.c - dz * r.s;
        if (Math.abs(f) < 5 && Math.abs(l) < 2.8) h = Math.max(h, (f + 5) * .23);
      }
    return h;
  }
}
const TRIM = ['#3a2c2a', '#2b2f38', '#30353f', '#1c1f26', '#a82438', '#1d6d73', '#b5762a', '#2c3f86', '#cfc6b4'].map(c => new THREE.Color(c));
const LANTERN = ['#ff3a1c', '#ffb03a', '#ff5aa0'].map(c => new THREE.Color(c));
const pick2 = (r, a) => a[Math.floor(r() * a.length)];
