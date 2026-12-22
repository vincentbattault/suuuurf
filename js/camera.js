// Caméra : poursuite souple, passage dans le tube, plan large en l'air, plans de cinéma pour l'accueil.
import { THREE, clamp, mix, damp, sstep } from './core.js';
import { U_TROUGH, U_LIP0, U_TIP } from './wave.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export class Rig {
  constructor() { this.cam = new THREE.PerspectiveCamera(60, 1, .15, 20000); this.eye = V(-7, 4, -6); this.look = V(5, 2, 0); this.fov = 60; this.tb = 0; this.shake = 0; this.bank = 0; this.t = 0; this.snap = true; this.shot = 0; this.side = 0; this.ve = V(); this.vl = V(); this.vf = 0; this.sg = 0; this.ld = 1; this.hd = 0; }
  // suivi sans à-coup : ressort critique, la vitesse de la caméra reste continue
  suit(o, vit, but, T, dt) { const w = 2 / T, x = w * dt, e = 1 / (1 + x + .48 * x * x + .235 * x * x * x); for (const a of ['x', 'y', 'z']) { const c = o[a] - but[a], t = (vit[a] + w * c) * dt; vit[a] = (vit[a] - w * t) * e; o[a] = but[a] + (c + t) * e; } }
  // niveau de l'eau autour de la caméra, moyenné : la face seule, pas le plafond du tube
  eau(w, X, z) { let m = 0, s = 0; for (const [dx, dz, k] of [[0, 0, 2], [-.9, 0, 1], [.9, 0, 1], [0, .7, 1.5], [0, -.7, 1]]) { const h = this.face(w, X + dx, z + dz); m += k * h; s += k; } return m / s; }
  face(w, X, z) { const p = _p, r = _r; w.at(X, 0, r); if (z <= r[0]) return 0; for (let i = 1; i <= 24; i++) { w.at(X, U_LIP0 * i / 24, p); if (p[0] >= z) return Math.max(0, mix(r[1], p[1], clamp((z - r[0]) / Math.max(p[0] - r[0], 1e-4), 0, 1))); if (p[0] < r[0] - .02) return Math.max(0, p[1]); r[0] = p[0]; r[1] = p[1]; } return Math.max(0, r[1]); }
  axis(w, X) { const p = [0, 0, 0]; let y = 0, z = 0; const us = [U_TROUGH, mix(U_TROUGH, U_LIP0, .5), U_LIP0, mix(U_LIP0, U_TIP, .6)]; for (const u of us) { w.at(X, u, p); y += p[1]; z += p[0]; } return [y / 4, z / 4]; }
  update(dt, w, pl, mode) {
    this.t += dt; const p = pl.pos, X = pl.X, H = w.heightAt(X), e = _e, l = _l; let fov, k = 5.5, kl = 9; const p3 = [0, 0, 0];
    if (mode === 'accueil') {
      const c = this.shot % 4, s = this.t; k = 2.2; kl = 3;
      if (c === 0) { e.set(-6.2, p.y + 1.4, p.z - 6.6); l.set(2.6, 2.9, p.z + 2.0); fov = 60; } else if (c === 1) { e.set(15 - 1.2 * Math.sin(s * .2), 1.9, p.z - 9); l.set(-3, 2.5, p.z + 1); fov = 48; } else if (c === 2) { e.set(4, 7.5, p.z - 17); l.set(-1, 2.2, p.z + 1); fov = 42; } else { e.set(-7, 2.4, p.z - 9); l.set(9, 2.6, p.z + 1); fov = 58; }
    } else if (pl.mode === 'chute') { const b = pl.bp; e.set(-4.6, Math.max(2.2, b.y + 2.6), Math.min(b.z, 0) - 6.5); l.set(1.5, Math.max(b.y, .3), b.z); fov = 60; k = 2.2; kl = 4; }
    else {
      const sp = clamp((pl.V - 7) / 9, 0, 1), air = pl.mode === 'air' && !pl.air?.hop ? 1 : 0; this.airB = damp(this.airB || 0, air, 3.2, dt); const A = this.airB;
      // la caméra se fait distancer à l'accélération, rattrape au freinage, et regarde où le surfeur va
      this.sg = damp(this.sg, pl.mode === 'ride' ? clamp((pl.surge || 0) / 7, -1, 1) : 0, 3.2, dt); this.ld = damp(this.ld, pl.mode === 'ride' ? pl.gload : 1, 5, dt); this.hd = damp(this.hd, clamp(pl.th + .22 * (pl.om || 0), -1.1, 1.1), 5.5, dt); const sg = this.sg, hd = this.hd;
      const back = mix(3.9, 4.7, sp) + 1.4 * A + .55 * sg; e.set(-back, p.y + mix(1.30, 1.6, sp) - .35 * A - .16 * (this.ld - 1) - .22 * hd * (1 - A), p.z - mix(4.3, 5.0, sp) - 1.6 * A - .25 * Math.abs(hd)); if (p.y < 1.8) e.y += (1.8 - p.y) * .18;
      l.set(2.1 - 1.2 * A, p.y + 1.10 + .34 * hd - .30 * A, p.z + 1.15 + .70 * hd - .4 * A); fov = 60 + 8 * sp + 2 * A + 3.2 * sg;
      // hors du tube : jamais derrière le rideau
      w.at(X + e.x, U_TIP, p3); const lim = p3[0] - 1.5; const q = w.q(X + e.x); const out = sstep(.2, -.9, q); e.z = Math.min(e.z, mix(e.z, lim, out)); this.tb = damp(this.tb, pl.tube > .35 && pl.mode === 'ride' ? 1 : 0, pl.tube > .35 ? 2.4 : 3, dt); const T = sstep(0, 1, this.tb);
      if (T > 0) { const bx = -2.9, [ay, az] = this.axis(w, X + bx); const te = _v.set(bx, clamp(mix(ay, p.y + .9, .45), .8, H * .7), mix(az, p.z - .35, .4)); e.lerp(te, T); const [y2, z2] = this.axis(w, X + 7); l.lerp(_v2.set(7, mix(y2, p.y + .7, .6), mix(z2, p.z, .35)), T); fov = mix(fov, 80, T); k = mix(k, 10, T); }
    }
    // au-dessus de l'eau : la hauteur minimale est lissée elle aussi, sinon la caméra saute quand elle croise la lèvre
    const eau = this.eau(w, X + this.eye.x, this.eye.z), but = clamp(eau + .60 - e.y, 0, 3.2) * (1 - sstep(0, .6, this.tb)); if (this.snap) { this.lift = but; this.vL = 0; } else { const c = this.lift - but, om = 9, t = (this.vL + om * c) * dt, x = om * dt, ee = 1 / (1 + x + .48 * x * x + .235 * x * x * x); this.vL = (this.vL - om * t) * ee; this.lift = but + (c + t) * ee; } e.y += this.lift;
    if (this.snap) { this.eye.copy(e); this.look.copy(l); this.fov = fov; this.ve.set(0, 0, 0); this.vl.set(0, 0, 0); this.snap = false; } else { this.suit(this.eye, this.ve, e, 1.75 / k, dt); this.suit(this.look, this.vl, l, 1.75 / kl, dt); this.fov = damp(this.fov, fov, 3.5, dt); }

    this.shake = damp(this.shake, 0, 3.4, dt); const vt = pl.mode === 'ride' && mode !== 'accueil' ? clamp((pl.V - 9) / 7, 0, 1) : 0, s = this.shake * .10 + .008 + .010 * vt, t = this.t; const c = this.cam; c.position.copy(this.eye); c.position.x += s * Math.sin(t * 23.1) * .6 + .02 * Math.sin(t * 1.3); c.position.y += s * Math.sin(t * 19.7 + 1) + .025 * Math.sin(t * 1.7); this.bank = damp(this.bank, mode === 'accueil' ? 0 : -pl.turn * .085, 4.5, dt); c.up.set(0, 1, 0); c.lookAt(this.look); c.rotateZ(this.bank + s * .12 * Math.sin(t * 17)); const asp = c.aspect; c.fov = asp < 1 ? Math.min(100, this.fov * 1.35) : this.fov; c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
}
const _p = [0, 0, 0], _r = [0, 0, 0], _e = V(), _l = V(), _v = V(), _v2 = V();
