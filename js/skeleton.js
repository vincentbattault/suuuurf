// Squelette de repos du surfeur (m). Il regarde +z, sa gauche est +x. Bras presque à l'horizontale :
// c'est près des poses de surf, donc la peau se déforme peu. Les os « 2 » portent la torsion du bras et du poignet.
export const BONES = ['bassin', 'ventre', 'torse', 'cou', 'tete', 'brasG', 'avantG', 'mainG', 'brasD', 'avantD', 'mainD', 'cuisseG', 'tibiaG', 'piedG', 'cuisseD', 'tibiaD', 'piedD', 'brasG2', 'avantG2', 'brasD2', 'avantD2'];
export const PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 2, 8, 9, 0, 11, 12, 0, 14, 15, 5, 6, 8, 9];
const add = (p, d, l) => { const n = Math.hypot(...d); return p.map((v, i) => v + d[i] / n * l); };
const ep = [.176, 1.418, -.012], co = add(ep, [.90, -.38, .14], .290), po = add(co, [.88, -.26, .40], .258);
const L = { ep, co, po, ha: [.092, .92, 0], ge: [.140, .500, .045], ch: [.165, .085, -.012] };
const m = p => [-p[0], p[1], p[2]];
export const REST = [[0, .955, 0], [0, 1.06, .0], [0, 1.22, -.005], [0, 1.475, -.02], [0, 1.555, -.005], L.ep, L.co, L.po, m(L.ep), m(L.co), m(L.po), L.ha, L.ge, L.ch, m(L.ha), m(L.ge), m(L.ch), L.ep, L.co, m(L.ep), m(L.co)];
const len = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
export const LEN = { cuisse: len(L.ha, L.ge), tibia: len(L.ge, L.ch), bras: len(L.ep, L.co), avant: len(L.co, L.po) };
