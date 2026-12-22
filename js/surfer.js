// Le surfeur et sa planche. Pose entièrement procédurale : IK pour bras et jambes, ressorts pour l'inertie.
// Repère planche : nez +x, dessus +y, côté vague +z. Le surfeur (regular) regarde +z, pied gauche devant.
import { THREE, G, raw, clamp, mix, damp, sstep, SKY_GLSL, SHADOW_GLSL } from './core.js';
import { BONES, REST, LEN } from './skeleton.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1), ix = Object.fromEntries(BONES.map((n, i) => [n, i]));
const rest = REST.map(p => V(...p));
const LIGHT = SKY_GLSL + SHADOW_GLSL + `
uniform vec3 uCam,uGlow; uniform float uTube;
vec3 lit(vec3 p,vec3 n,vec3 al,float ro,float f0,float ao,float sss){ vec3 v=normalize(uCam-p); float nv=max(dot(n,v),.02); vec3 L=uSun; float sh=shadow(p+n*.02,.0006); float nl=dot(n,L);
 vec3 S=uSunCol; vec3 c=al*(S*sh*(max(nl,0.)*(1.-sss)+sss*pow(clamp((nl+.45)/1.45,0.,1.),2.)*vec3(1.,.72,.60))*.318+ambient(n)*ao*mix(1.,.62,uTube));
 c+=al*uGlow*(S*.05+uAmbFwd*.25)*ao*(.45+.55*max(-n.y,0.)+.4*max(n.z,0.)+uTube*.7);           // rebond de l'eau
 c+=al*S*sh*pow(1.-nv,3.)*max(dot(-v,L),0.)*.35;                                                // liseré à contre-jour
 vec3 h=normalize(v+L); float a=ro*ro,a2=a*a,nh=max(dot(n,h),0.); float d=nh*nh*(a2-1.)+1.; float D=a2/(3.1416*d*d); float F=f0+(1.-f0)*pow(1.-max(dot(h,v),0.),5.); float k=(ro+1.)*(ro+1.)/8.; float vis=1./(4.*(max(nl,.0)*(1.-k)+k)*(nv*(1.-k)+k));
 c+=S*sh*min(D*F*vis,18.)*max(nl,0.); vec3 r=reflect(-v,n); float fr=f0+(max(1.-ro,f0)-f0)*pow(1.-nv,5.); vec3 e=r.y>-.05?skyLod(normalize(vec3(r.x,max(r.y,.01),r.z)),1.+ro*7.):uGlow*S*.03+uAmbFwd*.12; c+=e*fr*ao*mix(1.,.5,uTube); return c; }
float hh(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float ns(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z); }
`;

// ressort amorti
class Spring { constructor(v, k = 90, z = .8) { this.x = v; this.v = 0; this.k = k; this.c = 2 * z * Math.sqrt(k); } to(t, dt) { const n = Math.ceil(dt / .008), h = dt / n; for (let i = 0; i < n; i++) { this.v += ((t - this.x) * this.k - this.v * this.c) * h; this.x += this.v * h; } return this.x; } }
class Spring3 { constructor(v, k, z) { this.s = [new Spring(v.x, k, z), new Spring(v.y, k, z), new Spring(v.z, k, z)]; this.x = v.clone(); } to(t, dt) { this.x.set(this.s[0].to(t.x, dt), this.s[1].to(t.y, dt), this.s[2].to(t.z, dt)); return this.x; } }

