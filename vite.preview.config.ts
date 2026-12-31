import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
export default defineConfig({
  root: 'preview',
  base: './',
  publicDir: false,
  plugins: [react()],
  build: { outDir: '../dist-preview', emptyOutDir: true, target: 'es2022' },
});
