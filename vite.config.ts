import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig(() => {
  const rootDir = import.meta.dirname;
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ and stamps build hash into dist/sw.js.
      {
        name: 'copy-unbundled-src-assets-and-stamp-sw',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }

          const swDistPath = path.resolve(distDir, 'sw.js');
          if (fs.existsSync(swDistPath)) {
            const assetsDir = path.resolve(distDir, 'assets');
            const assetNames = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir).sort().join('|') : '';
            const hash = crypto
              .createHash('sha256')
              .update(assetNames || String(Date.now()))
              .digest('hex')
              .slice(0, 8);
            const rawSw = fs.readFileSync(swDistPath, 'utf8');
            fs.writeFileSync(swDistPath, rawSw.replace(/__BUILD_HASH__/g, hash), 'utf8');
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/leaflet/')) {
              return 'leaflet-vendor';
            }
            if (id.includes('node_modules/firebase/') || id.includes('node_modules/@firebase/')) {
              return 'firebase-vendor';
            }
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
