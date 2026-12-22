// Cadence : garde un rythme régulier. La finesse de l'image est étalonnée au chargement, puis ne bouge que si des
// images sautent vraiment. Rien n'est réalloué en cours de partie : on dessine dans une partie plus ou moins grande de l'image.
import { clamp } from './core.js';
export class Pace {
  constructor(R) { this.gl = R.getContext(); this.k = 1; this.min = .55; this.P = 1 / 60; this.iv = []; this.late = 0; this.calm = 0; this.hold = 4; this.cool = 0; this.same = 0; this.rose = false; this.cost = 0; }
  reset(t = .6) { this.iv.length = 0; this.late = 0; this.same = 0; this.cool = Math.max(this.cool, t); }
  // période de l'écran puis coût réel d'une image -> finesse de départ
  async calibrate(draw, known) {
    const T = []; let l = 0; await new Promise(done => { const t = n => { if (l) T.push(n - l); l = n; T.length < 14 ? requestAnimationFrame(t) : done(); }; requestAnimationFrame(t); setTimeout(done, 700); });
    if (T.length > 6) this.P = clamp(T.sort((a, b) => a - b)[T.length >> 1] / 1000, .0038, .034);
    const gl = this.gl, px = new Uint8Array(4), sync = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }; for (let i = 0; i < 6; i++) draw(); sync(); const t = performance.now(); for (let i = 0; i < 8; i++) draw(); sync();
    this.cost = (performance.now() - t) / 8000; const goal = this.P * .64, fixed = this.cost * .5; this.k = clamp(Math.sqrt(Math.max(.01, goal - fixed) / Math.max(this.cost - fixed, 1e-5)), this.min, 1); if (known) this.k = Math.min(this.k, clamp(known + .08, this.min, 1));
  }
  // intervalle brut entre deux images -> pas de temps régulier
  step(raw) {
    if (this.cool > 0) this.cool -= raw; else if (raw < .1) { this.iv.push(raw); if (this.iv.length >= 40) this.judge(); }
    const n = Math.max(1, Math.round(raw / this.P)), t = n * this.P; return Math.min(Math.abs(raw - t) < this.P * .3 ? t : raw, .05);
  }
  judge() {
    const s = this.iv.slice().sort((a, b) => a - b), m = s[20], P = this.P; this.iv.length = 0; if (m < P * .97 && m > .0035) this.P = m; this.late = s.filter(v => v > P * 1.55).length / s.length;
    // rythme plus lent mais parfaitement régulier : c'est l'écran qui a changé, pas la charge
    if (m > P * 1.3 && s[36] - s[4] < m * .16) { if (++this.same === 1) this.k0 = this.k; if (this.same > 3) { this.P = m; this.k = this.k0; this.reset(); return; } } else this.same = 0;
    if (this.late > .05) { this.calm = 0; if (this.rose) this.hold = Math.min(90, this.hold * 2.5); this.rose = false; this.k = Math.max(this.min, this.k * (this.late > .3 ? .84 : .92)); }
    else { this.calm += 40 * P; if (this.calm > this.hold && this.k < 1) { this.k = Math.min(1, this.k * 1.10); this.calm = 0; this.rose = true; } }
  }
}
