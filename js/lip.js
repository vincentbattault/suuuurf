// Tout ce qui s'arrache de la vague : rideau de gouttes au bord de la lèvre, panache soufflé par le vent,
// explosion à l'impact, brume du rouleau. Aucune simulation côté processeur : chaque particule rejoue
// en boucle une trajectoire balistique calculée dans le vertex shader depuis sa naissance sur la vague.
import { THREE, G, raw } from './core.js';
import { WAVE_GLSL } from './wave.js';

const COMMON = WAVE_GLSL + `
in vec3 position; in vec2 aK; uniform mat4 viewMatrix,projectionMatrix; uniform float uVb; uniform vec3 uCam;
uvec4 pcg4(uvec4 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.w; v.y+=v.z*v.x; v.z+=v.x*v.y; v.w+=v.y*v.z; v^=v>>16u; v.x+=v.y*v.w; v.y+=v.z*v.x; v.z+=v.x*v.y; v.w+=v.y*v.z; return v; }
vec3 gP,gV; float gA,gT,gO,gS; vec4 r0,r1;
// rafales : les embruns partent par paquets
float gust(float xa,float t){ return smoothstep(.30,.78,rnd1(xa/2.6+t*.35,369)*.55+rnd1(xa/.85-t*.5,1129)*.45); }
void trajet(float kind,bool brume){
  float L=kind<.5?mix(.55,1.15,aK.y):kind<1.5?mix(.7,1.7,aK.y):kind<2.5?mix(.75,1.5,aK.y):mix(.8,1.6,aK.y);
  float ph=uTime/L+aK.y*37.7+float(gl_InstanceID%97)*.173; float cyc=floor(ph); gT=ph-cyc; gA=gT*L;
  r0=vec4(pcg4(uvec4(uint(gl_InstanceID),uint(cyc),uint(kind)+7u,3u)))/4294967295.; r1=vec4(pcg4(uvec4(uint(gl_InstanceID)+91u,uint(cyc),uint(kind)+7u,11u)))/4294967295.;
  float H=uWave.y,q0,u0=U_TIP,k=1.,g=9.8; vec3 v; vec3 wind=vec3(0.,.0,6.5); gO=1.; gS=1.; float c=sqrt(9.81*H); float xr=uWave.x-uVb*gA;
  if(kind<.5){ q0=mix(.35,-1.72,pow(r0.x,.85)); float x=xr+q0*H,hol=waveHol(x),tau=max(0.,-q0)*mix(.95,.82,hol); u0=U_TIP+(r0.w-.5)*.02; float on=smoothstep(.35,-.05,q0);
    v=vec3((r1.x-.5)*1.2,(mix(.16,.26,hol)-tau)*c+(r1.y-.35)*2.4,-mix(.46,.84,hol)*c*mix(.72,1.18,r1.z)); k=.35; wind.z=1.5; gO=on*mix(.5,1.,gust(x+uWater.x,uTime)); gS=mix(.6,1.7,r1.w*r1.w); if(brume){ k=.9; g=7.; wind.z=5.; v.y+=.9*r1.y; } }
  else if(kind<1.5){ q0=mix(-1.35,2.9,pow(r0.x,1.15)); float x=xr+q0*H; float s=smoothstep(2.9,.2,q0)*smoothstep(-1.5,-.5,q0); float gu=gust(x+uWater.x,uTime-gA); u0=q0<-.1?mix(U_TIP,U_CREST,r0.y*r0.y*.8):U_TIP+(r0.y-.5)*.016;
    v=vec3((r1.x-.5)*1.4,(1.1+3.6*r1.y)*mix(.35,1.,s)*mix(.45,1.15,gu),-1.6*r1.z*s); k=brume?1.9:1.1; g=brume?1.3:5.5; wind.z=brume?7.5:6.; gO=s*gu; gS=mix(.5,1.3,gu); }
  else if(kind<2.5){ float d=pow(r0.x,1.7); float x0=xr-1.5*H,hol=waveHol(x0); q0=mix(mix(-1.18,-1.55,hol),-4.3,d); float x=xr+q0*H; float f=mix(1.,.42,d)*mix(.75,1.,hol); float gu=.45+.75*gust(x+uWater.x,uTime*.5-gA);
    u0=U_TIP+.01*r0.y; float a=r1.x*6.283; v=vec3(cos(a)*1.5,mix(1.6,brume?6.6:9.4,r1.y*r1.y)*f*gu,-mix(-.8,4.2,r1.z)*f+sin(a)*.8); k=brume?1.25:.45; g=brume?6.2:9.8; wind.z=brume?2.6:1.; gO=mix(1.,.55,d); gS=mix(.7,1.5,r1.w)*mix(1.15,.8,d); }
  else { q0=mix(-3.,-11.,r0.x); u0=mix(U_TIP,U_CREST,r0.y); v=vec3((r1.x-.5)*1.5,mix(.6,3.6,r1.y),mix(-2.4,.8,r1.z)); k=1.3; g=3.6; wind.z=2.5; gO=.65; }
  float x=xr+q0*H; vec4 p=waveSec(x,q0*H,u0); float e=(1.-exp(-k*gA))/k; gP=p.xyz+v*e+wind*(gA-e); gP.y-=.5*g*gA*gA*mix(1.,.8,step(1.,k)); if(kind>1.5&&kind<2.5){ gP.z-=.25*H*.12; gP.y+=.05*H; }
  gV=v*exp(-k*gA)+wind*(1.-exp(-k*gA)); gV.y-=g*gA; 
}`;

