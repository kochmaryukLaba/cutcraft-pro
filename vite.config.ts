import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const PROD_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none';";

function prodCspPlugin(): Plugin {
  return {
    name: 'cutcraft-prod-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '<head>',
        `<head>\n    <meta http-equiv="Content-Security-Policy" content="${PROD_CSP}" />`
      );
    },
  };
}

/** Вписывает в sw.js все файлы сборки, чтобы офлайн работал уже после первого визита. */
function precachePlugin(): Plugin {
  let outDir = 'dist';
  return {
    name: 'cutcraft-precache',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const skip = new Set(['sw.js', 'index.html', '_headers', 'wrangler.json']);
      const files = readdirSync(outDir, { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile())
        .map((f) => join(f.parentPath, f.name).slice(outDir.length + 1).replaceAll('\\', '/'))
        .sort();
      const hash = createHash('sha256');
      for (const file of files) hash.update(file).update(readFileSync(join(outDir, file)));
      // Хостинг может добавить в сборку свои служебные файлы, посетителям они не отдаются
      const isPublic = (f: string) => !skip.has(f) && !f.split('/').some((p) => p.startsWith('.'));
      const assets = files.filter(isPublic).map((f) => `, '/${f}'`);
      const swPath = join(outDir, 'sw.js');
      const sw = readFileSync(swPath, 'utf8')
        .replace('__BUILD_HASH__', hash.digest('hex').slice(0, 12))
        .replace(' /* __BUILD_ASSETS__ */', assets.join(''));
      writeFileSync(swPath, sw);
    },
  };
}

export default defineConfig({
  plugins: [react(), prodCspPlugin(), precachePlugin()],
  server: {
    port: 5173,
  },
});
