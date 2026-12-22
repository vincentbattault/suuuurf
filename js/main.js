import { THREE, G, target, clamp, mix, damp, sstep, PERIOD } from './core.js';
import { buildTables, makeTextures, Wave, FLOW, U_TROUGH } from './wave.js';
import { loadSky, useSky, skyMesh, MOODS } from './sky.js';
import { Ocean } from './ocean.js'; import { Post } from './post.js'; import { Surfer } from './surfer.js'; import { Player } from './player.js';
import { Spray } from './particles.js'; import { Rig } from './camera.js'; import { Input, Pilot } from './input.js'; import { Sound } from './audio.js';
import { Hud } from './hud.js'; import { Lip } from './lip.js'; import { Pace } from './pace.js';

const canvas = document.getElementById('scene'), params = new URLSearchParams(location.search), store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('suuurf.' + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('suuurf.' + k, JSON.stringify(v)); } catch { } } };
const hud = new Hud();
let R; try { R = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('test') }); } catch { hud.fatal('Ton navigateur ne propose pas WebGL 2. Essaie avec une version récente de Chrome, Edge, Firefox ou Safari.'); throw 0; }
if (!R.getContext().getExtension('EXT_color_buffer_float')) hud.fatal('Ta carte graphique ne gère pas les textures flottantes nécessaires au rendu de l’eau.');
R.info.autoReset = false; R.debug.onShaderError = (gl, p, v, f) => console.error('shader', gl.getProgramInfoLog(p), gl.getShaderInfoLog(v), gl.getShaderInfoLog(f)); R.debug.checkShaderErrors = params.has('test');

const wave = new Wave(), post = new Post(R), rig = new Rig(), sound = new Sound(), pilot = new Pilot();
const scene = new THREE.Scene(), shadowScene = new THREE.Scene(); let ocean, surfer, spray, lip, tex, moodName = store.get('mood', 'dore'), mood = MOODS[moodName] || MOODS.dore, pl;
const SH = 2048, shRT = target(SH, SH, { depthBuffer: true, depthTexture: new THREE.DepthTexture(SH, SH, THREE.FloatType), type: THREE.UnsignedByteType }); shRT.depthTexture.compareFunction = THREE.LessEqualCompare; shRT.depthTexture.minFilter = shRT.depthTexture.magFilter = THREE.LinearFilter;
const sunCam = new THREE.OrthographicCamera(-26, 26, 26, -26, 1, 260);
let mode = 'charge', zen = false, time = 20, slow = 1, fade = 1, fadeTo = 0, W = 0, H = 0, lastX = 0, shotT = 0, afterFall = 0, paused = false, hints = store.get('hints', 0);

const ev = {
  trick(name, pts, mult, o) { if (mode !== 'jeu') return; hud.trick(name, pts, mult, o); sound.chime(Math.min(6, pl.combo)); },
  tube(t) { if (mode === 'jeu') hud.tube(t); },
  launch(k) { sound.snap(.5 + k * .5); spray.burst(pl.X, pl.pos.y, pl.pos.z, 34 + 60 * k, { s: .5 + .5 * k, vx: pl.vX * .5, vy: 2 * k }); },
  land(k) { sound.splash(.5 * k + .3); spray.burst(pl.X, pl.pos.y, pl.pos.z, 40 + 60 * k, { s: .55 + .35 * k, vx: pl.V1 * .55 }); rig.shake = Math.max(rig.shake, .8 * k); if (Math.random() < .8 * k) post.addDrop(Math.round(4 * k)); },
  snap(k) { sound.snap(k); rig.shake = Math.max(rig.shake, .35 * k); const f = pl.f; spray.burst(pl.X, pl.pos.y, pl.pos.z, 90 * k, { s: 1.0, vx: pl.vX * .35 - 2, vy: 3.4, vz: 1.5 }); if (Math.random() < .6) post.addDrop(3); },
  spit() { sound.snap(1); spray.spit(pl.X - 2, pl.pos.y + .8, pl.pos.z); post.addDrop(9, 1.1); },
  splash(p) { sound.splash(1.2); spray.burst(pl.X, p.y + .4, p.z, 190, { s: 1.35, vx: 2 }); post.addDrop(10, 1.4); rig.shake = 1.2; },
  shake(k) { rig.shake = Math.max(rig.shake, k); },
  wipe(why) { sound.splash(.8); if (mode === 'jeu') { hud.tube(0); afterFall = .01; } },
};

