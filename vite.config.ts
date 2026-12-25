import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import pkg from './package.json';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    base: './',
    define: { __APP_VERSION__: JSON.stringify(pkg.version) },
    // The stem engine loads its own files, so it must not be repackaged
    optimizeDeps: { exclude: ['onnxruntime-web'], include: ['demucs-web'] },
    worker: { format: 'es' as const },
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyÃ¢Â€Â”file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});

