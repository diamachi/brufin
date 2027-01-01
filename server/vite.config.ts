import { defineConfig } from 'vite';

export default defineConfig({
  root: 'server/console',
  base: '/server/',
  build: { outDir: '../../server-dist', emptyOutDir: true },
});
