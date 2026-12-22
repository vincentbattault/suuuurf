// Outils partagés : passes plein écran, uniformes globaux, morceaux de GLSL communs.
import * as THREE from 'three';
export { THREE };
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);
export const wrapPi = a => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
export const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export const PERIOD = 960;                      // période commune de toutes les textures d'eau (m)

const v3 = (x = 0, y = 0, z = 0) => ({ value: new THREE.Vector3(x, y, z) });
// uniformes communs à tous les matériaux
export const G = {
  uTime: { value: 0 }, uSun: v3(0, 1, 0), uSunCol: v3(), uAmbUp: v3(), uAmbFwd: v3(), uAmbBack: v3(), uAmbSea: v3(), uAmbShore: v3(),
  tSky: { value: null }, uCam: v3(), uWater: { value: new THREE.Vector4() },   // xy : décalage de l'eau
  tShadow: { value: null }, uShadowM: { value: new THREE.Matrix4() }, uHaze: { value: 1 }, uTint: v3(1, 1, 1),
};

const tri = new THREE.BufferGeometry();
tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
export const PASS_VS = 'in vec3 position; out vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,1.,1.); }';
export const HEAD = 'precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;\n';
export const raw = (o) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, ...o, vertexShader: HEAD + o.vertexShader, fragmentShader: HEAD + o.fragmentShader });
const passCam = new THREE.Camera();
export class Pass {
  constructor(fs, uniforms = {}, o = {}) {
    this.m = raw({ vertexShader: PASS_VS, fragmentShader: 'in vec2 vUv; out vec4 o;\n' + fs, uniforms, depthTest: false, depthWrite: false, ...o });
    this.u = this.m.uniforms; this.s = new THREE.Scene(); const q = new THREE.Mesh(tri, this.m); q.frustumCulled = false; this.s.add(q);
  }
  render(R, rt) { R.setRenderTarget(rt); R.render(this.s, passCam); }
}
export const fsMesh = (m) => { const q = new THREE.Mesh(tri, m); q.frustumCulled = false; return q; };
export const target = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...o });

export const HASH_GLSL = `
uvec2 pcg2(uvec2 v){ v=v*1664525u+1013904223u; v.x+=v.y*1664525u; v.y+=v.x*1664525u; v^=v>>16u; v.x+=v.y*1664525u; v.y+=v.x*1664525u; v^=v>>16u; return v; }
vec2 h2(ivec2 p,int per){ p=((p%per)+per)%per; return vec2(pcg2(uvec2(p)+uvec2(per*7,per*13)))/4294967295.; }
float vnoise(vec2 p,int per){ ivec2 i=ivec2(floor(p)); vec2 f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(h2(i,per).x,h2(i+ivec2(1,0),per).x,u.x),mix(h2(i+ivec2(0,1),per).x,h2(i+ivec2(1,1),per).x,u.x),u.y); }
float fbm(vec2 p,int per,int o){ float r=0.,a=.5,s=0.; for(int i=0;i<o;i++){ r+=a*vnoise(p*float(per),per); s+=a; a*=.5; per*=2; } return r/s; }
vec2 voro(vec2 p,int per){ ivec2 i=ivec2(floor(p)); vec2 f=fract(p); vec2 d=vec2(9.); for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ ivec2 c=ivec2(x,y); vec2 g=h2(i+c,per)*.92+.04+vec2(c)-f; float l=dot(g,g); if(l<d.x){ d.y=d.x; d.x=l; } else if(l<d.y) d.y=l; } return sqrt(d); }
`;
// ciel : panorama plus dense vers l'avant (+x) et l'horizon ; valeurs codées e²/(1-e²)
export const SKY_GLSL = `
uniform sampler2D tSky; uniform vec3 uSun,uSunCol,uAmbUp,uAmbFwd,uAmbBack,uAmbSea,uAmbShore;
vec2 skyUV(vec3 d){ float a=atan(d.z,d.x); return vec2(.5+(a+.7*sin(a))/6.28318531, sqrt(asin(clamp(d.y,.0,1.))/1.57079633)); }
vec3 skyDec(vec3 e){ e*=e; return e/(1.0005-min(e,vec3(.985))); }
vec3 skyLod(vec3 d,float l){ return skyDec(textureLod(tSky,skyUV(d),l).rgb); }
vec3 ambient(vec3 n){ vec3 s=n*n; return s.y*(n.y>0.?uAmbUp:mix(uAmbFwd,uAmbBack,.5)*.35)+s.x*(n.x>0.?uAmbFwd:uAmbBack)+s.z*(n.z>0.?uAmbSea:uAmbShore); }
`;
export const SHADOW_GLSL = `
uniform sampler2DShadow tShadow; uniform mat4 uShadowM;
float shadow(vec3 p,float bias){ vec4 s=uShadowM*vec4(p,1.); vec3 c=s.xyz*.5+.5; if(any(lessThan(c.xy,vec2(.01)))||any(greaterThan(c.xy,vec2(.99)))||c.z>1.) return 1.;
 float r=0.; vec2 t=vec2(1.3/2048.); for(int y=-1;y<2;y++)for(int x=-1;x<2;x++) r+=texture(tShadow,vec3(c.xy+vec2(x,y)*t,c.z-bias)); vec2 e=smoothstep(vec2(.5),vec2(.42),abs(c.xy-.5)); return mix(1.,r/9.,e.x*e.y); }
`;
