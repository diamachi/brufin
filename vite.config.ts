/**
 * Web build configuration: configures React and styling transforms for development and production bundles.
 */
import { defineConfig } from 'vite';
import pkg from './package.json' with { type: 'json' };
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'brufin-web-version',
      transformIndexHtml() {
        // The self-hosted server sets its own headers. Android injects its native bridge.
        if (process.env.VITE_HOSTED_DEMO_ONLY !== 'true') return [];
        return [{ tag: 'meta', attrs: {
          'http-equiv': 'Content-Security-Policy',
          content: "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https: http:; object-src 'none'; base-uri 'none'; form-action 'none'",
        }, injectTo: 'head-prepend' }];
      },
      generateBundle(_, bundle) {
        const entry = Object.values(bundle).find(file => file.type === 'chunk' && file.isEntry);
        if (!entry) this.error('Missing BruFin entry module');
        this.emitFile({
          type: 'asset',
          fileName: 'version.json',
          source: JSON.stringify({
            version: pkg.version, entry: entry.fileName,
            files: Object.keys(bundle).filter(name => /\.(js|css)$/.test(name)),
          }),
        });
      },
    },
  ],
  server: {
    host: '127.0.0.1',
    port: 5173
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true
  }
});
