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
// mèches : fuseaux posés sur le crâne, dans le sens de la coiffure, qui cassent la silhouette
function meches() {
  const L = []; let r = 7; const R = () => (r = (r * 16807) % 2147483647) / 2147483647, C = [0, 1.698, -.022], A = [.082, .084, .096];
  const pt = (ph, th, e) => { const c = Math.cos(th); return [C[0] + (A[0] + e) * Math.sin(ph) * c, C[1] + (A[1] + e) * Math.cos(ph) * c, C[2] + (A[2] + e) * Math.sin(th)]; };
  for (let i = 0; i < 34; i++) { const ph = (i / 33 - .5) * 2.5 + (R() - .5) * .12, t0 = .95 - .25 * Math.abs(ph) - R() * 1.1, dt = .42 + .34 * R(), w = .0070 + .0035 * R(), e = .0005 + .0045 * R(), dr = (R() - .5) * .16; L.push(cone(4, pt(ph, t0, -.003), pt(ph + dr * .5, t0 - dt * .55, e), w, w * .92, { m: CHEVEUX, hair: 1 }), cone(4, pt(ph + dr * .5, t0 - dt * .55, e), pt(ph + dr * 1.3, t0 - dt * 1.15, e + .0045), w * .92, .0022, { m: CHEVEUX, hair: 1 })); }
  for (let i = 0; i < 13; i++) { const x = (i / 12 - .5) * .098 + (R() - .5) * .006, z = -.092 + .34 * Math.abs(x) + R() * .004, y0 = 1.640 + R() * .02, l = .050 + .026 * R(), w = .0068 + .003 * R(); L.push(cone(4, [x, y0, z], [x * 1.02 + (R() - .5) * .006, y0 - l * .6, z + .004], w, w * .85, { m: CHEVEUX, hair: 1 }), cone(4, [x * 1.02, y0 - l * .6, z + .004], [x * 1.05 + (R() - .5) * .012, y0 - l * 1.15, z - .003 + .006 * R()], w * .85, .0020, { m: CHEVEUX, hair: 1 })); }
  for (const [x, y, z, a, b] of [[.012, 1.752, .060, .020, -.030], [.026, 1.748, .056, .034, -.034], [-.010, 1.754, .061, -.004, -.024], [.040, 1.738, .046, .050, -.036], [-.030, 1.746, .052, -.040, -.026]]) L.push(cone(4, [x, y, z], [x + (a - x) * .6, y + b * .45, z + .013], .0072, .0060, { m: CHEVEUX, hair: 1 }), cone(4, [x + (a - x) * .6, y + b * .45, z + .013], [a, y + b, z + .011], .0060, .0018, { m: CHEVEUX, hair: 1 }));
  return L;
}
const parts = [
  // tronc
  ell(0, [0, .945, -.012], [.142, .105, .098], { k: .05, m: SHORT }), ...both(s => [ell(0, [.068 * s, .895, -.062], [.078, .088, .076], { k: .04, m: SHORT })]),
  ell(1, [0, 1.085, .004], [.125, .12, .086], { k: .06, m: LYCRA }), ell(2, [0, 1.27, -.012], [.146, .170, .102], { k: .06, m: LYCRA }),
  ell(2, [0, 1.385, -.02], [.158, .085, .078], { k: .05, m: LYCRA }), ...both(s => [ell(2, [.074 * s, 1.335, .062], [.078, .058, .034], { k: .035, m: LYCRA }), ell(2, [.105 * s, 1.24, -.05], [.06, .12, .05], { k: .04, m: LYCRA }), cone(2, [.028 * s, 1.482, -.030], [.140 * s, 1.432, -.020], .040, .043, { k: .05, m: LYCRA }), ell(2, [.072 * s, 1.385, -.066], [.066, .080, .034], { k: .04, m: LYCRA })]),
  // cou, tête
  cone(3, [0, 1.44, -.022], [0, 1.56, -.010], .055, .050, { k: .03, m: PEAU }), ...both(s => [cone(3, [.050 * s, 1.618, -.034], [.014 * s, 1.462, .022], .012, .010, { k: .022, m: PEAU })]), ell(3, [0, 1.520, .040], [.011, .014, .010], { k: .02, m: PEAU }),
  // crâne, mâchoire, menton, pommettes, arcades
  ell(4, [0, 1.676, -.014], [.0745, .094, .093], { k: .02, m: PEAU }), ell(4, [0, 1.612, .026], [.052, .060, .060], { k: .028, m: PEAU }), ell(4, [0, 1.567, .056], [.024, .019, .023], { k: .024, m: PEAU }),
  ...both(s => [ell(4, [.044 * s, 1.600, .004], [.016, .026, .030], { k: .022, m: PEAU }), ell(4, [.043 * s, 1.645, .054], [.021, .015, .022], { k: .022, m: PEAU }), ell(4, [.026 * s, 1.6875, .0705], [.024, .0075, .013], { k: .014, m: PEAU })]),
  // orbites, puis globes et paupières
  ...both(s => [ell(4, [.0315 * s, 1.6685, .0935], [.0175, .0105, .0165], { k: .012, sub: 1 })]),
  ...both(s => [ell(4, [.0312 * s, 1.6672, .0640], [.0140, .0128, .0132], { k: .003, m: PEAU, tard: 1 }), ell(4, [.0316 * s, 1.6730, .0668], [.0158, .0062, .0132], { k: .004, m: PEAU, tard: 1 }), ell(4, [.0312 * s, 1.6600, .0660], [.0145, .0045, .0115], { k: .005, m: PEAU, tard: 1 })]),
  // nez, narines, lèvres, sillon, oreilles
  cone(4, [0, 1.680, .0760], [0, 1.6400, .0985], .0068, .0092, { k: .012, m: PEAU }), ell(4, [0, 1.6350, .1015], [.0098, .0088, .0098], { k: .008, m: PEAU }), ...both(s => [ell(4, [.0112 * s, 1.6325, .0915], [.0066, .0068, .0088], { k: .006, m: PEAU })]),
  ell(4, [0, 1.6045, .0785], [.0215, .0045, .0100], { k: .006, m: PEAU }), ell(4, [0, 1.5950, .0765], [.0175, .0052, .0102], { k: .006, m: PEAU }), cone(4, [-.021, 1.5995, .0905], [.021, 1.5995, .0905], .0018, .0018, { k: .003, sub: 1 }), ell(4, [0, 1.5820, .0850], [.016, .0035, .006], { k: .008, sub: 1 }),
  ...both(s => [ell(4, [.0775 * s, 1.650, -.012], [.0080, .0290, .0175], { k: .007, m: PEAU }), ell(4, [.0850 * s, 1.655, -.007], [.0060, .0170, .0085], { k: .004, sub: 1 })]),
  // cheveux mouillés, courts sur les côtés, coiffés vers l'arrière
  ell(4, [0, 1.703, -.024], [.0835, .0850, .0970], { k: .012, m: CHEVEUX, hair: 1 }), ell(4, [0, 1.632, -.066], [.060, .078, .043], { k: .03, m: CHEVEUX, hair: 1 }), ell(4, [.010, 1.752, .020], [.052, .034, .052], { k: .02, m: CHEVEUX, hair: 1 }), ...meches(),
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
const smax = (a, b, k) => -smin(-a, -b, k);
// limite des cheveux : front, tempes, pattes, contour de l'oreille, nuque
const ligne = z => z > .050 ? 1.7265 : z > .018 ? mix(1.650, 1.7265, ss(.018, .050, z)) : z > -.036 ? mix(1.682, 1.650, ss(.004, .016, z)) : mix(1.572, 1.682, ss(-.060, -.036, z));
const ETAPE = p => p.tard ? 2 : p.sub ? 1 : 0, ORDRE = parts.slice().sort((a, b) => ETAPE(a) - ETAPE(b));
// sphère englobante : une forme à plus de 13 cm ne compte pas
for (const p of parts) { const c = p.t ? p.a : p.a.map((v, i) => (v + p.c[i]) / 2), r = p.t ? Math.max(...p.r) : Math.hypot(...p.a.map((v, i) => v - p.c[i])) / 2 + Math.max(p.ra, p.rb); p.g = [...c, (r + .13) ** 2]; }
function trois(x, y, z, detail) {
  let body = 1e3, cloth = 1e3, hair = 1e3; const tete = y > 1.43 && Math.abs(x) < .2;
  for (const p of ORDRE) { const g = p.g, gx = x - g[0], gy = y - g[1], gz = z - g[2]; if (gx * gx + gy * gy + gz * gz > g[3]) continue; const d = prim(p, x, y, z); if (p.hair) hair = smin(hair, d, p.k || .007); else if (p.cloth) cloth = smin(cloth, d, .03); else if (p.sub) body = smax(body, -d, p.k); else body = smin(body, d, p.k * 1.6); }
  if (tete && y > 1.5) { const ph = Math.atan2(x, y - 1.655), nu = ss(1.775, 1.715, y) * ss(-.045, -.088, z), rel = (u, v, k) => ((Math.abs(noise(u, v, 3)) - .30) * .0085 + (Math.abs(noise(u * 2.3 + 9, v * 1.4, 8)) - .30) * .0042) * k + (detail ? noise(u * 6.5, v * 1.8, 1) * .0011 + noise(u * 13, v * 2.4, 5) * .0005 : 0);
    hair += (nu < 1 ? (1 - nu) * rel(ph * 9 + z * 7, z * 24, 1) : 0) + (nu > 0 ? nu * rel(x * 74, y * 11, .55) : 0); hair += (1 - ss(-.006, .016, y - ligne(z) + .004 * noise(x * 120, 2, z * 120))) * .030; } else hair = 1e3;
  if (detail) { const wr = noise(x * 26 + y * 9, y * 34, z * 26) * .6 + noise(x * 55, y * 60 + x * 30, z * 55) * .4; cloth += wr * .0042; if (y > .98 && y < 1.44) body += (noise(x * 22, y * 40 + Math.abs(x) * 30, z * 22) * .0022); }
  return [body, cloth, hair];
}
function sdf(x, y, z, detail = false) { const [b, c, h] = trois(x, y, z, detail); return Math.min(smin(b, h, .003), smin(b, c, .004)); }
function material(x, y, z) {
  let bd = 1e3, m = PEAU, cd = 1e3; for (const p of parts) { if (p.sub) continue; const d = prim(p, x, y, z); if (p.hair) continue; if (p.cloth) cd = Math.min(cd, d); else if (d < bd) { bd = d; m = p.m; } }
  if (y > 1.5) { const [b, , h] = trois(x, y, z, false); if (h < b + .0008) return CHEVEUX; } if (cd < .012 && cd < bd + .006 && y > .60) return SHORT; if (m === SHORT) return y > 1.0 ? LYCRA : SHORT; if (y > 1.40 && y < 1.53 && Math.abs(x) < .12) return LYCRA; return m;
}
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
const V = [], T = [], FIN = [];
// maille une boîte à la finesse voulue ; « garde » dit quels sommets y restent (la tête et les mains sont plus fines, avec un léger recouvrement)
function maille(H, mn, mx, garde, f) {
  const n = mn.map((v, i) => Math.ceil((mx[i] - v) / H)), F = new Float32Array(n[0] * n[1] * n[2]).fill(1), id = (i, j, k) => (k * n[1] + j) * n[0] + i, st = 4, map = new Int32Array(F.length).fill(-1);
  for (let k = 0; k < n[2]; k += st) for (let j = 0; j < n[1]; j += st) for (let i = 0; i < n[0]; i += st) { const d = sdf(mn[0] + (i + 1.5) * H, mn[1] + (j + 1.5) * H, mn[2] + (k + 1.5) * H), far = Math.abs(d) > H * 6.5 + .006; for (let c = k; c < Math.min(k + st, n[2]); c++) for (let b = j; b < Math.min(j + st, n[1]); b++) for (let a = i; a < Math.min(i + st, n[0]); a++) F[id(a, b, c)] = far ? d : sdf(mn[0] + a * H, mn[1] + b * H, mn[2] + c * H); }
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    let c = 0, sx = 0, sy = 0, sz = 0, s0 = 0; const v = []; for (let q = 0; q < 8; q++) { v[q] = F[id(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]; if (v[q] < 0) s0++; } if (s0 === 0 || s0 === 8) continue;
    for (const [a, b] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]) if ((v[a] < 0) !== (v[b] < 0)) { const t = v[a] / (v[a] - v[b]); sx += mix(a & 1, b & 1, t); sy += mix((a >> 1) & 1, (b >> 1) & 1, t); sz += mix(a >> 2, b >> 2, t); c++; }
    const p = [mn[0] + (i + sx / c) * H, mn[1] + (j + sy / c) * H, mn[2] + (k + sz / c) * H]; if (!garde(p)) continue; map[id(i, j, k)] = V.length; V.push(p); FIN.push(f);
  }
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) { const a = F[id(i, j, k)] < 0;
    const q = (A, B2, C, D, f) => { if (A < 0 || B2 < 0 || C < 0 || D < 0) return; f ? T.push(A, B2, C, A, C, D) : T.push(A, C, B2, A, D, C); };
    if (a !== F[id(i + 1, j, k)] < 0) q(map[id(i, j - 1, k - 1)], map[id(i, j, k - 1)], map[id(i, j, k)], map[id(i, j - 1, k)], a);
    if (a !== F[id(i, j + 1, k)] < 0) q(map[id(i - 1, j, k - 1)], map[id(i - 1, j, k)], map[id(i, j, k)], map[id(i, j, k - 1)], a);
    if (a !== F[id(i, j, k + 1)] < 0) q(map[id(i - 1, j - 1, k)], map[id(i, j - 1, k)], map[id(i, j, k)], map[id(i - 1, j, k)], a); }
}
console.time('maillage');
maille(.0080, [-.90, -.02, -.20], [.90, 1.84, .40], p => !(p[1] > 1.532 && Math.abs(p[0]) < .2) && Math.abs(p[0]) < .686, .003);
maille(.0038, [-.105, 1.49, -.150], [.105, 1.815, .125], p => p[1] > 1.502, .0015);
for (const s of [1, -1]) maille(.0046, s > 0 ? [.65, 1.08, .06] : [-.92, 1.08, .06], s > 0 ? [.92, 1.32, .40] : [-.65, 1.32, .40], p => Math.abs(p[0]) > .656, .0022);
console.timeEnd('maillage'); console.log('sommets', V.length, 'triangles', T.length / 3);
// projection sur la surface, normales détaillées, poids, matière
const NB = BONES.length, N = V.length, buf = Buffer.alloc(12 + N * 20 + T.length * (N > 65535 ? 4 : 2)); buf.writeUInt32LE(N, 0); buf.writeUInt32LE(T.length, 4); buf.writeUInt32LE(NB, 8); let o = 12;
for (let vi = 0; vi < N; vi++) { const p = V[vi];
  const e = .0025; for (let it = 0; it < 2; it++) { const d = sdf(...p), g = [sdf(p[0] + e, p[1], p[2]) - sdf(p[0] - e, p[1], p[2]), sdf(p[0], p[1] + e, p[2]) - sdf(p[0], p[1] - e, p[2]), sdf(p[0], p[1], p[2] + e) - sdf(p[0], p[1], p[2] - e)], l = Math.hypot(...g) || 1; if (Math.abs(d) < .0078) for (let a = 0; a < 3; a++) p[a] -= g[a] / l * d * .8; }
  const f = FIN[vi], g = [sdf(p[0] + f, p[1], p[2], true) - sdf(p[0] - f, p[1], p[2], true), sdf(p[0], p[1] + f, p[2], true) - sdf(p[0], p[1] - f, p[2], true), sdf(p[0], p[1], p[2] + f, true) - sdf(p[0], p[1], p[2] - f, true)], l = Math.hypot(...g) || 1;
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
