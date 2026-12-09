import { copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const path = (name) => fileURLToPath(new URL(name, import.meta.url));

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'refyn-studio-manifest',
      buildStart() {
        this.addWatchFile(path('manifest.json'));
      },
      writeBundle() {
        copyFileSync(path('manifest.json'), path('dist/manifest.json'));
      }
    }
  ],
  build: {
    target: 'chrome116',
    rollupOptions: {
      input: {
        popup: path('popup.html'),
        sidepanel: path('sidepanel.html'),
        background: path('src/background/index.js'),
        content: path('src/content/index.js')
      },
      output: { entryFileNames: '[name].js' }
    }
  }
});
