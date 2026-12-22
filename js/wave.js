// La vague. Une seule source de vérité : une table de profils (section de la vague à chaque stade
// du déferlement) que lisent à la fois la physique (ici) et le vertex shader (WAVE_GLSL).
//
// Repère « vague » : x le long de la crête (sens de la glisse), y vers le haut, z vers l'arrière
// de la vague (le large). La vague avance vers -z ; dans son repère, l'eau coule donc vers +z et
// remonte la face. Longueurs de la table en unités de hauteur de vague H.
//   q = (x - déferlement) / H : >0 épaule, 0 la lèvre part, -1.6 elle touche, < -4 mousse.
import * as THREE from 'three';

export const QMIN = -7, QMAX = 10, ROWS = 176, COLS = 262;
export const NP = 30;                         // points de contrôle
export const U_TROUGH = 5 / 29, U_LIP0 = 12 / 29, U_TIP = 17 / 29, U_CREST = 22 / 29;
export const FLOW = 8.2;                      // vitesse de la vague (m/s) = de l'eau dans son repère

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const D2R = Math.PI / 180;

// Points de contrôle de la section au stade q, pour une vague creuse (hol=1) ou molle (hol=0).
export function controls(q, hol) {
  const P = [];
  const st = sstep(7.5, 0, q), e = Math.pow(sstep(5.5, -0.1, q), 1.25);
  const h = mix(0.6, 1, sstep(7, 0.2, q));
  const yT = -0.075 * st;
  // ---- face
  const phiMax = mix(76, 97, hol) * D2R, aw = mix(1.95, 1.5, hol);
  const lipY = mix(0.9, 0.86, hol);
  const wF = mix(3.6, aw * Math.sin(Math.min(phiMax, Math.PI / 2)), Math.pow(st, 1.1));
  const front = a => {                         // a : 0 creux -> 1 crête, vague non cassée
    const zs = -wF + wF * a, ys = yT + (h - yT) * (0.5 - 0.5 * Math.cos(Math.PI * a));
    const ph = a * Math.min(phiMax, Math.PI / 2);
    const ze = -wF + wF * Math.sin(ph) / Math.sin(Math.min(phiMax, Math.PI / 2));
    const ye = yT + (h - yT) * (1 - Math.cos(ph)) / (1 - Math.cos(Math.min(phiMax, Math.PI / 2)));
    return [mix(zs, ze, e), mix(ys, ye, e)];
  };
  const wB = 4.8;
  // dos : sommet bombé puis longue pente douce, jamais un toit
  const backZ = z => { const k = 1 / Math.cosh(z / mix(1.9, 1.62, e)); return [z, h * Math.pow(k, 1.55) * (1 - sstep(3.2, wB, z))]; };
  // ---- lèvre balistique
  const vz = mix(0.46, 0.84, hol), vy = mix(0.16, 0.26, hol);
  const tHit = (vy + Math.sqrt(vy * vy + 2 * (lipY - 0.03))) * mix(0.8, 1, hol);
  const tau = Math.min(tHit, Math.max(0, -q) * mix(0.95, 0.82, hol));
  // le nez de la lèvre au moment où elle part : un bourrelet plein. Chaque point est ensuite lancé en
  // balistique, le bout d'abord : la nappe s'étire et s'amincit d'elle-même, sans jamais se plier
  const nez = [[0.002, 0.886], [-0.006, 0.908], [-0.020, 0.930], [-0.036, 0.952], [-0.046, 0.976],      // dessous -> bout
    [-0.032, 1.000], [0.004, 1.020], [0.056, 1.032], [0.112, 1.032]];                                    // bout -> dessus
  const lance = [0.10, 0.32, 0.58, 0.84, 1, 0.985, 0.76, 0.47, 0.19], ep = [0, 0, 0, 0.004, 0.022, 0.050, 0.082, 0.118, 0.142], dy0 = lipY - 0.86;
  const jet = k => {
    const l = lance[k], s = tau * l, x = -vz * s, y = vy * s - 0.5 * s * s, a = [nez[k][0] + x, nez[k][1] + dy0 + y];
    const vv = vy - s, n = Math.hypot(vv, vz), t = ep[k] * mix(0.75, 1, hol), b = [-0.040 * l + x + vv / n * t, 0.885 + 0.055 * l + dy0 + y + vz / n * t], m = sstep(0.05, 0.75, tau);
    return [mix(a[0], b[0], m), mix(a[1], b[1], m)];
  };
  const w = sstep(1.15, -0.10, q);
  // sommet de l'épaule : arrondi, de plus en plus serré à l'approche de la cassure
  const Lf = Math.hypot(wF, h - yT) * 1.12, rc = mix(0.85, 0.20, sstep(4.5, 0.9, q)), top = d => {     // d : distance au sommet, <0 devant
    if (Math.abs(d) >= rc) return d < 0 ? front(1 + d / Lf) : backZ(d);
    const F = front(1 - rc / Lf), B = backZ(rc), C = [0, h * 1.01], t = (d + rc) / (2 * rc), u = 1 - t; return [u * u * F[0] + 2 * u * t * C[0] + t * t * B[0], u * u * F[1] + 2 * u * t * C[1] + t * t * B[1]];
  };
  // ---- mousse (rouleau)
  const c = sstep(mix(-1.6, -2.75, hol), mix(-3.4, -4.7, hol), q);
  const hb = mix(0.66, 0.5, sstep(-4.5, -7, q));
  const bore = [];
  for (let k = 0; k < 7; k++) bore.push([-1.86 + 0.12 * k, -0.03]);
  bore.push([-1.05, -0.02], [-1.2, 0], [-1.45, 0.01], [-1.7, 0.02], [-1.84, 0.05]);
  bore.push([-1.8, 0.2], [-1.6, 0.4], [-1.24, 0.6], [-0.74, 0.8], [-0.12, 0.98], [0.5, 0.95], [1.2, 0.72], [2.2, 0.4], [3.4, 0.14], [4.7, 0.03]);
  for (let i = 12; i < bore.length; i++) bore[i][1] *= hb;

  const z4 = -wF;
  P.push([-9, 0], [-6.6, 0], [-4.9, 0], [Math.min(-3.4, z4 - 1.0), 0.0], [z4 - 0.5, yT * 0.55], [z4, yT]);
  for (let i = 6; i <= 27; i++) {
    let u;                                     // non cassée
    if (i <= 12) u = top(((i - 5) * 0.12 - 1) * Lf);
    else if (i <= 17) u = top(([0.872, 0.904, 0.938, 0.970, 1][i - 13] - 1) * Lf);
    else if (i <= 21) u = top([0.045, 0.105, 0.18, 0.27][i - 18] * mix(1.9, 1, e));
    else u = top([0.40 * mix(1.5, 1, e), 0.95, 1.55, 2.35, 3.4, wB][i - 22]);
    let b;                                     // lèvre jetée
    if (i <= 12) {
      const ph = (i - 5) / 7 * phiMax;
      b = [-aw * Math.sin(phiMax > Math.PI / 2 ? Math.PI / 2 : phiMax) + aw * Math.sin(ph), yT + (lipY - yT) * (1 - Math.cos(ph)) / (1 - Math.cos(phiMax))];
    } else if (i <= 21) b = jet(i - 13);
    else if (i === 22) b = [0.24, 1.016];
    else b = u;
    let p = [mix(u[0], b[0], w), mix(u[1], b[1], w)];
    if (c > 0) { const g = bore[i - 6]; p = [mix(p[0], g[0], c), mix(p[1], g[1], c)]; }
    P.push(p);
  }
  P.push([6.6, 0], [9, 0]);
  if (c > 0) { P[5] = [mix(P[5][0], -2.1, c), mix(P[5][1], -0.02, c)]; P[4] = [mix(P[4][0], -2.6, c), P[4][1] * (1 - c)]; }
  return P;
}

