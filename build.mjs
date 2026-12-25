// Bundles src/ into dist/. npm runs it by itself when it installs the app.
import { build } from 'esbuild';
import { copyFileSync } from 'node:fs';

await build({
  entryPoints: { app: 'src/main.jsx' }, outdir: 'dist', bundle: true, minify: true, format: 'esm', jsx: 'automatic',
  target: ['es2022', 'safari17'], define: { 'process.env.NODE_ENV': '"production"' }, charset: 'utf8', legalComments: 'none',
});
for (const f of ['index.html', 'world.json']) copyFileSync(`src/${f}`, `dist/${f}`);
