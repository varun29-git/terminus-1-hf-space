import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { viteStaticCopy } from 'vite-plugin-static-copy';

const pyodideDir = path.dirname(fileURLToPath(import.meta.resolve('pyodide')));
const isSimple = process.env.VITE_APP_VARIANT === 'simple';

// https://vite.dev/config/
export default defineConfig({
  build: {
    outDir: isSimple ? 'dist-simple' : 'dist',
  },
  plugins: [
    react(),
    tailwindcss(),
    viteStaticCopy({
      targets: [
        {
          src: [
            path.join(pyodideDir, 'pyodide.mjs'),
            path.join(pyodideDir, 'pyodide.js'),
            path.join(pyodideDir, 'pyodide.asm.mjs'),
            path.join(pyodideDir, 'pyodide.asm.wasm'),
            path.join(pyodideDir, 'pyodide-lock.json'),
            path.join(pyodideDir, 'python_stdlib.zip'),
          ],
          dest: 'pyodide',
          rename: { stripBase: true },
        },
      ],
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  optimizeDeps: {
    exclude: ['pyodide'],
  },
  worker: {
    format: 'es',
  },
});
