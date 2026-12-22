// L'océan : une seule nappe, de l'horizon à l'horizon, qui passe par la section de la vague.
import { THREE, G, Pass, raw, target, clamp, mix, PERIOD, HASH_GLSL, SKY_GLSL, SHADOW_GLSL } from './core.js';
import { WAVE_GLSL, U_TROUGH, U_LIP0, U_TIP, U_CREST, COLS, FLOW } from './wave.js';

const WAVES = 34;
function spectrum(tile, lmin, lmax, slope, spread, seed) {      // composantes entières sur la tuile
  let s = seed; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; const k = [], p = [];
  for (let i = 0; i < WAVES; i++) {
    const l = lmin * Math.pow(lmax / lmin, 1 - (i + r() * .8) / WAVES), a = (r() + r() + r() - 1.5) / 1.5 * spread + .5;
    let kx = Math.round(Math.cos(a) * tile / l), ky = Math.round(Math.sin(a) * tile / l); if (!kx && !ky) kx = 1;
    const kk = Math.hypot(kx, ky) * 2 * Math.PI / tile;
    k.push(new THREE.Vector4(kx, ky, slope / Math.sqrt(WAVES) * 1.4 / kk * Math.pow(l / lmax, .08), Math.sqrt(9.81 * kk + 7.4e-5 * kk ** 3))); p.push(r() * 6.283);
  }
  return { k, p };
}
class WaveTex {
  constructor(tile, lmin, lmax, slope, spread, seed, size) {
    const s = spectrum(tile, lmin, lmax, slope, spread, seed); this.tile = tile;
    this.rt = target(size, size, { minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: size > 256 ? 2 : 1 });
    this.pass = new Pass(`uniform vec4 uK[${WAVES}]; uniform float uP[${WAVES}]; uniform float uT,uL;
      void main(){ float h=0.; vec2 s=vec2(0.); for(int i=0;i<${WAVES};i++){ vec4 k=uK[i]; float a=6.28318531*dot(k.xy,vUv)-mod(k.w*uT,6.28318531)+uP[i]; float w=exp(1.35*(sin(a)-1.)); h+=k.z*(w-.42); s+=k.z*1.35*w*cos(a)*k.xy*6.28318531/uL; } o=vec4(h,s,dot(s,s)); }`,
      { uK: { value: s.k }, uP: { value: s.p }, uT: { value: 0 }, uL: { value: tile } });
  }
  update(R, t) { this.pass.u.uT.value = t; this.pass.render(R, this.rt); }
}

