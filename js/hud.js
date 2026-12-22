// Interface : textes, score, figures, menus. Aucun rendu 3D ici.
import { MOODS } from './sky.js';
const $ = id => document.getElementById(id), nf = new Intl.NumberFormat('fr-FR'), sec = t => t.toFixed(1).replace('.', ',') + ' s';
export class Hud {
  constructor() {
    this.on = {}; this.shown = 0; const c = (id, k) => $(id).addEventListener('click', () => this.on[k]?.()); c('b-jouer', 'play'); c('b-zen', 'zen'); c('b-reprendre', 'resume'); c('b-encore', 'again'); c('b-accueil', 'home'); c('b-accueil2', 'home');
    $('ciels').append(...Object.entries(MOODS).map(([k, m]) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.m = k; b.id = 'ciel-' + k; b.textContent = m.nom; b.addEventListener('click', () => this.on.mood?.(k)); return b; }));
  }
  progress(p) { $('barre').style.transform = `scaleX(${p})`; }
  ready() { document.body.classList.add('pret'); setTimeout(() => $('charge').hidden = true, 900); $('b-jouer').focus({ preventScroll: true }); }
  // au chargement : les écrans sont affichés une fois derrière le rideau (à peine translucide, sinon le navigateur ne les dessine pas)
  rideau(v) { $('charge').style.opacity = v ? '.996' : ''; }
  essai(v) { if (v) { this.trick('Cutback', 1234567890, 1, {}); this.trick('Tube', 100, 1, { kind: 'tube', t: 2.5, big: true }); this.tube(1.5); this.toast('Lumière'); this.score(1234567890, 3, .5); } else { this.tube(0); clearTimeout(this.tt); $('toast').classList.remove('la'); $('toast').textContent = ''; $('figures').replaceChildren(); this.shown = 0; this.score(0, 0, 0); } }
  fatal(t) { $('charge-txt').textContent = t; $('charge').hidden = false; $('piste').hidden = true; }
  mood(n) { for (const b of $('ciels').children) b.setAttribute('aria-pressed', b.dataset.m === n); }
  menu(v, best) { $('menu').hidden = !v; $('fin').hidden = true; $('jeu').hidden = v; if (v) { $('record').textContent = best ? `Ton record : ${nf.format(best)}` : ''; $('b-jouer').focus({ preventScroll: true }); } else document.activeElement?.blur?.(); }
  game(zen, hints) { $('jeu').hidden = false; $('jeu').classList.toggle('zen', zen); $('fin').hidden = true; $('figures').replaceChildren(); clearTimeout(this.ht); $('aide').classList.toggle('vu', !hints); if (hints) this.ht = setTimeout(() => $('aide').classList.add('vu'), 15000); this.shown = 0; }
  score(s, combo, k) { this.shown += (s - this.shown) * .18; if (Math.abs(s - this.shown) < 1) this.shown = s; $('score').textContent = nf.format(Math.round(this.shown)); $('combo').textContent = combo > 1 ? '×' + (1 + (combo - 1) * .25).toString().replace('.', ',') : ''; $('jauge').style.transform = `scaleX(${combo ? Math.max(0, k) : 0})`; }
  speed(v) { const k = Math.round(v * 3.6); if (k !== this.sp) { this.sp = k; $('vitesse').textContent = k; } }
  trick(name, pts, m, o = {}) { const d = document.createElement('div'); d.className = 'figure' + (o.big ? ' grande' : ''); const a = document.createElement('b'); a.textContent = name; d.append(a); if (pts) { const s = document.createElement('span'); s.textContent = '+' + nf.format(pts) + (o.kind === 'tube' ? ` · ${sec(o.t)}` : o.sketchy ? ' · limite' : ''); d.append(s); } const f = $('figures'); f.prepend(d); while (f.children.length > 3) f.lastChild.remove(); setTimeout(() => d.classList.add('part'), 1700); setTimeout(() => d.remove(), 2300); }
  tube(t) { const e = $('tube'); if (t > .5) { e.classList.add('la'); $('tube-t').textContent = sec(t); } else e.classList.remove('la'); }
  pause(p) { $('pause').hidden = !p; if (p) $('b-reprendre').focus({ preventScroll: true }); }
  end(pl, best, rec) { $('fin').hidden = false; $('fin-titre').textContent = rec ? 'Nouveau record' : pl.why; $('fin-score').textContent = nf.format(Math.round(pl.score)); const L = [['Figures', pl.tricks], ['Plus long tube', pl.longTube ? sec(pl.longTube) : '–'], ['Air le plus haut', pl.maxAir > .5 ? pl.maxAir.toFixed(1).replace('.', ',') + ' m' : '–'], ['Distance', nf.format(Math.round(pl.dist)) + ' m'], ['Record', nf.format(best)]]; $('fin-stats').replaceChildren(...L.flatMap(([k, v]) => { const a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = k; b.textContent = v; return [a, b]; })); $('jeu').hidden = true; $('b-encore').focus({ preventScroll: true }); }
  toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('la'); clearTimeout(this.tt); this.tt = setTimeout(() => e.classList.remove('la'), 1600); }
  hide() { document.body.classList.toggle('nu'); }
}
