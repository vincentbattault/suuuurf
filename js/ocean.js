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
    // écume : R dentelle, V bulles, B paquets, A filaments
    this.foam = target(2048, 2048, { type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 2 });
    new Pass(HASH_GLSL + `
      float bord(vec2 p,int n){ vec2 v=voro(p*float(n),n); return v.y-v.x; } // 0 sur la paroi d'une alvéole
      // dentelle : parois d'alvéoles à quatre échelles ; les plus fines n'apparaissent que là où la mousse est dense
      float lace(vec2 p,vec2 w){ vec2 w2=vec2(fbm(p+.11,24,4),fbm(p+.71,24,4))-.5; float m2=fbm(p+.6,14,4),g=smoothstep(.28,.72,fbm(p+.2,6,5));
        float A=1.-smoothstep(0.,.56,bord(p+w*.15+w2*.022,11)),B=1.-smoothstep(0.,.62,bord(p+w*.11+w2*.022+.13,27)),C=1.-smoothstep(0.,.68,bord(p+w*.08+w2*.018+.41,64)),E=1.-smoothstep(0.,.72,bord(p+w2*.012+.23,150));
        float l=A*(.62+.40*m2)*(.62+.40*g); l=max(l,B*(.44+.38*g)*(.75+.5*m2)); l=max(l,C*(.28+.40*g)*(.75+.5*m2)); l=max(l,E*(.13+.36*g)); return clamp((l*.86+(A*.4+B*.3+C*.3)*.16)*1.08,0.,1.); }
      void main(){ vec2 p=vUv; vec2 w=vec2(fbm(p,6,5),fbm(p+.37,6,5))-.5; vec2 w2=vec2(fbm(p+.11,20,4),fbm(p+.71,20,4))-.5; float l=lace(p,w);
        vec2 v=voro((p+w2*.02)*90.,90); vec2 v2=voro(p*200.,200); float bub=clamp(1.-v.x*1.15,0.,1.)*.6+clamp(1.-v2.x*1.1,0.,1.)*.4;
        vec2 e=voro((p+w*.06)*9.,9),e2=voro((p+w*.05)*22.,22),e3=voro((p+w2*.03)*52.,52); float clump=(1.-e.x)*.5+(1.-e2.x)*.32+(1.-e3.x)*.18;
        float st=fbm(vec2(p.x,p.y+w.x*.05),24,4)*.6+vnoise(p*vec2(140.,20.),20)*.0+fbm(p+.5,90,2)*.4;
        o=vec4(clamp(l,0.,1.),bub,clump,st); }`).render(R, this.foam);
    // sillage : tuile torique en coordonnées d'eau
    this.WT = 48; this.wake = target(1024, 1024, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 1 });
    R.setRenderTarget(this.wake); R.setClearColor(0, 0); R.clear();
    this.initWake();

    this.u = {
      ...G, tProf: { value: tex.prof }, tAux: { value: tex.aux }, uWave: { value: new THREE.Vector4() }, uPh: { value: new THREE.Vector4() },
      tA: { value: this.A.rt.texture }, tB: { value: this.B.rt.texture }, tFoam: { value: this.foam.texture }, tWake: { value: this.wake.texture },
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
float lumps(vec2 w,float q,float u,float hol){ // relief de la mousse
  float back=step(U_TIP,u); float l=clamp((u-U_TIP)/(U_CREST-U_TIP),0.,1.);
  float b=back*smoothstep(-1.1,-3.2,q)*mix(1.,.75,l)*smoothstep(1.02,.80,u);
  float n=textureLod(tFoam,w/14.,1.).b*.62+textureLod(tFoam,w/5.,1.).b*.38; return b*(n-.42)*2.1; }
void main(){
  float x=position.x-mod(uWater.x,uDx),u=position.y,ext=position.z; vec4 p=wavePos(x,u,ext); // sommets fixes dans l'eau : pas de fourmillement
  float H=waveH(x),q=gQ,hol=waveHol(x);
  float e=.12+abs(x)*.01, du=1.2/float(COLS-1);
  vec4 a=wavePos(x+e,u,ext),b=wavePos(x-e,u,ext); float u1=min(u+du,1.),u0=max(u-du,0.);
  if(u<=U_TIP) u1=min(u1,U_TIP); else u0=max(u0,U_TIP+1./float(COLS-1));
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
uniform sampler2D tA,tB,tFoam,tWake; uniform vec3 uCam,uDeep,uGlow; uniform float uTime,uHaze; uniform vec4 uWater,uWave,uSurfer;
const float U_LIP0=${U_LIP0.toFixed(5)},U_TIP=${U_TIP.toFixed(5)},U_CREST=${U_CREST.toFixed(5)},U_TROUGH=${U_TROUGH.toFixed(5)};
float sat(float x){ return clamp(x,0.,1.); }
// lecture utilisable dans une branche : les dérivées sont calculées avant
vec2 wdx,wdy; vec4 tg(sampler2D t,vec2 k,vec2 o){ return textureGrad(t,vW*k+o,wdx*k,wdy*k); }
void main(){
  vec3 V=uCam-vP; float dist=length(V); V/=dist; float q=vQ.x,u=vQ.y,hn=vQ.z,hol=vQ.w;
  vec3 N0=normalize(vN),T=normalize(vTx-N0*dot(vTx,N0)),B=normalize(vTu-N0*dot(vTu,N0)); if(dot(N0,V)<0.&&dist<60.&&u>.35&&u<.8){ N0=-N0; }
  vec2 w=vW; wdx=dFdx(w); wdy=dFdy(w); bool back=u>U_TIP; float H=uWave.y;
  float face=smoothstep(U_TROUGH-.03,U_TROUGH+.05,u)*(back?smoothstep(.95,.78,u):1.)*smoothstep(9.,4.,q);
  float lipL=back?sat((u-U_TIP)/(U_CREST-U_TIP)):0.;
  // ---- vaguelettes : clapot isotrope au plat, cannelures étirées sur la face
  vec4 a=texture(tA,w/64.),b=texture(tB,w/12.),c=texture(tB,(w.yx*vec2(1.,-1.))/3.+.37),s1=vec4(0.),s2=vec4(0.); if(face>.004){ s1=tg(tB,vec2(1./8.,1./40.),vec2(.2)); s2=tg(tB,vec2(1./2.5,1./15.),vec2(.6)); }
  float gust=.55+.9*smoothstep(.35,.7,texture(tFoam,w/160.).b);
  float kf=1.-face*.72; vec2 sl=a.yz*vX.w*1.25+b.yz*.62*kf*gust+vec2(-c.z,c.y)*.36*kf*gust+face*(vec2(s1.y,s1.z*.25)*.30+vec2(s2.y,s2.z*.2)*.13);
  float var=max(0.,a.w-dot(a.yz,a.yz))*1.5*vX.w+(max(0.,b.w-dot(b.yz,b.yz))*.38+max(0.,c.w-dot(c.yz,c.yz))*.13)*kf*gust*gust+face*max(0.,s1.w-dot(s1.yz,s1.yz))*.09;
  // sillage de la planche
  vec4 wk=vec4(0.); float near=smoothstep(34.,26.,length(vP.xz-uSurfer.xz)); if(near>0.&&u<.9){ vec2 wu=w/${(48).toFixed(1)}; wk=texture(tWake,wu)*near; if(wk.g+wk.r>.003){ float e=1./1024.; float gx=textureLod(tWake,wu+vec2(e,0.),0.).g-textureLod(tWake,wu-vec2(e,0.),0.).g, gy=textureLod(tWake,wu+vec2(0.,e),0.).g-textureLod(tWake,wu-vec2(0.,e),0.).g; sl+=clamp(vec2(gx,gy)*near*2.6,-1.1,1.1); } }
  vec3 N=normalize(N0-T*sl.x-B*sl.y);
  float nv=dot(N,V); if(nv<.02){ N=normalize(N+V*(.02-nv)*1.02); nv=max(dot(N,V),.02); }
  float sh=dist<60.?shadow(vP+N0*.12,.0012):1.; 
  // ---- densité d'écume
  float brk=smoothstep(.15,-.7,q), broke=smoothstep(-1.2,-2.5,q), hs=H;
  float zb=max(0.,vP.z)/hs;
  float n1=texture(tFoam,w/vec2(5.2,8.5)).b,n2=texture(tFoam,w/vec2(1.7,3.4)+.4).b,clump=n1*.6+n2*.4; float tipD=abs(u-U_TIP), lipOn=smoothstep(.55,-.15,q);
  // dentelle laissée par la vague précédente, aspirée vers le haut de la face
  float big=texture(tFoam,w/120.+.3).b*.55+texture(tFoam,w/47.).a*.45; float near_=smoothstep(60.,10.,abs(vP.x-uWave.x-6.))*smoothstep(30.,8.,abs(vP.z));
  float patches=smoothstep(.44-.03*near_,.66,big)*mix(.40,.50,near_);
  float D=patches*mix(1.,.84,face)*(1.-.3*smoothstep(150.,900.,dist));
  if(back){
    float cur=smoothstep(-.1,-2.0,q); 
    float jete=smoothstep(-.35,-1.45,q), fil=texture(tFoam,vec2(w.x/1.5,w.y/13.)+.2).a*.55+texture(tFoam,vec2(w.x/.62,w.y/6.)).a*.45;
    D=max(D,lipOn*mix(mix(.30,.72,smoothstep(.40,.66,fil))*mix(1.,.72,lipL),mix(1.12,.60,pow(lipL,.7))*(.52+.95*clump),jete)*smoothstep(U_CREST+.14,U_CREST-.02,u));
    D=max(D,brk*(1.-lipL)*.62*jete+cur*mix(1.,.72,lipL)*step(u,U_CREST+.2)*smoothstep(U_CREST+.16,U_CREST,u));
    D=max(D,smoothstep(4.2,.3,q)*smoothstep(.20,.0,tipD)*smoothstep(.36,.60,clump)*.58);
    D=max(D,smoothstep(.2,-2.8,q)*exp(-max(0.,zb-.1)*.42)*.93*step(U_CREST-.02,u));
    D=max(D,smoothstep(3.0,.2,q)*exp(-zb*1.5)*(.18+.62*smoothstep(.34,.62,n1)));
    D=mix(D,.86+.42*smoothstep(.34,.60,n1),smoothstep(-3.,-4.4,q)*smoothstep(U_CREST+.10,U_CREST-.05,u));
  } else {
    float lip=smoothstep(U_LIP0+.01,U_TIP,u); D=max(D,lip*brk*.55*smoothstep(-.1,-1.,q));
    float tk=smoothstep(U_LIP0-.13,U_TIP,u);                                                            // sous la crête : coulures puis bord blanc
    D=max(D,smoothstep(2.6,-.4,q)*tk*tk*(.10+.42*smoothstep(.40,.63,texture(tFoam,vec2(w.x/3.4,w.y/19.)+.7).a*.5+clump*.5)));
    D=max(D,smoothstep(.6,-.9,q)*smoothstep(.060,.004,tipD)*(.40+.80*clump));
    float toe=smoothstep(-1.5,-2.1,q)*exp(-max(0.,-vToe)/(1.0+1.4*broke))*step(vToe,.4); D=max(D,toe*1.1);
    float inT=smoothstep(-1.9,-3.4,q)*step(0.,vToe); D=max(D,inT*.95);
    D=max(D,smoothstep(-1.3,-2.2,q)*smoothstep(.9,.0,vToe/(hs*.35))*step(0.,vToe)*.75);
  }
  D=max(D,wk.r*(.42+.80*smoothstep(.34,.66,texture(tFoam,w/3.1+.17).b*.6+texture(tFoam,w/1.3).b*.4)));
  // ---- motif : dentelle étirée par l'écoulement là où l'eau file
  float str=max(face*.75,brk*float(back)*(1.-broke*.6));
  vec4 f0=vec4(0.),f2=vec4(0.); float foam=0.,ex=-1.; if(D>.03){ f0=tg(tFoam,vec2(1./6.5),vec2(0.)); f2=tg(tFoam,vec2(1./2.6),vec2(.31)); float f1r=str>.01?tg(tFoam,vec2(1./4.6,1./15.),vec2(.13)).r:0.;
  float strk=str>.01?tg(tFoam,vec2(1./6.,1./60.),vec2(0.)).a:.5, web=mix(f0.r,f1r,str), lace=web*.72+f2.r*.28+(strk-.5)*.30*str;
  float th=1.06-D*.98, sw=.045+.10*smoothstep(12.,70.,dist)+.06*smoothstep(.6,1.,D); ex=lace-th; foam=smoothstep(-sw*.6,sw,ex)*smoothstep(0.,.12,D);
  float corps=smoothstep(0.,.34,ex); foam*=mix(.36,1.,max(corps,smoothstep(.75,1.05,D)));                      // bords minces, coeur épais
  foam=mix(foam,1.,smoothstep(.95,1.15,D)); float fine=tg(tFoam,vec2(1./1.1),vec2(0.)).g; foam*=mix(.60+.60*fine,1.,smoothstep(.45,.95,D)); foam=sat(foam); }
  float fr0=smoothstep(3.2,.3,q)*smoothstep(-2.4,-1.2,q); if(fr0>.0&&tipD<.19&&dist<110.){ float t=tipD/(back?.12:.175), px=log2(max(dist,.5)*1.7);
    float s1_=textureLod(tFoam,vec2(w.x/.85,w.y/8.5)+.13,px-1.6).a,s2_=textureLod(tFoam,vec2(w.x/2.1,w.y/19.)+.57,px-2.4).a,s3_=textureLod(tFoam,vec2(w.x/.34,w.y/3.1)+.4,px-.6).a,lg=textureLod(tFoam,vec2(w.x/7.,.3),2.).b;
    float s=s1_*.42+s2_*.34+s3_*.24, h=mix(.35,1.15,smoothstep(.30,.68,lg))*mix(.45,1.,smoothstep(2.6,.2,q)); float v=1.-t/h;   // longueur des filets, inégale d'un endroit à l'autre
    float fg=smoothstep(.0,.30,s-.62+v*.36)*smoothstep(0.,.45,v)*.80; float ef=textureLod(tFoam,vec2(w.x/.42,tipD*7.+w.y/40.),px-.8).r*.6+s3_*.4; fg=max(fg,smoothstep(.16,.0,tipD/h)*smoothstep(.34,.60,ef)*.8*smoothstep(1.5,.1,q)); foam=max(foam,fg*fr0*mix(1.,.45,smoothstep(.6,2.2,q))); }
  float farF=smoothstep(60.,400.,dist); foam=mix(foam,sat(D*D*1.1),farF*.8);
  // ---- eau
  // plus la normale varie d'un pixel à l'autre, plus le reflet s'étale : pas de scintillement
  vec3 nx=dFdx(N),ny=dFdy(N); float vAA=min(.12,.5*(dot(nx,nx)+dot(ny,ny))); vec3 S=uSunCol,L=uSun; float R0=.02; float rough2=.0016+var*.9+vAA+(back?.10:.03)*sat(D*1.4-.2)*smoothstep(3.,.5,q); float fr=R0+(1.-R0)*pow(1.-nv,5.)/(1.+rough2*26.);
  vec3 R=reflect(-V,N); R.y=abs(R.y)*.98+.02; R=normalize(R); float lod=clamp(1.2+log2(1.+rough2*420.),0.,7.);
  lod=mix(lod,max(lod,5.4),face*smoothstep(90.,40.,dist)); vec3 sky=skyLod(R,lod); { float ls=dot(sky,vec3(.333)),cp=1.15*dot(uAmbUp+uAmbFwd,vec3(.333)); sky*=mix(1.,min(1.,cp/max(ls,1e-3)),face*smoothstep(90.,40.,dist)); } // le halo du soleil ne délave pas la face
  float occ=1.; { float dzc=max(.3,max(0.,-vP.z)+.8); if(R.z>0.&&!back){ float tE=(H*.92*smoothstep(60.,12.,abs(vP.x-uWave.x-8.))-vP.y)/dzc; occ=smoothstep(tE*.75,tE*1.25+.05,R.y/max(R.z,.02)); occ=mix(occ,1.,smoothstep(26.,60.,dzc)); } }
  float nw=smoothstep(72.,22.,abs(vP.x-uWave.x)); float vis=mix(1.,vX.x,.85*nw); occ=mix(1.,min(occ,smoothstep(.0,.55,vX.x)),nw);
  float ao=vis;
  float sunUp=max(L.y,.0)+.12;
  vec3 ab=vec3(.40,.062,.050);
  float thick=mix(40.,max(vX.y,.05),nw); float vs=max(dot(-V,L),0.); 
  float ph=.16+.55*pow(vs,3.)+.9*pow(vs,14.);
  vec3 ambL=mix(uAmbUp,uAmbFwd,.4);
  float lumA=dot(ambL,vec3(.3,.5,.2)); 
  vec3 body=uDeep*(ambL*2.3*mix(.35,1.,vis)+S*sunUp*.32);
  // la lumière traverse l'eau de travers : chaque ride la concentre ou la disperse
  float rel=dot(sl,vec2(.35,.95)); if(face>.004) rel+=face*(tg(tB,vec2(1./5.,1./11.),vec2(.81)).x*1.1+s1.x*.9+(tg(tFoam,vec2(1./19.,1./70.),vec2(0.)).a-.5)*1.5);
  float mod_=clamp(exp(rel*1.55),.42,2.3); float rel2=mix(1.,mod_,smoothstep(120.,25.,dist)*.9);
  vec3 trans=uGlow*S*exp(-ab*thick*1.75)*ph*.30*mix(.82,1.,sh)*rel2;
  trans+=uGlow*(ambL*1.1)*exp(-ab*thick*2.)*.16*mix(.5,1.,vis)*rel2; body*=mix(1.,rel2,.55);
  float crestW=smoothstep(.25,1.,hn)*face; trans+=uGlow*S*exp(-ab*(1.-sat(hn))*H*1.6)*crestW*.016*(1.+3.*pow(vs,2.))*rel2;
  // lumière directe diffusée juste sous la surface
  trans+=uGlow*S*max(dot(N0,L),0.)*sh*.020*mix(.5,1.,face)*rel2;
  // relief : les creux et les pentes tournées vers nous laissent voir l'eau plus claire
  body*=1.+clamp(dot(sl,sl)*1.6,0.,.7);
  vec3 col=body+trans; vec3 wall=(uDeep*(ambL*2.+S*sunUp*.25)+uGlow*S*.012)*1.1;
  vec3 refl=mix(wall,sky,occ); 
  vec3 Hh=normalize(V+L); float nh=max(dot(N,Hh),.05); float a2=rough2*2.+.0006; float t2=(1.-nh*nh)/(nh*nh); float dG=exp(-t2/a2)/(3.14159*a2*nh*nh*nh*nh); float fh=R0+(1.-R0)*pow(1.-max(dot(Hh,V),0.),5.);
  float seam=smoothstep(.014,.004,tipD)*smoothstep(.10,.35,hn); fr*=1.-.92*seam; float spec=dG*fh/(4.*max(nv,.12))*(1.-seam); float sg=spec*max(dot(N,L),0.)*.9; vec3 glint=S*mix(min(sg,9.),.045*sg/(1.+sg*2.),face*smoothstep(90.,40.,dist))*sh*occ; float gz=mix(1.,smoothstep(.02,.24,abs(dot(normalize(vN),V))),max(smoothstep(.45,.8,hn)*smoothstep(200.,90.,dist),smoothstep(.10,.03,abs(u-U_TIP))*smoothstep(.10,.35,hn))); glint*=gz; fr*=mix(.35,1.,gz);
  col=col*(1.-fr)+refl*fr*mix(.6,1.,ao)+glint;
  // ---- mousse éclairée
  vec3 fl=vec3(0.); if(foam>.015){ float px=log2(max(dist,.5)*1.7);                                     // empreinte d'un pixel, en niveaux de détail
  float b2=textureLod(tFoam,w/2.6+.31,px-1.4).b,b9=textureLod(tFoam,w/9.,px-3.2).b; const float e=.08; vec2 g=vec2(textureLod(tFoam,(w+vec2(e,0.))/2.6+.31,px-1.4).b,textureLod(tFoam,(w+vec2(0.,e))/2.6+.31,px-1.4).b)-b2; g*=1.25;
  vec2 g2=(vec2(textureLod(tFoam,(w+vec2(.3,0.))/9.,px-3.2).b,textureLod(tFoam,(w+vec2(0.,.3))/9.,px-3.2).b)-b9)*1.35;
  float thickF=smoothstep(.55,1.05,D); vec3 Nm=N0; float lm=back?smoothstep(-1.1,-3.2,q)*mix(1.,.75,lipL)*smoothstep(1.02,.80,u):0.; if(lm>.01){ const float E=.30; vec2 G2=vec2(0.); for(int i=0;i<2;i++){ vec2 e2=i==0?vec2(E,0.):vec2(0.,E); float s0=(textureLod(tFoam,(w+e2)/14.,1.).b-textureLod(tFoam,(w-e2)/14.,1.).b)*.62+(textureLod(tFoam,(w+e2)/5.,1.).b-textureLod(tFoam,(w-e2)/5.,1.).b)*.38; if(i==0) G2.x=s0; else G2.y=s0; } G2*=2.1*.115*H*lm/(2.*E); Nm=normalize(N0-T*G2.x-B*G2.y); }

  vec3 Nf=normalize(Nm-(T*g.x+B*g.y)*(1.1+.5*thickF)-(T*g2.x+B*g2.y)*(1.3+.5*thickF)-T*sl.x*.5-B*sl.y*.5);
  float nl=dot(Nf,L); float wrap=sat((nl+.35)/1.35); float back2=pow(vs,3.)*.35*mix(1.,.3,thickF);
  float cav=mix(1.,.50+.60*smoothstep(.25,.62,f0.b*.6+f2.b*.4),thickF);
  fl=S*(wrap*wrap*mix(.31,.25,thickF)*mix(.12,1.,sh)+back2*.40*mix(.5,1.,sh)+.034)+ambient(Nf)*1.12*mix(.42,1.,vis); fl*=cav; fl+=uGlow*S*.018*(1.-thickF*.7); fl*=vec3(.93,.965,.98)*mix(1.,.84,thickF);
  { float c1=textureLod(tFoam,w/3.3+.6,px-1.8).r,c2=textureLod(tFoam,w/1.35+.1,px-.5).r; fl*=mix(1.,.60+.62*smoothstep(.10,.62,c1*.55+c2*.45),thickF*smoothstep(60.,14.,dist)*.8); vec4 m=textureLod(tFoam,w/.85,px+.2); float gr=m.b*.55+m.g*.45; fl*=mix(1.,.70+.62*gr,thickF*smoothstep(26.,5.,dist)); } // bulles et grains, de près
  fl*=min(1.,.80/dot(S*.20+uAmbUp*.75,vec3(.333))); fl=mix(fl,fl*fl/(.25+fl)*1.38,thickF*.55); // exposée selon la lumière du moment, contraste gardé
  fl=mix(fl,fl*vec3(.80,.95,1.),(1.-vis)*.5); fl+=(1.-thickF)*face*(trans*.75+ambL*.24); }
  // sous une mousse fine, l'eau aérée est plus claire
  float aer=sat(max(D*1.1,smoothstep(-.30,.05,ex)*.9*smoothstep(.10,.42,D)))*(1.-foam); col+=aer*uGlow*(S*.035*mix(.35,1.,sh)+ambL*.16)*mix(.5,1.,vis);
  col=mix(col,fl,foam*mix(.80,.97,sat(D)));
  // ---- lointain
  float hz=1.-exp(-pow(dist/4200.,1.15)*uHaze); vec3 hd=normalize(vec3(-V.x,.012,-V.z)); col=mix(col,skyLod(hd,3.5),sat(hz));
  col=min(col,vec3(mix(.42,60.,gz)));
  float al=1.;
#ifdef LEVRE
  float tear=smoothstep(.075,.0,tipD)*smoothstep(1.6,.2,q)*smoothstep(-2.7,-1.7,q); float hole=texture(tFoam,vec2(w.x/1.7,w.y/23.+tipD*4.)+.2).r*.40+texture(tFoam,vec2(w.x/.40,tipD*9.)).a*.60; if(tear>.0){ float hh=hole-tear*.86+.06; al=smoothstep(-.5,.5,hh/max(fwidth(hh),1e-4)); }
  if(al<.05) discard;
#endif
  o=vec4(max(col,vec3(0.)),al);
}`;
  }
  // ---------- sillage
  initWake() {
    this.fade = new Pass('uniform float uF; void main(){ o=vec4(0.,0.,0.,uF); }', { uF: { value: 0 } }, { transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
    const N = 64, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.wa = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); this.wb = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); g.setAttribute('aA', this.wa); g.setAttribute('aB', this.wb); this.wg = g; g.instanceCount = 0; this.wn = 0; this.wmax = N;
    const m = raw({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: `in vec3 position; in vec4 aA,aB; out vec2 v; out vec4 b; void main(){ v=position.xy; b=aB; float c=cos(aB.x),s=sin(aB.x); vec2 p=position.xy*aA.zw; gl_Position=vec4((aA.xy+mat2(c,s,-s,c)*p)*2.-1.,0.,1.); }`,
      fragmentShader: `in vec2 v; in vec4 b; out vec4 o; void main(){ float r=1.-smoothstep(.0,1.,length(v)); float n=fract(sin(dot(floor(v*7.)+b.w*17.,vec2(12.9898,78.233)))*43758.5453); o=vec4(b.y*r*(.75+.5*n),b.z*exp(-dot(v,v)*3.5)*step(length(v),1.),0.,1.); }` });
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
    this.fade.u.uF.value = this.wipeWake ? 1 : 1 - Math.exp(-dt / 1.15); this.wipeWake = false; this.fade.render(R, this.wake);
    this.wg.instanceCount = this.wn; this.wa.needsUpdate = this.wb.needsUpdate = true; R.setRenderTarget(this.wake); if (this.wn) R.render(this.ws, cam); this.wn = 0; R.autoClear = ac;
  }
}