function resize() { const d = Math.min(devicePixelRatio || 1, 2), w = innerWidth, h = innerHeight, mx = quality.px, s = Math.min(1, Math.sqrt(mx / (w * h * d * d))); const nw = Math.max(320, Math.round(w * d * s) & ~1), nh = Math.max(200, Math.round(h * d * s) & ~1); if (nw === W && nh === H) return; W = nw; H = nh; R.setSize(W, H, false); post.size(W, H, quality.msaa); rig.cam.aspect = w / h; spray?.u.uRes.value.set(W >> 1, H >> 1); }
const quality = { msaa: (devicePixelRatio || 1) >= 1.5 ? 2 : 4, geo: 1, px: 2560 * 1100 }, pace = new Pace(R);

async function setMood(name, onP) { const s = await loadSky(R, name, onP); moodName = name; mood = MOODS[name]; useSky(s, mood); buildTables(G.uSun.value); if (tex) { for (const k of ['prof', 'aux']) tex[k].dispose(); } tex = makeTextures(); if (ocean) { ocean.u.tProf.value = tex.prof; ocean.u.tAux.value = tex.aux; ocean.u.uDeep.value.fromArray(mood.deep); ocean.u.uGlow.value.fromArray(mood.glow); } store.set('mood', name); hud.mood(name); }
async function boot() {
  const gl = R.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info'), gpu = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : ''; if (/Intel|SwiftShader|llvmpipe|Mali|Adreno/i.test(gpu) && !/Arc/i.test(gpu)) { quality.geo = .7; quality.px = 1600 * 900; quality.msaa = 2; }
  await setMood(moodName in MOODS ? moodName : 'dore', p => hud.progress(p * .6)); ocean = new Ocean(R, tex, quality.geo); ocean.u.uDeep.value.fromArray(mood.deep); ocean.u.uGlow.value.fromArray(mood.glow); surfer = new Surfer(ocean.u); await surfer.load(); hud.progress(.75); spray = new Spray(R); spray.u.uGlow.value = ocean.u.uGlow.value; lip = new Lip(R, ocean.u, spray.u, quality.geo < 1 ? .45 : 1);
  scene.add(ocean.mesh, surfer.root, skyMesh(), spray.drop.mesh); spray.scene.remove(spray.drop.mesh); scene.add(lip.gouttes); spray.scene.add(lip.voile, lip.brume); shadowScene.add(ocean.shadowMesh, surfer.bodyS, surfer.boardS); surfer.sm.uniforms.uLight = surfer.bsm.uniforms.uLight = ocean.shadowMat.uniforms.uLight; surfer.bsm.uniformsNeedUpdate = true;
  pl = new Player(wave, ev); resize(); await R.compileAsync?.(scene, rig.cam).catch(() => { }); hud.progress(.92); warm(3); for (let i = 0; i < 3; i++) frame(.016, true); hud.progress(.96); await pace.calibrate(() => frame(1 / 240, true), store.get('finesse', 0)); post.scale(pace.k); hud.progress(1); sound.prepare(); toMenu(true); hud.ready(); last = seen = performance.now(); requestAnimationFrame(loop); window.suuurf = { pl, wave, rig, ocean, spray, lip, post, surfer, frame, quality, G, start, pilot, setMood, get mode() { return mode; }, pace, get scale() { return pace.k; }, set auto(v) { auto = v; }, stop() { halted = true; } }; window.ready = true;
}
function warm(s) { pl.t = 0; for (let i = 0; i < s * 60; i++) { time += 1 / 60; pl.step(1 / 60, pilot.read(pl)); } }
function toMenu(first) { mode = 'accueil'; pl.zen = true; pl.reset(); pl.t = 5; pl.mode = 'ride'; pl.paddle = 0; wave.H0 = 6; warm(5.4); rig.snap = true; post.first = true; fade = first ? 1 : fade; fadeTo = 0; hud.menu(true, store.get('best', 0)); shotT = 0; }
function start(z = false) { sound.start(); zen = z; mode = 'jeu'; pl.reset(); pl.zen = z; rig.snap = true; post.first = true; fade = 1; fadeTo = 0; afterFall = 0; hud.menu(false); hud.game(z, hints < 3); hud.score(0, 0, 0); hints++; store.set('hints', hints); pause(false); post.drops = []; ocean.wipeWake = true; }
function pause(p) { if (mode !== 'jeu') p = false; paused = p; hud.pause(p); sound.sleep(p); if (!p) last = performance.now(); }
const input = new Input(canvas, (type, a) => {
  if (type === 'blur') { if (mode === 'jeu' && !auto) pause(true); return; }
  if (type === 'press') { if (paused) { if (a === 'j') pause(false); return; } if (mode === 'fin' && a === 'j' && afterFall > .9) start(zen); return; }
  if (type === 'key') { if (a === 'Enter') { if (mode === 'accueil' || mode === 'fin') start(zen); else if (paused) pause(false); } if (a === 'Escape' || a === 'KeyP') { if (mode === 'fin') toMenuFade(); else pause(!paused); } if (a === 'KeyR' && (mode === 'jeu' || mode === 'fin')) start(zen); if (a === 'KeyM') hud.toast(sound.toggle() ? 'Son activé' : 'Son coupé'); if (a === 'KeyN') hud.toast(sound.toggleMusic() ? 'Musique activée' : 'Musique coupée'); if (a === 'KeyH') hud.hide(); if (a === 'KeyT') cycleMood(); if (a === 'KeyF') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => { }); }
});
function toMenuFade() { toMenu(); fade = 1; pause(false); }
let changing = false; async function cycleMood(n) { if (changing) return; const k = Object.keys(MOODS), t = n || k[(k.indexOf(moodName) + 1) % k.length]; if (t === moodName) return; changing = true; hud.toast(MOODS[t].nom); await loadSky(R, t).catch(() => { }); fadeTo = 1; setTimeout(async () => { await setMood(t); post.first = true; fadeTo = 0; changing = false; }, 260); }
hud.on = { play: () => start(false), zen: () => start(true), resume: () => pause(false), again: () => start(zen), home: toMenuFade, mood: cycleMood };