function spline(P, u) {                         // B-spline cubique uniforme, bouts serrés
  const n = P.length - 1, t = clamp(u, 0, 1) * n, i = Math.min(n - 1, Math.floor(t)), f = t - i;
  const g = k => k < 0 ? [2 * P[0][0] - P[1][0], 2 * P[0][1] - P[1][1]] : k > n ? [2 * P[n][0] - P[n - 1][0], 2 * P[n][1] - P[n - 1][1]] : P[k];
  const a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2), f2 = f * f, f3 = f2 * f;
  const w0 = (1 - 3 * f + 3 * f2 - f3) / 6, w1 = (4 - 6 * f2 + 3 * f3) / 6, w2 = (1 + 3 * f + 3 * f2 - 3 * f3) / 6, w3 = f3 / 6;
  return [a[0] * w0 + b[0] * w1 + c[0] * w2 + d[0] * w3, a[1] * w0 + b[1] * w1 + c[1] * w2 + d[1] * w3];
}

const LAYERS = 2, N = ROWS * COLS;
const tab = [new Float32Array(N * 4), new Float32Array(N * 4)];   // z, y, arc, -
const aux = [new Float32Array(N * 4), new Float32Array(N * 4)];   // ciel visible, épaisseur vers le soleil, -, -

export function buildTables(sun) {
  for (let L = 0; L < LAYERS; L++) {
    const T = tab[L], A = aux[L], tipC = Math.round(U_TIP * (COLS - 1));
    for (let r = 0; r < ROWS; r++) {
      const q = mix(QMIN, QMAX, r / (ROWS - 1)), P = controls(q, L), o = r * COLS * 4;
      for (let c = 0; c < COLS; c++) { const p = spline(P, c / (COLS - 1)); T[o + c * 4] = p[0]; T[o + c * 4 + 1] = p[1]; }
      let s = T[o]; T[o + 2] = s;               // abscisse curviligne : ancrée au plat devant…
      for (let c = 1; c <= tipC; c++) { s += Math.hypot(T[o + c * 4] - T[o + c * 4 - 4], T[o + c * 4 + 1] - T[o + c * 4 - 3]); T[o + c * 4 + 2] = s; }
      s = T[o + (COLS - 1) * 4]; T[o + (COLS - 1) * 4 + 2] = s;   // …et au plat derrière
      for (let c = COLS - 2; c > tipC; c--) { s -= Math.hypot(T[o + c * 4 + 4] - T[o + c * 4], T[o + c * 4 + 5] - T[o + c * 4 + 1]); T[o + c * 4 + 2] = s; }
    }
    // visibilité du ciel et épaisseur d'eau, par lancer de rayons 2D dans la section
    const RS = 4, CS = 4, KA = 2.2;
    const sl = Math.hypot(sun.z, sun.y) || 1, sd = [sun.z / sl, sun.y / sl];
    const hit = (o, pz, py, dz, dy, skip, want) => {
      let best = 1e9;
      for (let c = 0; c + CS < COLS; c += CS) {
        if (Math.abs(c - skip) < CS * 2) continue;
        const i = o + c * 4, az = T[i], ay = T[i + 1], bz = T[i + CS * 4] - az, by = T[i + CS * 4 + 1] - ay;
        const den = dz * by - dy * bz; if (Math.abs(den) < 1e-9) continue;
        const t = ((az - pz) * by - (ay - py) * bz) / den, k = ((az - pz) * dy - (ay - py) * dz) / den;
        if (t > 0.004 && k >= 0 && k <= 1 && t < best) { best = t; if (!want) return best; }
      }
      return best;
    };
    for (let r = 0; r < ROWS; r += RS) for (let c = 0; c < COLS; c += CS) {
      const o = r * COLS * 4, i = o + c * 4, cc = clamp(c, 1, COLS - 2), tz = T[o + cc * 4 + 4] - T[o + cc * 4 - 4], ty = T[o + cc * 4 + 5] - T[o + cc * 4 - 3], l = Math.hypot(tz, ty) || 1;
      const nz = -ty / l, ny = tz / l;          // normale sortante
      let vis = 0, tot = 0;
      for (let k = 0; k < 14; k++) {
        const a = (k + 0.5) / 14 * Math.PI, dz = Math.cos(a), dy = Math.sin(a), wgt = 0.35 + Math.max(0, dz * nz + dy * ny);
        tot += wgt;
        if (dz * nz + dy * ny > -0.05 && hit(o, T[i] + nz * 0.01, T[i + 1] + ny * 0.01, dz, dy, c, false) > 1e8) vis += wgt;
      }
      // l'eau traversée : on entre par derrière la surface, vers le soleil et un peu à l'opposé de la normale
      // un cône de rayons, pas un seul : les rides dispersent la lumière, aucun bord net ne doit apparaître
      let dz = sd[0] * 0.75 - nz * 0.6, dy = sd[1] * 0.75 - ny * 0.6; const dl = Math.hypot(dz, dy) || 1; dz /= dl; dy /= dl;
      if (dz * nz + dy * ny > -0.12) { dz = -nz; dy = -ny; }
      let tr = 0, tw = 0; for (let k = -3; k <= 3; k++) {
        const a = k * 0.19, ca = Math.cos(a), sa = Math.sin(a), ez = dz * ca - dy * sa, ey = dz * sa + dy * ca, wg = Math.exp(-k * k * 0.16); if (ez * nz + ey * ny > -0.05) continue;
        tr += wg * Math.exp(-KA * Math.min(6, hit(o, T[i] - nz * 0.004, T[i + 1] - ny * 0.004, ez, ey, c, true))); tw += wg;
      }
      A[i] = vis / tot; A[i + 1] = tw ? tr / tw : 0;
    }
    const lisse = (dr, dc) => { const B = new Map(); for (let r = 0; r < ROWS; r += RS) for (let c = 0; c < COLS; c += CS) { let s = 0, w = 0; for (let k = -2; k <= 2; k++) { const rr = r + k * dr * RS, c2 = c + k * dc * CS, g = [1, 4, 6, 4, 1][k + 2]; if (rr < 0 || c2 < 0 || rr >= ROWS || c2 >= COLS) continue; s += g * A[(rr * COLS + c2) * 4 + 1]; w += g; } B.set((r * COLS + c) * 4 + 1, s / w); } for (const [i, v] of B) A[i] = v; };
    lisse(1, 0); lisse(0, 1); lisse(1, 0); lisse(0, 1); for (let r = 0; r < ROWS; r += RS) for (let c = 0; c < COLS; c += CS) { const i = (r * COLS + c) * 4 + 1; A[i] = Math.min(6, -Math.log(Math.max(A[i], 1e-6)) / KA); }
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {    // étalement de la grille grossière
      const r0 = Math.min(Math.floor(r / RS) * RS, ROWS - RS), c0 = Math.min(Math.floor(c / CS) * CS, COLS - CS);
      const r1 = Math.min(r0 + RS, ROWS - RS), c1 = Math.min(c0 + CS, COLS - CS), fr = clamp((r - r0) / RS, 0, 1), fc = clamp((c - c0) / CS, 0, 1);
      if (r === r0 && c === c0) continue;
      const g = (rr, cc, k) => A[(rr * COLS + cc) * 4 + k], i = (r * COLS + c) * 4;
      for (let k = 0; k < 2; k++) A[i + k] = mix(mix(g(r0, c0, k), g(r0, c1, k), fc), mix(g(r1, c0, k), g(r1, c1, k), fc), fr);
    }
  }
}

