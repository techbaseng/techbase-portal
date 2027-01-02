import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
export default defineConfig({
  root: resolve(__dirname, '../..'),
  plugins: [react()],
  resolve: { alias: { 'firebase/firestore': resolve(__dirname, 'fs.ts'), 'firebase/auth': resolve(__dirname, 'auth.ts') } },
  build: { outDir: resolve(__dirname, '../../.uitest'), emptyOutDir: true },
  define: { 'import.meta.env.VITE_FIREBASE_API_KEY': '"x"', 'import.meta.env.VITE_FIREBASE_PROJECT_ID': '"x"' },
});
