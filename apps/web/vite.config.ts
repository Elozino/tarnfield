import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  plugins: [react(), tailwindcss()],
  // The site's security policy only loads fonts from files, so none are folded into the CSS.
  build: { assetsInlineLimit: 0 },
  server: { proxy: { '/api': 'http://localhost:3000' } },
});
