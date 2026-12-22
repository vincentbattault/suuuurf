// Ciel : charge les panoramas précalculés et les affiche (soleil ajouté en direct).
import { THREE, G, raw, fsMesh, SKY_GLSL } from './core.js';

export const MOODS = {
  dore: { nom: 'Fin d’après-midi', deep: [.0040, .036, .058], glow: [.055, .50, .44], expo: .86, sunSize: 1, warm: [1.02, 1, .97] },
  midi: { nom: 'Plein soleil', deep: [.0040, .046, .080], glow: [.050, .54, .53], expo: .86, sunSize: 1, warm: [1, 1, 1] },
  soir: { nom: 'Coucher de soleil', deep: [.013, .070, .150], glow: [.26, .60, .66], expo: 1.04, sunSize: 1.6, warm: [1.03, .99, .98] },
};
const cache = {};
export async function loadSky(renderer, name, onProgress) {
  if (!cache[name]) cache[name] = (async () => {
    const meta = await (await fetch(`assets/ciel-${name}.json`)).json();
    const r = await fetch(`assets/ciel-${name}.webp`), n = +r.headers.get('content-length') || 9e5, rd = r.body.getReader(), parts = []; let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onProgress?.(Math.min(1, got / n)); }
    const max = renderer.capabilities.maxTextureSize, b = new Blob(parts, { type: 'image/webp' });
    let img = await createImageBitmap(b, { imageOrientation: 'flipY', colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    if (img.width > max) img = await createImageBitmap(img, { resizeWidth: max, resizeHeight: Math.round(img.height * max / img.width) });
    const t = new THREE.Texture(img); t.flipY = false; t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true;
    return { t, meta };
  })();
  cache[name].catch(() => { delete cache[name]; }); return cache[name];
}
export function useSky(s, mood) {
  const m = s.meta; G.tSky.value = s.t; G.uSun.value.fromArray(m.sun); G.uSunCol.value.fromArray(m.sunColor);
  [G.uAmbUp, G.uAmbFwd, G.uAmbBack, G.uAmbSea, G.uAmbShore].forEach((u, i) => u.value.fromArray(m.amb[i]));
}
export function skyMesh() {
  const u = { tSky: G.tSky, uSun: G.uSun, uSunCol: G.uSunCol, uAmbUp: G.uAmbUp, uAmbFwd: G.uAmbFwd, uAmbBack: G.uAmbBack, uAmbSea: G.uAmbSea, uAmbShore: G.uAmbShore, uInv: { value: new THREE.Matrix4() }, uSize: { value: 1 } };
  const m = raw({
    uniforms: u, depthWrite: false, depthTest: true, depthFunc: THREE.LessEqualDepth,
    vertexShader: 'in vec3 position; uniform mat4 uInv; out vec3 vD; void main(){ vec4 p=uInv*vec4(position.xy,1.,1.); vD=p.xyz/p.w; gl_Position=vec4(position.xy,1.,1.); }',
    fragmentShader: SKY_GLSL + `in vec3 vD; out vec4 o; uniform float uSize;
      void main(){ vec3 d=normalize(vD); vec2 uv=skyUV(d); vec2 gx=dFdx(uv),gy=dFdy(uv); gx.x-=floor(gx.x+.5); gy.x-=floor(gy.x+.5); vec3 c=skyDec(textureGrad(tSky,uv,gx*.7,gy*.7).rgb); // sans trait au raccord
        float m=dot(d,uSun), a=acos(clamp(m,-1.,1.)); float lum=dot(c,vec3(.33)); float open=smoothstep(3.,.9,lum/max(dot(uAmbFwd,vec3(.33)),.01)*.35);
        c+=uSunCol*(smoothstep(.0118,.0050,a/uSize)*13.*mix(.35,1.,open)+.30*exp(-a*26./uSize)+.05*exp(-a*7.));
        o=vec4(min(c,vec3(60.)),1.); }`,
  });
  const q = fsMesh(m); q.renderOrder = 10; q.onBeforeRender = (r, s, cam) => { const v = cam.matrixWorld.clone().setPosition(0, 0, 0); u.uInv.value.multiplyMatrices(v, cam.projectionMatrixInverse); };
  q.material = m; return q;
}
