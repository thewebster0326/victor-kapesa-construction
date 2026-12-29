import { defineConfig } from 'vite';

// Relative base so the build works on GitHub Pages and on a custom domain.
export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 900 } });
