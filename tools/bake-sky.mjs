// node tools/bake-sky.mjs <dossier de sortie> <échelle> [preset...]   (demande puppeteer-core et Chrome)
import http from 'http'; import fs from 'fs'; import path from 'path'; import { createRequire } from 'module';
const root = path.resolve(new URL('..', import.meta.url).pathname), require = createRequire(process.cwd() + '/');
const puppeteer = (await import(require.resolve('puppeteer-core'))).default;
const PRE = {
  dore: { el: 17, az: 15, turb: 1.1, cov: .70, seed: 3.6, tall: .72, exp: .44, haze: [.36, .45, .60], tint: [1, 1, 1.05] },
  midi: { el: 47, az: -58, turb: .7, cov: .705, seed: 7.7, tall: .75, exp: .36, haze: [.5, .75, 1.1] },
  soir: { el: 3.6, az: -4, turb: 1.5, cov: .695, seed: 5.2, tall: .7, exp: 1.0, haze: [.34, .24, .32], tint: [1.05, .82, 1.15] },
};
const [out, sc = '1', ...names] = process.argv.slice(2);
const mime = { '.js': 'text/javascript', '.html': 'text/html' };
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); }).listen(0, '127.0.0.1');
await new Promise(r => srv.once('listening', r));
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 1.8e6, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage(); p.on('console', m => console.log(m.text().slice(0, 1500))); p.on('pageerror', e => console.log('ERR', e.message));
await p.goto(`http://127.0.0.1:${srv.address().port}/tools/bake-sky.html`); await p.waitForFunction('window.ready', { timeout: 6e5 });
for (const n of names.length ? names : Object.keys(PRE)) {
  const t = Date.now(), r = await p.evaluate(o => window.bake(o), { ...PRE[n], w: Math.round(8192 * sc), h: Math.round(1600 * sc), quality: +sc < 1 ? .95 : .9 });
  fs.writeFileSync(path.join(out, `ciel-${n}.webp`), Buffer.from(r.data, 'base64')); fs.writeFileSync(path.join(out, `ciel-${n}.json`), JSON.stringify(r.meta));
  console.log(n, (Date.now() - t) / 1000 + 's', JSON.stringify(r.meta), r.data.length * .75 / 1e6 + ' Mo');
}
await b.close(); srv.close();
