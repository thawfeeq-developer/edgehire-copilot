const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function run() {
  // 1. IPC Bridge Contract: every ipcRenderer.invoke/send channel in preload.js must have a handler in main.js
  const preloadSrc = fs.readFileSync(path.join(ROOT, 'src/main/preload.js'), 'utf8');
  const mainSrc = fs.readFileSync(path.join(ROOT, 'src/main/main.js'), 'utf8');
  const ipcChannels = [...preloadSrc.matchAll(/ipcRenderer\.(?:invoke|send)\('([^']+)'/g)].map((m) => m[1]);
  assert(ipcChannels.length >= 40, 'Expected preload.js to expose at least 40 IPC channels');
  const missingIpc = ipcChannels.filter((ch) => !mainSrc.includes(`'${ch}'`) && !mainSrc.includes(`"${ch}"`));
  assert.deepStrictEqual(missingIpc, [], `IPC channels exposed in preload.js but missing in main.js: ${missingIpc.join(', ')}`);
  console.log(`[PASS] IPC contract verified (${ipcChannels.length} channels matched 1:1).`);

  // 2. UI Function Contract: every call('fnName') inside JSX components must exist in src/renderer/app.js
  const uiDir = path.join(ROOT, 'src/ui/src/components');
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/renderer/app.js'), 'utf8');
  const bridgeSrc = fs.readFileSync(path.join(ROOT, 'src/renderer/portalBridge.js'), 'utf8');
  const combinedRenderer = `${appSrc}\n${bridgeSrc}`;
  const calledFns = new Set();
  for (const file of fs.readdirSync(uiDir).filter((f) => f.endsWith('.jsx'))) {
    const jsx = fs.readFileSync(path.join(uiDir, file), 'utf8');
    for (const m of jsx.matchAll(/call\('([a-zA-Z0-9_]+)'/g)) {
      calledFns.add(m[1]);
    }
  }
  const missingFns = [...calledFns].filter((fn) =>
    !new RegExp(`(?:function\\s+${fn}\\b|window\\.${fn}\\s*=|const\\s+${fn}\\s*=|let\\s+${fn}\\s*=)`).test(combinedRenderer)
  );
  assert.deepStrictEqual(missingFns, [], `JSX call() functions missing in renderer JS: ${missingFns.join(', ')}`);
  console.log(`[PASS] JSX -> Renderer contract verified (${calledFns.size} UI actions wired).`);

  // 3. Built UI DOM ID Contract: key feature IDs must exist in dist-renderer/assets/*.js
  const assetsDir = path.join(ROOT, 'dist-renderer/assets');
  const builtJs = fs.readdirSync(assetsDir)
    .filter((f) => f.endsWith('.js'))
    .map((f) => fs.readFileSync(path.join(assetsDir, f), 'utf8'))
    .join('\n');
  const requiredIds = [
    'autonomyDialBtn',
    'agentThoughtCard',
    'crmOutcomeBrainCard',
    'sub-chat',
    'sub-personal',
    'subpanel-chat',
    'subpanel-personal',
    'chatFeed',
    'personalChatFeed',
    'chatSendBtn',
    'personalChatSendBtn',
    'runGoalQuickBtn',
    'sniperBatchPanel',
    'sniperBatchScanBtn',
    'autofillVaultCard',
    'formMemoryCard',
    'openVaultBtn'
  ];
  const missingIds = requiredIds.filter((id) => !builtJs.includes(`"${id}"`) && !builtJs.includes(`'${id}'`) && !builtJs.includes(`\`${id}\``));
  assert.deepStrictEqual(missingIds, [], `Required DOM IDs missing in built UI bundle: ${missingIds.join(', ')}`);
  console.log(`[PASS] Built UI DOM ID contract verified (${requiredIds.length} critical anchors).`);

  // 4. Modular Goal Planner & Safety Allow-List Tests
  const goalPlanner = require('../src/main/goalPlanner');
  assert(goalPlanner.GOAL_ALLOWED_ACTIONS.includes('apply_bundle_next'));
  assert(!goalPlanner.GOAL_ALLOWED_ACTIONS.includes('submit_application'), 'Unsafe auto-submit action must never be allowed');
  const clamped = goalPlanner.sanitizeGoalStep({ action: 'delete_everything', thought: 'oops', args: [] });
  assert.strictEqual(clamped.action, 'finish', 'Unknown planner actions must clamp safely to finish');
  assert.strictEqual(clamped.done, true);
  assert.deepStrictEqual(clamped.args, {});
  console.log('[PASS] GoalPlanner allow-list & safety clamping verified.');

  // 5. Selector Health Export Check
  assert(bridgeSrc.includes('getSelectorHealth('), 'PortalBridge must expose getSelectorHealth diagnostic');
  console.log('[PASS] PortalBridge selector health diagnostic present.');

  // 6. Build Safety Check
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert(pkg.scripts['build:win'].includes('build:ui') && pkg.scripts['build:win'].includes('verify:bundle'), 'build:win must always rebuild UI & verify bundle integrity');
  console.log('[PASS] package.json build:win safety guard verified.');

  console.log('[PASS] ALL E2E & CONTRACT CHECKS PASSED.');
}

run();