export class Surfer {
  constructor(shared) {
    this.root = new THREE.Group(); this.pos = V(); this.quat = Q(); this.bodyPos = V(); this.bodyQuat = Q(); this.u = { ...G, uGlow: shared.uGlow, uTube: { value: 0 } };
    this.R = BONES.map(() => Q()); this.P = rest.map(p => p.clone()); this.dqR = BONES.map(() => new THREE.Vector4()); this.dqT = BONES.map(() => new THREE.Vector4());
    this.hip = new Spring3(V(-.1, .6, -.08), 130, .75); this.chY = new Spring(.9, 70, .72); this.chP = new Spring(.4, 80, .75); this.chR = new Spring(0, 60, .7);
    this.hf = new Spring3(V(.5, .9, .3), 62, .62); this.hb = new Spring3(V(-.6, 1, 0), 55, .6); this.hdY = new Spring(1.3, 90, .9); this.hdP = new Spring(.1, 80, .9); this.lat = new Spring(0, 95, .85); this.lon = new Spring(0, 80, .9); this.shd = new Spring(0, 75, .85); this.t = 0; this.fall = 0;
    this.board = this.makeBoard(); this.root.add(this.board);
  }
  async load() {
    const s64 = atob((await (await fetch('assets/surfeur.json')).json()).b64), b = Uint8Array.from(s64, c => c.charCodeAt(0)).buffer, d = new DataView(b), N = d.getUint32(0, true), I = d.getUint32(4, true), g = new THREE.BufferGeometry();
    const pos = new Float32Array(N * 3), nor = new Float32Array(N * 3), mat = new Float32Array(N * 2), si = new Float32Array(N * 4), sw = new Float32Array(N * 4);
    for (let i = 0, o = 12; i < N; i++, o += 20) { for (let k = 0; k < 3; k++) { pos[i * 3 + k] = d.getInt16(o + k * 2, true) / 16000; nor[i * 3 + k] = d.getInt8(o + 8 + k) / 127; } mat[i * 2] = d.getUint8(o + 6) / 255; mat[i * 2 + 1] = d.getUint8(o + 7); for (let k = 0; k < 4; k++) { si[i * 4 + k] = d.getUint8(o + 12 + k); sw[i * 4 + k] = d.getUint8(o + 16 + k) / 255; } }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aM', new THREE.BufferAttribute(mat, 2)); g.setAttribute('aI', new THREE.BufferAttribute(si, 4)); g.setAttribute('aW', new THREE.BufferAttribute(sw, 4));
    g.setIndex(new THREE.BufferAttribute(N > 65535 ? new Uint32Array(b.slice(12 + N * 20)) : new Uint16Array(b.slice(12 + N * 20)), 1));
    const vs = `in vec3 position,normal; in vec2 aM; in vec4 aI,aW; uniform vec4 uR[21],uT[21]; uniform mat4 viewMatrix,projectionMatrix,modelMatrix; out vec3 vP,vN,vR,vT; out vec2 vM;
#ifdef SHADOW
uniform mat4 uLight;
#endif
void main(){ // quaternions duaux : pas d'écrasement aux épaules ni aux coudes
 vec4 r0=uR[int(aI.x)],q=r0*aW.x,t=uT[int(aI.x)]*aW.x; for(int i=1;i<4;i++){ int b=int(aI[i]); float k=aW[i]*(dot(uR[b],r0)<0.?-1.:1.); q+=uR[b]*k; t+=uT[b]*k; } float l=1./length(q); q*=l; t*=l;
 vec3 lp=position+2.*cross(q.xyz,cross(q.xyz,position)+q.w*position)+2.*(q.w*t.xyz-t.w*q.xyz+cross(q.xyz,t.xyz)), ln=normal+2.*cross(q.xyz,cross(q.xyz,normal)+q.w*normal);
 vec4 p=modelMatrix*vec4(lp,1.); vP=p.xyz; vN=mat3(modelMatrix)*ln; vR=position; vM=aM; float nu=smoothstep(1.775,1.715,position.y)*smoothstep(-.045,-.088,position.z); vec3 fl=normalize(mix(vec3(0.,.15,-1.),vec3(0.,-1.,.15),nu)); vT=mat3(modelMatrix)*(fl+2.*cross(q.xyz,cross(q.xyz,fl)+q.w*fl));
#ifdef SHADOW
gl_Position=uLight*p;
#else
gl_Position=projectionMatrix*viewMatrix*p;
#endif
}`;
    this.u.uR = { value: this.dqR }; this.u.uT = { value: this.dqT };
    const m = raw({ uniforms: this.u, vertexShader: vs, fragmentShader: LIGHT + `in vec3 vP,vN,vR,vT; in vec2 vM; out vec4 o;
      void main(){ vec3 n=normalize(vN),r=vR; float id=vM.y,ao=vM.x; float s=sign(r.x); vec3 a=abs(r);
        // peau
        float fr=ns(r*60.)*.5+ns(r*170.)*.5; vec3 skin=mix(vec3(.47,.245,.150),vec3(.60,.345,.225),fr*.6+.25*ns(r*9.)); skin=mix(skin,vec3(.60,.25,.18),.30*smoothstep(.06,.0,abs(r.y-.495))+.22*smoothstep(.68,.76,a.x)); float ro=.44-.12*ns(r*30.),f0=.035,ss=.55;
        if(r.y>1.55&&r.z>.03){ // visage : joues et nez rougis par le soleil, barbe de trois jours, lèvres, yeux, sourcils
          float jo=exp(-dot(vec2(a.x-.042,r.y-1.642),vec2(a.x-.042,r.y-1.642))*2600.),nz=exp(-dot(vec2(a.x,r.y-1.640),vec2(a.x,r.y-1.640))*5200.); skin=mix(skin,vec3(.66,.27,.19),.42*jo+.45*nz); skin=mix(skin,skin*vec3(.70,.70,.74),.55*smoothstep(1.622,1.608,r.y+.10*max(0.,a.x-.03))*(.55+.45*ns(r*900.)));
          float bou=smoothstep(.0235,.0185,a.x)*smoothstep(1.5885,1.5915,r.y+a.x*.10)*smoothstep(1.6095,1.6065,r.y+a.x*.22)*step(.07,r.z); skin=mix(skin,vec3(.55,.24,.185),bou*.62); skin*=1.-.8*smoothstep(.0052,.0030,length(vec2(a.x-.0060,(r.y-1.6268)*1.2)))*step(.085,r.z); ro=mix(ro,.30,bou); skin*=1.-.62*smoothstep(.0014,.0003,abs(r.y-1.5995-.03*a.x))*smoothstep(.0225,.019,a.x)*step(.07,r.z);
          vec2 e=vec2(a.x-.0312,r.y-1.6668-.05*(a.x-.0312)); float am=.0058*(1.-pow(min(1.,abs(e.x)/.0142),2.)); float oe=smoothstep(.0006,-.0006,abs(e.y)-am)*step(abs(e.x),.0142); float ir=length(e-vec2(s*.0004,.0006)); vec3 ey=mix(vec3(.62,.58,.54)*(1.-.35*smoothstep(.006,.014,abs(e.x))),vec3(.085,.12,.12)*(.7+.6*ns(vec3(atan(e.y,e.x)*5.,ir*300.,1.))),smoothstep(.0058,.0052,ir)); ey=mix(ey,vec3(.004),smoothstep(.0027,.0022,ir)); ey*=1.-.65*smoothstep(am-.0032,am,e.y);
          skin=mix(skin,skin*vec3(.62,.52,.50),smoothstep(.024,.010,length(e*vec2(.9,1.5)))*.55); skin=mix(skin,ey,oe); ro=mix(ro,.07,oe); ss=mix(ss,.1,oe); float ci=smoothstep(.0016,.0004,abs(e.y-am-.0004))*step(abs(e.x),.0150); skin=mix(skin,vec3(.022,.014,.010),ci*.9); 
          float by=1.6875+.10*(a.x-.012)-.17*max(0.,a.x-.036); float br=smoothstep(.0044,.0018,abs(r.y-by)+.0014*ns(vec3(a.x*900.,r.y*250.,2.)))*smoothstep(.054,.044,a.x)*smoothstep(.010,.015,a.x); skin=mix(skin,vec3(.13,.075,.036),br*.82); }
        vec3 al=skin;
        // haut crème à manches raglan marine, surpiqûre corail
        vec3 nav=vec3(.010,.028,.062),cre=vec3(.80,.77,.69),cor=vec3(.86,.15,.07); float rg=a.x-.128-(1.44-r.y)*.16; float slv=smoothstep(-.002,.002,rg)*step(1.05,r.y); vec3 lc=mix(cre,nav,slv); lc=mix(lc,cor,smoothstep(.0052,.0036,abs(rg+.004))*step(1.05,r.y));
        { vec2 lg=vec2(r.x,r.y-1.345); float ring=abs(length(lg*vec2(1.,1.25))-.036); float wv=abs(lg.y+.006-.008*sin(lg.x*110.)); if(r.z<-.03) lc=mix(lc,nav,max(smoothstep(.0042,.0026,ring),smoothstep(.0045,.003,wv)*step(length(lg*vec2(1.,1.25)),.034))*(1.-slv)); }
        float cu=smoothstep(.0065,.005,abs(dot(r-vec3(0.66727*s,1.23933,0.13224),vec3(0.87912*s,-0.25974,0.39960))+.012)); lc=mix(lc,cor,cu*step(.45,a.x)); lc*=.90+.16*ns(r*vec3(55.,20.,55.))+.05*ns(r*420.);
        // short corail
        vec3 sh=mix(vec3(.80,.115,.055),vec3(.92,.21,.09),ns(r*14.)*.35); float st=smoothstep(.013,.0115,abs(a.x-.178-(.93-r.y)*.05)-.0)*0.; float az=atan(r.x-.10*s,r.z)*s; sh=mix(sh,vec3(.90,.86,.76),smoothstep(.22,.19,abs(az-1.57))*step(.10,a.x)); sh=mix(sh,vec3(.90,.86,.76),smoothstep(.008,.006,abs(r.y-.64))); sh=mix(sh,vec3(.90,.86,.76),smoothstep(.988,.991,r.y));
        // cheveux mouillés : racines sombres, pointes blondies, reflet étiré le long de la mèche
        float nu=smoothstep(1.775,1.715,r.y)*smoothstep(-.045,-.088,r.z),ph=atan(r.x,r.y-1.655); vec3 hh1=vec3(.5); if(id<.7){ vec2 A=vec2(ph*9.+r.z*7.,r.z*24.),B=vec2(r.x*74.,r.y*11.); hh1=mix(vec3(ns(vec3(A.x*7.,A.y*.9,3.)),ns(vec3(A.x*21.,A.y*1.6,7.)),ns(vec3(A.x*1.6,A.y*.6,1.))),vec3(ns(vec3(B.x*7.,B.y*.9,3.)),ns(vec3(B.x*21.,B.y*1.6,7.)),ns(vec3(B.x*1.6,B.y*.6,1.))),nu); } float h1=hh1.x,h2=hh1.y,h3=hh1.z; vec3 ha=mix(vec3(.040,.021,.009),vec3(.30,.165,.062),clamp(h1*.45+h2*.35+h3*.45-.28+.26*smoothstep(1.68,1.79,r.y)+.10*nu,0.,1.)); ha*=.74+.55*h2*h1;
        float neck=smoothstep(-.0025,.0025,r.y-(1.472-.30*r.z+.10*a.x)); float wl=smoothstep(.55,.45,abs(id-2.))*(1.-neck*step(a.x,.12)),ws=smoothstep(2.45,2.55,id),wh=smoothstep(.55,.45,id); if(a.x>.45) wl=smoothstep(-.0050,-.0066,dot(r-vec3(.66727*s,1.23933,.13224),vec3(.87912*s,-.25974,.39960)));
        al=mix(al,lc,wl); al=mix(al,sh,ws); al=mix(al,ha,wh); ro=mix(ro,.50-.10*slv,wl); ro=mix(ro,.55,ws); ro=mix(ro,.62,wh); ss=mix(ss,.0,max(max(wl,ws),wh*.6)); 
        vec3 c=lit(vP,n,al,ro,f0,ao,ss);
        if(wh>.01){ vec3 v=normalize(uCam-vP),T=normalize(vT-n*dot(vT,n)); T=normalize(T+n*(h1-.5)*.35); vec3 h=normalize(v+uSun); float th=dot(T,h),sp=pow(max(0.,1.-th*th),45.),th2=dot(normalize(T+n*.16),h),s2=pow(max(0.,1.-th2*th2),14.); float sh=shadow(vP+n*.02,.0006),nl=clamp(dot(n,uSun)*.7+.3,0.,1.); c+=wh*uSunCol*sh*nl*ao*(sp*.10*(.4+h2)*vec3(1.,.95,.88)+s2*ha*.55); }
        o=vec4(c,0.); }` });
    this.body = new THREE.Mesh(g, m); this.body.frustumCulled = false; this.root.add(this.body);
    this.sm = raw({ uniforms: { uR: this.u.uR, uT: this.u.uT, uLight: { value: null } }, defines: { SHADOW: 1 }, vertexShader: vs, fragmentShader: 'out vec4 o; void main(){ o=vec4(1.); }', side: THREE.DoubleSide });
    this.bodyS = new THREE.Mesh(g, this.sm); this.bodyS.frustumCulled = false;
  }
  makeBoard() {
    const N = 60, M = 26, L = 1.90, p = [], uv = [], id = [];
    const W = t => { const a = 2 * t - 1.06, s = a < 0 ? Math.pow(1 - Math.pow(Math.min(1, -a / 1.06), 2.5), .52) : Math.pow(1 - Math.pow(a / .94, 2.05), .78); return .248 * (t < .02 ? Math.max(.36, s) * (.75 + 12 * t) : Math.max(s, .0)); };
    const rock = t => t > .42 ? .165 * Math.pow((t - .42) / .58, 2.5) : .055 * Math.pow((.42 - t) / .42, 2.1), thick = t => .031 * Math.pow(Math.sin(Math.PI * clamp(t * .93 + .035, 0, 1)), .55);
    this.deckY = x => { const t = clamp(x / L + .5, 0, 1); return rock(t) + thick(t); };
    for (let i = 0; i <= N; i++) { const t = i / N, w = W(t), h = thick(t), y = rock(t); for (let j = 0; j <= M; j++) { const a = j / M * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a); p.push((t - .5) * L, y + (s > 0 ? h * Math.pow(s, .8) : -h * .9 * Math.pow(-s, .55)), w * Math.sign(c) * Math.pow(Math.abs(c), .62)); uv.push(t, s >= 0 ? 1 : -1); } }
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j, b = a + M + 1; id.push(a, a + 1, b, a + 1, b + 1, b); }
    const cap = (i, f) => { const a = i * (M + 1); for (let j = 1; j < M - 1; j++) f ? id.push(a, a + j, a + j + 1) : id.push(a, a + j + 1, a + j); }; cap(0, false); cap(N, true);
    const fin = (x, z, h, l, cant, tw) => { const S = 9; for (const sd of [1, -1]) { const b = p.length / 3; for (let i = 0; i <= S; i++) for (let j = 0; j <= 4; j++) { const v = i / S, k = j / 4, ch = l * Math.sqrt(1 - v * v * .97), bx = x - v * v * h * .72 - v * h * .15 + (k - .5) * ch; p.push(bx, rock(clamp(bx / L + .5, 0, 1)) - .022 - v * h, z + cant * v * h + tw * (k - .5) * ch + sd * .0055 * Math.sin(Math.PI * k) * (1 - v * .6)); uv.push(2, v); } for (let i = 0; i < S; i++) for (let j = 0; j < 4; j++) { const a = b + i * 5 + j; id.push(a, a + 5, a + 1, a + 1, a + 5, a + 6); } } };
    fin(-.86, 0, .115, .105, 0, 0); fin(-.60, .155, .115, .11, .12, -.05); fin(-.60, -.155, .115, .11, -.12, .05);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(id); g.computeVertexNormals();
    const vs = `in vec3 position,normal; in vec2 uv; uniform mat4 viewMatrix,projectionMatrix,modelMatrix; out vec3 vP,vN,vR; out vec2 vU;
#ifdef SHADOW
uniform mat4 uLight;
#endif
void main(){ vec4 p=modelMatrix*vec4(position,1.); vP=p.xyz; vN=mat3(modelMatrix)*normal; vR=position; vU=uv;
#ifdef SHADOW
gl_Position=uLight*p;
#else
gl_Position=projectionMatrix*viewMatrix*p;
#endif
}`;
    const m = raw({ uniforms: this.u, side: THREE.DoubleSide, vertexShader: vs, fragmentShader: LIGHT + `in vec3 vP,vN,vR; in vec2 vU; out vec4 o;
      float ln(float d,float w){ float f=fwidth(d); return smoothstep(w+f,w-f,abs(d)); }
      void main(){ vec3 n=normalize(vN); if(!gl_FrontFacing) n=-n; vec3 r=vR; vec3 al=vec3(.86,.845,.80); float ro=.16; float top=step(0.,vU.y);
        vec3 cor=vec3(.86,.13,.06),jau=vec3(.95,.56,.08),nav=vec3(.015,.05,.10),tur=vec3(.02,.42,.42);
        float d=r.x-.42+.55*abs(r.z); // chevrons vers le nez
        if(vU.x<1.5){ float f=fwidth(d); al=mix(al,cor,smoothstep(-f,f,d)); al=mix(al,jau,ln(d+.045,.018)); al=mix(al,nav,ln(d+.100,.010)); float t=-r.x-.52+.35*abs(r.z); al=mix(al,cor,smoothstep(-f,f,t)*(1.-top)); al=mix(al,tur,ln(r.x+.1,.05)*(1.-top)); al=mix(al,nav,ln(r.x+.2,.012)*(1.-top)); 
          al=mix(al,vec3(.30,.18,.09),ln(r.z,.0022)*top*step(r.x,.40)); 
          if(top>.5){ vec2 q=vec2(r.x+.70,r.z); float pd=max(abs(q.x)-.13,abs(q.y)-.115); float gr=step(.25,fract(q.x*42.))*step(.2,fract(q.y*42.)); float k=smoothstep(.002,-.002,pd); al=mix(al,vec3(.018)+.02*gr,k); ro=mix(ro,.8,k); float wax=ns(r*vec3(150.,10.,150.))*smoothstep(.75,.5,abs(r.x+.02))*smoothstep(.2,.12,abs(r.z)); ro=mix(ro,.62,wax*.8*(1.-k)); al*=1.-.10*wax*(1.-k); } }
        else { al=mix(nav,cor,vU.y); ro=.2; }
        vec3 c=lit(vP,n,al,ro,.045,1.,0.); o=vec4(c,0.); }` });
    const b = new THREE.Mesh(g, m); b.frustumCulled = false; this.bsm = raw({ uniforms: { uLight: { value: null } }, defines: { SHADOW: 1 }, vertexShader: vs, fragmentShader: 'out vec4 o; void main(){ o=vec4(1.); }', side: THREE.DoubleSide }); this.boardS = new THREE.Mesh(g, this.bsm); this.boardS.frustumCulled = false; return b;
  }
  // rotation qui amène (direction, pôle) de repos sur (direction, pôle) voulus
  align(q, d0, p0, d, p) { const f = (a, b, m) => { const x = _1.copy(a).normalize(), z = _2.crossVectors(x, b).normalize(), y = _3.crossVectors(z, x); return m.makeBasis(x, y, z); }; f(d0, p0, _m0); f(d, p, _m1); return q.setFromRotationMatrix(_m1.multiply(_m0.transpose())); }
  limb(a, b, c, target, pole, l1, l2, pole0) {
    const A = this.P[a], d = _4.copy(target).sub(A); let l = d.length(); const mx = (l1 + l2) * .995; if (l > mx) { d.multiplyScalar(mx / l); l = mx; } const mn = Math.abs(l1 - l2) + .06; if (l < mn) { d.setLength(mn); l = mn; }
    const n = d.clone().divideScalar(l), pp = pole.clone().addScaledVector(n, -pole.dot(n)).normalize(), ca = (l1 * l1 + l * l - l2 * l2) / (2 * l1 * l), sa = Math.sqrt(Math.max(0, 1 - ca * ca));
    this.P[b].copy(A).addScaledVector(n, l1 * ca).addScaledVector(pp, l1 * sa); this.P[c].copy(A).add(d);
    this.align(this.R[a], _5.copy(rest[b]).sub(rest[a]), pole0, _6.copy(this.P[b]).sub(A), pp);
    this.align(this.R[b], _5.copy(rest[c]).sub(rest[b]), pole0, _6.copy(this.P[c]).sub(this.P[b]), pp);
  }
  // bras : la main vise un point, le coude tombe naturellement, la torsion se répartit entre épaule et poignet
  arm(A, target, o = {}) {
    const P = this.P, R = this.R, T = R[2], Ti = _qi.copy(T).invert(), sh = P[A.a];
    const d = _a1.copy(target).sub(sh).applyQuaternion(Ti);                            // dans le repère du buste
    if (!o.free) { const l = d.length() || 1e-3, mn = l * .22; if (d.x * A.s < mn) d.x = mn * A.s; if (d.z < -l * .55) d.z = -l * .55; }
    // la clavicule accompagne le bras
    const nd = _a2.copy(d).normalize(); sh.add(_a3.set(-.018 * A.s * Math.max(0, nd.y), .040 * clamp(nd.y + .25, -.3, 1), .030 * nd.z).applyQuaternion(T));
    let l = d.length(); const L1 = LEN.bras, L2 = LEN.avant, mx = (L1 + L2) * .985; if (l > mx) { d.multiplyScalar(mx / l); l = mx; } if (l < .20) { d.setLength(.20); l = .20; }
    const n = nd.copy(d).divideScalar(l), pole = _a3.copy(A.pole).applyQuaternion(_q1.setFromUnitVectors(A.chord, n)), dn = _a4.set(0, -1, 0).applyQuaternion(Ti);
    pole.addScaledVector(dn, o.down ?? .75); if (o.bias) pole.add(_a4.copy(o.bias).applyQuaternion(Ti)); pole.addScaledVector(n, -pole.dot(n)).normalize();
    const ca = (L1 * L1 + l * l - L2 * L2) / (2 * L1 * l), sa = Math.sqrt(Math.max(0, 1 - ca * ca)), up = _a5.copy(n).multiplyScalar(ca).addScaledVector(pole, sa), fo = _a6.copy(d).addScaledVector(up, -L1).normalize();
    // bras : le haut suit l'épaule sans vriller, le bas s'aligne sur le coude
    R[A.a].copy(T).multiply(_q1.setFromUnitVectors(A.up, up)); this.align(_q2, A.up, A.pole, up, pole); R[A.a2].copy(T).multiply(_q2); this.align(_q2, A.fo, A.pole, fo, pole); R[A.b].copy(T).multiply(_q2);
    P[A.b].copy(up).multiplyScalar(L1).applyQuaternion(T).add(sh); const fw = _a5.copy(fo).applyQuaternion(T); P[A.c].copy(fw).multiplyScalar(L2).add(P[A.b]); P[A.a2].copy(sh); P[A.b2].copy(P[A.b]);
    // poignet : dos de la main vers le haut, torsion bornée
    const h0 = _a1.copy(A.back).applyQuaternion(R[A.b]), hu = _a2.copy(o.palm || Y); hu.addScaledVector(fw, -hu.dot(fw)); let tw = 0; if (hu.lengthSq() > .02) { hu.normalize(); tw = clamp(Math.atan2(_a3.crossVectors(h0, hu).dot(fw), h0.dot(hu)), -1.25, 1.25); }
    R[A.b2].setFromAxisAngle(fw, tw).multiply(R[A.b]); R[A.c].copy(R[A.b2]); const sdv = _a3.copy(A.side).applyQuaternion(R[A.b2]); R[A.c].premultiply(_q1.setFromAxisAngle(sdv, o.flex ?? -.12 * A.s));
    this.dbg = this.dbg || {}; this.dbg[A.s] = { tw, hausse: R[A.a].angleTo(R[A.a2]) };
  }
  /* s : turn (-1..1, + = vers la vague), crouch 0..1, air 0..1, grab '', tube 0..1, speed, paddle 0..1 (1 = couché), bump, fall 0..1 */
  update(dt, s) {
    this.t += dt; const t = this.t, P = this.P, R = this.R, wob = Math.sin(t * 1.7) * .5 + Math.sin(t * 2.9 + 1) * .5, turn = s.turn, gr = s.grab, air = s.air, fk = this.fk = damp(this.fk || 0, s.fakie || 0, 7, dt);
    // le regard part d'abord, puis les épaules, puis le bassin ; la planche suit
    const lk = s.look || 0, sd = this.shd.to(lk * .55 + turn * .60, dt), up = Math.max(0, sd), dn = Math.max(0, -sd), hu = Math.max(0, turn), hd_ = Math.max(0, -turn);
    this.u.uTube.value = s.tube; const c = clamp(s.crouch + .012 * wob, 0, 1.05), osc = s.osc || 0, land = s.land || 0, haut = s.haut || 0;
    // inclinaison du corps : poids apparent vu depuis la planche, borné par ce que les jambes peuvent tenir
    let la = 0, lo = 0; if (s.eff && !s.fall) { const w = _6.copy(s.eff).applyQuaternion(_qi.copy(this.quat).invert()); w.y = Math.max(w.y, 2.2); la = clamp(Math.atan2(w.z, w.y) + .42 * haut * hd_, -.32, .84) * (1 - air); lo = clamp(Math.atan2(w.x, w.y), -.42, .34) * (1 - air) * .55; } const lat = this.lat.to(la, dt), lon = this.lon.to(lo, dt);
    // pieds : l'arrière sur le pad, au-dessus des dérives, en travers ; l'avant ouvert à 40°
    const xF = .15, xB = -.63, yF = this.deckY(xF), yB = this.deckY(xB), foot = .087; const fF = V(xF, yF + foot, -.015), fB = V(xB, yB + foot, .0), aF = .68, aB = .10;
    // bassin : bas, genoux rentrés, au-dessus de l'appui
    const hh = mix(.720, .36, c) + .05, hp = V(-.235 - .07 * Math.abs(turn) * (1 - .5 * haut) + .10 * osc + .05 * s.pump - .05 * land, hh, -.05 - .11 * c + .05 * hu - .05 * hd_ + .012 * wob);
    const k1 = .80; hp.z += hh * Math.sin(lat) * k1; hp.y = mix(hh, hh * Math.cos(lat), .75); hp.x += hh * Math.sin(lon) * .6; hp.y = Math.max(hp.y, .33);
    if (gr) { hp.y = mix(hp.y, .39, .9); hp.z -= gr === 'method' ? -.1 : .03; } const H = this.hip.to(hp, dt);
    const hY = mix(.62, .02, fk) + .26 * hd_ - .24 * hu; R[0].setFromEuler(_e.set(.22 + .30 * c - .10 * Math.max(0, lat), hY, 0, 'YXZ')).premultiply(_q.setFromAxisAngle(X, lat * .62)).premultiply(_q.setFromAxisAngle(Z, -lon * .5));
    // buste
    let tY = mix(.82, -.42, fk) + .74 * dn - .50 * up + .12 * s.tube - .10 * osc, tP = .28 + .46 * c + .08 * up - .04 * dn + .26 * land + .16 * s.tube - .10 * Math.max(0, lat) + .20 * Math.max(0, -lat), tR = lat * .92 + .16 * up - .16 * dn; if (gr === 'indy') { tP += .55; tY -= .60; } else if (gr === 'nose') { tP += .45; tY += .35; } else if (gr === 'method') { tP -= .25; tY += .55; } else if (air > .5) { tY += .25 * Math.sign(s.spin) * Math.min(1, Math.abs(s.spin) * .25); }
    const cy = this.chY.to(tY, dt), cp = this.chP.to(tP, dt), cr = this.chR.to(tR, dt); const qc = Q().setFromEuler(_e.set(cp, cy, 0, 'YXZ')); qc.premultiply(_q.setFromAxisAngle(X, cr)).premultiply(_q.setFromAxisAngle(Z, -lon * .8)); R[2].copy(qc); R[1].copy(R[0]).slerp(qc, .5);
    P[0].copy(H); const ch = (i, p) => P[i].copy(rest[i]).sub(rest[p]).applyQuaternion(R[p]).add(P[p]); ch(1, 0); ch(2, 1); ch(3, 2);
    const lu = Math.max(0, lk), ld = Math.max(0, -lk), hd = this.hdY.to(clamp(mix(1.24, -1.18, fk) - .52 * lu - .16 * up + .42 * ld + .14 * dn + (air > .5 ? .35 * clamp(s.spin * .2, -1, 1) : 0), cy - 1.35, cy + 1.35), dt), hq = this.hdP.to(.06 + .05 * c - .30 * lu + .16 * ld * (.4 + haut) + .30 * land, dt); R[4].setFromEuler(_e.set(hq, hd, 0, 'YXZ')).premultiply(_q.setFromAxisAngle(X, cr * .62)); /* la tête reste presque d'aplomb */ R[3].copy(R[2]).slerp(R[4], .5); ch(4, 3); ch(5, 2); ch(8, 2); ch(11, 0); ch(14, 0);
    // jambes
    const kF = V(Math.sin(aF) * .9 - .14, .10, Math.cos(aF)), kB = V(.50 + .18 * c, .05, 1);
    this.limb(11, 12, 13, fF, kF, LEN.cuisse, LEN.tibia, Z); this.limb(14, 15, 16, fB, kB, LEN.cuisse, LEN.tibia, Z);
    R[13].setFromAxisAngle(Y, aF).premultiply(_q.setFromAxisAngle(Z, .05)); R[16].setFromAxisAngle(Y, aB).premultiply(_q.setFromAxisAngle(Z, -.09));
    // bras : directions données dans le repère du buste (côté, haut, avant), donc toujours plausibles
    const wv = .05 * Math.sin(t * 1.9), wv2 = .05 * Math.sin(t * 2.3 + 1.7), hand = (A, x, y, z, k, o) => o.set(x * A.s, y, z).normalize().multiplyScalar((LEN.bras + LEN.avant) * k).applyQuaternion(R[2]).add(P[A.a]);
    // virage vers la vague : main arrière basse, près de l'eau, bras avant pointé vers la lèvre ; vers le bas : le bras avant ouvre, l'arrière passe devant
    const mx = (n, u, d) => n + (u - n) * Math.min(1, up) + (d - n) * Math.min(1, dn), bal = .10 * osc - .10 * land; const hf = hand(ARM[0], mx(.80, .60, .96), mx(-.30, .20, -.16) + wv + .40 * air + bal + .12 * land, mx(.58, .82, .02) - .15 * air, mx(.80, .93, .92) + .10 * air, _h1), hb = hand(ARM[1], mx(.94, .80, .62), mx(-.46, -.68, .16) - wv2 + .42 * air - bal + .20 * land, mx(.16, .34, .62), mx(.76, .92, .84) + .12 * air, _h2);
    if (s.tube > .01) { hf.lerp(hand(ARM[0], .55, -.12, .80, .92, _h3), s.tube); hb.lerp(hand(ARM[1], .95, .06, .22, .92, _h3), s.tube); }
    const rail = (x, z) => V(x, this.deckY(x), z); if (gr === 'indy') hb.copy(rail(-.22, .25)).add(_6.set(0, .03, .02)); if (gr === 'nose') hf.copy(rail(.52, .17)).add(_6.set(-.04, .05, 0)); if (gr === 'method') hf.copy(rail(-.06, -.25)).add(_6.set(0, .03, -.02));
    const kick = gr ? 3 : 1, F1 = this.hf.to(hf, dt * kick), B1 = this.hb.to(hb, dt * kick);
    _o1.down = .30 + .35 * air; this.arm(ARM[0], F1, gr === 'nose' || gr === 'method' ? { free: true, down: .1, bias: _b1.set(.5, .3, gr === 'method' ? -.8 : -.3) } : _o1); this.arm(ARM[1], B1, gr === 'indy' ? { free: true, down: .1, bias: _b1.set(-.6, .4, .5) } : _o1);
    // à plat ventre pour prendre la vague
    if (s.paddle > .001) { const k = sstep(0, 1, s.paddle), qf = Q().setFromEuler(_e.set(0, Math.PI / 2, 0)).multiply(Q().setFromAxisAngle(X, Math.PI / 2 - .10)), base = V(-.30, .175, 0), st = t * 5.2, qt = Q().setFromAxisAngle(Z, .30).multiply(qf), qh = Q().setFromAxisAngle(Z, .95).multiply(qf);
      const sv = this.P, sr = this.R; this.P = this._p; this.R = this._r; const p = this.P, q = this.R; for (let i = 0; i < NBO; i++) { q[i].copy(i === 2 || i === 3 ? qt : i === 4 ? qh : qf); p[i].copy(rest[i]).sub(rest[0]).applyQuaternion(qf).add(base); }
      const c2 = (i, j) => p[i].copy(rest[i]).sub(rest[j]).applyQuaternion(q[j]).add(p[j]); c2(1, 0); c2(2, 1); c2(3, 2); c2(4, 3); c2(5, 2); c2(8, 2);
      for (const [A, sd, ph] of [[ARM[0], -1, 0], [ARM[1], 1, Math.PI]]) { const w = st + ph; this.arm(A, _h1.set(p[A.a].x + .06 + .46 * Math.cos(w), .16 + .26 * Math.sin(w), sd * (.36 + .05 * Math.sin(w))), { free: true, down: -.7, bias: _b1.set(-.2, 0, sd * .5), flex: 0 }); } this.P = sv; this.R = sr;
      for (let i = 0; i < NBO; i++) { P[i].lerp(p[i], k); R[i].slerp(q[i], k); } }
    // chute : bras et jambes battent, mais les articulations tiennent
    if (s.fall > 0) { const w = t * 5.5; ch(5, 2); ch(8, 2); for (const [A, ph] of [[ARM[0], 0], [ARM[1], 2.1]]) this.arm(A, hand(A, .8, .35 + .75 * Math.sin(w + ph), .35 + .55 * Math.cos(w * .83 + ph), .86 + .08 * Math.sin(w * 1.3 + ph), _h1), _none);
      for (const [a, b, d, sd, ph] of [[11, 12, 13, 1, .6], [14, 15, 16, -1, 3.4]]) { ch(a, 0); const f = _h1.set(sd * (.20 + .10 * Math.sin(w * .7 + ph)), -.66 + .14 * Math.sin(w + ph), .16 + .30 * Math.cos(w * .9 + ph)).applyQuaternion(R[0]).add(P[a]); this.limb(a, b, d, f, _h2.set(sd * .2, .1, 1).applyQuaternion(R[0]), LEN.cuisse, LEN.tibia, Z); R[d].copy(R[b]).multiply(_q.setFromAxisAngle(X, .45)); } }
    for (let i = 0; i < NBO; i++) { const q = R[i], v = _a1.copy(rest[i]).applyQuaternion(q); const x = P[i].x - v.x, y = P[i].y - v.y, z = P[i].z - v.z; this.dqR[i].set(q.x, q.y, q.z, q.w); this.dqT[i].set(.5 * (x * q.w + y * q.z - z * q.y), .5 * (y * q.w + z * q.x - x * q.z), .5 * (z * q.w + x * q.y - y * q.x), -.5 * (x * q.x + y * q.y + z * q.z)); }
    this.board.position.copy(this.pos); this.board.quaternion.copy(this.quat); if (this.body) { this.body.position.copy(s.fall > 0 ? this.bodyPos : this.pos); this.body.quaternion.copy(s.fall > 0 ? this.bodyQuat : this.quat); this.bodyS.position.copy(this.body.position); this.bodyS.quaternion.copy(this.body.quaternion); } this.boardS.position.copy(this.pos); this.boardS.quaternion.copy(this.quat);
  }
  _p = rest.map(p => p.clone()); _r = rest.map(() => Q());
}
const _1 = V(), _2 = V(), _3 = V(), _4 = V(), _5 = V(), _6 = V(), _m0 = new THREE.Matrix4(), _m1 = new THREE.Matrix4(), _e = new THREE.Euler(), _q = Q(), _one = V(1, 1, 1), _back = V(0, 0, -1);
const _a1 = V(), _a2 = V(), _a3 = V(), _a4 = V(), _a5 = V(), _a6 = V(), _h1 = V(), _h2 = V(), _h3 = V(), _b1 = V(), _qi = Q(), _q1 = Q(), _q2 = Q(), _none = {}, _o1 = { down: .3 }, NBO = BONES.length;
// géométrie de repos de chaque bras
const ARM = [1, -1].map(s => { const g = s > 0 ? 'G' : 'D', a = ix['bras' + g], b = ix['avant' + g], c = ix['main' + g], up = rest[b].clone().sub(rest[a]).normalize(), fo = rest[c].clone().sub(rest[b]).normalize(), chord = rest[c].clone().sub(rest[a]).normalize(), pole = rest[b].clone().sub(rest[a]); pole.addScaledVector(chord, -pole.dot(chord)).normalize(); const back = V(0, 1, 0); back.addScaledVector(fo, -back.dot(fo)).normalize(); return { s, a, b, c, a2: ix['bras' + g + '2'], b2: ix['avant' + g + '2'], up, fo, chord, pole, back, side: V().crossVectors(fo, back).normalize() }; });