export function makeTextures() {
  const tex = (a, f) => {
    const d = new Float32Array(N * 4 * 2); d.set(a[0], 0); d.set(a[1], N * 4);
    const t = new THREE.DataTexture(d, COLS, ROWS * 2, THREE.RGBAFormat, THREE.FloatType);
    t.minFilter = t.magFilter = f; t.generateMipmaps = false; t.needsUpdate = true; return t;
  };
  return { prof: tex(tab, THREE.NearestFilter), aux: tex(aux, THREE.NearestFilter) };
}

// ---------- état de la vague au fil du temps, en coordonnées absolues le long de la crête
export class Wave {
  constructor() { this.H0 = 5.6; this.reset(); }
  reset() { this.xb = -14; this.t = 0; this.power = 1; this.hollowBias = 0; }
  heightAt(X) { return this.H0 * this.power * (1 + 0.08 * Math.sin(X / 61 + 1.1) + 0.04 * Math.sin(X / 27.3)); }
  hollowAt(X) { return clamp(0.66 + this.hollowBias + 0.5 * Math.sin(X / 53 + 0.4) + 0.2 * Math.sin(X / 21), 0, 1); }
  far(d) { return mix(1, 0.001, sstep(13, 62, Math.abs(d))); }
  bend(d) { return 5 * (Math.sqrt(1 + (d / 45) * (d / 45)) - 1); }
  q(X) { return (X - this.xb) / this.heightAt(X); }
  // point de la surface : renvoie [z, y, arc]
  at(X, u, out = [0, 0, 0]) {
    const H = this.heightAt(X), d = X - this.xb, q = clamp(d / H, QMIN, QMAX), hol = this.hollowAt(X), HE = H * this.far(d);
    const fr = (q - QMIN) / (QMAX - QMIN) * (ROWS - 1), r = Math.min(ROWS - 2, Math.floor(fr)), a = fr - r;
    const fc = clamp(u, 0, 1) * (COLS - 1), c = Math.min(COLS - 2, Math.floor(fc)), b = fc - c;
    for (let k = 0; k < 3; k++) {
      let v = 0;
      for (let L = 0; L < 2; L++) {
        const T = tab[L], i = (r * COLS + c) * 4 + k, j = i + COLS * 4;
        v += (L ? hol : 1 - hol) * mix(mix(T[i], T[i + 4], b), mix(T[j], T[j + 4], b), a);
      }
      out[k] = v * (k === 1 ? HE : H);
    }
    const zc = this.bend(d); out[0] += zc; out[2] += zc;
    return out;
  }
  // repère local : position, tangente le long de x, tangente vers le haut de la face, normale
  frame(X, u, f = {}) {
    const e = 0.25, du = 0.004, p = this.at(X, u, f._p || (f._p = [0, 0, 0]));
    const a = this.at(X + e, u, _a), b = this.at(X - e, u, _b), c = this.at(X, u + du, _c), d = this.at(X, u - du, _d);
    f.z = p[0]; f.y = p[1]; f.arc = p[2];
    (f.tx || (f.tx = new THREE.Vector3())).set(1, (a[1] - b[1]) / (2 * e), (a[0] - b[0]) / (2 * e));
    (f.tu || (f.tu = new THREE.Vector3())).set(0, (c[1] - d[1]) / (2 * du), (c[0] - d[0]) / (2 * du));
    f.lu = f.tu.length();
    (f.eu || (f.eu = new THREE.Vector3())).copy(f.tu).divideScalar(f.lu || 1);          // vers le haut de la face
    (f.ex || (f.ex = new THREE.Vector3())).copy(f.tx).addScaledVector(f.eu, -f.tx.dot(f.eu)).normalize();
    (f.n || (f.n = new THREE.Vector3())).crossVectors(f.eu, f.ex).normalize();
    f.q = this.q(X); f.H = this.heightAt(X); f.hol = this.hollowAt(X);
    return f;
  }
  // point de la nappe avant (plat, face) le plus proche de (z, y)
  nearest(X, z, y, u0 = 0, u1 = U_LIP0) {
    let bu = u0, bd = 1e9; const p = _a;
    for (let i = 0; i <= 48; i++) { const u = mix(u0, u1, i / 48); this.at(X, u, p); const d = (p[0] - z) ** 2 + (p[1] - y) ** 2; if (d < bd) { bd = d; bu = u; } }
    let s = (u1 - u0) / 48;
    for (let k = 0; k < 7; k++) { s *= 0.5; for (const v of [bu - s, bu + s]) { if (v < u0 || v > u1) continue; this.at(X, v, p); const d = (p[0] - z) ** 2 + (p[1] - y) ** 2; if (d < bd) { bd = d; bu = v; } } }
    return { u: bu, d: Math.sqrt(bd) };
  }
  // hauteur de l'eau visible depuis le ciel en (X, z)
  top(X, z) {
    let m = -1e9; const p = _a, r = _b; this.at(X, 0, r); if (z <= r[0]) return 0;
    let pz = r[0], py = r[1];
    for (let i = 1; i <= 90; i++) { this.at(X, i / 90, p); if ((pz - z) * (p[0] - z) <= 0) { const t = Math.abs(p[0] - pz) < 1e-6 ? 0 : (z - pz) / (p[0] - pz); m = Math.max(m, mix(py, p[1], t)); } pz = p[0]; py = p[1]; }
    return m < -1e8 ? 0 : m;
  }
  uniforms(U, X0) {   // X0 : origine flottante
    U.uWave.value.set(this.xb - X0, this.H0 * this.power, 0.66 + this.hollowBias, 0);
    const m = (v) => v % (Math.PI * 2);
    U.uPh.value.set(m(X0 / 61 + 1.1), m(X0 / 27.3), m(X0 / 53 + 0.4), m(X0 / 21));
  }
}
const _a = [0, 0, 0], _b = [0, 0, 0], _c = [0, 0, 0], _d = [0, 0, 0];

