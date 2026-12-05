import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Static, client-side-only app: images never leave the browser.
export default defineConfig({
  plugins: [react()],
  base: './',
});
