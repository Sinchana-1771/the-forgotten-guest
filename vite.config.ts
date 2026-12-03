import { defineConfig } from 'vite';

// The browser only ever talks to /api on its own origin; in development Vite forwards it to the
// hotel's server (server/index.mjs), in production that server serves the built site itself.
export default defineConfig({
  server: { proxy: { '/api': { target: `http://localhost:${process.env.PORT || 8787}`, changeOrigin: false } } },
});
