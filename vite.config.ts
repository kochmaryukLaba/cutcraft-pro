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

export default defineConfig({
  plugins: [react(), prodCspPlugin()],
  server: {
    port: 5173,
  },
});
