// Bundles the browser app (React), builds the stylesheet (Tailwind) and copies the
// self-hosted fonts. Nothing is loaded from third parties at runtime.
import * as esbuild from 'esbuild';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const watch = process.argv.includes('--watch');
const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'public', 'assets');

const fontsOut = path.join(root, 'public', 'fonts');
fs.mkdirSync(fontsOut, { recursive: true });
for (const weight of [500, 700, 800]) {
  const file = `nunito-latin-${weight}-normal.woff2`;
  fs.copyFileSync(path.join(root, 'node_modules', '@fontsource', 'nunito', 'files', file), path.join(fontsOut, file));
  // Persian text (Vazirmatn). Browsers download it only when the page shows Persian.
  const fa = `vazirmatn-arabic-${weight}-normal.woff2`;
  fs.copyFileSync(path.join(root, 'node_modules', '@fontsource', 'vazirmatn', 'files', fa), path.join(fontsOut, fa));
}
// The parent app's typeface.
for (const weight of [500, 600, 700, 800]) {
  const file = `plus-jakarta-sans-latin-${weight}-normal.woff2`;
  fs.copyFileSync(path.join(root, 'node_modules', '@fontsource', 'plus-jakarta-sans', 'files', file), path.join(fontsOut, file));
}

// ---- stylesheet ----
const tailwind = path.join(root, 'node_modules', '@tailwindcss', 'cli', 'dist', 'index.mjs');
const css = new Promise((resolve, reject) => {
  const args = [tailwind, '-i', path.join(root, 'src', 'client', 'styles', 'app.css'), '-o', path.join(out, 'app.css')];
  args.push(watch ? '--watch=always' : '--minify');
  const p = spawn(process.execPath, args, { cwd: root, stdio: ['ignore', 'inherit', 'inherit'] });
  if (watch) resolve(undefined);
  p.on('exit', (code) => (code ? reject(new Error(`tailwind exited with ${code}`)) : resolve(undefined)));
});

// ---- script ----
const ctx = await esbuild.context({
  entryPoints: [path.join(root, 'src', 'client', 'main.tsx')],
  bundle: true,
  format: 'esm',
  splitting: true,
  chunkNames: 'chunks/[name]-[hash]',
  target: ['es2022', 'safari15.4', 'chrome109', 'firefox110'],
  outdir: out,
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': JSON.stringify(watch ? 'development' : 'production') },
  minify: !watch,
  sourcemap: watch ? 'inline' : false,
  legalComments: 'none',
  logLevel: 'info',
  metafile: true,
});

if (watch) {
  await ctx.watch();
} else {
  const { metafile } = await ctx.rebuild();
  await ctx.dispose();
  await css;
  writeServiceWorker(Object.keys(metafile.outputs).map((f) => path.resolve(root, f)));
}

/**
 * The service worker keeps the app on the device so it opens without internet (car mode).
 * Its version is a hash of every file it keeps, so each new build replaces the old copy.
 */
function writeServiceWorker(scripts) {
  const pub = path.join(root, 'public');
  // Only this build's scripts: older builds leave their chunks in the folder.
  const files = [...scripts, path.join(out, 'app.css'), ...fs.readdirSync(fontsOut).map((f) => path.join(fontsOut, f)),
    ...['manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-192.png', 'icon-maskable-512.png'].map((f) => path.join(pub, f))]
    .map((f) => '/' + path.relative(pub, f).split(path.sep).join('/'))
    .sort();
  const hash = crypto.createHash('sha256');
  for (const f of ['/index.html', ...files]) hash.update(f).update(fs.readFileSync(path.join(pub, f)));
  const template = fs.readFileSync(path.join(root, 'scripts', 'sw-template.js'), 'utf8');
  const sw = template
    .replace('__VERSION__', hash.digest('hex').slice(0, 16))
    .replace('__FILES__', JSON.stringify(['/', ...files], null, 2));
  fs.writeFileSync(path.join(pub, 'sw.js'), sw);
}