export const WAVE_GLSL = /* glsl */`
uniform sampler2D tProf, tAux;
uniform vec4 uWave;   // x du déferlement (relatif), hauteur, creux moyen, -
uniform vec4 uPh;
const float QMIN=${QMIN.toFixed(1)}, QMAX=${QMAX.toFixed(1)};
const int ROWS=${ROWS}, COLS=${COLS};
const float U_TROUGH=${U_TROUGH.toFixed(5)}, U_LIP0=${U_LIP0.toFixed(5)}, U_TIP=${U_TIP.toFixed(5)}, U_CREST=${U_CREST.toFixed(5)};
float waveH(float x){ return uWave.y*(1.+.08*sin(x/61.+uPh.x)+.04*sin(x/27.3+uPh.y)); }
float waveHol(float x){ return clamp(uWave.z+.5*sin(x/53.+uPh.z)+.2*sin(x/21.+uPh.w),0.,1.); }
float waveBend(float d){ d/=45.; return 5.*(sqrt(1.+d*d)-1.); }
vec4 tabS(sampler2D t,float q,float u,float hol){
  float fr=(clamp(q,QMIN,QMAX)-QMIN)/(QMAX-QMIN)*float(ROWS-1), fc=clamp(u,0.,1.)*float(COLS-1);
  int r=min(int(fr),ROWS-2), c=min(int(fc),COLS-2); float a=fr-float(r), b=fc-float(c);
  vec4 A=mix(mix(texelFetch(t,ivec2(c,r),0),texelFetch(t,ivec2(c+1,r),0),b),mix(texelFetch(t,ivec2(c,r+1),0),texelFetch(t,ivec2(c+1,r+1),0),b),a);
  r+=ROWS;
  vec4 B=mix(mix(texelFetch(t,ivec2(c,r),0),texelFetch(t,ivec2(c+1,r),0),b),mix(texelFetch(t,ivec2(c,r+1),0),texelFetch(t,ivec2(c+1,r+1),0),b),a);
  return mix(A,B,hol);
}
// bruit 1D lissé, périodique (les cellules bouclent avec la période commune de l'eau)
float rnd1(float x,int per){ float i=floor(x),f=x-i; f=f*f*(3.-2.*f); uvec2 k=uvec2(((ivec2(int(i),int(i)+1)%per)+per)%per); k=k*747796405u+2891336453u; k=((k>>((k>>28u)+4u))^k)*277803737u; k=(k>>22u)^k; vec2 r=vec2(k)/4294967295.; return mix(r.x,r.y,f); }
// la lèvre ne part jamais d'un bloc : elle avance par langues, puis par doigts
float ragged(float xa,float t){ return (rnd1(xa/7.5+t*.05,128)-.5)*.40+(rnd1(xa/2.5,384)-.5)*.16+(rnd1(xa/.6,1600)-.5)*.05; }
uniform vec4 uWater; uniform float uTime;
float gQ; // stade local, lèvre déchiquetée comprise
// section à la distance d du déferlement (d peut différer de x : particules nées plus tôt)
vec4 waveSec(float x,float d,float u){
  float H=waveH(x),hol=waveHol(x),HE=H*mix(1.,.001,smoothstep(13.,62.,abs(d))); float q=d/H;
  float k=smoothstep(U_LIP0-.02,U_LIP0+.09,u)*smoothstep(U_CREST+.09,U_CREST-.02,u)*smoothstep(-3.,-1.5,q)*smoothstep(4.,1.2,q); if(k>0.) q+=ragged(x+uWater.x,uTime)*k*mix(1.,.62,smoothstep(.2,1.4,q))*mix(1.,.12,smoothstep(-.35,-1.2,q)); // en fin de chute, un petit retard devient un grand écart : on resserre
  gQ=q; vec4 p=tabS(tProf,q,u,hol)*H; p.y*=HE/H; float zc=waveBend(d); // au loin, seule la hauteur s'efface
  float ut=u-U_TIP, cr=smoothstep(.13,.0,abs(ut))*smoothstep(-.9,.5,q)*smoothstep(5.,2.,q); if(cr>0.){ float xa=x+uWater.x; p.y+=cr*HE*(.050*(rnd1(xa/6.4+uTime*.06,150)-.5)+.024*(rnd1(xa/2.1+7.,457)-.5)+.009*(rnd1(xa/.75,1280)-.5)); } // crête : longues ondulations, petites rides
  float bd=smoothstep(ut<0.?.045:.020,.0,abs(ut))*smoothstep(.0,-.6,q)*smoothstep(-2.4,-1.6,q); if(bd>0.){ float xa=x+uWater.x; float fi=rnd1(xa/2.4+3.,400)*.55+rnd1(xa/.75,1280)*.45; fi=smoothstep(.25,.95,fi)-.40; // bord de la nappe : langues et doigts, dans le sens du jet
    float ch=smoothstep(.0,-1.2,q); vec2 dj=mix(vec2(-.95,.10),vec2(-.42,-.95),ch); bd*=HE*.085; p.x+=dj.x*fi*bd; p.y+=dj.y*fi*bd; }
  return vec4(x,p.y,p.x+zc,p.z+zc);
}
// xyz : position ; w : abscisse curviligne
vec4 wavePos(float x,float u,float ext){
  vec4 p=waveSec(x,x-uWave.x,u); return p+vec4(0.,0.,ext,ext);
}
`;
