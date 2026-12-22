// Caméra : poursuite souple, passage dans le tube, plan large en l'air, plans de cinéma pour l'accueil.
import { THREE, clamp, mix, damp, sstep } from './core.js';
import { U_TROUGH, U_LIP0, U_TIP } from './wave.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export class Rig {
  constructor() { this.cam = new THREE.PerspectiveCamera(60, 1, .15, 20000); this.eye = V(-7, 4, -6); this.look = V(5, 2, 0); this.fov = 60; this.tb = 0; this.shake = 0; this.bank = 0; this.t = 0; this.snap = true; this.shot = 0; this.side = 0; }
  axis(w, X) { const p = [0, 0, 0]; let y = 0, z = 0; const us = [U_TROUGH, mix(U_TROUGH, U_LIP0, .5), U_LIP0, mix(U_LIP0, U_TIP, .6)]; for (const u of us) { w.at(X, u, p); y += p[1]; z += p[0]; } return [y / 4, z / 4]; }
  update(dt, w, pl, mode) {
    this.t += dt; const p = pl.pos, X = pl.X, H = w.heightAt(X), e = _e, l = _l; let fov, k = 5.5, kl = 9; const p3 = [0, 0, 0];
    if (mode === 'accueil') {
      const c = this.shot % 4, s = this.t; k = 2.2; kl = 3;
      if (c === 0) { e.set(-6.2, p.y + 1.4, p.z - 6.6); l.set(2.6, 2.9, p.z + 2.0); fov = 60; } else if (c === 1) { e.set(15 - 1.2 * Math.sin(s * .2), 1.9, p.z - 9); l.set(-3, 2.5, p.z + 1); fov = 48; } else if (c === 2) { e.set(4, 7.5, p.z - 17); l.set(-1, 2.2, p.z + 1); fov = 42; } else { e.set(-7, 2.4, p.z - 9); l.set(9, 2.6, p.z + 1); fov = 58; }
    } else if (pl.mode === 'chute') { const b = pl.bp; e.set(-4.6, Math.max(2.2, b.y + 2.6), Math.min(b.z, 0) - 6.5); l.set(1.5, Math.max(b.y, .3), b.z); fov = 60; k = 2.2; kl = 4; }
    else {
      const sp = clamp((pl.V - 7) / 9, 0, 1), air = pl.mode === 'air' && !pl.air?.hop ? 1 : 0; this.airB = damp(this.airB || 0, air, 3.2, dt); const A = this.airB;
      const back = mix(4.0, 4.7, sp) + 1.4 * A; e.set(-back, p.y + mix(1.35, 1.6, sp) - .35 * A, p.z - mix(4.4, 5.0, sp) - 1.6 * A); if (p.y < 1.8) e.y += (1.8 - p.y) * .18;
      const hd = clamp(pl.th, -.9, .9); l.set(2.1 - 1.2 * A, p.y + 1.12 + .15 * hd - .30 * A, p.z + 1.15 + .4 * hd - .4 * A); fov = 60 + 7 * sp + 2 * A;
      // hors du tube : jamais derrière le rideau
      w.at(X + e.x, U_TIP, p3); const lim = p3[0] - 1.5; const q = w.q(X + e.x); const out = sstep(.2, -.9, q); e.z = Math.min(e.z, mix(e.z, lim, out)); this.tb = damp(this.tb, pl.tube > .35 && pl.mode === 'ride' ? 1 : 0, pl.tube > .35 ? 2.4 : 3, dt); const T = sstep(0, 1, this.tb);
      if (T > 0) { const bx = -2.9, [ay, az] = this.axis(w, X + bx); const te = _v.set(bx, clamp(mix(ay, p.y + .9, .45), .8, H * .7), mix(az, p.z - .35, .4)); e.lerp(te, T); const [y2, z2] = this.axis(w, X + 7); l.lerp(_v2.set(7, mix(y2, p.y + .7, .6), mix(z2, p.z, .35)), T); fov = mix(fov, 80, T); k = mix(k, 10, T); }
    }
    if (this.snap) { this.eye.copy(e); this.look.copy(l); this.fov = fov; this.snap = false; } else { const f = (a, b, kk) => damp(a, b, kk, dt); this.eye.set(f(this.eye.x, e.x, k), f(this.eye.y, e.y, k * .8), f(this.eye.z, e.z, k)); this.look.set(f(this.look.x, l.x, kl), f(this.look.y, l.y, kl * .75), f(this.look.z, l.z, kl)); this.fov = f(this.fov, fov, 3.5); }
    // jamais sous l'eau
    if (this.tb < .5) { const g = Math.max(w.top(X + this.eye.x, this.eye.z), 0) + .55; if (this.eye.y < g && g < 4.5) this.eye.y = damp(this.eye.y, g, 20, dt); }
    this.shake = damp(this.shake, 0, 3.4, dt); const s = this.shake * .10 + .008, t = this.t; const c = this.cam; c.position.copy(this.eye); c.position.x += s * Math.sin(t * 23.1) * .6 + .02 * Math.sin(t * 1.3); c.position.y += s * Math.sin(t * 19.7 + 1) + .025 * Math.sin(t * 1.7); this.bank = damp(this.bank, mode === 'accueil' ? 0 : -pl.turn * .055, 4, dt); c.up.set(0, 1, 0); c.lookAt(this.look); c.rotateZ(this.bank + s * .12 * Math.sin(t * 17)); const asp = c.aspect; c.fov = asp < 1 ? Math.min(100, this.fov * 1.35) : this.fov; c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
}
const _e = V(), _l = V(), _v = V(), _v2 = V();
