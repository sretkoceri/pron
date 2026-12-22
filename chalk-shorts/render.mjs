// Renders an episode in headless Chromium.
//   node chalk-shorts/render.mjs ocean-depth                  full film -> chalk-shorts/out/<episode>.mp4 (needs audio.py's wav, optional)
//   STILLS=0,7.5 W=540 H=960 node chalk-shorts/render.mjs ocean-depth
// Env: W H FPS JOBS, FROM/TO (seconds), SHEET=1 joins stills into one image
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '..'), ep = process.argv[2] || 'ocean-depth', E = process.env;
const W = +(E.W || 1080), H = +(E.H || 1920), FPS = +(E.FPS || 30), JOBS = +(E.JOBS || 2), out = path.join(here, 'out'), tmp = E.TMP_FRAMES || path.join(out, 'frames');
const mime = { '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json' };
async function open() {
  const b = await chromium.launch({ executablePath: E.CHROME || (fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined), args: ['--disable-component-update', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 600, height: 1000 } });
  await p.route('http://chalk.local/**', (r) => { const f = path.join(root, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(f) ? r.fulfill({ path: f, contentType: mime[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text()) && console.log('[page]', m.text().slice(0, 1500))); p.on('pageerror', (e) => { console.error('[page error]', e.message); process.exitCode = 1; });
  await p.goto(`http://chalk.local/chalk-shorts/index.html?record=1&ep=${ep}&w=${W}&h=${H}`); await p.waitForFunction(() => window.ready, null, { timeout: 90000 }); return { b, p };
}
const grab = (p, t, q) => p.evaluate(([t, q]) => { const f = window.film; f.renderAt(t); return f.canvas.toDataURL('image/jpeg', q); }, [t, q]).then((u) => Buffer.from(u.split(',')[1], 'base64'));
fs.mkdirSync(tmp, { recursive: true });
if (E.STILLS) {
  const T = E.STILLS.split(',').map(Number), t0 = Date.now(), files = T.map((t) => path.join(tmp, `still-${t.toFixed(2)}.jpg`));
  await Promise.all(Array.from({ length: Math.min(JOBS, T.length) }, async (_, j) => { const { b, p } = await open(); if (!j) console.log('loaded', Date.now() - t0, 'ms'); for (let i = j; i < T.length; i += JOBS) { const s = Date.now(); fs.writeFileSync(files[i], await grab(p, T[i], 0.93)); console.log(T[i], Date.now() - s, 'ms'); } await b.close(); }));
  if (E.SHEET) { const n = T.length, c = Math.min(n, +E.COLS || 6), inp = files.flatMap((f) => ['-i', f]); execFileSync('ffmpeg', ['-v', 'error', '-y', ...inp, '-filter_complex', files.map((_, i) => `[${i}:v]scale=${E.TW || 330}:-2[v${i}]`).join(';') + ';' + files.map((_, i) => `[v${i}]`).join('') + (n > 1 ? `xstack=inputs=${n}:fill=black:layout=${files.map((_, i) => `${i % c ? Array.from({ length: i % c }, (_, k) => 'w0').join('+') : 0}_${i < c ? 0 : Array.from({ length: Math.floor(i / c) }, () => 'h0').join('+')}`).join('|')}` : 'null'), '-frames:v', '1', E.SHEET]); console.log('sheet', E.SHEET); }
} else {
  const first = await open(), dur = await first.p.evaluate(() => film.duration); fs.writeFileSync(path.join(out, `${ep}.audio.json`), JSON.stringify(await first.p.evaluate(() => film.audio())));
  if (E.AUDIO_ONLY) { await first.b.close(); process.exit(0); }
  const a = Math.round(+(E.FROM || 0) * FPS), z = Math.round(+(E.TO || dur) * FPS); let next = a, done = 0; const t0 = Date.now();
  const work = async ({ b, p }) => { while (next < z) { const i = next++, f = path.join(tmp, `${String(i).padStart(5, '0')}.jpg`); if (!E.FORCE && fs.existsSync(f) && fs.statSync(f).size > 1000) { done++; continue; } fs.writeFileSync(f + '.part', await grab(p, i / FPS, 0.96)); fs.renameSync(f + '.part', f); if (++done % 60 === 0) console.log(`${done}/${z - a}  ${((Date.now() - t0) / 1000).toFixed(0)}s`); } await b.close(); };
  const rest = await Promise.all(Array.from({ length: JOBS - 1 }, open)); await Promise.all([first, ...rest].map(work)); console.log('frames done');
  if (!E.NO_ENCODE) { const wav = path.join(out, `${ep}.wav`), has = fs.existsSync(wav), mp4 = path.join(out, `${ep}.mp4`); execFileSync('ffmpeg', ['-y', '-v', 'error', '-framerate', String(FPS), '-start_number', String(a), '-i', path.join(tmp, '%05d.jpg'), ...(has ? ['-i', wav] : []), '-c:v', 'libx264', '-preset', 'medium', '-crf', E.CRF || '19', '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', ...(has ? ['-c:a', 'aac', '-b:a', '256k', '-shortest'] : []), '-movflags', '+faststart', mp4], { stdio: 'inherit' }); console.log('wrote', mp4); }
}