export class Ocean {
  constructor(R, tex, quality = 1) {
    this.A = new WaveTex(64, 4, 30, .16, .9, 77, 256);
    this.B = new WaveTex(12, .35, 4.5, .24, 1.25, 1234, 512);
    // écume : R dentelle (seuil haut : quelques fils ; seuil bas : nappe pleine), V bulles, B bouillons, A filaments
    const FO = { type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 2 };
    this.foam = target(2048, 2048, FO); this.rel = target(2048, 2048, FO);
    const BOU = HASH_GLSL + `
      float sph(vec2 p,int n){ float d=voro(p*float(n),n).x; return 1.-min(d*d*1.05,1.); }
      float bouillon(vec2 p){ vec2 w=vec2(fbm(p,8,5),fbm(p+.37,8,5))-.5,w2=vec2(fbm(p+.11,26,3),fbm(p+.71,26,3))-.5; float a=sph(p+w*.05,9),b=sph(p+w*.03+w2*.012+.13,23),c=sph(p+w2*.012+.41,55),d=sph(p+w2*.006+.77,130); return clamp((a*.46+b*.27+c*.17+d*.10-.42)/.56,0.,1.); }`;
    const bt = target(2048, 2048, { minFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }), bp = new Pass(BOU + 'void main(){ o=vec4(bouillon(vUv)); }'); bp.render(R, bt);
    new Pass(HASH_GLSL + `uniform sampler2D tH;
      float bord(vec2 p,int n){ vec2 v=voro(p*float(n),n); return clamp((v.y-v.x)/.62,0.,1.); } // 0 sur la paroi d'une alvéole
      void main(){ vec2 p=vUv; vec2 w=vec2(fbm(p,5,6),fbm(p+.37,5,6))-.5,w2=vec2(fbm(p+.11,24,4),fbm(p+.71,24,4))-.5; float n1=fbm(p+.6,9,5),n2=fbm(p+.2,22,4),n3=fbm(p+.83,50,3);
        // parois de quatre tailles : les grandes d'abord, rompues par endroits ; les petites comblent quand la mousse est dense
        float A=pow(1.-bord(p+w*.17+w2*.03,9),2.6)*(1.-.75*smoothstep(.42,.62,n1)),B=.93*pow(1.-bord(p+w*.13+w2*.03+.13,21),2.1)*(1.-.70*smoothstep(.38,.62,n2)),C=.80*pow(1.-bord(p+w*.08+w2*.02+.41,50),1.7)*(1.-.60*smoothstep(.36,.62,n1)),D=.62*pow(1.-bord(p+w2*.014+.23,118),1.4)*(1.-.45*smoothstep(.36,.64,n3));
        float l=max(max(A,B),max(C,D))*(.72+.62*n3); l=max(l,.34*n2+.20*n3);
        vec2 v=voro((p+w2*.02)*90.,90),v2=voro(p*200.,200); float bub=clamp(1.-v.x*1.15,0.,1.)*.6+clamp(1.-v2.x*1.1,0.,1.)*.4;
        float st=fbm(vec2(p.x,p.y+w.x*.05),24,4)*.6+fbm(p+.5,90,2)*.4;
        o=vec4(clamp(l,0.,1.),bub,texture(tH,p).r,st); }`, { tH: { value: bt.texture } }).render(R, this.foam);
    // relief : RV pente des bouillons, B éclats épars, A grandes masses (bruit doux, contrasté)
    new Pass(HASH_GLSL + `uniform sampler2D tH; float t(vec2 d){ return textureLod(tH,vUv+d/2048.,0.).r; }
      void main(){ vec2 p=vUv; vec2 g=vec2(t(vec2(1.,0.))-t(vec2(-1.,0.)),t(vec2(0.,1.))-t(vec2(0.,-1.)))*1024./${(48).toFixed(1)};
        vec2 w2=vec2(fbm(p+.31,30,4),fbm(p+.57,30,4))-.5; float e=0.; for(int k=0;k<2;k++){ int n=k==0?34:78; vec2 q=(p+w2*.03)*float(n); ivec2 i=ivec2(floor(q)); vec2 f=fract(q); for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ ivec2 c=ivec2(x,y); vec2 h=h2(i+c,n),m=h2(i+c+57,n); if(m.x>.40) continue; float d=length((vec2(c)+h-f)*vec2(1.,.8+m.y)); e=max(e,smoothstep(.12+.34*m.y,.0,d)*(.6+.4*m.y)); } }
        float m=fbm(p+.17,5,7); o=vec4(clamp(g*.5+.5,0.,1.),e,smoothstep(.26,.74,m)); }`, { tH: { value: bt.texture } }).render(R, this.rel); bt.dispose();
    // sillage : tuile torique en coordonnées d'eau
    this.WT = 48; this.wake = target(1024, 1024, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 1 });
    R.setRenderTarget(this.wake); R.setClearColor(0, 0); R.clear();
    this.initWake();

