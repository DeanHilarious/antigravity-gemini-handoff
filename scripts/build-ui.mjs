import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const result = await esbuild.build({
  entryPoints: [path.join(root, 'src/ui/app.ts')],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: ['es2022'],
  minify: true,
  write: false,
});

const jsCode = result.outputFiles[0].text;
const cssCode = fs.readFileSync(path.join(root, 'src/ui/styles.css'), 'utf8');
const template = fs.readFileSync(path.join(root, 'src/ui/template.html'), 'utf8');

const html = template
  .replace('__INLINE_CSS__', () => cssCode)
  .replace('__INLINE_JS__', () => jsCode.replace(/<\/script>/gi, '<\\/script>'));

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
const outPath = path.join(root, 'dist/app.html');
fs.writeFileSync(outPath, html, 'utf8');
console.log(`Built single-file MCP App UI -> ${outPath} (${Buffer.byteLength(html, 'utf8')} bytes)`);
