const fs = require('fs');
const path = require('path');
const store = require('../storage/store');

let activePwBrowser = null;

function detectLocalBrowser() {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
  ];
  const found = candidates.find((p) => fs.existsSync(p)) || '';
  return {
    available: Boolean(found),
    executablePath: found,
    browserName: found.includes('msedge') ? 'Microsoft Edge' : (found ? 'Google Chrome' : 'Unavailable')
  };
}

function getPlaywrightStatus() {
  let pkgAvailable = false;
  try {
    require.resolve('playwright-core');
    pkgAvailable = true;
  } catch {}
  const browser = detectLocalBrowser();
  return {
    ready: Boolean(pkgAvailable && browser.available),
    pkgAvailable,
    ...browser,
    sessionActive: Boolean(activePwBrowser)
  };
}

function matchSimpleProfileAnswer(labelText = '', profile = {}, customAnswers = []) {
  const low = String(labelText || '').toLowerCase();
  const hit = (customAnswers || []).find((a) => {
    const k = String(a?.label || a?.question || '').toLowerCase().trim();
    return k && (low.includes(k.slice(0, 20)) || k.includes(low.slice(0, 20)));
  });
  if (hit && hit.answer) return String(hit.answer);

  const nameParts = String(profile.name || '').trim().split(/\s+/);
  const first = nameParts[0] || '';
  const last = nameParts.slice(1).join(' ') || '';

  if (/\bfirst\s*name\b|\bgiven\s*name\b/i.test(low)) return first;
  if (/\blast\s*name\b|\bfamily\s*name\b|\bsurname\b/i.test(low)) return last;
  if (/\bfull\s*name\b|\byour\s*name\b/i.test(low)) return profile.name || '';
  if (/\bemail\b/i.test(low)) return profile.email || '';
  if (/\bphone\b|\bmobile\b|\btelephone\b/i.test(low)) return profile.phone || '';
  if (/\blinkedin\b/i.test(low)) return profile.links?.linkedin || '';
  if (/\bgithub\b/i.test(low)) return profile.links?.github || '';
  if (/\bportfolio\b|\bwebsite\b/i.test(low)) return profile.links?.portfolio || '';
  if (/\bcity\b|\blocation\b/i.test(low)) return profile.preferences?.currentCity || 'Dubai';
  if (/\bcountry\b|\bnationality\b|\bcitizenship\b/i.test(low)) return /\bcountry\b/i.test(low) ? 'United Arab Emirates' : (profile.preferences?.nationality || 'India');
  if (/\byears?\b.*experience/i.test(low)) return String(profile.preferences?.yearsOfExperience || '3');
  if (/\bnotice\b/i.test(low)) return profile.preferences?.noticePeriod || 'Immediate Joiner';
  if (/\bsalary\b|\bcompensation\b/i.test(low)) return '14000';
  return '';
}

/**
 * Launches a Playwright-controlled persistent Edge/Chrome window on heavy SPAs (Workday, Oracle Cloud, iCIMS),
 * fills detected text/ARIA combobox inputs, and attaches the active Resume PDF natively via setInputFiles().
 */
async function openAndAssistForm({ url, profile = {}, answers = [], resumePath = '' } = {}) {
  const targetUrl = String(url || '').trim();
  if (!/^https?:\/\//i.test(targetUrl)) {
    throw new Error('Open a valid job application URL before launching Playwright SPA Assist.');
  }

  const status = getPlaywrightStatus();
  if (!status.ready) {
    throw new Error('Playwright-core or Edge/Chrome executable was not detected.');
  }

  const { chromium } = require('playwright-core');
  const userDataDir = path.join(store.getDataDir(), 'pw-session');
  if (!fs.existsSync(userDataDir)) fs.mkdirSync(userDataDir, { recursive: true });

  if (activePwBrowser) {
    try { await activePwBrowser.close(); } catch {}
    activePwBrowser = null;
  }

  const context = await chromium.launchPersistentContext(userDataDir, {
    executablePath: status.executablePath,
    headless: false,
    viewport: { width: 1320, height: 860 },
    args: ['--disable-blink-features=AutomationControlled']
  });
  activePwBrowser = context;
  context.on('close', () => {
    if (activePwBrowser === context) activePwBrowser = null;
  });

  const page = context.pages()[0] || await context.newPage();
  await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
  await page.waitForSelector('input, textarea, select, [role="combobox"], button[data-automation-id*="select"]', { timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(800);

  let resumeAttached = false;
  if (resumePath && fs.existsSync(resumePath)) {
    try {
      const fileInput = page.locator('input[type="file"]').first();
      if (await fileInput.count() > 0) {
        await fileInput.setInputFiles(resumePath);
        resumeAttached = true;
      }
    } catch {}
  }

  // Fill visible fields using Playwright locators (piercing shadow DOM cleanly)
  let filledCount = 0;
  let inspectedCount = 0;
  const fieldDescriptors = await page.evaluate(() => {
    const els = [...document.querySelectorAll('input:not([type="hidden"]):not([type="file"]):not([type="submit"]):not([type="button"]), textarea, select, [role="combobox"], button[data-automation-id*="select"]')];
    return els.slice(0, 40).map((el, idx) => {
      el.setAttribute('data-eh-pw-idx', String(idx));
      const group = el.closest('[data-automation-id*="formField"], .form-group, [class*="field"], fieldset') || el.parentElement;
      const lbl = (el.getAttribute('aria-label') ||
        group?.querySelector('label, [data-automation-id*="formLabel"], legend')?.innerText ||
        el.getAttribute('placeholder') ||
        el.getAttribute('data-automation-id') ||
        el.getAttribute('name') || '').replace(/\s+/g, ' ').trim();
      return {
        idx,
        tag: el.tagName.toLowerCase(),
        type: (el.getAttribute('type') || 'text').toLowerCase(),
        isCombo: el.getAttribute('role') === 'combobox' || /select/i.test(el.getAttribute('data-automation-id') || ''),
        label: lbl
      };
    });
  }).catch(() => []);

  inspectedCount = fieldDescriptors.length;
  for (const fd of fieldDescriptors) {
    if (!fd.label || /search|filter/i.test(fd.label)) continue;
    const val = matchSimpleProfileAnswer(fd.label, profile, answers);
    if (!val) continue;
    const loc = page.locator(`[data-eh-pw-idx="${fd.idx}"]`).first();
    try {
      if (fd.isCombo) {
        await loc.click({ timeout: 1500 });
        await page.waitForTimeout(250);
        const opt = page.locator('[role="option"], [data-automation-id*="promptOption"]').filter({ hasText: new RegExp(val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }).first();
        if (await opt.count() > 0) {
          await opt.click({ timeout: 1500 });
          filledCount += 1;
        }
      } else if (fd.tag === 'select') {
        await loc.selectOption({ label: val }).catch(() => {});
        filledCount += 1;
      } else if (fd.type !== 'checkbox' && fd.type !== 'radio') {
        const cur = await loc.inputValue().catch(() => '');
        if (!cur) {
          await loc.fill(val, { timeout: 1500 });
          filledCount += 1;
        }
      }
    } catch {}
  }

  return {
    ok: true,
    browser: status.browserName,
    url: page.url(),
    inspectedCount,
    filledCount,
    resumeAttached,
    note: 'Playwright browser stays open for multi-step review & final Submit.'
  };
}

module.exports = {
  detectLocalBrowser,
  getPlaywrightStatus,
  openAndAssistForm
};
