// Image finale : HDR anticrénelé, brume en demi-résolution, halo, rayons, flou de vitesse, gouttes sur l'objectif, étalonnage.
import { THREE, G, Pass, target, clamp } from './core.js';

export class Post {
  constructor(R) {
    this.R = R; const u = n => ({ value: n });
    this.down = new Pass(`uniform sampler2D t; uniform vec2 p; uniform float uK; vec3 f(vec2 d){ vec3 c=texture(t,vUv+d*p).rgb; return uK>0.?c/(1.+max(c.r,max(c.g,c.b))*.12):c; }
      void main(){ vec3 c=f(vec2(0.))*.125+(f(vec2(-1.,-1.))+f(vec2(1.,-1.))+f(vec2(-1.,1.))+f(vec2(1.,1.)))*.125+(f(vec2(-2.,0.))+f(vec2(2.,0.))+f(vec2(0.,-2.))+f(vec2(0.,2.)))*.0625+(f(vec2(-2.,-2.))+f(vec2(2.,-2.))+f(vec2(-2.,2.))+f(vec2(2.,2.)))*.03125; o=vec4(c,1.); }`, { t: u(null), p: u(new THREE.Vector2()), uK: u(0) });
    this.up = new Pass(`uniform sampler2D t; uniform vec2 p; uniform float uA; void main(){ vec3 c=texture(t,vUv).rgb*4.; for(int i=0;i<4;i++){ vec2 d=vec2(i<2?-1.:1.,(i&1)==0?-1.:1.); c+=texture(t,vUv+d*p).rgb; c+=texture(t,vUv+(i<2?vec2(d.x*(i==0?1.:-1.),0.):vec2(0.,d.y*(i==2?1.:1.)))*p).rgb*2.; } o=vec4(c/16.*uA,1.); }`, { t: u(null), p: u(new THREE.Vector2()), uA: u(1) }, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    this.rays = new Pass(`uniform sampler2D t; uniform vec2 uS; uniform float uL,uTh; void main(){ vec2 d=(uS-vUv)*uL; vec3 c=vec3(0.); float w=0.; for(int i=0;i<14;i++){ float k=float(i)/14.; float g=1.-k*.7; vec3 s=texture(t,vUv+d*k).rgb; if(uTh>0.) s=max(s-uTh,0.)/(1.+dot(s,vec3(.12))); c+=s*g; w+=g; } o=vec4(c/w,1.); }`, { t: u(null), uS: u(new THREE.Vector2()), uL: u(.3), uTh: u(0) });
    this.final = new Pass(`
      uniform sampler2D tHdr,tMist,tBloom,tRays,tDepth; uniform vec2 uRes,uSunS; uniform mat4 uInvVP,uPrevVP; uniform vec3 uShift; uniform float uTime,uExpo,uBlur,uRay,uTube,uFade,uSpeed,uWarp; uniform vec3 uWarm; uniform vec4 uDrops[18],uSc; uniform int uN;
      vec2 sc(vec2 uv){ return clamp(uv*uSc.xy,vec2(0.),uSc.zw); } // zone réellement dessinée
      float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      vec4 hdr(vec2 uv){ uv=sc(uv); vec4 c=texture(tHdr,uv); vec4 m=texture(tMist,uv); return vec4(c.rgb*(1.-m.a)+m.rgb,c.a); }
      vec3 aces(vec3 v){ v=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*v; vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.4329510)+.238081; v=a/b; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*v,0.,1.); }
      void main(){ vec2 uv=vUv; float asp=uRes.x/uRes.y;
        // gouttes d'eau
        vec2 off=vec2(0.); float shade=0.; for(int i=0;i<uN;i++){ vec4 d=uDrops[i]; vec2 q=(uv-d.xy)*vec2(asp,1.)/d.z; q.y*=q.y>0.?.82:1.12; q.x+=.16*sin(q.y*3.+float(i)*2.1); float r=dot(q,q)*(1.+.22*sin(atan(q.y,q.x)*3.+float(i))); if(r<1.){ float z=sqrt(1.-r); vec2 k=q*(.35+.9*(1.-z)); float e=smoothstep(1.,.35,r)*d.w; off-=k*d.z*vec2(1./asp,1.)*2.1*e; shade+=(q.y*.35+pow(max(0.,dot(normalize(vec3(q,z)),normalize(vec3(-.4,.65,.6)))),24.)*.6)*e*.35; } }
        uv+=off; vec2 cc=uv-.5; 
        float dz=texture(tDepth,sc(uv)).r; vec4 wp=uInvVP*vec4(uv*2.-1.,dz*2.-1.,1.); wp/=wp.w; vec4 pp=uPrevVP*vec4(wp.xyz+uShift*(dz<.99999?1.:0.),1.); vec2 vel=(uv-(pp.xy/pp.w*.5+.5))*uBlur; float ml=length(vel*vec2(asp,1.)); vel*=min(1.,.045/max(ml,1e-5)); vec4 c0=hdr(uv); float still=1.-c0.a; vel*=1.-still;
        float j=h(gl_FragCoord.xy+fract(uTime)*61.)-.5; vec3 c=c0.rgb;
        if(ml>.0009&&still<.5){ float w=1.; for(int i=0;i<8;i++){ vec2 u2=uv+vel*((float(i)+.5+j)/8.-.5); vec4 s=hdr(u2); c+=s.rgb*s.a; w+=s.a; } c/=w; }
        c+=shade*(.25+c)*.55;
        vec3 bl=texture(tBloom,uv).rgb; c=mix(c,bl,.055+.03*uTube); c+=texture(tRays,uv).rgb*uRay;
        c*=uExpo*uWarm; float v=dot(cc*vec2(asp*.62,1.),cc*vec2(asp*.62,1.)); c*=1.-v*(.62+.5*uTube+.25*uSpeed);
        c=aces(c*1.45); float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,1.10); c=mix(c,c*c*(3.-2.*c),.16);
        c=pow(max(c,0.),vec3(1./2.2)); c+=(h(gl_FragCoord.xy+fract(uTime*7.13)*311.)-.5)*.022*(1.-l*.6); c*=1.-uFade;
        o=vec4(c,1.); }`, {
      tHdr: u(null), tMist: u(null), tBloom: u(null), tRays: u(null), tDepth: u(null), uRes: u(new THREE.Vector2()), uSunS: u(new THREE.Vector2()), uInvVP: u(new THREE.Matrix4()), uPrevVP: u(new THREE.Matrix4()), uShift: u(new THREE.Vector3()),
      uTime: G.uTime, uExpo: u(1), uBlur: u(.5), uRay: u(0), uTube: u(0), uFade: u(0), uSpeed: u(0), uWarp: u(0), uWarm: u(new THREE.Vector3(1, 1, 1)), uSc: u(new THREE.Vector4(1, 1, 1, 1)), uN: u(0), uDrops: u(Array.from({ length: 18 }, () => new THREE.Vector4())),
    });
    this.merge = new Pass('uniform sampler2D tH,tM; uniform vec4 uSc; void main(){ vec2 p=clamp(vUv*uSc.xy,vec2(0.),uSc.zw); vec4 m=texture(tM,p); o=vec4(min(texture(tH,p).rgb*(1.-m.a)+m.rgb,vec3(40.)),1.); }', { tH: u(null), tM: u(null), uSc: this.final.u.uSc }); this.k = 1;
    this.vp = new THREE.Matrix4(); this.prev = new THREE.Matrix4(); this.first = true; this.drops = [];
  }
  size(w, h, samples) {
    for (const t of this.all || []) t.dispose();
    this.w = w; this.h = h; const d = new THREE.DepthTexture(w, h, THREE.FloatType); d.minFilter = d.magFilter = THREE.NearestFilter;
    this.hdr = target(w, h, { samples, depthBuffer: true, depthTexture: d });
    this.mist = target(w >> 1, h >> 1); this.half = target(w >> 1, h >> 1); this.b = []; let a = w >> 2, c = h >> 2; for (let i = 0; i < 6; i++) { this.b.push(target(Math.max(2, a), Math.max(2, c))); a >>= 1; c >>= 1; }
    this.r1 = target(w >> 2, h >> 2); this.r2 = target(w >> 2, h >> 2);
    this.all = [this.hdr, this.mist, this.half, ...this.b, this.r1, this.r2]; this.first = true; this.kw = 0; this.scale(this.k);
  }
  // finesse de l'image : on dessine dans une partie des textures, rien n'est réalloué
  scale(k) {
    this.k = k; const mw = Math.max(80, Math.round((this.w >> 1) * k)), mh = Math.max(50, Math.round((this.h >> 1) * k)); if (mw === this.kw) return; this.kw = mw;
    this.mist.viewport.set(0, 0, mw, mh); this.hdr.viewport.set(0, 0, mw * 2, mh * 2); const sx = mw * 2 / this.w, sy = mh * 2 / this.h; this.final.u.uSc.value.set(sx, sy, sx - 1.5 / this.w, sy - 1.5 / this.h);
  }
  addDrop(n = 1, big = 1) { for (let i = 0; i < n; i++) { if (this.drops.length >= 18) this.drops.shift(); const r = (.004 + Math.pow(Math.random(), 2.6) * .024) * big; this.drops.push({ x: Math.random(), y: Math.random() * 1.05, r, a: 1, v: 0, t: 0, h: Math.random() * .4, life: .7 + Math.random() * 1.3 }); } }
  step(dt) {
    for (const d of this.drops) { d.t += dt; if (d.t > d.h) d.v += dt * d.r * 1.6 * (1 + Math.sin(d.t * 9 + d.x * 40)); d.v *= Math.exp(-dt * 1.5); d.y -= d.v * dt * 2.5; d.x += d.v * dt * .25 * Math.sin(d.t * 5); d.r *= Math.exp(-dt * .28); d.a = clamp((d.life - d.t) * 1.4, 0, 1) * clamp(d.t * 14, 0, 1); }
    this.drops = this.drops.filter(d => d.t < d.life && d.y > -.1);
    this.final.u.uN.value = Math.min(18, this.drops.length); this.final.u.uDrops.value.forEach((v, i) => { const d = this.drops[i]; d ? v.set(d.x, d.y, d.r, d.a) : v.set(0, 0, 0, 0); });
  }
  // rend hdr+brume puis compose vers l'écran
  compose(cam, shift, mood, st) {
    const R = this.R; this.merge.u.tH.value = this.hdr.texture; this.merge.u.tM.value = this.mist.texture; this.merge.render(R, this.half);
    let src = this.half; this.down.u.uK.value = 1;
    for (const b of this.b) { this.down.u.t.value = src.texture; this.down.u.p.value.set(1 / src.width, 1 / src.height); this.down.render(R, b); src = b; this.down.u.uK.value = 0; }
    const ac = R.autoClear; R.autoClear = false;
    for (let i = this.b.length - 1; i > 0; i--) { this.up.u.t.value = this.b[i].texture; this.up.u.p.value.set(1 / this.b[i].width, 1 / this.b[i].height); this.up.u.uA.value = .85; this.up.render(R, this.b[i - 1]); }
    R.autoClear = ac;
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const s = G.uSun.value.clone().multiplyScalar(1000).add(cam.position), front = G.uSun.value.dot(cam.getWorldDirection(new THREE.Vector3())); s.project(cam); const sx = s.x * .5 + .5, sy = s.y * .5 + .5;
    const f = this.final.u, ray = front > 0 ? clamp(1.5 - Math.max(Math.abs(s.x), Math.abs(s.y)), 0, 1) : 0;
    if (ray > 0) { this.rays.u.t.value = this.b[0].texture; this.rays.u.uS.value.set(sx, sy); this.rays.u.uL.value = .55; this.rays.u.uTh.value = 2.2; this.rays.render(R, this.r1); this.rays.u.t.value = this.r1.texture; this.rays.u.uL.value = .14; this.rays.u.uTh.value = 0; this.rays.render(R, this.r2); }
    if (this.first) { this.prev.copy(this.vp); this.first = false; }
    f.tHdr.value = this.hdr.texture; f.tDepth.value = this.hdr.depthTexture; f.tMist.value = this.mist.texture; f.tBloom.value = this.b[0].texture; f.tRays.value = this.r2.texture; f.uRes.value.set(this.w, this.h);
    f.uInvVP.value.copy(this.vp).invert(); f.uPrevVP.value.copy(this.prev); f.uShift.value.copy(shift); f.uRay.value = ray * .13; f.uExpo.value = mood.expo * st.expo; f.uWarm.value.fromArray(mood.warm); f.uTube.value = st.tube; f.uSpeed.value = st.speed; f.uBlur.value = st.blur; f.uFade.value = st.fade;
    this.final.render(R, null); this.prev.copy(this.vp);
  }
}
