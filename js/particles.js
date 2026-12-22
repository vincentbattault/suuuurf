// Embruns : brume (grands sprites doux, demi-résolution) et gouttelettes (traits fins, pleine résolution).
import { THREE, G, Pass, raw, target, clamp, mix, rnd, HASH_GLSL } from './core.js';
import { U_TIP, U_CREST, U_LIP0 } from './wave.js';

class Pool {
  constructor(n, mat) {
    this.n = n; this.i = 0; this.x = new Float64Array(n); for (const k of ['y', 'z', 'vx', 'vy', 'vz', 'a', 'l', 's', 'grav', 'gr', 'dr', 'op', 'r']) this[k] = new Float32Array(n);
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.A = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); this.B = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); this.C = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aA', this.A); g.setAttribute('aB', this.B); g.setAttribute('aC', this.C); g.instanceCount = 0; this.geo = g; this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20;
  }
  add(x, y, z, vx, vy, vz, life, size, o = {}) { const i = this.i; this.i = (i + 1) % this.n; this.x[i] = x; this.y[i] = y; this.z[i] = z; this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz; this.a[i] = 0.001; this.l[i] = life; this.s[i] = size; this.gr[i] = o.grow ?? 0; this.dr[i] = o.drag ?? 1; this.op[i] = o.op ?? 1; this.grav[i] = o.g ?? 6; this.r[i] = Math.random() * 6.28; }
  update(dt, X0, wind) {
    let k = 0; const A = this.A.array, B = this.B.array, C = this.C.array;
    for (let i = 0; i < this.n; i++) { if (this.a[i] <= 0) continue; this.a[i] += dt; const t = this.a[i] / this.l[i]; if (t >= 1) { this.a[i] = 0; continue; }
      const d = Math.exp(-this.dr[i] * dt); this.vx[i] *= d; this.vz[i] = wind + (this.vz[i] - wind) * d; this.vy[i] = this.vy[i] * d - this.grav[i] * dt; this.x[i] += this.vx[i] * dt; this.y[i] += this.vy[i] * dt; this.z[i] += this.vz[i] * dt; this.s[i] += this.gr[i] * dt;
      const o = k * 4; A[o] = this.x[i] - X0; A[o + 1] = this.y[i]; A[o + 2] = this.z[i]; A[o + 3] = this.s[i]; B[o] = t; B[o + 1] = this.r[i]; B[o + 2] = this.op[i]; B[o + 3] = i * .137; C[k * 3] = this.vx[i]; C[k * 3 + 1] = this.vy[i]; C[k * 3 + 2] = this.vz[i]; k++; }
    this.geo.instanceCount = k; for (const a of [this.A, this.B, this.C]) { a.clearUpdateRanges(); a.addUpdateRange(0, k * a.itemSize); a.needsUpdate = true; }
  }
}
// Gerbe : la nappe d'eau que la carre soulève. Chaque instant du virage lance une rangée de points ; la nappe
// relie ces trajectoires, s'étire, s'amincit et se déchire en gouttes. Tout est recalculé dans le vertex shader.
const GN = 72, GM = 12;
class Gerbe {
  constructor(u) {
    this.X = new Float64Array(GN); this.P = Array.from({ length: GN }, () => new THREE.Vector4(0, -99, 0, 9)); this.A = Array.from({ length: GN }, () => new THREE.Vector4()); this.B = Array.from({ length: GN }, () => new THREE.Vector4()); this.N = Array.from({ length: GN }, () => new THREE.Vector4(0, 1, 0, 0)); /* normale de l'eau au départ */ this.n = 0; this.acc = 0; this.arc = 0;
    const v = [], id = []; for (let i = 0; i < GN; i++) for (let j = 0; j <= GM; j++) v.push(i, j / GM, 0); for (let i = 0; i < GN - 1; i++) for (let j = 0; j < GM; j++) { const a = i * (GM + 1) + j, b = a + GM + 1; id.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(id);
    this.u = { ...u, uP: { value: this.P }, uA: { value: this.A }, uB: { value: this.B }, uN: { value: this.N }, tFoam: { value: null }, tRel: { value: null } };
    this.mesh = new THREE.Mesh(g, raw({ uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: `in vec3 position; uniform vec4 uP[${GN}],uA[${GN}],uB[${GN}],uN[${GN}]; uniform mat4 viewMatrix,projectionMatrix; out vec4 v; out vec3 vP; out float vI,vH;
        void main(){ int i=int(position.x); float j=position.y; vec4 p=uP[i],a=uA[i],b=uB[i]; float t=p.w,k=.9+1.1*j,e=(1.-exp(-k*t))/k; vec3 P=p.xyz+(a.xyz+b.xyz*j)*e; P.y-=4.7*t*t*(1.-.12*j); 
          P+=vec3(sin(b.w*7.+j*9.),cos(b.w*5.3+j*7.),sin(b.w*6.1+j*5.))*.10*t*(j+.2); { vec3 q=P-p.xyz,n=uN[i].xyz; float h=dot(q,n); vec2 g=(q-n*h).yz; vH=h-dot(g,g)/8.; } /* hauteur au-dessus de la face, creuse */ v=vec4(b.w,j,t,length(b.xyz)*e*j); vI=a.w; vP=P; gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); if(t>1.5) gl_Position=vec4(2.,2.,2.,1.); }`,
      fragmentShader: `uniform vec3 uSun,uSunCol,uAmbUp,uAmbFwd,uAmbBack,uCam; uniform sampler2D tFoam,tRel; in vec4 v; in vec3 vP; in float vI,vH; out vec4 o;
        void main(){ float j=v.y,t=v.z; if(vI<.01) discard; vec2 k=vec2(v.x,v.w*.55+t*.15);
          // stries dans le sens du jet, larges à la base, de plus en plus fines vers le bord
          float s1=texture(tFoam,vec2(k.x/1.9,k.y/9.)).a,s2=texture(tFoam,vec2(k.x/.62,k.y/4.5)+.3).a,s3=texture(tFoam,vec2(k.x/.20,k.y/2.2)+.6).a,b1=texture(tFoam,vec2(k.x/.9,k.y/1.3)+.2).b,b2=texture(tFoam,vec2(k.x/.30,k.y/.42)+.7).b;
          float f=clamp((s1*.30+s2*.34+s3*.36-.30)*2.2,0.,1.)*.62+(b1*.5+b2*.5)*.38, g=texture(tRel,vec2(k.x/1.0,k.y/1.5)).b, g2=texture(tRel,vec2(k.x/.42,k.y/.55)+.4).b;
          float age=t/1.0,th=-.02+.50*age+.44*j+.36*(1.-min(vI,1.)); float a=smoothstep(th,th+.40,f)*.88; float gt=smoothstep(.30,.80,max(g*.9,g2)*(1.10-age*.5)); a=max(a,gt*smoothstep(1.35,.6,th)*smoothstep(.10,.5,j+age)*.75); a*=smoothstep(1.,.65,age)*smoothstep(1.,.75,j)*mix(1.,smoothstep(.55,.12,t),smoothstep(.35,.0,j))*min(1.,vI*1.5); a*=smoothstep(.5,1.6,length(vP-uCam)); a*=mix(1.,smoothstep(-.02,.50,vH+(f-.45)*.5),smoothstep(.06,.26,t)); /* l'eau qui retombe se défait avant de toucher : pas d'arête */ if(a<.01) discard;
          vec3 V=normalize(vP-uCam); float m=max(dot(V,uSun),0.); vec3 sc=mix(uSunCol,vec3(dot(uSunCol,vec3(.35,.45,.2))),.4); vec3 c=sc*(.06+.34*pow(m,4.)+.16*f)+(mix(uAmbBack,uAmbUp,.6)*.74+uAmbFwd*.20)*(.46+.75*f); c*=min(1.,1.05/dot(uSunCol*.20+uAmbUp*.75,vec3(.333))); o=vec4(c*a,a)*.94; }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 17;
  }
  // un nouvel instant de la nappe : point de contact, vitesse de la base, vitesse supplémentaire du bord
  push(X, y, z, a, b, k, arc, n) { for (let i = GN - 1; i > 0; i--) { this.N[i].copy(this.N[i - 1]); this.X[i] = this.X[i - 1]; this.P[i].copy(this.P[i - 1]); this.A[i].copy(this.A[i - 1]); this.B[i].copy(this.B[i - 1]); } this.X[0] = X; this.P[0].set(0, y, z, 0); this.A[0].set(a.x, a.y, a.z, k); this.B[0].set(b.x, b.y, b.z, arc); this.N[0].set(n.x, n.y, n.z, 0); }
  update(dt, X0, on, em) {
    for (let i = 0; i < GN; i++) this.P[i].w += dt; this.acc += dt;
    if (on) { const live = this.acc < 1 / 70 && this.on; if (!live) { this.push(em.X, em.y, em.z, em.a, em.b, this.on ? em.k : 0, this.arc += em.d, em.n); this.acc = 0; } else { this.X[0] = em.X; this.P[0].set(0, em.y, em.z, 0); this.A[0].set(em.a.x, em.a.y, em.a.z, em.k); this.B[0].set(em.b.x, em.b.y, em.b.z, this.arc += em.d); } } else if (this.on) this.A[0].w = 0;
    this.on = on; for (let i = 0; i < GN; i++) this.P[i].x = this.X[i] - X0;
    this.mesh.visible = this.P.some((p, i) => p.w < 1.3 && this.A[i].w > .01);
  }
  clear() { for (const a of this.A) a.w = 0; this.on = false; }
}
export class Spray {
  constructor(R) {
    this.tex = target(1024, 1024, { type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    new Pass(HASH_GLSL + `float grains(vec2 p,int n,float keep){ vec2 q=p*float(n); ivec2 i=ivec2(floor(q)); vec2 f=fract(q); float r=0.; for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ ivec2 c=ivec2(x,y); vec2 h=h2(i+c,n),k=h2(i+c+57,n); if(k.x>keep) continue; float d=length(vec2(c)+h-f); r=max(r,smoothstep(.10+.34*k.y,.0,d)); } return r; }
      void main(){ vec2 c=floor(vUv*2.),f=fract(vUv*2.)*2.-1.; float id=c.x+c.y*2.; vec2 p=vUv+id*.137; vec2 w=vec2(fbm(p,8,6),fbm(p+.5,8,6))-.5,w2=vec2(fbm(p+.21,28,4),fbm(p+.77,28,4))-.5;
        float r=length(f+w*1.15); float n=fbm(vUv+w*.10+w2*.02+id*.31,9,7),n2=fbm(vUv+w*.05+id*.7,46,4); float ridge=1.-abs(2.*fbm(vUv+w*.12+id*.51,14,5)-1.); float edge=smoothstep(1.,.62,length(f));
        float d=smoothstep(1.02,.0,r)*edge; float a=d*(.10+1.75*(n-.30))*(.55+.75*ridge)*(.62+.76*n2); 
        float g=grains(vUv+w2*.01,64,.42)*.8+grains(vUv+w2*.01,120,.5)*.7+grains(vUv,220,.5)*.5; float fr=smoothstep(1.,.15,r)*edge; a=a*(.62+.55*min(g,1.))+min(g,1.)*fr*.16;
        o=vec4(clamp(a*1.45,0.,1.),clamp(g,0.,1.),n,1.); }`).render(R, this.tex);
    const u = { ...G, tT: { value: this.tex.texture }, tDepth: { value: null }, uRes: { value: new THREE.Vector2() }, uNF: { value: new THREE.Vector2(.15, 20000) }, uGlow: { value: new THREE.Vector3() }, uDark: { value: 0 }, uS: { value: new THREE.Vector3() } }; this.u = u;
    const L = `uniform vec3 uSun,uSunCol,uAmbUp,uAmbFwd,uAmbBack,uCam;`;
    this.mist = new Pool(3200, raw({ uniforms: u, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `in vec3 position; in vec4 aA,aB; in vec3 aC; uniform mat4 viewMatrix,projectionMatrix; out vec2 v,vA; out vec4 b; out vec3 vP; out float vZ;
        void main(){ b=aB; v=position.xy; float r=aB.y+aB.x*(fract(aB.w)-.5)*1.6; vec2 p=mat2(cos(r),sin(r),-sin(r),cos(r))*position.xy; vec4 c=viewMatrix*vec4(aA.xyz,1.); vec3 ve=mat3(viewMatrix)*aC; float sp=length(ve.xy); vec2 d=ve.xy/max(sp,.01); float st=clamp(sp*.035,0.,.7)*(1.-aB.x*.6); p+=d*dot(p,d)*st; c.xy+=p*aA.w; vZ=-c.z; vP=aA.xyz; float id=floor(fract(aB.w*7.3)*4.); vA=(vec2(mod(id,2.),floor(id*.5))+position.xy*.5+.5)*.5; gl_Position=projectionMatrix*c; if(-c.z<.35) gl_Position=vec4(2.,2.,2.,1.); }`,
      fragmentShader: L + `in vec2 v,vA; in vec4 b; in vec3 vP; in float vZ; out vec4 o; uniform sampler2D tT,tDepth; uniform vec2 uRes,uNF; uniform vec3 uS; uniform float uDark; uniform vec3 uGlow;
        void main(){ vec4 t=texture(tT,vA); float e=b.x; float er=.12+e*.62; float a=smoothstep(er,er+.62,t.r)*(1.-e*e)*smoothstep(0.,.10,e)*b.z; if(a<.004) discard; 
          float d=texture(tDepth,gl_FragCoord.xy/uRes).r*2.-1.; float z=2.*uNF.x*uNF.y/(uNF.y+uNF.x-d*(uNF.y-uNF.x)); a*=clamp((z-vZ)*1.3,0.,1.)*smoothstep(.35,2.2,vZ); if(a<.003) discard;
          vec3 V=normalize(vP-uCam); float m=dot(V,uSun); vec3 sc=mix(uSunCol,vec3(dot(uSunCol,vec3(.35,.45,.2))),.55); float ph=.13+.18*pow(max(m,0.),2.)+.42*pow(max(m,0.),8.); a*=.82; { vec3 e=uS+vec3(0.,.8,0.)-uCam,r=vP-uCam; float h=clamp(dot(r,e)/dot(e,e),0.,1.); a*=mix(1.,smoothstep(.15,1.5,length(r-e*h)),.8*step(h,.97)); } vec3 c=sc*(ph+.05*v.y)*(1.-uDark*.8)*(.75+.5*t.b)+mix(uAmbBack,uAmbUp,.5+.3*v.y)*.62+uAmbFwd*.22; o=vec4(c*a,a); }` }));
    this.drop = new Pool(12000, raw({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: `in vec3 position; in vec4 aA,aB; in vec3 aC; uniform mat4 viewMatrix,projectionMatrix; out vec2 v; out vec4 b; out vec3 vP; void main(){ b=aB; v=position.xy; vec4 c=viewMatrix*vec4(aA.xyz,1.); vec3 ve=mat3(viewMatrix)*aC; float sp=length(ve.xy); vec2 d=sp>.1?ve.xy/sp:vec2(0.,1.); float zc=-c.z,w=clamp(aA.w,zc*.00055,zc*.0014); vec2 p=vec2(d.y,-d.x)*position.x*w+d*position.y*(w+min(sp*.0026,zc*.0036)); b.z*=min(1.,aA.w/w)*smoothstep(.6,2.2,zc); c.xy+=p; vP=aA.xyz; gl_Position=projectionMatrix*c; if(-c.z<.3) gl_Position=vec4(2.,2.,2.,1.); }`,
      fragmentShader: L + `in vec2 v; in vec4 b; in vec3 vP; out vec4 o; void main(){ float r=dot(v,v); float a=(1.-smoothstep(.2,1.,r))*(1.-b.x*b.x)*b.z; if(a<.01) discard; vec3 V=normalize(vP-uCam); float m=max(dot(V,uSun),0.); vec3 sc=mix(uSunCol,vec3(dot(uSunCol,vec3(.35,.45,.2))),.45); vec3 c=sc*(.16+.42*pow(m,6.)+.20*smoothstep(.35,.0,length(v-vec2(-.2,.2))))+uAmbUp*.85; o=vec4(c*a,a); }` }));
    this.gerbe = new Gerbe(u); this.scene = new THREE.Scene(); this.scene.add(this.mist.mesh); this.acc = {}; this.k = 1;
  }
  rate(key, r, dt) { const a = (this.acc[key] || 0) + r * dt * this.k, n = Math.floor(a); this.acc[key] = a - n; return Math.min(n, 220); }
  update(dt, w, pl, surf) {
    const M = this.mist, D = this.drop, X0 = pl.X;
    // gerbe des carres : la nappe porte la forme, les gouttes fines et un peu de brume l'accompagnent
    const ride = pl.mode === 'ride' || pl.mode === 'depart'; let em = null;
    if (ride) {
      const f = pl.f, V = pl.V, om = pl.om || 0, tr = Math.abs(om) / 2.8 * V / 10 + Math.abs(pl.slide) * 1.1, dir = Math.sign(om || 1), sg = pl.sens, rt = _r.set(0, 0, sg).applyQuaternion(surf.quat), tail = _t.set(-.62 * sg, .0, .17 * dir * sg).applyQuaternion(surf.quat).add(surf.pos), fw = _f.set(sg, 0, 0).applyQuaternion(surf.quat);
      this.e = (this.e || 0) + (clamp(tr - .20, 0, 1.7) - (this.e || 0)) * (1 - Math.exp(-dt * 14)); const e = this.e, vx = pl.vel.x, vy = pl.vel.y, vz = pl.vel.z, out = V * (.16 + .34 * e), up = V * (.08 + .27 * e);
      _A.set(vx * .52 - rt.x * dir * .8 + f.n.x * .5, vy * .52 - rt.y * dir * .8 + f.n.y * .5, vz * .52 - rt.z * dir * .8 + f.n.z * .5); _B.set(-rt.x * dir * out + f.n.x * up - fw.x * 1.2, -rt.y * dir * out + f.n.y * up - fw.y * 1.2, -rt.z * dir * out + f.n.z * up - fw.z * 1.2);
      em = { X: X0 + tail.x, y: tail.y - f.n.y * .03, z: tail.z - f.n.z * .03, a: _A, b: _B, k: clamp(e * 1.25, 0, 1.2), d: V * dt * .75, n: f.n };
      for (let i = this.rate('rail', 5200 * e * Math.min(e, 1.1) + 260 * e, dt); i > 0; i--) { const s = Math.pow(Math.random(), .7), j = s * rnd(.75, 1.22), l = Math.random() * .5; const wx = _A.x + _B.x * j, wy = _A.y + _B.y * j, wz = _A.z + _B.z * j, n = .35 + 1.1 * s, a = rnd(0, .035);
        const px = tail.x + fw.x * l + wx * a, py = tail.y + fw.y * l + wy * a, pz = tail.z + fw.z * l + wz * a;
        if (i % 30) D.add(X0 + px, py, pz, wx + rnd(-1, 1) * n, wy + rnd(-.7, 1.1) * n, wz + rnd(-1, 1) * n, rnd(.35, .95), .0022 + .011 * Math.pow(Math.random(), 5), { g: 9.4, drag: .7 }); else M.add(X0 + px, py, pz, wx * .9 + rnd(-.5, .5), wy * .9 + rnd(-.3, .6), wz * .9 + rnd(-.5, .5), rnd(.35, .8), rnd(.08, .2), { grow: rnd(.7, 1.5), g: 7, drag: 1.1, op: rnd(.10, .26) * Math.min(1, .3 + e) }); }
      // filet d'eau soulevé par le nez et le sillage, dès que la planche file
      const vv = clamp((V - 6) / 7, 0, 1); for (let i = this.rate('sil', 170 * vv, dt); i > 0; i--) { const c = Math.random() < .5 ? -1 : 1, l = rnd(-.55, .35); D.add(X0 + surf.pos.x + fw.x * l + rt.x * c * .22, surf.pos.y + fw.y * l + rt.y * c * .22, surf.pos.z + fw.z * l + rt.z * c * .22, vx * .55 + rt.x * c * rnd(.6, 2.4) + f.n.x * rnd(.3, 1.3), vy * .55 + rt.y * c * rnd(.6, 2.4) + f.n.y * rnd(.3, 1.3), vz * .55 + rt.z * c * rnd(.6, 2.4) + f.n.z * rnd(.3, 1.3), rnd(.18, .42), rnd(.0022, .007), { g: 9 }); }
    } else this.e = 0;
    this.gerbe.update(dt, X0, ride, em);
    const wind = 2.4; M.update(dt, X0, wind); D.update(dt, X0, wind * .4);
  }
  burst(X, y, z, n, o = {}) { const s = o.s ?? 1; for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, r = Math.random(); const vx = Math.cos(a) * r * 4 * s + (o.vx || 0), vz = Math.sin(a) * r * 4 * s + (o.vz || 0), vy = rnd(1, 5.5) * s * (1.15 - r * .6) + (o.vy || 0); if (i % 4) this.drop.add(X + vx * .05, y, z + vz * .05, vx * 1.3, vy * 1.25, vz * 1.3, rnd(.5, 1.1), .005 + .02 * Math.pow(Math.random(), 2.2), { g: 9.8, drag: .4 }); else this.mist.add(X + vx * .06, y + .1, z + vz * .06, vx, vy * .85, vz, rnd(.6, 1.3), rnd(.2, .5) * s, { grow: rnd(1, 2.2) * s, g: 6, drag: 1.4, op: rnd(.18, .5) }); } }
  spit(X, y, z) { for (let i = 0; i < 90; i++) { const s = Math.random(); this.mist.add(X - rnd(0, 4), y + rnd(-.6, .7), z + rnd(-.8, .8), rnd(12, 24) * (1 - s * .4), rnd(-.4, 1.6), rnd(-1.6, .6), rnd(.6, 1.4), rnd(.25, .7), { grow: 2.2, g: .8, drag: 1.5, op: rnd(.25, .6) }); } }
}
const _A = new THREE.Vector3(), _B = new THREE.Vector3(), _p = [0, 0, 0], _t = new THREE.Vector3(), _f = new THREE.Vector3(), _r = new THREE.Vector3();
