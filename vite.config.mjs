import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function copyEdgeHireAssetsPlugin() {
  return {
    name: 'copy-edgehire-legacy-assets',
    closeBundle() {
      const outDir = path.resolve(__dirname, 'dist-renderer');
      const legacyDir = path.resolve(__dirname, 'src/renderer');
      const copyFiles = [
        'styles.css',
        'markdownLite.js',
        'autofillEngine.js',
        'portalBridge.js',
        'app.js'
      ];
      if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
      for (const file of copyFiles) {
        const src = path.join(legacyDir, file);
        const dest = path.join(outDir, file);
        if (fs.existsSync(src)) fs.copyFileSync(src, dest);
      }
      const iconSrc = path.resolve(__dirname, 'build/icon.png');
      if (fs.existsSync(iconSrc)) {
        fs.copyFileSync(iconSrc, path.join(outDir, 'icon.png'));
      }
    }
  };
}

export default defineConfig({
  root: path.resolve(__dirname, 'src/ui'),
  base: './',
  plugins: [react(), tailwindcss(), copyEdgeHireAssetsPlugin()],
  build: {
    outDir: path.resolve(__dirname, 'dist-renderer'),
    emptyOutDir: true
  }
});
