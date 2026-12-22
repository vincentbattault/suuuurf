// Physique de la glisse, figures et score.
// Le surfeur vit sur la face, dans le repère de la vague : X le long de la crête, u le long de la section.
import { THREE, clamp, mix, damp, sstep, wrapPi, rnd } from './core.js';
import { U_TROUGH, U_LIP0, U_TIP, U_CREST, FLOW } from './wave.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), PI = Math.PI;
const U_TOP = U_CREST - .01, G0 = 9.81, GAIR = 8.8;

export class Player {
  constructor(wave, ev) { this.w = wave; this.ev = ev; this.f = {}; this.pos = V(); this.quat = Q(); this.vel = V(); this.nrm = V(0, 1, 0); this.zen = false; this.best = 0; this.reset(); }
  reset() {
    const w = this.w; w.reset(); this.mode = 'depart'; this.t = 0; this.X = 0; w.xb = -13; w.H0 = 5.2; this.u = U_LIP0 * .93; this.V = 5; this.th = -.15; this.psi = this.th; this.turn = 0; this.steer = 0; this.vX = 8;
    this.crouch = .4; this.pump = 0; this.tube = 0; this.tubeT = 0; this.score = 0; this.combo = 0; this.comboT = 0; this.air = null; this.airK = 0; this.grab = ''; this.spinV = 0; this.revert = 0; this.roll = 0; this.fallT = 0; this.load = 0; this.gload = 1; this.lastV = V(); this.top = 0; this.dist = 0; this.tricks = 0; this.longTube = 0; this.maxAir = 0; this.hist = []; this.idle = 0; this.cut = 0; this.paddle = 1; this.flipV = 0; this.wob = 0; this.hn = .8; this.slide = 0; this.landT = 9; this.sunk = false; this.bot = 0; this.stall = 0; this.vp = undefined; this.om = 0; this.bdx = 0; this.fakie = false; this.vel.set(0, 0, 0);
    this.place();
  }
  frame() { return this.w.frame(this.X, this.u, this.f); }
  get sens() { return this.fakie ? -1 : 1; }   // 1 : nez devant, -1 : fakie, l'arrière de la planche mène
  orient(f, th, roll, out) {      // planche dans la direction th de la face, dessus = normale
    const s = this.sens, n = _a.copy(f.ex).multiplyScalar(s * Math.cos(th)).addScaledVector(f.eu, s * Math.sin(th)), up = _b.copy(f.n), r = _c.crossVectors(n, up).normalize();
    _m.makeBasis(n, up, r); out.setFromRotationMatrix(_m); return out.multiply(_q.setFromAxisAngle(_x, roll * s)).multiply(_q2.setFromAxisAngle(_z, s * (.045 + clamp(this.V - 9, 0, 6) * .004)));
  }
  place() { const f = this.frame(); this.pos.set(0, f.y, f.z).addScaledVector(f.n, .055); this.nrm.copy(f.n); this.orient(f, this.th, this.roll, this.quat); }
  add(name, pts, o = {}) {
    if (this.zen && !o.always) { this.ev.trick?.(name, 0, 0, o); return; }
    const same = this.hist.slice(-3).filter(n => n === name).length; pts = Math.round(pts * [1, .7, .5, .35][same] / 10) * 10; this.hist.push(name);
    this.combo = Math.min(10, this.combo + 1); this.comboT = 5.2; const m = 1 + (this.combo - 1) * .25; const g = Math.round(pts * m); this.score += g; this.tricks++; this.ev.trick?.(name, g, m, o);
  }
  step(dt, inp) {
    this.t += dt; const n = Math.max(1, Math.ceil(dt / .0085)); for (let i = 0; i < n; i++) this.sub(dt / n, inp);
    if (this.mode !== 'chute') { if (this.combo) { this.comboT -= dt; if (this.comboT <= 0) this.combo = 0; } }
  }
  sub(dt, inp) {
    const w = this.w; w.t += dt; if (this.mode === 'chute') { this.falling(dt); return; }
    // la vague grossit au fil du ride et les sections tubulaires s'ouvrent
    w.H0 = damp(w.H0, 5.2 + 1.9 * sstep(10, 110, this.t), .4, dt); w.hollowBias = mix(-.12, .16, sstep(5, 70, this.t));
    this.steer = damp(this.steer, inp.x, inp.x ? 11 : 9, dt); this.pump = damp(this.pump, inp.up ? 1 : 0, 7, dt); this.landT += dt; const stall = inp.down ? 1 : 0; this.stall = damp(this.stall || 0, stall, 6, dt);
    if (this.mode === 'air') this.fly(dt, inp); else this.ride(dt, inp);
    // le déferlement suit : il pousse quand on traîne, attend un peu quand on est en difficulté
    const p = this.X - w.xb, H = w.heightAt(this.X), pq = p / H; let vp = 8.6 + (p - 5.2) * .62; const ride = this.mode === 'ride', low = ride && this.hn < .1 && this.steer < -.3; if (this.mode === 'depart') vp = this.V * .8 + (p - 7) * .8; vp = clamp(vp, this.mode === 'air' ? 5 : low ? 8.8 : 6.4, 15 + Math.max(0, p - 25));
    // freiner appelle le tube : la lèvre vient couvrir le surfeur, de plus en plus profond
    if (ride && this.stall > .05) { const goal = -(1.0 + .13 * this.tubeT) * H; vp = mix(vp, clamp(this.vX + clamp((p - goal) * .95, -2.5, 6.5), 3, 17), this.stall); }
    if (ride) vp = mix(Math.min(vp, this.vX * .55 + 1.2), vp, sstep(-2, 5.5, this.vX));      /* un cutback laisse le temps de revenir */ if (pq < -1.4 && this.stall < .4 && !low) vp = mix(vp, Math.min(vp, this.vX - 2.6), sstep(-1.4, -2.1, pq)); if (this.zen && pq < -.2) vp = Math.min(vp, this.vX - .3); this.vp = damp(this.vp ?? vp, vp, vp < (this.vp ?? vp) ? 7 : 3, dt); w.xb += this.vp * dt;
    this.dist = Math.max(this.dist, this.X);
  }
  ride(dt, inp) {
    const f = this.frame(), slope = Math.max(0, f.eu.y), H = f.H, hc = Math.max(this.w.at(this.X, U_TOP, _p)[1], H * .3), hn = f.y / hc; this.hn = hn; const q = f.q, uM = mix(U_LIP0, U_TIP - .004, sstep(-.35, .6, q)), dep = this.mode === 'depart';
    if (dep) { this.paddle = clamp(1 - (this.t - .55) / .75, 0, 1); if (this.t > 1.5) this.mode = 'ride'; }
    const s = dep ? 0 : this.steer, a = Math.abs(s);
    // ---- cap : on braque, ou la planche retrouve seule une ligne au milieu de la face
    const flat = sstep(U_TROUGH + .025, U_TROUGH - .03, this.u); let om = s * (2.75 + .06 * clamp(this.V - 9, 0, 6)) * (1 + .5 * flat * (s > 0 ? 1 : 0));
    const want = this.tube > .3 ? .33 : .45, auto = clamp((want - hn) * 1.5, -.52, .62) - (dep ? .35 : 0); const k = (1 - sstep(.05, .5, a)) * (Math.abs(this.th) > 1.7 ? 3.2 : 1.9); om += (auto - this.th) * k;
    if (flat > 0 && this.th < 0 && s <= 0) om += flat * 3.4 * (-this.th + .25);                    // le creux renvoie vers la face
    const lipZone = sstep(.74, .90, hn); let launch = false;
    const vs = this.V * Math.sin(this.psi);
    if (this.th > 0 && lipZone > 0 && q > -.6) { launch = this.u > uM * .972 && vs > 3.0 && s > -.3; if (!launch) om -= lipZone * (2.5 + 5.5 * Math.max(0, Math.sin(this.th))) * (s < 0 ? 1.5 : 1); }
    if (q < -.35 && hn > .50 && this.th > -.2) om -= (hn - .50) * 13;                              // sous la lèvre, on reste bas
    this.om = damp(this.om || 0, om, 13, dt); const prev = this.th; this.th = clamp(this.th + this.om * dt, -2.75, 2.75);
    const grip = mix(8.5, 3.6, clamp(this.stall * .7 + sstep(1.9, 3.2, Math.abs(this.om)) * .5, 0, 1)); this.psi += wrapPi(this.th - this.psi) * (1 - Math.exp(-grip * dt)); this.slide = damp(this.slide, wrapPi(this.th - this.psi), 12, dt);
    // ---- vitesse
    const power = slope * mix(1, .75, sstep(3.5, 7, q)); let Vt = 7.6 + 3.9 * power + 2.6 * this.pump * (.4 + slope) - 5.2 * this.stall; if (this.tube > .3) Vt += .7;
    let acc = -G0 * .92 * slope * Math.sin(this.psi) + (Vt - this.V) * (this.stall > .3 ? 1.5 : this.V < Vt ? .62 : .20) - Math.abs(this.om) * .10 * this.V * .5 - flat * (s < -.3 ? .24 : .10) * this.V; if (q < -2.2) acc -= 4 * sstep(-2.2, -3.2, q);
    this.V = clamp(this.V + acc * dt, 3.4, 19.5);
    // ---- déplacement sur la surface
    const D = _a.copy(f.ex).multiplyScalar(this.V * Math.cos(this.psi)).addScaledVector(f.eu, this.V * Math.sin(this.psi)); const dx = D.x; const du = (D.dot(f.eu) - dx * f.tx.dot(f.eu)) / Math.max(f.lu, .5);
    this.vX = damp(this.vX, dx, 6, dt); this.X += dx * dt; this.u = clamp(this.u + du * dt, U_TROUGH * .62, uM * .99); if (this.u >= uM * .988 && !launch) this.psi = Math.min(this.psi, 0);
    _v.copy(D); const gl = _v.clone().sub(this.vel).divideScalar(Math.max(dt, 1e-3)); this.gload = damp(this.gload, clamp(1 + (gl.dot(f.n) + G0 * 0) / 12, -.3, 3), 7, dt); this.vel.copy(D);
    // ---- tube
    const inT = q < -.30 && q > -3.6 && f.hol > .28 && this.u < U_LIP0 * .97 && hn > .07 && Math.abs(this.th) < 1.25; const deep = inT ? sstep(-.25, -.7, q) : 0; this.tube = damp(this.tube, deep, deep > this.tube ? 6 : 4, dt);
    if (inT && q < -.45) { this.tubeT += dt; if (this.tubeT > .5 && !this.zen) { this.score += dt * 420 * (1 + .25 * this.combo) * mix(.7, 1.6, sstep(-.6, -2, q)); this.comboT = Math.max(this.comboT, 3); this.ev.tube?.(this.tubeT, q); } } else if (this.tubeT > 0 && q > -.25) { if (this.tubeT > .7) { this.add(this.tubeT > 4.5 ? 'Tube interminable' : this.tubeT > 2.4 ? 'Gros tube' : 'Tube', 350 + this.tubeT * 260, { kind: 'tube', t: this.tubeT }); this.longTube = Math.max(this.longTube, this.tubeT); this.ev.spit?.(); } this.tubeT = 0; this.ev.tube?.(0); }
    // ---- figures de carve
    if (this.th > .5 && hn > .5) this.top = 1; if (this.top && this.th < -.22) { if (lipZone > .02 || hn > .66) { if (hn > .78) { this.add(this.V > 10.5 ? 'Snap radical' : 'Off the lip', 260 + this.V * 14, { kind: 'snap' }); this.ev.snap?.(1); } else if (hn > .62) { this.add('Roller', 170 + this.V * 8, { kind: 'snap' }); this.ev.snap?.(.6); } } this.top = 0; } if (hn < .3) this.top = 0;
    if (Math.abs(this.th) > 1.95) this.cut = Math.max(this.cut, Math.abs(this.th)); if (this.cut && Math.abs(this.th) < .8) { this.add(this.cut > 2.5 ? 'Roundhouse' : 'Cutback', 240 + (this.cut - 1.9) * 260, { kind: 'cut' }); this.cut = 0; }
    if (hn < .16 && this.th < -.1) this.bot = 1; if (this.bot && this.th > .75) { this.bot = 0; if (this.V > 12) this.add('Bottom turn', 90 + this.V * 5, { kind: 'carve' }); }
    // ---- pose
    const tl = clamp(this.om / 2.6, -1, 1) * clamp(this.V / 9, .4, 1.15); this.turn = damp(this.turn, clamp(tl, -1, 1), 9, dt); this.roll = damp(this.roll, clamp(tl * .62 + this.slide * .15, -.8, .8), 10, dt);
    if (inp.jump) this.load = Math.min(1, this.load + dt * 2.6); this.crouch = damp(this.crouch, clamp(.26 + .42 * Math.abs(this.turn) + .20 * (this.gload - 1) + .30 * this.load + .40 * this.tube + .22 * this.stall + .16 * this.pump * (.5 + .5 * Math.sin(this.t * 11)) + .25 * Math.exp(-this.landT * 5), .08, 1), 11, dt);
    this.revert = damp(this.revert, 0, 5, dt); this.airK = damp(this.airK, 0, 10, dt); this.grab = ''; this.spinV = damp(this.spinV, 0, 8, dt); this.wob = damp(this.wob, 0, 1.4, dt);
    const nf = this.frame(), rk = Math.min(1, dt * 26); this.pos.set(0, nf.y, nf.z).addScaledVector(nf.n, .055 + .03 * Math.abs(this.roll)); this.nrm.lerp(nf.n, rk).normalize(); this.orient(nf, this.th + this.revert + .10 * this.wob * Math.sin(this.t * 17), this.roll + .22 * this.wob * Math.sin(this.t * 13), _q3); this.quat.slerp(_q3, rk);
    // ---- décollage
    const rel = !inp.jump && this.load > 0; if (launch) this.takeoff(nf, vs, this.load); else if (rel && !dep) { if (hn > .60 && this.th > .25 && q > -.5) this.takeoff(nf, Math.max(vs, 3.4), this.load); else if (this.tube < .4) this.takeoff(nf, 0, this.load, true); this.load = 0; }
    // ---- chute
    const lim = mix(-1.9, -3.15, f.hol); if (q < lim + .5) { this.wob = Math.max(this.wob, .5); this.ev.shake?.(.25); } if (q < lim && this.t > 3) { if (this.zen) { this.X = w_ahead(this.w, 1.4); this.V = 11; } else this.wipe('Avalé par la mousse'); }
  }
  takeoff(f, vs, load, hop = false) {
    this.mode = 'air'; this.load = 0; const y0 = this.pos.y, vy = hop ? 3.0 + 1.3 * load : clamp(vs * .80 + 1.4 + load * 1.7, 4.4, 9.6), vx = Math.max(5.5, this.V * Math.cos(this.psi) * .92 + (hop ? 0 : 1.6));
    const uT = hop ? clamp(this.u - .01, U_TROUGH * .8, U_LIP0 * .92) : mix(U_TROUGH, U_LIP0, .66); const w = this.w; let T = 1.2; const p = [0, 0, 0]; const a = GAIR; // instant où l'on retombe à la hauteur visée
    for (let i = 0; i < 6; i++) { w.at(this.X + vx * T, uT, p); const dy = p[1] + .06 - y0; T = (vy + Math.sqrt(Math.max(.05, vy * vy - 2 * a * dy))) / a; }
    const f1 = w.frame(this.X + vx * T, uT, {}); const th1 = hop ? this.th * .6 : -.62; this.V1 = clamp(Math.hypot(vx, vy) * .98 + 1, 8, 16); const q1 = Q(); const sv = this.V; this.orient(f1, th1, 0, q1); this.V = sv;
    this.air = { t: 0, T, vy, vx, vz: (f1.z - this.pos.z) / T, u: uT, th1, q0: this.quat.clone(), q1, yaw: 0, flip: 0, hop, y0, grabT: 0, max: 0, dir: 0, grabs: {}, yT: f1.y + .06 }; this.spinV = 0; this.flipV = 0; this.ev.launch?.(hop ? .3 : vy / 9.6); this.top = 0; this.cut = 0;
  }
  fly(dt, inp) {
    const a = this.air; a.t += dt; const k = clamp(a.t / a.T, 0, 1), left = a.T - a.t; this.X += a.vx * dt; this.vX = damp(this.vX, a.vx, 5, dt); this.pos.y += (a.vy - GAIR * (a.t - dt * .5)) * dt; this.pos.z += a.vz * dt; this.vel.set(a.vx, a.vy - GAIR * a.t, a.vz); this.airK = damp(this.airK, 1, 9, dt); this.V = damp(this.V, Math.hypot(a.vx, this.vel.y), 5, dt); this.tube = damp(this.tube, 0, 8, dt); this.tubeT = 0;
    const fs = this.w.at(this.X, a.u, _p); a.max = Math.max(a.max, this.pos.y - a.y0); this.maxAir = Math.max(this.maxAir, a.max);
    // rotation : le joueur lance, l'assistance referme sur une réception propre
    const wmax = a.hop ? 7.4 : 8.2, close = left < (a.hop ? .34 : .44); if (close) inp = { ...inp, x: 0, up: inp.jump && inp.up, down: inp.jump && inp.down }; if (inp.x) a.dir = Math.sign(inp.x); this.spinV = damp(this.spinV, inp.x * wmax, inp.x ? 7 : 3.2, dt); const fx = a.hop ? 0 : (inp.up ? 1 : 0) - (inp.down ? 1 : 0); this.flipV = damp(this.flipV, inp.jump ? 0 : fx * 6.8, fx ? 7 : 3, dt);
    const near = (v, m) => Math.round(v / m) * m; if (!inp.x) { const g = near(a.yaw + this.spinV * .22, PI), e = g - a.yaw; const need = e / Math.max(left - .05, .12); if (Math.abs(need) < 13 && left < a.T * .8) this.spinV = damp(this.spinV, clamp(close ? need * 1.25 : e * 7, -12, 12), close ? 24 : 14, dt); }
    if (!fx) { const g = near(a.flip + this.flipV * .25, 2 * PI), e = g - a.flip; if (Math.abs(e / Math.max(left - .05, .12)) < 12) this.flipV = damp(this.flipV, clamp(e * 7, -10, 10), 14, dt); }
    a.yaw += this.spinV * dt; a.flip += this.flipV * dt;
    if (inp.jump && a.t > .10) { const g = inp.up ? 'nose' : inp.down ? 'method' : 'indy'; if (left > .18) { this.grab = g; a.grabT += dt; a.grabs[g] = (a.grabs[g] || 0) + dt; } else this.grab = ''; } else this.grab = '';
    this.crouch = damp(this.crouch, left < .22 ? .35 : this.grab ? .95 : .68, 10, dt); this.turn = damp(this.turn, clamp(this.spinV * .10, -.6, .6), 8, dt); this.roll = damp(this.roll, 0, 6, dt);
    const e = sstep(.05, .97, k); this.quat.copy(a.q0).slerp(a.q1, e).multiply(_q.setFromAxisAngle(_y, -a.yaw)).multiply(_q2.setFromAxisAngle(_z, a.flip * this.sens)); this.nrm.set(0, 1, 0);
    if (a.t >= a.T) this.land();
  }
  land() {
    const a = this.air, w = this.w; let turns = a.yaw / PI; const nt = Math.round(turns), ey = Math.abs(turns - nt) * PI, nf = Math.round(a.flip / (2 * PI)), ef = Math.abs(a.flip - nf * 2 * PI); this.air = null; this.u = a.u; this.psi = this.th = a.th1; this.V = this.V1; this.mode = 'ride'; this.landT = 0; this.om = 0; this.ev.land?.(a.hop ? .35 : clamp(a.max / 4, .5, 1.2));
    if (!this.zen && (ey > 1.12 || ef > 1.05)) { this.wipe('Réception ratée'); return; } const clean = ey < .45 && ef < .5; if (!clean) { this.wob = 1; this.V *= .72; }
    if (nt & 1) this.fakie = !this.fakie; this.revert = a.yaw - nt * PI;      /* demi-tour posé : on repart dans ce sens-là, et on y reste */ const deg = Math.abs(nt) * 180, gn = { indy: 'Indy', nose: 'Nose grab', method: 'Method' }, gb = Object.entries(a.grabs).sort((x, y) => y[1] - x[1])[0], gs = gb && gb[1] > .16 ? gn[gb[0]] : '';
    const fl = nf ? (nf > 0 ? 'Backflip' : 'Frontflip') : ''; let name = ''; if (nf) name = (Math.abs(nf) > 1 ? 'Double ' : '') + (deg >= 180 ? (nf > 0 ? 'Rodeo ' : 'Misty ') + deg : fl.toLowerCase().replace(/^./, c => Math.abs(nf) > 1 ? c : c.toUpperCase())); else if (deg >= 180) name = deg === 180 ? 'Air reverse' : 'Air ' + deg; else name = a.hop ? '' : gs ? '' : 'Air'; if (a.hop && deg >= 180) name = deg === 180 ? 'Pop reverse' : 'Pop ' + deg; if (gs) name = name ? name + ' ' + gs : gs + (a.hop ? '' : ' air'); if (!name) return;
    const pts = (a.hop ? 60 : 240 + a.max * 95) + deg * 1.5 + Math.abs(nf) * 620 + (gb ? Math.min(gb[1], 1.2) * 330 : 0); this.add(name, pts * (clean ? 1 : .5), { kind: 'air', sketchy: !clean, h: a.max, big: deg >= 360 || nf !== 0 || a.max > 4 });
  }
  wipe(why) { if (this.mode === 'chute') return; this.mode = 'chute'; this.fallT = 0; this.why = why; this.grab = ''; this.load = 0; const f = this.frame(); this.bv = V(this.vX * .55, 2.6, -1.5 - Math.random()); this.bp = this.pos.clone().add(_v.set(0, .5, 0)); this.bq = this.quat.clone(); this.bw = V(rnd(-4, 4), rnd(-3, 3), rnd(3, 6)); this.bdv = V(this.vX * .8, 3.4, -2.6); this.combo = 0; this.ev.wipe?.(why); }
  falling(dt) {
    this.fallT += dt; this.X += this.bv.x * dt; this.vX = this.bv.x; const w = this.w, lev = (x, z) => { const n = w.nearest(this.X + x, z, 0, 0, U_LIP0); return w.at(this.X + x, n.u, _p)[1]; };
    this.bv.x = damp(this.bv.x, 1.5, .9, dt); this.bv.y -= 11 * dt; this.bv.z = damp(this.bv.z, 0, .6, dt); this.bp.y += this.bv.y * dt; this.bp.z += this.bv.z * dt; const s = w.top(this.X, this.bp.z); if (this.bp.y < s - .25) { if (!this.sunk) { this.sunk = true; this.ev.splash?.(this.bp); } this.bv.y = damp(this.bv.y, (s - .75 - this.bp.y) * 2, 6, dt); this.bw.multiplyScalar(Math.exp(-dt * 1.2)); this.bv.x = damp(this.bv.x, 0, 1.6, dt); }
    this.bq.premultiply(_q.setFromEuler(_e.set(this.bw.x * dt, this.bw.y * dt, this.bw.z * dt))); const dx = (this.bdv.x - this.bv.x) * dt; this.bdx = (this.bdx || 0) + dx; this.bdv.y -= 10 * dt; this.bdv.x = damp(this.bdv.x, 2, .8, dt); this.pos.y += this.bdv.y * dt; this.pos.z += this.bdv.z * dt; this.bdv.z = damp(this.bdv.z, 0, .8, dt); const s2 = w.top(this.X, this.pos.z); if (this.pos.y < s2) { this.pos.y = damp(this.pos.y, s2, 10, dt); this.bdv.y = Math.max(0, this.bdv.y); } this.quat.multiply(_q.setFromEuler(_e.set(5 * dt * Math.exp(-this.fallT), 2 * dt * Math.exp(-this.fallT), 0)));
    w.xb += mix(7.5, 5, sstep(0, 2, this.fallT)) * dt; if (this.fallT > .05) this.pos.x += dx; this.wob = 0;
  }
}
const w_ahead = (w, q) => w.xb + q * w.H0;
const _a = V(), _b = V(), _c = V(), _v = V(), _m = new THREE.Matrix4(), _q = Q(), _q2 = Q(), _q3 = Q(), _x = V(1, 0, 0), _y = V(0, 1, 0), _z = V(0, 0, 1), _e = new THREE.Euler(), _p = [0, 0, 0];
