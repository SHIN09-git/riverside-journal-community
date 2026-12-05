import { defineConfig } from 'vite';

export default defineConfig({
  worker: { format: 'es' },
  server: {
    proxy: Object.fromEntries(
      ['/api', '/packages'].map((prefix) => [
        prefix,
        {
          target: 'http://127.0.0.1:4318',
          changeOrigin: true,
          headers: { Origin: 'http://127.0.0.1:4318' }
        }
      ])
    )
  },
  build: {
    outDir: 'build',
    chunkSizeWarningLimit: 1600,
    rollupOptions: { output: { manualChunks: { phaser: ['phaser'] } } }
  }
});
