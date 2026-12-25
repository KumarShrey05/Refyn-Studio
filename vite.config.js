import { copyFileSync, cpSync, mkdirSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build, defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const path = (name) => fileURLToPath(new URL(name, import.meta.url));

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'refyn-studio-extension-files',
      buildStart() {
        this.addWatchFile(path('manifest.json'));
        this.addWatchFile(path('src/services/fileTransfer.js'));
        for (const file of readdirSync(path('src/content'))) {
          if (file.endsWith('.js')) this.addWatchFile(path('src/content/' + file));
        }
      },
      async writeBundle() {
        // Chrome loads manifest content scripts as classic scripts. Bundle
        // separately so shared helpers cannot create an ES module import here.
        await build({
          configFile: false,
          publicDir: false,
          build: {
            target: 'chrome116',
            outDir: path('dist'),
            emptyOutDir: false,
            lib: {
              entry: path('src/content/index.js'),
              name: 'RefynStudioContent',
              formats: ['iife'],
              fileName: () => 'content.js'
            }
          }
        });
        copyFileSync(path('manifest.json'), path('dist/manifest.json'));
        mkdirSync(path('dist/pdf-assets'), { recursive: true });
        for (const directory of ['cmaps', 'standard_fonts', 'iccs']) {
          cpSync(path('node_modules/pdfjs-dist/' + directory), path('dist/pdf-assets/' + directory), { recursive: true });
        }
        copyFileSync(path('node_modules/pdfjs-dist/LICENSE'), path('dist/pdf-assets/LICENSE'));
        copyFileSync(path('node_modules/pdf-lib/LICENSE.md'), path('dist/pdf-assets/pdf-lib-LICENSE.md'));
      }
    }
  ],
  build: {
    target: 'chrome116',
    rollupOptions: {
      input: {
        popup: path('popup.html'),
        sidepanel: path('sidepanel.html'),
        background: path('src/background/index.js')
      },
      output: { entryFileNames: '[name].js' }
    }
  }
});
