// Sculpte le surfeur en champ de distance signée, le maille (surface nets), calcule les poids d'os. node tools/bake-surfer.mjs
import fs from 'fs'; import { REST, BONES } from '../js/skeleton.js';
const out = new URL('../assets/surfeur.json', import.meta.url).pathname;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (x, y, z) => { let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
const noise = (x, y, z) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = x - i, g = y - j, h = z - k, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), w = h * h * (3 - 2 * h), H = (a, b, c) => hash(i + a, j + b, k + c); return mix(mix(mix(H(0, 0, 0), H(1, 0, 0), u), mix(H(0, 1, 0), H(1, 1, 0), u), v), mix(mix(H(0, 0, 1), H(1, 0, 1), u), mix(H(0, 1, 1), H(1, 1, 1), u), v), w) * 2 - 1; };
// primitives : cône arrondi a->b (ra, rb) aplati éventuellement, ellipsoïde
const cone = (b, a, c, ra, rb, o = {}) => ({ t: 0, b, a, c, ra, rb, ...o });
const ell = (b, a, r, o = {}) => ({ t: 1, b, a, r, ...o });
const J = Object.fromEntries(BONES.map((n, i) => [n, REST[i]]));
const lerp = (a, b, t, o = [0, 0, 0]) => a.map((v, i) => mix(v, b[i], t) + o[i]);
const both = f => [...f(1), ...f(-1)];
const S = (s, p) => [p[0] * s, p[1], p[2]];
const CHEVEUX = 0, PEAU = 1, LYCRA = 2, SHORT = 3;   // ordre des voisinages, pour des frontières nettes
const B = n => BONES.indexOf(n);
const parts = [
  // tronc
  ell(0, [0, .945, -.012], [.142, .105, .098], { k: .05, m: SHORT }), ...both(s => [ell(0, [.068 * s, .895, -.062], [.078, .088, .076], { k: .04, m: SHORT })]),
  ell(1, [0, 1.085, .004], [.125, .12, .086], { k: .06, m: LYCRA }), ell(2, [0, 1.27, -.012], [.146, .170, .102], { k: .06, m: LYCRA }),
  ell(2, [0, 1.385, -.02], [.158, .085, .078], { k: .05, m: LYCRA }), ...both(s => [ell(2, [.074 * s, 1.335, .062], [.078, .058, .034], { k: .035, m: LYCRA }), ell(2, [.105 * s, 1.24, -.05], [.06, .12, .05], { k: .04, m: LYCRA }), cone(2, [.028 * s, 1.482, -.030], [.140 * s, 1.432, -.020], .040, .043, { k: .05, m: LYCRA }), ell(2, [.072 * s, 1.385, -.066], [.066, .080, .034], { k: .04, m: LYCRA })]),
  // cou, tête
  cone(3, [0, 1.44, -.022], [0, 1.56, -.004], .056, .052, { k: .03, m: PEAU }),
  ell(4, [0, 1.672, -.012], [.076, .098, .094], { k: .02, m: PEAU }), ell(4, [0, 1.615, .028], [.056, .066, .062], { k: .03, m: PEAU }), ell(4, [0, 1.572, .052], [.031, .024, .028], { k: .025, m: PEAU }),
  cone(4, [0, 1.664, .084], [0, 1.632, .103], .008, .0125, { k: .012, m: PEAU }), ell(4, [0, 1.688, .07], [.05, .012, .017], { k: .016, m: PEAU }), ...both(s => [ell(4, [.077 * s, 1.647, -.008], [.010, .029, .019], { k: .008, m: PEAU })]),
  ell(4, [0, 1.597, .083], [.022, .0085, .012], { k: .009, m: PEAU }),
  // cheveux
  ell(4, [0, 1.712, -.028], [.093, .088, .104], { k: .012, m: CHEVEUX, hair: 1 }), ell(4, [0, 1.625, -.078], [.074, .092, .046], { k: .03, m: CHEVEUX, hair: 1 }), ell(4, [.015, 1.752, .032], [.058, .03, .042], { k: .02, m: CHEVEUX, hair: 1 }),
  // bras : deltoïde, biceps, triceps, avant-bras fuselé, main à plat paume vers le bas
  ...both(s => { const g = s > 0 ? 'G' : 'D', e = J['bras' + g], c = J['avant' + g], p = J['main' + g], bb = B('bras' + g), ba = B('avant' + g), bm = B('main' + g);
    const nrm = v => { const l = Math.hypot(...v); return v.map(a => a / l); }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], d = nrm(p.map((v, i) => v - c[i])), up = nrm([0, 1, 0].map((v, i) => v - d[i] * d[1])), sd = nrm([0, 0, 1].map((v, i) => v - d[i] * d[2] - up[i] * up[2]));
    const at = (t, n = 0, b = 0) => p.map((v, i) => v + d[i] * t + up[i] * n + sd[i] * b), a1 = nrm(c.map((v, i) => v - e[i])), u1 = nrm([0, 1, 0].map((v, i) => v - a1[i] * a1[1])), f1 = nrm([0, 0, 1].map((v, i) => v - a1[i] * a1[2] - u1[i] * u1[2])), on = (t, n = 0, b = 0) => e.map((v, i) => v + a1[i] * t + u1[i] * n + f1[i] * b);
    return [
      cone(bb, on(-.035, .002), on(.080, .005), .051, .046, { k: .05, m: LYCRA }), cone(bb, on(.02), c, .045, .0360, { k: .04, m: LYCRA }),
      cone(bb, on(.095, .003, .010), on(.215, .002, .008), .0350, .030, { k: .035, m: LYCRA }), cone(bb, on(.09, -.008, -.010), on(.22, -.005, -.008), .0355, .029, { k: .035, m: LYCRA }),
      cone(2, [.085 * s, 1.365, .052], on(.075, -.012, .014), .036, .028, { k: .05, m: LYCRA }), cone(2, [.118 * s, 1.27, -.045], on(.070, -.022, -.012), .040, .026, { k: .05, m: LYCRA }),
      cone(ba, c, p, .0375, .0245, { k: .02, m: LYCRA }), cone(ba, lerp(c, p, .06), lerp(c, p, .46), .0375, .0315, { k: .025, m: LYCRA }),
      cone(bm, at(-.01), at(.03), .0245, .022, { k: .02, m: PEAU }),
      ...[-.029, -.010, .010, .029].map((b, i) => cone(bm, at(.012, 0, b * .55), at(.088, .002 - .003 * Math.abs(i - 1.5), b), .0155, .0125, { k: .014, m: PEAU })),
      ...[-.030, -.0105, .0105, .031].flatMap((b, i) => { const l = [.052, .066, .070, .060][i], m1 = at(.088 + l * .55, -.004, b * 1.22), m2 = at(.088 + l * 1.05, -.016, b * 1.36); return [cone(bm, at(.086, 0, b), m1, .0102, .0092, { k: .006, m: PEAU }), cone(bm, m1, m2, .0092, .0076, { k: .004, m: PEAU })]; }),
      cone(bm, at(.018, -.004, .020), at(.062, -.012, .054), .0155, .0115, { k: .014, m: PEAU }), cone(bm, at(.062, -.012, .054), at(.096, -.016, .068), .0112, .0088, { k: .005, m: PEAU })]; }),
  // jambes
  ...both(s => { const g = s > 0 ? 'G' : 'D', h = J['cuisse' + g], k = J['tibia' + g], c = J['pied' + g], bc = B('cuisse' + g), bt = B('tibia' + g), bp = B('pied' + g); return [
    cone(bc, [h[0], h[1] - .02, h[2] - .005], k, .090, .053, { k: .035, m: PEAU }), cone(bc, lerp(h, k, .2, [.01 * s, 0, .022]), lerp(h, k, .78, [0, 0, .014]), .066, .046, { k: .03, m: PEAU }), cone(bc, lerp(h, k, .2, [0, 0, -.022]), lerp(h, k, .85, [0, 0, -.012]), .064, .038, { k: .03, m: PEAU }), ell(bt, [k[0], k[1] + .004, k[2] + .028], [.034, .04, .028], { k: .025, m: PEAU }),
    cone(bt, k, c, .049, .031, { k: .025, m: PEAU }), cone(bt, lerp(k, c, .1, [.004 * s, 0, -.022]), lerp(k, c, .52, [0, 0, -.012]), .043, .030, { k: .03, m: PEAU }), cone(bt, lerp(k, c, .15, [0, 0, .012]), lerp(k, c, .9, [0, 0, .008]), .031, .026, { k: .02, m: PEAU }),
    ell(bp, [c[0], .036, -.045], [.032, .036, .036], { k: .02, m: PEAU }), cone(bp, [c[0], .070, .0], [c[0] + .004 * s, .032, .105], .034, .025, { k: .025, m: PEAU }), cone(bp, [c[0] - .016 * s, .025, .08], [c[0] - .018 * s, .022, .135], .024, .020, { k: .018, m: PEAU }), cone(bp, [c[0] + .02 * s, .022, .07], [c[0] + .024 * s, .018, .118], .021, .016, { k: .018, m: PEAU }), cone(bp, [c[0], .024, -.03], [c[0] + .012 * s, .022, .08], .026, .026, { k: .015, m: PEAU }),
    ...[0, 1, 2, 3, 4].map(i => cone(bp, [c[0] + (-.026 + .0135 * i) * s, .017, .130 - i * .006], [c[0] + (-.027 + .0148 * i) * s, .0125, .172 - i * .0105 - (i ? .004 : 0)], i ? .0098 : .0135, i ? .0085 : .012, { k: .006, m: PEAU })),
    // short : tissu un peu évasé jusqu'au genou
    cone(bc, [h[0] + .004 * s, h[1] + .005, h[2] - .004], lerp(h, k, .70, [.008 * s, 0, 0]), .104, .083, { k: .03, m: SHORT, cloth: 1, cut: [k[1] + .115] })]; }),
];
function prim(p, x, y, z) {
  if (p.t) { const a = (x - p.a[0]) / p.r[0], b = (y - p.a[1]) / p.r[1], c = (z - p.a[2]) / p.r[2], k0 = Math.hypot(a, b, c), k1 = Math.hypot(a / p.r[0], b / p.r[1], c / p.r[2]); return k0 < 1e-6 ? -Math.min(...p.r) : k0 * (k0 - 1) / k1; }
  const ba = [p.c[0] - p.a[0], p.c[1] - p.a[1], p.c[2] - p.a[2]], pa = [x - p.a[0], y - p.a[1], z - p.a[2]], h = clamp((pa[0] * ba[0] + pa[1] * ba[1] + pa[2] * ba[2]) / (ba[0] ** 2 + ba[1] ** 2 + ba[2] ** 2), 0, 1);
  let d = Math.hypot(pa[0] - ba[0] * h, pa[1] - ba[1] * h, pa[2] - ba[2] * h) - mix(p.ra, p.rb, h); if (p.cut) d = Math.max(d, p.cut[0] - y); return d;
}
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
function sdf(x, y, z, detail = false) {
  let body = 1e3, cloth = 1e3, hair = 1e3;
  for (const p of parts) { const r = p.t ? Math.max(...p.r) : 0; let d = prim(p, x, y, z); if (p.hair) hair = smin(hair, d, .02); else if (p.cloth) cloth = smin(cloth, d, .03); else body = smin(body, d, p.k * 1.6); }
  const n = noise(x * 42, y * 30, z * 42) * .5 + noise(x * 90 + 5, y * 40, z * 90) * .3;
  hair += (noise(x * 34 + y * 12, y * 13, z * 34) * .55 + noise(x * 75 + y * 20, y * 22, z * 75) * .35) * .017 + (detail ? noise(x * 190 + y * 30, y * 24, z * 190) * .0016 : 0) - .003;
  if (detail) { const wr = noise(x * 26 + y * 9, y * 34, z * 26) * .6 + noise(x * 55, y * 60 + x * 30, z * 55) * .4; cloth += wr * .0042; if (y > .98 && y < 1.44) body += (noise(x * 22, y * 40 + Math.abs(x) * 30, z * 22) * .0022); }
  return Math.min(smin(body, hair, .006), smin(body, cloth, .004));
}
function material(x, y, z) {
  let bd = 1e3, m = PEAU, hd = 1e3, cd = 1e3; for (const p of parts) { const d = prim(p, x, y, z); if (p.hair) hd = Math.min(hd, d); else if (p.cloth) cd = Math.min(cd, d); else if (d < bd) { bd = d; m = p.m; } }
  if (hd < bd + .010 && y > 1.58 && !(z > .045 && y < 1.708)) return CHEVEUX; if (cd < .012 && cd < bd + .006 && y > .60) return SHORT; if (m === SHORT) return y > 1.0 ? LYCRA : SHORT; if (y > 1.40 && y < 1.53 && Math.abs(x) < .12) return LYCRA; return m;
}
const H = .0078, mn = [-.90, -.02, -.20], n = [Math.ceil(1.80 / H), Math.ceil(1.86 / H), Math.ceil(.60 / H)];
const F = new Float32Array(n[0] * n[1] * n[2]).fill(1), id = (i, j, k) => (k * n[1] + j) * n[0] + i;
console.time('champ');
const st = 4; for (let k = 0; k < n[2]; k += st) for (let j = 0; j < n[1]; j += st) for (let i = 0; i < n[0]; i += st) { const d = sdf(mn[0] + (i + 1.5) * H, mn[1] + (j + 1.5) * H, mn[2] + (k + 1.5) * H); const far = Math.abs(d) > H * 6.5; for (let c = k; c < Math.min(k + st, n[2]); c++) for (let b = j; b < Math.min(j + st, n[1]); b++) for (let a = i; a < Math.min(i + st, n[0]); a++) F[id(a, b, c)] = far ? d : sdf(mn[0] + a * H, mn[1] + b * H, mn[2] + c * H); }
console.timeEnd('champ');
// Poids : chaque articulation est un fondu court le long de son axe ; rien d'autre ne tire sur la peau.
const vsub = (a, b) => a.map((v, i) => v - b[i]), vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], vn = a => { const l = Math.hypot(...a); return a.map(v => v / l); };
const ARMS = [1, -1].map(s => { const g = s > 0 ? 'G' : 'D', e = J['bras' + g], c = J['avant' + g], p = J['main' + g], a = vn(vsub(c, e)), b = vn(vsub(p, c)); return { s, e, c, p, a, b, n: vn(a.map((v, i) => v + b[i])), L: Math.hypot(...vsub(c, e)), M: Math.hypot(...vsub(p, c)), i: ['bras', 'bras', 'avant', 'avant', 'main'].map((k, j) => B(k + g + (j === 1 || j === 3 ? '2' : ''))) }; });
const LEGS = [1, -1].map(s => { const g = s > 0 ? 'G' : 'D', h = J['cuisse' + g], k = J['tibia' + g], c = J['pied' + g], a = vn(vsub(k, h)), b = vn(vsub(c, k)); return { s, h, k, c, a, b, n: vn(a.map((v, i) => v + b[i])), i: [B('cuisse' + g), B('tibia' + g), B('pied' + g)] }; });
function weights(p) {
  const w = new Float64Array(BONES.length), y = p[1]; let rest = 1;
  for (const A of ARMS) { if (y < 1.10 || p[0] * A.s < .10) continue; const d = vsub(p, A.e), t = vdot(d, A.a), rad = Math.hypot(...d.map((v, i) => v - A.a[i] * t)); let k = ss(-.050, .062, t) * (t > .10 ? 1 : 1 - ss(.066, .108, rad)); if (k <= 0) continue; rest -= k;
    const fo = ss(-.036, .036, vdot(vsub(p, A.c), A.n)), tw = ss(.12, .88, t / A.L), t2 = vdot(vsub(p, A.c), A.b), ha = ss(-.022, .020, t2 - A.M), tw2 = ss(.12, .92, t2 / A.M);
    w[A.i[0]] += k * (1 - fo) * (1 - tw); w[A.i[1]] += k * (1 - fo) * tw; w[A.i[2]] += k * fo * (1 - ha) * (1 - tw2); w[A.i[3]] += k * fo * (1 - ha) * tw2; w[A.i[4]] += k * fo * ha; }
  if (y < 1.03) for (const A of LEGS) { const side = ss(-.012, .012, p[0] * A.s); if (side <= 0) continue; const x = Math.abs(p[0]), k = side * ss(-.055, .085, A.h[1] - y - .055 * (1 - ss(0, .10, x)) + .03 * ss(.10, .16, x) - .25 * Math.max(0, -p[2] - .03)); if (k <= 0) continue; rest -= k;
    const kn = ss(-.050, .050, vdot(vsub(p, A.k), A.n)), an = ss(-.030, .026, A.c[1] + .012 - y + .10 * Math.max(0, p[2] - .03)); w[A.i[0]] += k * (1 - kn); w[A.i[1]] += k * kn * (1 - an); w[A.i[2]] += k * kn * an; }
  rest = Math.max(0, rest); const b1 = ss(.965, 1.10, y), b2 = ss(1.10, 1.27, y), b3 = ss(1.435, 1.51, y + .25 * p[2]), b4 = ss(1.525, 1.595, y + .75 * Math.max(0, p[2]));
  const v = [1 - b1, b1 * (1 - b2), b2 * (1 - b3), b3 * (1 - b4), b4 * b3]; for (let i = 0; i < 5; i++) w[i] += rest * v[i]; return w;
}
const V = [], map = new Int32Array(F.length).fill(-1), T = [];
for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
  let c = 0, sx = 0, sy = 0, sz = 0, s0 = 0; const v = []; for (let q = 0; q < 8; q++) { v[q] = F[id(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]; if (v[q] < 0) s0++; } if (s0 === 0 || s0 === 8) continue;
  for (const [a, b] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]) if ((v[a] < 0) !== (v[b] < 0)) { const t = v[a] / (v[a] - v[b]); sx += mix(a & 1, b & 1, t); sy += mix((a >> 1) & 1, (b >> 1) & 1, t); sz += mix(a >> 2, b >> 2, t); c++; }
  map[id(i, j, k)] = V.length; V.push([mn[0] + (i + sx / c) * H, mn[1] + (j + sy / c) * H, mn[2] + (k + sz / c) * H]);
}
for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) { const a = F[id(i, j, k)] < 0;
  const q = (A, B2, C, D, f) => { if (A < 0 || B2 < 0 || C < 0 || D < 0) return; f ? T.push(A, B2, C, A, C, D) : T.push(A, C, B2, A, D, C); };
  if (a !== F[id(i + 1, j, k)] < 0) q(map[id(i, j - 1, k - 1)], map[id(i, j, k - 1)], map[id(i, j, k)], map[id(i, j - 1, k)], a);
  if (a !== F[id(i, j + 1, k)] < 0) q(map[id(i - 1, j, k - 1)], map[id(i - 1, j, k)], map[id(i, j, k)], map[id(i, j, k - 1)], a);
  if (a !== F[id(i, j, k + 1)] < 0) q(map[id(i - 1, j - 1, k)], map[id(i, j - 1, k)], map[id(i, j, k)], map[id(i - 1, j, k)], a); }