let last = 0, auto = false, halted = false, seen = 0, saved = 0;
// hors d'une partie, sans personne devant : on arrête de dessiner au lieu d'occuper la carte graphique pour rien
const wake = () => { seen = performance.now(); }; for (const e of ['pointermove', 'pointerdown', 'keydown', 'focus', 'wheel']) addEventListener(e, wake, { passive: true });
function loop(now) {
  if (halted) return; requestAnimationFrame(loop); const raw = (now - last) / 1000; last = now; if (paused || document.hidden) { pace.reset(); return; }
  if (mode !== 'jeu' && !auto) { if (now - seen > 9000 && !document.hasFocus()) { sound.sleep(true); pace.reset(); return; } sound.sleep(false); }
  const dt = pace.step(raw); if (pace.k !== post.k) { post.scale(pace.k); if (now - saved > 4000) { saved = now; store.set('finesse', +pace.k.toFixed(2)); } }
  frame(dt);
}

const shift = new THREE.Vector3(), pose = { turn: 0, crouch: 0, air: 0, grab: '', tube: 0, speed: 0, paddle: 0, pump: 0, spin: 0, fall: 0, roll: 0 };
function frame(dt, silent) {
  const inp = mode === 'accueil' || auto ? pilot.read(pl, dt) : input.read(); const big = pl.mode === 'air' && !pl.air?.hop && pl.air ? sstep(0, .5, pl.air.t / pl.air.T) * sstep(1, .6, pl.air.t / pl.air.T) : 0; slow = damp(slow, mode === 'jeu' ? 1 - .22 * big : 1, 6, dt); const sdt = dt * slow; time += sdt; G.uTime.value = time % 1000;
  const x0 = pl.X; pl.step(sdt, inp); shift.set(pl.X - x0, 0, 0);
  if (mode === 'jeu') { hud.score(pl.score, pl.combo, pl.comboT / 5.2); if (afterFall > 0) { afterFall += dt; if (afterFall > 1.5) { mode = 'fin'; afterFall = .6; const b = store.get('best', 0), rec = !zen && pl.score > b; if (rec) store.set('best', Math.round(pl.score)); hud.end(pl, Math.max(b, Math.round(pl.score)), rec); } } } else if (mode === 'fin') afterFall += dt;
  if (mode === 'accueil') { shotT += dt; if (shotT > 9) { shotT = 0; rig.shot++; rig.snap = true; post.first = true; } if (pl.mode === 'chute') { pl.reset(); pl.t = 5; pl.mode = 'ride'; pl.paddle = 0; rig.snap = true; } }
  const fk = pl.fakie !== !!(pl.air && Math.round(pl.air.yaw / Math.PI) & 1); Object.assign(pose, { fakie: fk ? 1 : 0, turn: pl.mode === 'air' ? pl.turn : pl.turn * pl.sens, crouch: pl.crouch, air: pl.airK, grab: pl.grab, tube: pl.tube, speed: pl.V, paddle: pl.paddle, pump: pl.pump, spin: pl.spinV, roll: pl.roll * pl.sens, fall: pl.mode === 'chute' ? 1 : 0 });
  surfer.pos.copy(pl.pos); surfer.quat.copy(pl.quat); if (pl.mode === 'chute') { surfer.bodyQuat.copy(pl.bq); surfer.bodyPos.copy(pl.bp).sub(_o.set(0, .9, 0).applyQuaternion(pl.bq)); } surfer.update(sdt, pose);
  // sillage laissé dans l'eau
  if (pl.mode === 'air' || pl.mode === 'chute') wk0.on = false;
  if (pl.mode !== 'air' && pl.mode !== 'chute') { const f = pl.f, c = clamp(Math.abs(pl.om || 0) / 2.5, 0, 1.2) * clamp(pl.V / 10, .3, 1.4), W0 = ((pl.X % PERIOD) + PERIOD) % PERIOD, A = f.arc - FLOW * time; const x1 = W0 - Math.cos(pl.psi) * .75 * 1, y1 = A - Math.sin(pl.psi) * .75, off = clamp((pl.om || 0) * 1.5, -1, 1) * .16 * Math.min(1, c * 2); let dx = x1 - wk0.x, dy = y1 - wk0.y; if (dx * dx + dy * dy > 4 || !wk0.on) dx = dy = 0;      // la trace suit l'eau qui défile, pas la planche
    const l = Math.hypot(dx, dy), n = clamp(Math.ceil(l / .06), 1, 9), an = l > .01 ? Math.atan2(dy, dx) : pl.psi; for (let i = 0; i < n; i++) { const k = i / n, x = x1 - dx * k, y = y1 - dy * k; ocean.stamp(x + Math.sin(pl.psi) * off, y - Math.cos(pl.psi) * off, .24 + .20 * c, .11 + .15 * c, an, clamp(.58 + .45 * c, 0, 1), .30 + .55 * c); if (i & 1 || n === 1) ocean.stamp(x, y, .5, .34, an, .16 + .3 * c, .10); } wk0.x = x1; wk0.y = y1; wk0.on = true; } else if (pl.landT < .1 || pl.sunk) { const r = () => (Math.random() - .5) * 3.4; for (let i = 0; i < 3; i++) ocean.stamp(pl.X % PERIOD + r(), pl.f.arc - FLOW * time + r() * .7, .3 + Math.random() * .6, .25 + Math.random() * .4, r(), .75, .25); }
  spray.update(sdt, wave, pl, surfer); lip.update(clamp(pl.vp ?? 9, 3, 17), sdt); rig.update(dt, wave, pl, mode === 'accueil' ? 'accueil' : 'jeu'); post.step(dt); if (pl.tube > .6 && Math.random() < dt * 2.2) post.addDrop(1, .8);
  fade = damp(fade, fadeTo, fadeTo ? 14 : 4.5, dt); const inFade = mode === 'jeu' && afterFall > 1.0 ? .0 : 0;
  render(dt, silent, inFade); if (!silent) sound.update(pl, mode === 'accueil'); if (mode === 'jeu' && !zen) hud.speed(pl.V);
}
const _o = new THREE.Vector3(), wk0 = { x: 0, y: 0, on: false };
function render(dt, silent, ff) {
  R.info.reset(); const cam = rig.cam; G.uCam.value.copy(cam.position); ocean.u.uSurfer.value.set(pl.pos.x, pl.pos.y, pl.pos.z, 0); ocean.update(R, wave, pl.X, time, dt, cam);
  const c = _c.set(5, 1.5, -1); sunCam.position.copy(G.uSun.value).multiplyScalar(120).add(c); sunCam.lookAt(c); sunCam.updateMatrixWorld(); G.uShadowM.value.multiplyMatrices(sunCam.projectionMatrix, sunCam.matrixWorldInverse); ocean.shadowMat.uniforms.uLight.value.copy(G.uShadowM.value);
  G.tShadow.value = null; R.setRenderTarget(shRT); R.setClearColor(0, 0); R.clear(); R.render(shadowScene, sunCam); G.tShadow.value = shRT.depthTexture;
  R.setRenderTarget(post.hdr); R.setClearColor(0, 1); R.clear(); R.render(scene, cam);
  spray.u.tDepth.value = post.hdr.depthTexture; spray.u.uDark.value = pl.tube * .5; spray.u.uS.value.copy(pl.pos); R.setRenderTarget(post.mist); R.setClearColor(0, 0); R.clear(); R.render(spray.scene, cam);
  post.compose(cam, shift, mood, { expo: 1 + .25 * pl.tube, tube: pl.tube, speed: clamp((pl.V - 10) / 8, 0, 1), blur: .15 * clamp(1 / 60 / Math.max(dt, .001), .4, 1.4), fade: Math.max(fade, ff) });
}
const _c = new THREE.Vector3();
let rz = 0; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { resize(); pace.reset(); }, 140); rig.cam.aspect = innerWidth / innerHeight; }); document.addEventListener('visibilitychange', () => { sound.sleep(document.hidden || paused); last = performance.now(); }); boot().catch(e => { console.error(e); hud.fatal('Le chargement a échoué. Recharge la page pour réessayer.'); });