export class Lip {
  constructor(R, shared, spray, k = 1) {
    this.u = { ...spray, uWave: shared.uWave, uPh: shared.uPh, tProf: shared.tProf, tAux: shared.tAux, uVb: { value: 9 } }; this.k = k;
    // [part du total] : rideau, panache, impact, rouleau
    this.gouttes = this.pool(Math.round(30000 * k), [.44, .30, .22, .04], this.dropMat()); this.brume = this.pool(Math.round(6400 * k), [.26, .34, .28, .12], this.mistMat());
  }
  pool(n, part, mat) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const a = new Float32Array(n * 2); let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < n; i++) { let v = r(), j = 0; while (j < 3 && v > part[j]) v -= part[j++]; a[i * 2] = j; a[i * 2 + 1] = r(); }
    g.setAttribute('aK', new THREE.InstancedBufferAttribute(a, 2)); g.instanceCount = n; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 19; return m;
  }
  dropMat() {
    return raw({ uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: COMMON + `out vec2 v; out vec3 vP; out float vO; void main(){ trajet(aK.x,false); v=position.xy; vP=gP; vec4 c=viewMatrix*vec4(gP,1.); if(gO<.02||-c.z<.35){ gl_Position=vec4(2.,2.,2.,1.); return; }
        vec3 ve=mat3(viewMatrix)*gV; float sp=length(ve.xy); vec2 d=sp>.1?ve.xy/sp:vec2(0.,1.); float r=(.006+.026*pow(r0.z,5.))*gS*(1.-.35*gT), zc=-c.z,w=clamp(r,zc*.00085,zc*.0024); vO=gO*min(1.,r/w*1.15)*smoothstep(.8,3.,zc)*smoothstep(0.,.05,gT)*(1.-gT*gT);
        c.xy+=vec2(d.y,-d.x)*position.x*w+d*position.y*(w+min(sp*.0085,zc*.012)); gl_Position=projectionMatrix*c; }`,
      fragmentShader: `uniform vec3 uSun,uSunCol,uAmbUp,uAmbFwd,uCam; in vec2 v; in vec3 vP; in float vO; out vec4 o; void main(){ float r=dot(v,v),a=(1.-smoothstep(.15,1.,r))*vO; if(a<.012) discard; vec3 V=normalize(vP-uCam); float m=max(dot(V,uSun),0.); vec3 c=uSunCol*(.16+.75*pow(m,5.)+.30*smoothstep(.4,.0,length(v-vec2(-.2,.2))))+uAmbUp*.80+uAmbFwd*.12; o=vec4(c*a,a); }` });
  }
  mistMat() {
    return raw({ uniforms: this.u, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: COMMON + `out vec2 v,vA; out vec4 b; out vec3 vP; out float vZ; void main(){ float kd=aK.x; trajet(kd,true); v=position.xy; vP=gP; vec4 c=viewMatrix*vec4(gP,1.); vZ=-c.z; if(gO<.02||vZ<.4){ gl_Position=vec4(2.,2.,2.,1.); return; }
        float s0=kd<.5?mix(.12,.34,r0.z):kd<1.5?mix(.14,.46,r0.z):kd<2.5?mix(.25,.85,r0.z):mix(.5,1.3,r0.z), gr=kd<.5?.7:kd<1.5?1.05:kd<2.5?1.25:1.1; float s=(s0+gr*gA*mix(.6,1.3,r1.w))*gS; float op=kd<.5?.58:kd<1.5?.40:kd<2.5?.66:.30;
        float a=r0.w*6.283+gT*(r1.w-.5)*1.4; vec2 p=mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy; vec3 ve=mat3(viewMatrix)*gV; float sp=length(ve.xy); vec2 d=ve.xy/max(sp,.01); p+=d*dot(p,d)*clamp(sp*.09,0.,.9)*(1.-gT*.5); c.xy+=p*s;
        b=vec4(gT,kd,op*gO,r0.z); float id=floor(r1.y*4.); vA=(vec2(mod(id,2.),floor(id*.5))+position.xy*.5+.5)*.5; gl_Position=projectionMatrix*c; }`,
      fragmentShader: `uniform vec3 uSun,uSunCol,uAmbUp,uAmbFwd,uAmbBack,uCam,uS; uniform float uDark; in vec2 v,vA; in vec4 b; in vec3 vP; in float vZ; out vec4 o; uniform sampler2D tT,tDepth; uniform vec2 uRes,uNF;
        void main(){ vec4 t=texture(tT,vA); float e=b.x; float er=.08+e*.55; float a=smoothstep(er,er+.55,t.r)*(1.-e)*smoothstep(0.,.08,e)*b.z; a*=mix(1.,.45+1.1*t.g,.55+.35*e); if(a<.004) discard;
          float d=texture(tDepth,gl_FragCoord.xy/uRes).r*2.-1.; float z=2.*uNF.x*uNF.y/(uNF.y+uNF.x-d*(uNF.y-uNF.x)); a*=clamp((z-vZ)*1.6+.15,0.,1.)*smoothstep(.5,2.6,vZ); if(a<.003) discard;
          vec3 V=normalize(vP-uCam); float m=dot(V,uSun); vec3 sc=mix(uSunCol,vec3(dot(uSunCol,vec3(.35,.45,.2))),.45); float ph=.15+.20*pow(max(m,0.),2.)+.55*pow(max(m,0.),8.); { vec3 E=uS+vec3(0.,.8,0.)-uCam,r=vP-uCam; float h=clamp(dot(r,E)/dot(E,E),0.,1.); a*=mix(1.,smoothstep(.15,1.5,length(r-E*h)),.8*step(h,.97)); }
          vec3 c=sc*(ph+.06*v.y)*(1.-uDark*.7)*(.35+1.15*t.b+.25*t.g)+(mix(uAmbBack,uAmbUp,.55+.3*v.y)*.68+uAmbFwd*.22)*(.72+.55*t.b); o=vec4(c*a,a); }` });
  }
  update(vb, dt) { this.u.uVb.value += (vb - this.u.uVb.value) * (1 - Math.exp(-dt * 1.2)); }
}
