import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// WebXR solo funciona en un "contexto seguro": https o localhost.
// Las Quest entran por la IP del PC (no es localhost), así que por defecto
// servimos por https con un certificado autofirmado.
// `npm run dev:pc` (modo "http") sirve por http para probar en el propio PC.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'http' ? [] : [basicSsl({ name: 'the-spanish-house' })],
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
}));