    this.u = {
      ...G, tProf: { value: tex.prof }, tAux: { value: tex.aux }, uWave: { value: new THREE.Vector4() }, uPh: { value: new THREE.Vector4() },
      tA: { value: this.A.rt.texture }, tB: { value: this.B.rt.texture }, tFoam: { value: this.foam.texture }, tRel: { value: this.rel.texture }, tWake: { value: this.wake.texture },
      uDeep: { value: new THREE.Vector3() }, uGlow: { value: new THREE.Vector3() }, uSurfer: { value: new THREE.Vector4(0, 0, 0, 0) }, uDx: { value: 8 * .135 / quality },
    };
    this.geo = this.geometry(quality);
    const vs = this.vs();
    // seule la lèvre peut être trouée : le reste reste opaque, sinon la carte graphique calcule aussi l'eau cachée
    this.mat = raw({ uniforms: this.u, vertexShader: vs, fragmentShader: this.fs(), side: THREE.DoubleSide }); this.matLip = raw({ uniforms: this.u, defines: { LEVRE: 1 }, vertexShader: vs, fragmentShader: this.fs(), side: THREE.DoubleSide, alphaToCoverage: true });
    this.mesh = new THREE.Mesh(this.geo, [this.mat, this.matLip]); this.mesh.frustumCulled = false;
    this.shadowMat = raw({ uniforms: { ...this.u, uLight: { value: new THREE.Matrix4() } }, defines: { SHADOW: 1 }, vertexShader: vs, fragmentShader: 'out vec4 o; void main(){ o=vec4(1.); }', side: THREE.DoubleSide, colorWrite: false });
    this.shadowMesh = new THREE.Mesh(this.geoS, this.shadowMat); this.shadowMesh.frustumCulled = false;
  }
  geometry(q) {
    const us = [], ex = [], seg = (a, b, n, last) => { for (let i = 0; i < n + (last ? 1 : 0); i++) { us.push(mix(a, b, i / n)); ex.push(0); } }, k = q;
    const F = 34, far = (s) => { for (let i = 0; i < F; i++) { const t = s < 0 ? 1 - i / F : (i + 1) / F; us.push(s < 0 ? 0 : 1); ex.push(s * 5 * (Math.pow(1800, t) - 1)); } };
    far(-1); seg(0, U_TROUGH, Math.round(24 * k)); seg(U_TROUGH, U_LIP0, Math.round(84 * k)); seg(U_LIP0, U_TIP, Math.round(46 * k), true);
    seg(U_TIP + 1 / (COLS - 1), U_CREST, Math.round(44 * k)); seg(U_CREST, 1, Math.round(46 * k), true); far(1);
    const xs = [], x0 = -34, x1 = 17, dx = .135 / k; for (let x = x0; x <= x1; x += dx) xs.push(x); const grow = (s, x) => { let h = dx; const r = []; while (Math.abs(x) < 9500) { h *= 1.06; x += s * h; r.push(x); } return r; };
    const L = grow(-1, x0), Rr = grow(1, x1); while ((L.length + xs.length + Rr.length - 1) % 8) Rr.push(Rr.at(-1) * 1.06); xs.unshift(...L.reverse()); xs.push(...Rr);
    const NX = xs.length, NU = us.length, pos = new Float32Array(NX * NU * 3), idx = [[], []], sh = [];
    for (let i = 0, o = 0; i < NX; i++) { const x = xs[i]; for (let j = 0; j < NU; j++) { pos[o++] = x; pos[o++] = us[j]; pos[o++] = ex[j]; } }
    // pas des colonnes selon la rangée : fin sur la lèvre, large au loin. Un triangle plus petit qu'un pixel coûte cher et ne se voit pas
    const pas = us.map((u, j) => ex[j] ? 8 : u < U_TROUGH * .6 ? 4 : u < U_LIP0 - .04 ? 2 : u < U_CREST + .10 ? 1 : u < .92 ? 2 : 4);
    const lev = (i, j) => xs[i] > -30 && xs[i] < 22 && Math.abs(us[j] - U_TIP) < .064 && !ex[j];
    for (let j = 0; j < NU - 1; j++) { const a = pas[j], b = pas[j + 1], S = Math.max(a, b), V = (i, k) => i * NU + j + k;
      for (let i = 0; i < NX - 1; i += S) { const I = idx[+lev(i, j)];
        if (a === b) I.push(V(i, 0), V(i, 1), V(i + S, 0), V(i, 1), V(i + S, 1), V(i + S, 0));
        else { const f = a < b ? 0 : 1, c = 1 - f, s = Math.min(a, b), h = i + S / 2; for (let k = i; k < i + S; k += s) I.push(V(k, f), V(k < h ? i : i + S, c), V(k + s, f)); I.push(V(i, c), V(i + S, c), V(h, f)); } } }
    for (let j = 0; j < NU - 2; j += 2) { if (ex[j] || ex[j + 2] || us[j] < U_TROUGH * .5 || us[j] > .95) continue; for (let i = 0; i < NX - 2; i += 2) { if (Math.abs(xs[i]) > 60) continue; const p = i * NU + j; sh.push(p, p + 2, p + 2 * NU, p + 2, p + 2 * NU + 2, p + 2 * NU); } }
    const P = new THREE.BufferAttribute(pos, 3), g = new THREE.BufferGeometry(); g.setAttribute('position', P); g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx[0].concat(idx[1])), 1)); g.addGroup(0, idx[0].length, 0); g.addGroup(idx[0].length, idx[1].length, 1);
    this.geoS = new THREE.BufferGeometry(); this.geoS.setAttribute('position', P); this.geoS.setIndex(new THREE.BufferAttribute(new Uint32Array(sh), 1)); return g;
  }
  vs() {
    return WAVE_GLSL + `
in vec3 position; uniform mat4 viewMatrix,projectionMatrix; uniform sampler2D tA,tFoam; uniform vec3 uCam; uniform float uDx;
#ifdef SHADOW
uniform mat4 uLight;
#endif
out vec3 vP,vN,vTx,vTu; out vec2 vW; out vec4 vQ; out vec4 vX; out float vToe;
float lumps(vec2 w,float q,float u,float hol){ // relief de la mousse : naît sur la lèvre, gonfle dans le rouleau
  float l=clamp((u-U_TIP)/(U_CREST-U_TIP),0.,1.),b=(.16*smoothstep(-.3,-1.2,q)*smoothstep(.02,.22,l)*smoothstep(.75,.3,l)+.72*smoothstep(-1.5,-3.2,q)*mix(smoothstep(.0,.12,l),1.,smoothstep(-1.9,-2.8,q))*mix(1.,.75,l))*smoothstep(1.02,.80,u); if(b<=0.) return 0.;
  float n=textureLod(tFoam,w/23.+.17,2.).b*.52+textureLod(tFoam,w/9.,2.).b*.33+textureLod(tFoam,w/4.,2.).b*.15; return b*(n-.48)*2.7; }
void main(){
  float x=position.x-mod(uWater.x,uDx),u=position.y,ext=position.z; vec4 p=wavePos(x,u,ext); // sommets fixes dans l'eau : pas de fourmillement
  float H=waveH(x),q=gQ,hol=waveHol(x);
  float e=.12+abs(x)*.01, du=1.2/float(COLS-1);
  vec4 a=wavePos(x+e,u,ext),b=wavePos(x-e,u,ext); float u1=min(u+du,1.),u0=max(u-du,0.);
  if(q<-.45){ if(u<=U_TIP) u1=min(u1,U_TIP); else u0=max(u0,U_TIP+1./float(COLS-1)); }   // arête vive seulement une fois la nappe lancée
  vec4 c=wavePos(x,u1,ext),d=wavePos(x,u0,ext);
  vec3 tx=a.xyz-b.xyz; vec3 tu=c.xyz-d.xyz; if(abs(ext)>.01||dot(tu,tu)<1e-8) tu=vec3(0.,0.,1.);
  tu=normalize(tu); vec3 n=normalize(cross(tu,tx));
  vec2 w=vec2(x,p.w)+uWater.xy;
  float dist=length(p.xyz-uCam);
  float wave=smoothstep(26.,7.,abs(p.z)); float am=mix(1.,.10,wave)*smoothstep(1800.,200.,dist);
  vec4 A=textureLod(tA,w/64.,clamp(log2(dist/60.),0.,6.));
  float lod=smoothstep(900.,150.,dist);
  p.xyz+=n*A.x*am*1.5; 
  float lp=lumps(w,q,u,hol); p.xyz+=n*lp*H*.115*lod;
  // houle au large
  float sw=.55*sin(p.z*.055+.35*sin(x*.006)+uWater.z*.42)*smoothstep(40.,130.,abs(p.z))*smoothstep(4000.,500.,dist); p.y+=sw; 
  vP=p.xyz; vN=n; vTx=normalize(tx); vTu=tu; vW=w; vQ=vec4(q,u,p.y/H,hol); 
  vec4 X=tabS(tAux,q,u,hol); vX=vec4(X.x,X.y*H,lp,am); if(abs(ext)>.01) vX.xy=vec2(1.,40.);
  vToe=p.z-(wavePos(x,U_TIP,0.).z);
#ifdef SHADOW
  gl_Position=uLight*vec4(p.xyz,1.); if(abs(x)>60.||abs(ext)>.01) gl_Position=vec4(2.,2.,2.,1.);
#else
  gl_Position=projectionMatrix*viewMatrix*vec4(p.xyz,1.);
#endif
}`;
  }
  fs() {
    return SKY_GLSL + SHADOW_GLSL + `
in vec3 vP,vN,vTx,vTu; in vec2 vW; in vec4 vQ; in vec4 vX; in float vToe; out vec4 o;
uniform sampler2D tA,tB,tFoam,tRel,tWake; uniform vec3 uCam,uDeep,uGlow; uniform float uTime,uHaze; uniform vec4 uWater,uWave,uSurfer;
const float U_LIP0=${U_LIP0.toFixed(5)},U_TIP=${U_TIP.toFixed(5)},U_CREST=${U_CREST.toFixed(5)},U_TROUGH=${U_TROUGH.toFixed(5)};
float sat(float x){ return clamp(x,0.,1.); }
// lecture utilisable dans une branche : les dérivées sont calculées avant
vec2 wdx,wdy; vec4 tg(sampler2D t,vec2 k,vec2 o){ return textureGrad(t,vW*k+o,wdx*k,wdy*k); }
void main(){
  vec3 V=uCam-vP; float dist=length(V); V/=dist; float q=vQ.x,u=vQ.y,hn=vQ.z,hol=vQ.w;
  vec3 N0=normalize(vN),T=normalize(vTx-N0*dot(vTx,N0)),B=normalize(vTu-N0*dot(vTu,N0)); if(dot(N0,V)<0.&&dist<60.&&u>.35&&u<.8){ N0=-N0; }
  vec2 w=vW; wdx=dFdx(w); wdy=dFdy(w); bool back=u>U_TIP; float H=uWave.y,cu=u-U_TIP,tipD=abs(cu);
  float face=smoothstep(U_TROUGH-.03,U_TROUGH+.05,u)*(back?smoothstep(.95,.78,u):1.)*smoothstep(9.,4.,q),haut=smoothstep(.12,.80,hn)*face;
  float lipL=back?sat(cu/(U_CREST-U_TIP)):0.;
  // ---- rides : clapot isotrope partout, étiré en cannelures là où l'eau file vers la lèvre
  float etire=haut*smoothstep(3.4,.2,q);
  vec4 a=texture(tA,w/64.),b=texture(tB,w/12.),c=texture(tB,(w.yx*vec2(1.,-1.))/3.1+.37),d=vec4(0.,0.,0.,.06),s1=vec4(0.),s2=vec4(0.),s3=vec4(0.);
  float pres=smoothstep(60.,30.,dist); if(pres>0.) d=mix(d,tg(tB,vec2(1./1.25,1./1.7),vec2(.11)),pres);
  if(face>.004){ s1=tg(tB,vec2(1./7.,1./34.),vec2(.2)); s2=tg(tB,vec2(1./2.3,1./13.),vec2(.6)); if(pres>0.) s3=tg(tB,vec2(1./.80,1./6.),vec2(.43))*pres; }
  float gust=.55+.9*texture(tRel,w/160.).a;
  float kb=mix(.62*gust,.62,face)*mix(1.,.6,etire),kc=mix(.42*gust,.80,face)*mix(1.,.60,etire),kd=mix(.26*gust,.62,face)*mix(1.,.62,etire),k1=.20*etire,k2=.42*etire,k3=.62*etire;
  vec2 sl=a.yz*vX.w*1.25+b.yz*kb+vec2(-c.z,c.y)*kc+d.yz*kd+vec2(s1.y,s1.z*.22)*k1+vec2(s2.y,s2.z*.2)*k2+vec2(s3.y,s3.z*.2)*k3;
  float var=max(0.,a.w-dot(a.yz,a.yz))*1.5*vX.w+max(0.,b.w-dot(b.yz,b.yz))*kb*kb+max(0.,c.w-dot(c.yz,c.yz))*kc*kc+max(0.,d.w-dot(d.yz,d.yz))*kd*kd+max(0.,s2.w-dot(s2.yz,s2.yz))*k2*k2*.6;
  // sillage de la planche
  vec4 wk=vec4(0.); float near=smoothstep(34.,26.,length(vP.xz-uSurfer.xz)); if(near>0.&&u<.9){ vec2 wu=w/${(48).toFixed(1)}; wk=texture(tWake,wu)*near; if(wk.g+wk.r>.003){ float e=1./1024.; float gx=textureLod(tWake,wu+vec2(e,0.),0.).g-textureLod(tWake,wu-vec2(e,0.),0.).g, gy=textureLod(tWake,wu+vec2(0.,e),0.).g-textureLod(tWake,wu-vec2(0.,e),0.).g; sl+=clamp(vec2(gx,gy)*near*2.6,-1.1,1.1); } }
  vec3 N=normalize(N0-T*sl.x-B*sl.y);
  float nv=dot(N,V); if(nv<.02){ N=normalize(N+V*(.02-nv)*1.02); nv=max(dot(N,V),.02); }
  float sh=dist<60.?shadow(vP+N0*.12,.0012):1.;
  // empreinte d'un pixel, en niveaux de détail d'une tuile d'un mètre
  float px=log2(max(dist,.5)*2./sqrt(max(abs(dot(N0,V)),.12)));
  // ---- densité d'écume
  float brk=smoothstep(.10,-.70,q),broke=smoothstep(-1.2,-2.5,q),zb=max(0.,vP.z)/H;
  float n1=texture(tRel,w/vec2(9.,14.)).a,n2=texture(tRel,w/vec2(2.6,5.)+.4).a,mas=n1*.6+n2*.4;
  float big=texture(tRel,w/130.+.3).a*.55+texture(tRel,w/41.).a*.45;
  // dentelle laissée par la vague précédente : des fils, aspirés vers le haut de la face
  float D=smoothstep(.44,.78,big)*mix(.50,.44,haut)*(1.-.3*smoothstep(150.,900.,dist)),cap=0.;
  if(back){
    // la nappe lancée reste vitreuse près de la crête et blanchit vers son bord, puis partout une fois tombée
    D=max(D,mix(smoothstep(-.15,-1.1,q)*mix(1.0,.22,smoothstep(.0,.75,lipL)),1.04,smoothstep(-1.25,-2.1,q))*smoothstep(U_CREST+.14,U_CREST-.02,u));
    D=max(D,smoothstep(.2,-2.6,q)*exp(-max(0.,zb-.1)*.42)*.93*step(U_CREST-.02,u));
    D=max(D,smoothstep(2.2,.0,q)*exp(-zb*2.)*(.08+.44*smoothstep(.40,.85,n1)));
    D=mix(D,.90+.36*n1,smoothstep(-3.,-4.4,q)*smoothstep(U_CREST+.10,U_CREST-.05,u));
  } else {
    float toe=smoothstep(-1.5,-2.1,q)*exp(-max(0.,-vToe)/(1.0+1.4*broke))*step(vToe,.4); D=max(D,toe*1.1);
    float inT=smoothstep(-1.9,-3.4,q)*step(0.,vToe); D=max(D,inT*.95);
    D=max(D,smoothstep(-1.3,-2.2,q)*smoothstep(.9,.0,vToe/(H*.35))*step(0.,vToe)*.75);
  }
  D=max(D,wk.r*wk.r*(.30+.40*n2));
  // moutonnement de la crête : naît en éclats sur l'arête, gagne tout le dessus quand la lèvre part
  float bande=back?smoothstep(mix(.15,.085,brk),.0,cu):smoothstep(-.050,-.002,cu)*mix(1.,.8,brk); if(bande>0.&&q<4.6&&q>-3.) cap=bande*(smoothstep(4.3,-.1,q)*.98+(n1-.5)*.85*smoothstep(4.6,1.6,q)*smoothstep(-.9,.1,q)-.10);
  float str=max(etire*.9,brk*float(back)*(1.-broke*.6));
  float foam=0.,ex=-1.; if(D>.03){ vec4 l0=tg(tFoam,vec2(1./7.),vec2(0.)),l1=str>.01?tg(tFoam,vec2(1./4.4,1./14.),vec2(.13)):l0; float lace=mix(l0.r,l1.r,str)*.8+tg(tFoam,vec2(1./2.4),vec2(.31)).r*.2;
    float th=1.-D*.97,sw=.05+.10*smoothstep(12.,70.,dist)+.05*smoothstep(.6,1.,D); ex=lace-th; foam=smoothstep(-sw*.5,sw,ex)*smoothstep(0.,.12,D);
    foam*=mix(.50,1.,max(smoothstep(0.,.30,ex),smoothstep(.75,1.05,D))); foam=mix(foam,1.,smoothstep(.95,1.15,D)); foam*=mix(.62+.62*tg(tFoam,vec2(1./1.1),vec2(0.)).g,1.,smoothstep(.45,.95,D)); foam=sat(foam); }
  if(cap>.02){ // paquets : les bouillons émergent du seuil, du plus haut au plus creux
    vec2 et=vec2(1.,mix(1.7,1.25,brk)); float b0=textureLod(tFoam,w/(et*2.9)+.2,px-1.5).b,b1=textureLod(tFoam,w/(et*1.05)+.6,px-.1).b,f1=textureLod(tFoam,vec2(w.x/1.4,w.y/11.)+.4,px-.5).a; float m=b0*.50+b1*.28+f1*.44,t=1.02-cap*.86; ex=max(ex,m-t); foam=max(foam,smoothstep(t-.05,t+.13,m)); D=max(D,cap*.95); }
  if(wk.r>.02){ // trace de la planche : mousse fine et serrée, qui se troue en vieillissant
    float f=wk.r,vf=smoothstep(.34,.80,f),la=textureLod(tFoam,w/2.3+.17,px-.9).r*.72+textureLod(tFoam,w/.93+.4,px+.4).r*.28,bo=textureLod(tFoam,w/vec2(1.5,1.1)+.3,px-.35).b*.42+textureLod(tFoam,w/.47+.1,px+1.1).b*.33+textureLod(tFoam,w/.95+.7,px+.1).g*.25;
    float m=mix(la,bo,vf),t=mix(1.-f*.95,.95-f*.92,vf),fw=smoothstep(t-.07,t+mix(.16,.34,vf),m)*mix(.62,.96,vf); foam=max(foam,fw); ex=max(ex,m-t); D=max(D,f*.62); }
  if(haut>.02&&dist<90.){ // éclats : petits points d'écume isolés, filés par l'écoulement
    float zo=haut*smoothstep(5.,1.6,q)*smoothstep(-2.2,-.6,q)*smoothstep(.35,.9,hn); if(zo>.01){ float e1=textureLod(tRel,vec2(w.x/2.1,w.y/11.)+.7,px-1.1).b,e2=textureLod(tRel,vec2(w.x/.95,w.y/6.)+.2,px+.05).b; float fe=max(e1*smoothstep(.55,.90,n1),e2*.95*smoothstep(.45,.85,n2)); foam=max(foam,smoothstep(.42,.95,fe*(.50+.70*zo))*zo*.70); } }
  float farF=smoothstep(60.,400.,dist); foam=mix(foam,sat(D*D*1.1),farF*.8);
  // ---- eau
  // plus la normale varie d'un pixel à l'autre, plus le reflet s'étale : pas de scintillement
  vec3 nx=dFdx(N),ny=dFdy(N); float vAA=min(.12,.35*(dot(nx,nx)+dot(ny,ny))); vec3 S=uSunCol,L=uSun; float R0=.02; float rough2=.0016+var*.9+vAA+.05*sat(D*1.4-.4); float fr=R0+(1.-R0)*pow(1.-nv,5.)/(1.+rough2*22.);
  float prs=smoothstep(90.,40.,dist);
  vec3 R=reflect(-V,N); R.y=abs(R.y)*.98+.02; R=normalize(R); float lod=clamp(1.2+log2(1.+rough2*420.),0.,7.); lod=mix(lod,max(lod,3.6),face*prs); vec3 sky=skyLod(R,lod); { float ls=dot(sky,vec3(.333)),cp=1.9*dot(uAmbUp+uAmbFwd,vec3(.333)); sky*=mix(1.,min(1.,cp/max(ls,1e-3)),face*prs); } // le halo du soleil ne délave pas la face
  float occ=1.; { float dzc=max(.3,max(0.,-vP.z)+.8); if(R.z>0.&&!back){ float tE=(H*.92*smoothstep(60.,12.,abs(vP.x-uWave.x-8.))-vP.y)/dzc; occ=smoothstep(tE*.75,tE*1.25+.05,R.y/max(R.z,.02)); occ=mix(occ,1.,smoothstep(26.,60.,dzc)); } }
  float nw=smoothstep(72.,22.,abs(vP.x-uWave.x)); float vis=mix(1.,vX.x,.85*nw); occ=mix(1.,min(occ,smoothstep(.0,.55,vX.x)),nw);
  float sunUp=max(L.y,.0)+.12,vs=max(dot(-V,L),0.); vec3 ambL=mix(uAmbUp,uAmbFwd,.4),ab=vec3(.46,.080,.058);
  // chaque ride dévie la lumière qui traverse : des écailles nettes, claires du côté du soleil, sombres de l'autre
  vec2 Lt=normalize(vec2(dot(L,T),dot(L,B)*.6)+vec2(.001,.25)); float pente=dot(b.yz*kb*.6+vec2(-c.z,c.y)*kc+d.yz*kd,Lt)+(s1.y*k1*.5+s2.y*k2+s3.y*k3)*sign(Lt.x); float ecl=clamp(exp(pente*2.5),.38,2.8); ecl=mix(1.,ecl,smoothstep(140.,35.,dist)*face);
  float thick=mix(40.,max(vX.y,.04),nw);
  vec3 body=uDeep*(ambL*2.3*mix(.35,1.,vis)+S*sunUp*.32)*mix(1.,ecl,.6);
  float ph=.13+.50*pow(vs,3.)+.9*pow(vs,14.);
  vec3 trans=uGlow*S*exp(-ab*thick*4.6)*ph*.34*mix(.82,1.,sh)*ecl;
  trans+=uGlow*ambL*1.1*exp(-ab*thick*4.)*.12*mix(.5,1.,vis)*ecl;
  float mince=exp(-(1.-sat(hn))*H*1.25)*face; trans+=uGlow*S*mince*.024*(1.+3.*pow(vs,2.))*ecl;
  trans+=uGlow*S*max(dot(N0,L),0.)*sh*.009*mix(.5,1.,face)*ecl;
  vec3 col=body+trans,wall=(uDeep*(ambL*2.+S*sunUp*.25)+uGlow*S*.008)*1.1,refl=mix(wall,sky,occ);
  vec3 Hh=normalize(V+L); float nh=max(dot(N,Hh),.05),a2=rough2*2.+.0006,t2=(1.-nh*nh)/(nh*nh),dG=exp(-t2/a2)/(3.14159*a2*nh*nh*nh*nh),fh=R0+(1.-R0)*pow(1.-max(dot(Hh,V),0.),5.);
  float seam=smoothstep(.014,.004,tipD)*smoothstep(-.2,-.6,q); fr*=1.-.92*seam; float spec=dG*fh/(4.*max(nv,.12))*(1.-seam),sg=spec*max(dot(N,L),0.)*.9; vec3 glint=S*mix(min(sg,9.),.011*sg/(1.+sg*.016),face*prs)*sh*occ; float gz=mix(1.,smoothstep(.01,.16,abs(dot(normalize(vN),V))),smoothstep(.45,.8,hn)*smoothstep(200.,90.,dist)); glint*=gz; fr*=mix(.45,1.,gz);
  col=col*(1.-fr)+refl*fr*mix(.6,1.,vis)+glint;
  // ---- mousse : bouillons éclairés, creux dans l'ombre
  vec3 fl=vec3(0.); if(foam>.015){ float ep=smoothstep(.55,1.05,D); vec3 Nm=N0; float lm=vX.z;
    float h9=textureLod(tFoam,w/9.,px-3.2).b,h2=textureLod(tFoam,w/2.7+.31,px-1.4).b; vec2 g9=textureLod(tRel,w/9.,px-3.2).rg*2.-1.,g2=textureLod(tRel,w/2.7+.31,px-1.4).rg*2.-1.,g0=vec2(0.); float h0=.5; if(dist<34.){ h0=textureLod(tFoam,w/.82+.6,px+.3).b; g0=(textureLod(tRel,w/.82+.6,px+.3).rg*2.-1.)*smoothstep(34.,16.,dist); }
    vec2 g30=textureLod(tRel,w/23.+.17,px-4.6).rg*2.-1.; float h30=textureLod(tFoam,w/23.+.17,px-4.6).b;
    vec2 G=g30*2.6*ep+g9*(.7+1.0*ep)+g2*(.7+.1*ep)+g0*.55; vec3 Nf=normalize(Nm-T*(G.x+sl.x*.3)-B*(G.y+sl.y*.3));
    float cav=mix(1.,smoothstep(-.10,.62,h30*.34*ep+h9*mix(.50,.30,ep)+h2*.24+h0*.14),.35+.55*ep);
    float nl=dot(Nf,L),wrap=sat((nl+.45)/1.45),tr=pow(vs,3.)*.35*mix(1.,.35,ep);
    fl=S*((wrap*wrap*.33*mix(.45,1.,cav)+tr*.40*cav)*mix(.14,1.,sh)+.022*cav)+ambient(Nf)*1.22*mix(.42,1.,vis)*mix(.55,1.,cav); fl+=uGlow*S*.020*(1.-cav)*(1.-ep*.35); fl*=vec3(.93,.965,.98);
    fl*=mix(1.,.86+.24*textureLod(tFoam,w/.85,px+.2).g,smoothstep(26.,5.,dist));
    fl*=min(1.,.86/dot(S*.20+uAmbUp*.75,vec3(.333))); fl=mix(fl,fl*vec3(.80,.95,1.),(1.-vis)*.5); fl+=(1.-ep)*face*(trans*.6+ambL*.16); }
  // sous une mousse fine, l'eau aérée est plus claire
  float aer=sat(max(D*.9,smoothstep(-.25,.05,ex)*.9*smoothstep(.10,.42,D)))*(1.-foam); col+=aer*uGlow*(S*.030*mix(.35,1.,sh)+ambL*.14)*mix(.5,1.,vis);
  col=mix(col,fl,foam*mix(.82,.98,sat(D)));
  // ---- lointain
  float hz=1.-exp(-pow(dist/4200.,1.15)*uHaze); vec3 hd=normalize(vec3(-V.x,.012,-V.z)); col=mix(col,skyLod(hd,3.5),sat(hz));
  col=min(col,vec3(mix(.42,60.,gz)));
  float al=1.;
#ifdef LEVRE
  float tear=smoothstep(.040,.0,tipD)*smoothstep(-.10,-.55,q)*smoothstep(-2.7,-1.7,q); if(tear>.0){ float hh=textureLod(tFoam,vec2(w.x/1.5,w.y/6.)+.2,px-.6).b*.45+textureLod(tFoam,vec2(w.x/.45,w.y/2.4),px+1.1).b*.55-tear*.72; al=smoothstep(-.5,.5,hh/max(fwidth(hh),1e-4)); }
  if(al<.05) discard;
#endif
  o=vec4(max(col,vec3(0.)),al);
}
`;
  }
  // ---------- sillage
  initWake() {
    this.fade = new Pass('uniform float uF; void main(){ o=vec4(0.,0.,0.,uF); }', { uF: { value: 0 } }, { transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
    const N = 110, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.wa = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); this.wb = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); g.setAttribute('aA', this.wa); g.setAttribute('aB', this.wb); this.wg = g; g.instanceCount = 0; this.wn = 0; this.wmax = N;
    const m = raw({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: `in vec3 position; in vec4 aA,aB; out vec2 v; out vec4 b; void main(){ v=position.xy; b=aB; float c=cos(aB.x),s=sin(aB.x); vec2 p=position.xy*aA.zw; gl_Position=vec4((aA.xy+mat2(c,s,-s,c)*p)*2.-1.,0.,1.); }`,
      fragmentShader: `in vec2 v; in vec4 b; out vec4 o; void main(){ float r=1.-smoothstep(.0,1.,length(v)); float n=.5+.5*sin(v.x*8.+b.w*40.+2.*v.y)*sin(v.y*7.+b.w*23.-3.*v.x); o=vec4(b.y*r*(.68+.6*n),b.z*exp(-dot(v,v)*3.5)*step(length(v),1.),0.,1.); }` });
    this.ws = new THREE.Scene(); const q = new THREE.Mesh(g, m); q.frustumCulled = false; this.ws.add(q);
  }
  // tache d'écume (x, arc : coordonnées d'eau en m), demi-axes en m, angle, écume, creux
  stamp(x, y, rx, ry, ang, foam, dip) {
    const W = this.WT, put = (px, py) => { if (this.wn >= this.wmax) return; const i = this.wn++ * 4; this.wa.array.set([px, py, rx / W, ry / W], i); this.wb.array.set([ang, foam, dip, Math.random()], i); };
    const px = ((x / W) % 1 + 1) % 1, py = ((y / W) % 1 + 1) % 1, r = Math.max(rx, ry) / W;
    for (const ox of px < r ? [0, 1] : px > 1 - r ? [0, -1] : [0]) for (const oy of py < r ? [0, 1] : py > 1 - r ? [0, -1] : [0]) put(px + ox, py + oy);
  }
  update(R, wave, X0, t, dt, cam) {
    const m = v => ((v % PERIOD) + PERIOD) % PERIOD;
    G.uWater.value.set(m(X0), -m(FLOW * t), t % 1e4, 0); wave.uniforms(this.u, X0);
    this.A.update(R, t); this.B.update(R, t);
    const ac = R.autoClear; R.autoClear = false;
    this.fade.u.uF.value = this.wipeWake ? 1 : 1 - Math.exp(-dt / 1.35); this.wipeWake = false; this.fade.render(R, this.wake);
    this.wg.instanceCount = this.wn; this.wa.needsUpdate = this.wb.needsUpdate = true; R.setRenderTarget(this.wake); if (this.wn) R.render(this.ws, cam); this.wn = 0; R.autoClear = ac;
  }
}
