// Bundles the browser app and copies self-hosted fonts (no third-party requests at runtime).
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const watch = process.argv.includes('--watch');
const root = path.resolve(import.meta.dirname, '..');

const fontsOut = path.join(root, 'public', 'fonts');
fs.mkdirSync(fontsOut, { recursive: true });
for (const weight of [500, 700, 800]) {
  const file = `nunito-latin-${weight}-normal.woff2`;
  fs.copyFileSync(path.join(root, 'node_modules', '@fontsource', 'nunito', 'files', file), path.join(fontsOut, file));
}

const ctx = await esbuild.context({
  entryPoints: [path.join(root, 'src', 'client', 'app.ts')],
  bundle: true,
  format: 'esm',
  target: ['es2022', 'safari15.4', 'chrome109', 'firefox110'],
  outdir: path.join(root, 'public', 'assets'),
  minify: !watch,
  sourcemap: watch ? 'inline' : false,
  legalComments: 'none',
  logLevel: 'info',
});

if (watch) {
  await ctx.watch();
} else {
  await ctx.rebuild();
  await ctx.dispose();
}