console.log('sommets', V.length, 'triangles', T.length / 3);
// projection sur la surface, normales détaillées, poids, matière
const NB = BONES.length, N = V.length, buf = Buffer.alloc(12 + N * 20 + T.length * (N > 65535 ? 4 : 2)); buf.writeUInt32LE(N, 0); buf.writeUInt32LE(T.length, 4); buf.writeUInt32LE(NB, 8); let o = 12;
for (const p of V) {
  const e = .0025; for (let it = 0; it < 2; it++) { const d = sdf(...p), g = [sdf(p[0] + e, p[1], p[2]) - sdf(p[0] - e, p[1], p[2]), sdf(p[0], p[1] + e, p[2]) - sdf(p[0], p[1] - e, p[2]), sdf(p[0], p[1], p[2] + e) - sdf(p[0], p[1], p[2] - e)], l = Math.hypot(...g) || 1; if (Math.abs(d) < H) for (let a = 0; a < 3; a++) p[a] -= g[a] / l * d * .8; }
  const f = .003, g = [sdf(p[0] + f, p[1], p[2], true) - sdf(p[0] - f, p[1], p[2], true), sdf(p[0], p[1] + f, p[2], true) - sdf(p[0], p[1] - f, p[2], true), sdf(p[0], p[1], p[2] + f, true) - sdf(p[0], p[1], p[2] - f, true)], l = Math.hypot(...g) || 1;
  const w = weights(p);
  const s = [...w].map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).slice(0, 4), t = s.reduce((a, b) => a + b[0], 0);
  for (let a = 0; a < 3; a++) { buf.writeInt16LE(Math.round(p[a] * 16000), o); o += 2; }
  let ao = 0; for (let i = 1; i <= 4; i++) { const r = .018 * i; ao += clamp((r - sdf(p[0] + g[0] / l * r, p[1] + g[1] / l * r, p[2] + g[2] / l * r)) / r, 0, 1) / i; }
  buf.writeUInt8(Math.round(255 * clamp(1 - ao * .55, .15, 1)), o++); buf.writeUInt8(material(...p), o++);
  for (let a = 0; a < 3; a++) buf.writeInt8(Math.round(g[a] / l * 127), o++); buf.writeInt8(0, o++);
  for (const [, b] of s) buf.writeUInt8(b, o++); let r = 255; s.forEach(([v], i) => { const q = i === 3 ? r : Math.min(r, Math.round(v / t * 255)); r -= q; buf.writeUInt8(q, o++); });
}
for (const i of T) { if (N > 65535) { buf.writeUInt32LE(i, o); o += 4; } else { buf.writeUInt16LE(i, o); o += 2; } }
fs.writeFileSync(out, JSON.stringify({ b64: Buffer.from(buf).toString('base64') })); console.log(out, (buf.length / 1e6).toFixed(2), 'Mo');
