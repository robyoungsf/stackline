import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base so the built files work from any subfolder (e.g. GitHub Pages).
export default defineConfig({
  plugins: [react()],
  base: './',
});
