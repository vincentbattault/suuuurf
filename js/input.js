// Clavier (flèches, WASD/ZQSD) et trackpad : le pointeur dirige, le clic fait décoller et attraper la planche.
import { clamp } from './core.js';
export class Input {
  constructor(el, on) {
    this.k = new Set(); this.mx = 0; this.my = 0; this.mouse = false; this.mdown = false; this.on = on; this.x = 0; this.up = this.down = this.jump = false; const K = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', Space: 'j' };
    addEventListener('keydown', e => { if (e.metaKey || e.ctrlKey || e.altKey) return; const a = K[e.code]; if (a) { if (!e.target.closest?.('button') || a !== 'j') e.preventDefault(); if (!this.k.has(a)) { this.k.add(a); on('press', a); } this.mouse = false; } else if (!e.repeat) on('key', e.code, e); });
    addEventListener('keyup', e => { const a = K[e.code]; if (a) this.k.delete(a); }); addEventListener('blur', () => { this.k.clear(); this.mdown = false; on('blur'); });
    let travel = 0; el.addEventListener('pointermove', e => { travel += Math.abs(e.movementX) + Math.abs(e.movementY); this.mx = e.clientX / innerWidth * 2 - 1; this.my = e.clientY / innerHeight * 2 - 1; if (travel > 60 || e.pointerType === 'touch') { this.mouse = true; travel = 0; } });
    el.addEventListener('pointerdown', e => { this.mx = e.clientX / innerWidth * 2 - 1; this.my = e.clientY / innerHeight * 2 - 1; this.mouse = true; this.mdown = true; on('press', 'j'); }); addEventListener('pointerup', () => this.mdown = false); el.addEventListener('contextmenu', e => e.preventDefault());
  }
  read() {
    const k = this.k; let x = (k.has('r') ? 1 : 0) - (k.has('l') ? 1 : 0); if (this.mouse && !x) { const a = Math.abs(this.mx), z = .10; x = a < z ? 0 : Math.sign(this.mx) * clamp((a - z) / .42, 0, 1); x *= .55 + .45 * Math.abs(x); }
    this.x = x; const my = this.mouse ? this.my : 0; this.up = k.has('u') || my < -.62; this.down = k.has('d') || my > .66; this.jump = k.has('j') || this.mdown; return this;
  }
}
// pilote automatique : anime l'accueil et sert aux essais
export class Pilot {
  constructor() { this.x = 0; this.up = this.down = this.jump = false; this.goal = 1; this.t = 0; this.spin = 0; this.plan = 0; }
  read(pl, dt = .016) {
    this.t += dt; const q = pl.f.q ?? 1, hn = pl.hn; this.up = this.down = this.jump = false;
    if (pl.mode === 'air') { const a = pl.air; if (a.t < .05) this.spin = a.hop ? 0 : [0, 1, -1, 1][this.plan++ % 4]; this.x = a.t < a.T * .52 ? this.spin : 0; this.jump = a.t > .3 && a.t < a.T * .62 && this.plan % 2 === 0; return this; }
    if (this.goal > 0 && hn > (this.plan % 3 === 1 ? .80 : 1.2)) { this.goal = -1; this.plan++; } if (this.goal > 0 && pl.th < -.4 && hn > .7) this.goal = -1; if (this.goal > 0 && pl.landT < .1) this.goal = -1; if (this.goal < 0 && (hn < .16)) this.goal = 1; const tgt = this.goal > 0 ? (hn > .4 ? 1.15 : .8) : -.85; this.x = clamp((tgt - pl.th) * 1.6, -1, 1); if (this.goal > 0 && hn < .5) this.up = true; if (q > 2.3) this.down = true; if (q < -.4) { this.x = 0; this.up = true; } if (this.goal > 0 && hn > .7) this.jump = hn < .84; return this;
  }
}
