const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src', 'renderer');
const DIST = path.join(ROOT, 'dist-renderer');
const ASSETS = ['styles.css', 'markdownLite.js', 'autofillEngine.js', 'portalBridge.js', 'app.js'];

let ok = true;
for (const file of ASSETS) {
  const sPath = path.join(SRC, file);
  const dPath = path.join(DIST, file);
  if (!fs.existsSync(dPath)) {
    console.error(`[FAIL] Missing in dist-renderer: ${file} (run npm run build:ui)`);
    ok = false;
    continue;
  }
  const sBuf = fs.readFileSync(sPath);
  const dBuf = fs.readFileSync(dPath);
  if (!sBuf.equals(dBuf)) {
    console.error(`[FAIL] Stale dist-renderer/${file} differs from src/renderer/${file} (run npm run build:ui)`);
    ok = false;
  } else {
    console.log(`[OK] Synced ${file} (${sBuf.length} bytes)`);
  }
}

if (!ok) process.exit(1);
console.log('[PASS] Bundle integrity verified — zero stale renderer assets.');
