let activePortal = 'linkedin';
let autonomyMode = localStorage.getItem('eh_autonomy_mode') || 'autoprep';
let lastAgentThought = null;
let selectedModel = localStorage.getItem('eh_model') || 'qwen2.5:7b';
let routingMode = localStorage.getItem('eh_route') || 'hybrid';
let preferCloud = routingMode === 'cloud';
function useSmartCloud(heavy = true) {
  return routingMode === 'cloud' || (routingMode === 'hybrid' && heavy);
}
let geminiKey = localStorage.getItem('eh_gemini_key') || '';
let selectedResumeTemplate = localStorage.getItem('eh_resume_tpl') || 'consulting';
let telegramBotToken = localStorage.getItem('eh_tg_token') || '';
let telegramChatId = localStorage.getItem('eh_tg_chat') || '';
let autoFillOnOpen = localStorage.getItem('eh_autofill_on_open') !== 'false';
window.setSelectedModel = (v) => { selectedModel = v; localStorage.setItem('eh_model', v); };
window.setRoutingMode = (mode) => {
  routingMode = ['hybrid', 'cloud', 'local'].includes(mode) ? mode : 'hybrid';
  preferCloud = routingMode === 'cloud';
  localStorage.setItem('eh_route', routingMode);
};
window.setPreferCloud = (v) => {
  window.setRoutingMode(v ? 'cloud' : 'local');
};
window.setSelectedResumeTemplate = (v) => { selectedResumeTemplate = v; localStorage.setItem('eh_resume_tpl', v); };
let lastAnalysis = null;
let scannedQuestions = [];
let lastSubmittedQA = [];
let studioProfile = null;
let masterResumeSnapshot = null;
let previewTimer = null;
let isWideChat = false;
let autoFillRunning = false;
let ambientEyesOn = localStorage.getItem('eh_ambient_eyes') !== 'false';
let jarvisVoiceOn = localStorage.getItem('eh_jarvis_voice') !== 'false';
let micRecognition = null;
let micListening = false;
let activeMicStopFn = null;
let pendingSubmitConfirm = null;
let enrollmentSamples = [];
let aiControls = {
  length: localStorage.getItem('eh_ctrl_len') || 'normal',
  tone: localStorage.getItem('eh_ctrl_tone') || 'technical',
  criticMode: localStorage.getItem('eh_ctrl_critic') || 'draft'
};
let lastWhisperState = null;
let ambientRunning = false;
let ambientTimer = null;
let portalSweepOn = localStorage.getItem('eh_portal_sweep') !== 'false';
let portalSweepInProgress = false;
let radarLocationFilter = localStorage.getItem('eh_radar_loc') || 'uae_remote';
let radarCustomCity = localStorage.getItem('eh_radar_custom') || '';
let radarFreshnessDays = Number(localStorage.getItem('eh_radar_days') ?? 7);
let radarKeywordFilter = localStorage.getItem('eh_radar_kw') || '';
const whisperSeenKeys = new Set();
const autoFilledUrls = new Set();
const appliedJobKeys = new Set();
const completedJobKeys = new Set();
let pendingHrApps = [];
let cachedAppsList = [];
let activeMissionAppId = null;
let missionBannerDismissed = false;
let lastSubmittedDedup = { key: '', at: 0 };
let discoveryBatchCycle = 0;

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function getOutreachTodayCount() {
  return Number(localStorage.getItem(`eh_outreach_${todayKey()}`) || 0);
}

function incrementOutreachToday() {
  const next = getOutreachTodayCount() + 1;
  localStorage.setItem(`eh_outreach_${todayKey()}`, String(next));
  refreshDailyGoalBar();
  return next;
}

function getHrStatusMeta(app = {}) {
  const os = String(app.outreachStatus || '').toLowerCase();
  if (os === 'not_found') {
    return { code: 'not_found', label: 'Contact Not Found', badgeCls: 'chip-btn' };
  }
  if (os === 'contacted' || os === 'complete' || Boolean(app.outreachSentAt) || ['Replied', 'Interview', 'Offer'].includes(app.status)) {
    return { code: 'contacted', label: 'HR Contacted ✓✓', badgeCls: 'score-badge' };
  }
  return { code: 'pending', label: 'Pending HR Step 2', badgeCls: 'warn-badge' };
}

function isApplicationComplete(app = {}) {
  const code = getHrStatusMeta(app).code;
  return code === 'contacted' || code === 'not_found';
}

async function refreshDailyGoalBar() {
  try {
    const apps = await window.copilotAPI.getApplications();
    const t = todayKey();
    const appliedToday = (apps || []).filter((a) => String(a.createdAt || a.updatedAt || '').startsWith(t)).length;
    const hrCompleteToday = (apps || []).filter((a) => String(a.outreachSentAt || '').startsWith(t)).length;
    const outreachCount = Math.max(hrCompleteToday, getOutreachTodayCount());
    const appEl = document.getElementById('dailyAppliedCount');
    const outEl = document.getElementById('dailyOutreachCount');
    const stEl = document.getElementById('dailyGoalStatus');
    const fillEl = document.getElementById('dailyGoalBarFill');
    if (appEl) {
      appEl.textContent = `${appliedToday}/5 Applied`;
      appEl.style.color = appliedToday >= 5 ? '#34d399' : '#e5e7eb';
    }
    if (outEl) outEl.textContent = `${outreachCount} HR`;
    if (stEl) {
      const pendingCount = (apps || []).filter((a) => a.status === 'Applied' && !isApplicationComplete(a)).length;
      stEl.textContent = pendingCount > 0 ? `(${pendingCount} HR due)` : (appliedToday >= 5 ? 'Goal ✓' : `${Math.max(0, 5 - appliedToday)} left`);
      stEl.style.color = pendingCount > 0 ? '#fbbf24' : '#34d399';
    }
    if (fillEl) {
      fillEl.style.width = `${Math.min(100, Math.round((appliedToday / 5) * 100))}%`;
    }
  } catch {}
}

function normalizeCardJobKey(url = '', company = '', title = '') {
  const raw = String(url || '').trim();
  if (raw) {
    try {
      const u = new URL(raw);
      const idKeys = ['jk', 'vjk', 'currentjobid', 'gh_jid', 'jobid'];
      const kept = [];
      for (const [k, v] of u.searchParams.entries()) {
        if (idKeys.includes(k.toLowerCase()) && v) kept.push(`${k.toLowerCase()}=${v}`);
      }
      const base = `${u.origin}${u.pathname}`.replace(/\/application\/?$/, '').replace(/\/+$/, '').toLowerCase();
      return kept.length ? `${base}?${kept.sort().join('&').toLowerCase()}` : base;
    } catch {
      const cleanUrl = raw.split('?')[0].replace(/\/application\/?$/, '').replace(/\/+$/, '').trim().toLowerCase();
      if (cleanUrl) return cleanUrl;
    }
  }
  return `${String(company || '').trim().toLowerCase()}::${String(title || '').trim().toLowerCase()}`;
}

let cleanedBogusOnce = false;
let missionBannerExpanded = false;
async function syncAppliedJobKeys() {
  try {
    let apps = await window.copilotAPI.getApplications();
    if (!cleanedBogusOnce && Array.isArray(apps) && apps.length > 0) {
      cleanedBogusOnce = true;
      const bogus = apps.filter((a) => {
        if (['Interview', 'Offer'].includes(a.status)) return false;
        const co = String(a.company || '').trim();
        const role = String(a.role || '').trim();
        const url = String(a.url || '');
        return /^(linkedin|bayt|indeed|indeed uae|naukrigulf|naukrigulf\.com|naukri|mynaukri|gmail|search|employer|company|target role|profile|login|create an account|talentmate\.com|application process form for global)$/i.test(co) ||
          /^(profile|inbox\b)/i.test(role) ||
          /linkedin\.com\/jobs\/search|linkedin\.com\/jobs\/?$|indeed\.com\/jobs\b|bayt\.com\/en\/.*\/jobs\/?$|naukrigulf\.com\/.*jobs-in-|\/auth\/login|\/auth\/create-an-account|\/settings\/profile|\/mnjuser\/profile|\/mnj\/userProfile|\/my-activity|\/candidate\/signup|mail\.google\.com/i.test(url);
      });
      if (bogus.length > 0) {
        for (const b of bogus) {
          await window.copilotAPI.deleteApplication(b.id).catch(() => {});
        }
        apps = await window.copilotAPI.getApplications();
        showToast(`Cleaned ${bogus.length} phantom search saves from tracker`);
      }
    }
    cachedAppsList = apps || [];
    appliedJobKeys.clear();
    completedJobKeys.clear();
    pendingHrApps = [];
    for (const a of cachedAppsList) {
      const k = normalizeCardJobKey(a.url, a.company, a.role);
      const coRole = `${String(a.company || '').trim().toLowerCase()}::${String(a.role || '').trim().toLowerCase()}`;
      if (k) appliedJobKeys.add(k);
      appliedJobKeys.add(coRole);
      if (isApplicationComplete(a)) {
        if (k) completedJobKeys.add(k);
        completedJobKeys.add(coRole);
      } else if (a.status === 'Applied') {
        pendingHrApps.push(a);
      }
    }
    if (!activeMissionAppId && pendingHrApps.length > 0 && !missionBannerDismissed) {
      activeMissionAppId = pendingHrApps[0].id;
    }
    renderActiveMissionBanner();
    refreshDailyGoalBar();
    renderDefaultJobsFeedLanding();
  } catch {}
}

function markMatchingCardsApplied(url = '', company = '', role = '', isComplete = false) {
  const uKey = normalizeCardJobKey(url, company, role);
  const coKey = `${String(company || '').trim().toLowerCase()}::${String(role || '').trim().toLowerCase()}`;
  if (uKey) {
    appliedJobKeys.add(uKey);
    if (isComplete) completedJobKeys.add(uKey);
  }
  if (coKey) {
    appliedJobKeys.add(coKey);
    if (isComplete) completedJobKeys.add(coKey);
  }

  document.querySelectorAll('.job-card[data-job-key]').forEach((card) => {
    const k = card.dataset.jobKey || '';
    const cr = card.dataset.companyRole || '';
    if ((uKey && k === uKey) || (coKey && cr === coKey)) {
      card.classList.toggle('card-complete', Boolean(isComplete));
      card.classList.toggle('card-pending-hr', !isComplete);
      const badgeRow = card.querySelector('.job-card-head div > div');
      if (badgeRow) {
        let tag = card.querySelector('.applied-badge');
        if (!tag) {
          tag = document.createElement('span');
          tag.className = 'applied-badge';
          badgeRow.prepend(tag);
        }
        tag.style.cssText = isComplete
          ? 'font-size:10px;font-weight:700;background:rgba(16,185,129,0.2);color:#34d399;border:1px solid rgba(16,185,129,0.55);padding:1px 6px;border-radius:3px;'
          : 'font-size:10px;font-weight:700;background:rgba(245,158,11,0.16);color:#fbbf24;border:1px solid rgba(245,158,11,0.48);padding:1px 6px;border-radius:3px;';
        tag.textContent = isComplete ? 'Complete ✓✓ (Applied + HR)' : 'Auto-Saved ✓ · Next: Contact HR';
      }
      const markBtn = card.querySelector('.mark-applied-btn');
      if (markBtn) {
        if (isComplete) {
          markBtn.textContent = 'Complete ✓✓';
          markBtn.disabled = true;
        } else {
          markBtn.textContent = 'Contact HR →';
          markBtn.disabled = false;
          markBtn.onclick = () => openHrMissionForCard({ url, company, title: role });
        }
      }
    }
  });
}

function dismissActiveMissionBanner() {
  missionBannerDismissed = true;
  activeApplyingJob = null;
  const el = document.getElementById('activeMissionBanner');
  if (el) el.style.display = 'none';
  const sub = document.getElementById('subpanel-jobs');
  if (sub) sub.classList.remove('focus-active');
}

function selectActiveMissionApp(appId) {
  activeMissionAppId = appId;
  missionBannerDismissed = false;
  renderActiveMissionBanner();
}

async function openHrMissionForCard(meta = {}) {
  missionBannerDismissed = false;
  missionBannerExpanded = true;
  await syncAppliedJobKeys();
  const uKey = normalizeCardJobKey(meta.url, meta.company, meta.title);
  const coKey = `${String(meta.company || '').trim().toLowerCase()}::${String(meta.title || '').trim().toLowerCase()}`;
  const found = cachedAppsList.find((a) =>
    normalizeCardJobKey(a.url, a.company, a.role) === uKey ||
    `${String(a.company || '').trim().toLowerCase()}::${String(a.role || '').trim().toLowerCase()}` === coKey
  );
  if (found) {
    activeMissionAppId = found.id;
    renderActiveMissionBanner();
    if (!found.outreach?.primaryHrEmail) await findHrForActiveMission(found.id);
    return;
  }
  await markCardAppliedManually(meta);
}

async function regenerateMissionPitchWithPersona(appId, persona = 'cto') {
  const app = cachedAppsList.find((a) => a.id === appId);
  if (!app) return;
  showToast(`Tuning pitch for ${persona.toUpperCase()} persona…`);
  try {
    const res = await window.copilotAPI.draftOutreach({
      target: {
        company: app.company,
        role: app.role,
        persona,
        contactName: persona === 'founder' ? 'Founder' : (persona === 'cto' ? 'CTO / Engineering Lead' : 'Talent Acquisition'),
        context: app.notes || ''
      },
      options: { model: selectedModel, preferCloud: useSmartCloud(true), geminiKey, controls: aiControls, autonomyMode }
    });
    const nextOutreach = {
      ...(app.outreach || {}),
      persona,
      connectionNote: res?.outreach?.connectionNote || app.outreach?.connectionNote || '',
      followUpMessage: res?.outreach?.followUpMessage || app.outreach?.followUpMessage || ''
    };
    await window.copilotAPI.upsertApplication({ ...app, outreach: nextOutreach });
    await syncAppliedJobKeys();
    renderActiveMissionBanner();
    showToast(`Pitch updated for ${persona.toUpperCase()}!`);
  } catch (err) {
    showToast('Persona rewrite error: ' + err.message);
  }
}

async function generateSolutionBriefForActive(jobObj = null) {
  const target = jobObj || activeApplyingJob || {
    company: lastAnalysis?.company || 'Target Company',
    title: lastAnalysis?.roleTitle || 'Forward-Deployed AI & Solutions Engineer',
    description: lastAnalysis?.jdText || ''
  };
  showToast(`Crafting Week-1 Solution Brief PDF for ${target.company || 'target role'}…`);
  try {
    const res = await window.copilotAPI.generateSolutionBrief({
      jobData: target,
      options: { model: selectedModel, preferCloud, geminiKey }
    });
    if (res?.filePath) {
      await window.copilotAPI.openResumePdf(res.filePath);
      showToast(`Generated & opened ${res.fileName}!`);
    }
  } catch (err) {
    showToast('Solution Brief error: ' + err.message);
  }
}

async function findHrForActiveMission(appId) {
  const app = cachedAppsList.find((a) => a.id === appId);
  if (!app) return;
  showToast(`Searching HR email & LinkedIn contacts for ${app.company}…`);
  try {
    const [hrRes, outreachRes] = await Promise.all([
      window.copilotAPI.findHrEmail({ company: app.company, url: app.url || '', jdText: app.notes || '' }),
      app.outreach?.connectionNote
        ? Promise.resolve(null)
        : window.copilotAPI.draftOutreach({
            target: { company: app.company, contactName: 'Hiring Team', role: app.role, context: app.notes || '' },
            options: { model: selectedModel, preferCloud, geminiKey, controls: aiControls }
          }).catch(() => null)
    ]);
    const nextOutreach = {
      ...(app.outreach || {}),
      verifiedEmails: hrRes?.verifiedEmails || app.outreach?.verifiedEmails || [],
      mxVerifiedDomain: hrRes?.mxVerifiedDomain || app.outreach?.mxVerifiedDomain || '',
      suggestedPatterns: hrRes?.suggestedPatterns || app.outreach?.suggestedPatterns || [],
      primaryHrEmail: hrRes?.primaryHrEmail || app.outreach?.primaryHrEmail || '',
      hrGoogleSearchUrl: hrRes?.hrGoogleSearchUrl || app.outreach?.hrGoogleSearchUrl || '',
      emailSourceNote: hrRes?.emailSourceNote || app.outreach?.emailSourceNote || '',
      contactLinks: hrRes?.contactLinks || app.outreach?.contactLinks || [],
      connectionNote: app.outreach?.connectionNote || outreachRes?.outreach?.connectionNote ||
        `Hi, just applied for ${app.role} at ${app.company} (based in Dubai, immediate joiner, ~3 yrs building full-stack & AI agent systems). Would love to connect!`,
      followUpMessage: app.outreach?.followUpMessage || outreachRes?.outreach?.followUpMessage || ''
    };
    await window.copilotAPI.upsertApplication({ ...app, outreach: nextOutreach });
    await syncAppliedJobKeys();
    showToast(nextOutreach.primaryHrEmail ? `Found HR email: ${nextOutreach.primaryHrEmail}` : (nextOutreach.mxVerifiedDomain ? `MX domain verified (${nextOutreach.mxVerifiedDomain}) — check patterns` : `LinkedIn HR contacts ready for ${app.company}`));
  } catch (err) {
    showToast('HR search failed: ' + err.message);
  }
}

async function runVisualFormInspect() {
  const wv = getActiveWebview();
  if (!wv) return;
  switchPage('portals');
  switchSubtab('chat');
  const card = appendChatCard('Capturing screen & inspecting visible errors/fields with Vision AI…');
  try {
    const res = await window.copilotAPI.visualInspectForm(wv.getWebContentsId(), '', {
      preferCloud,
      geminiKey
    });
    card.innerHTML = `
      <div class="tool-action-tag">VISUAL FORM CHECK · ${esc(res.model || res.provider)}</div>
      <div>${window.MarkdownLite.render(res.notes || 'No visual blockers spotted.')}</div>`;
  } catch (err) {
    card.innerHTML = `
      <div class="tool-action-tag">VISUAL FORM CHECK</div>
      <div class="muted">${esc(err.message)}</div>`;
  }
}

function safeWebviewUrl(wv) {
  try {
    if (!wv) return '';
    const src = wv.getAttribute('src') || '';
    if (!src || src === 'about:blank') return '';
    return typeof wv.getURL === 'function' ? (wv.getURL() || '') : src;
  } catch {
    return '';
  }
}

async function ensureGmailWebviewReady(gmailWv, timeoutMs = 9500) {
  if (!gmailWv) return false;
  let cur = safeWebviewUrl(gmailWv);
  if (!cur) {
    const targetSrc = gmailWv.getAttribute('data-src') || 'https://mail.google.com/mail/u/0/#inbox';
    await new Promise((resolve) => {
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(); } };
      gmailWv.addEventListener('did-finish-load', finish, { once: true });
      gmailWv.addEventListener('dom-ready', () => setTimeout(finish, 1800), { once: true });
      setTimeout(finish, timeoutMs);
      gmailWv.setAttribute('src', targetSrc);
    });
    await new Promise((r) => setTimeout(r, 1500));
    cur = safeWebviewUrl(gmailWv);
  }
  return /mail\.google\.com/i.test(cur);
}

async function scanGmailRepliesIntoCrm({ silent = false, autoLoadGmail = false } = {}) {
  const gmailWv = document.getElementById('wv-gmail');
  const btn = document.getElementById('scanGmailCrmBtn');
  if (!gmailWv) {
    if (!silent) showToast('Gmail portal webview unavailable.');
    return { scanned: 0, updated: 0, reason: 'Gmail webview unavailable' };
  }
  if (btn) { btn.disabled = true; btn.textContent = 'Checking Gmail…'; }
  try {
    let isReady = /mail\.google\.com/i.test(safeWebviewUrl(gmailWv));
    if (!isReady) {
      if (silent && !autoLoadGmail) return { scanned: 0, updated: 0, reason: 'Gmail tab not loaded yet' };
      if (!silent) showToast('Loading Gmail inbox in background…');
      isReady = await ensureGmailWebviewReady(gmailWv);
      if (!isReady) {
        if (!silent) {
          showToast('Sign in to Gmail first, then click Scan Gmail Replies!');
          switchPage('portals');
          selectPortal('gmail');
        }
        return { scanned: 0, updated: 0, reason: 'Sign in to Gmail inside EdgeHire first' };
      }
    }
    if (btn) btn.textContent = 'Scanning Inbox…';
    const apps = await window.copilotAPI.getApplications();
    const candidates = (apps || []).filter((a) => a.status === 'Applied');
    if (!candidates.length) {
      if (!silent) showToast('No Applied rows waiting for replies.');
      return { scanned: 0, updated: 0, reason: 'No Applied rows waiting' };
    }
    let scan = await window.PortalBridge.scanGmailReplies(gmailWv, candidates);
    if (scan?.authRequired) {
      if (!silent) {
        showToast('Please sign in to Gmail first, then click Scan Gmail Replies!');
        switchPage('portals');
        selectPortal('gmail');
      }
      return { scanned: 0, updated: 0, reason: 'Sign in to Gmail inside EdgeHire first' };
    }
    if (!scan?.ok || scan.scannedRows === 0) {
      // If Gmail rows hadn't finished hydrating, wait briefly once and retry
      await new Promise((r) => setTimeout(r, 1400));
      scan = await window.PortalBridge.scanGmailReplies(gmailWv, candidates);
    }
    if (!scan?.ok) {
      if (!silent) showToast(scan?.reason || 'Could not read Gmail rows yet — open Gmail tab once.');
      return { scanned: 0, updated: 0 };
    }
    let updated = 0;
    const matchedCompanies = [];
    const nowIso = new Date().toISOString();
    const tgSentAt = (telegramBotToken && telegramChatId) ? nowIso : null;
    for (const m of (scan.matches || [])) {
      const target = candidates.find((a) => a.id === m.appId);
      if (!target) continue;
      if (target.status === m.signal) continue;
      await window.copilotAPI.upsertApplication({
        ...target,
        status: m.signal,
        telegramNotifiedAt: tgSentAt || target.telegramNotifiedAt || null,
        notes: `${m.signal} detected in Gmail: ${m.snippet}`
      });
      updated++;
      matchedCompanies.push(`${m.company} (${m.signal})`);
    }
    if (updated > 0) {
      await syncAppliedJobKeys();
      await loadCRM();
      const summaryTxt = matchedCompanies.slice(0, 3).join(', ');
      showToast(`Gmail Watcher updated ${updated}: ${summaryTxt}`);
      speakJarvis(`Good news: detected email updates for ${matchedCompanies.slice(0, 2).join(' and ')}.`);
      if (telegramBotToken && telegramChatId && window.copilotAPI.sendTelegramAlert) {
        window.copilotAPI.sendTelegramAlert({
          token: telegramBotToken,
          chatId: telegramChatId,
          text: `EdgeHire Gmail Alert: ${summaryTxt}`
        }).catch(() => {});
      }
    } else if (!silent) {
      showToast(`Checked ${scan.scannedRows || 0} inbox rows — no new interview or reply threads found.`);
    }
    return { scanned: scan.scannedRows || 0, updated, matchedCompanies };
  } catch (err) {
    if (!silent) showToast(`Gmail scan error: ${err?.message || 'Failed'}`);
    return { scanned: 0, updated: 0 };
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Scan Gmail Replies'; }
  }
}

async function runHrBlitzQueue() {
  const btn = document.getElementById('hrBlitzBtn');
  await syncAppliedJobKeys();
  const pool = (pendingHrApps || [])
    .filter((a) => !/^(employer|company|confidential|confidential company|target role)$/i.test(String(a.company || '').trim()))
    .sort((a, b) => {
      const aHasEmail = a.outreach?.primaryHrEmail ? 1 : 0;
      const bHasEmail = b.outreach?.primaryHrEmail ? 1 : 0;
      if (aHasEmail !== bHasEmail) return bHasEmail - aHasEmail;
      return Number(b.fitScore || 0) - Number(a.fitScore || 0);
    })
    .slice(0, 10);

  if (!pool.length) return showToast('No eligible Pending HR companies right now.');
  if (btn) { btn.disabled = true; btn.textContent = `Scanning HR 0/${pool.length}…`; }
  let foundEmails = 0;
  let mxDomains = 0;
  let firstReadyApp = null;
  try {
    for (let i = 0; i < pool.length; i++) {
      const a = pool[i];
      if (btn) btn.textContent = `Scanning HR ${i + 1}/${pool.length}…`;
      try {
        const hrRes = await window.copilotAPI.findHrEmail({ company: a.company, url: a.url || '', jdText: a.notes || '' });
        const nextOutreach = {
          ...(a.outreach || {}),
          verifiedEmails: hrRes?.verifiedEmails || a.outreach?.verifiedEmails || [],
          mxVerifiedDomain: hrRes?.mxVerifiedDomain || a.outreach?.mxVerifiedDomain || '',
          suggestedPatterns: hrRes?.suggestedPatterns || a.outreach?.suggestedPatterns || [],
          primaryHrEmail: hrRes?.primaryHrEmail || a.outreach?.primaryHrEmail || '',
          hrGoogleSearchUrl: hrRes?.hrGoogleSearchUrl || a.outreach?.hrGoogleSearchUrl || '',
          emailSourceNote: hrRes?.emailSourceNote || a.outreach?.emailSourceNote || '',
          contactLinks: hrRes?.contactLinks || a.outreach?.contactLinks || [],
          connectionNote: a.outreach?.connectionNote ||
            `Hi, just applied for ${a.role} at ${a.company} (Dubai resident, immediate joiner, ~3 yrs building full-stack & AI systems). Would love to connect!`
        };
        await window.copilotAPI.upsertApplication({ ...a, outreach: nextOutreach });
        if (nextOutreach.primaryHrEmail) {
          foundEmails++;
          if (!firstReadyApp) firstReadyApp = a;
        } else if (nextOutreach.mxVerifiedDomain) {
          mxDomains++;
          if (!firstReadyApp) firstReadyApp = a;
        }
      } catch {}
    }
    await syncAppliedJobKeys();
    await loadCRM();
    const target = firstReadyApp || pool[0];
    if (target) {
      selectActiveMissionApp(target.id);
      missionBannerExpanded = true;
      switchPage('portals');
      switchSubtab('jobs');
      renderActiveMissionBanner();
    }
    showToast(`HR Blitz ready: ${foundEmails} verified emails + ${mxDomains} MX domains across ${pool.length} companies!`);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'HR Blitz (Top 10 Pending)'; }
  }
}

function openLinkedInHrForMission(appId, linkIdx = 0) {
  const app = cachedAppsList.find((a) => a.id === appId);
  if (!app) return;
  const note = app.outreach?.connectionNote || `Hi, just applied for ${app.role} at ${app.company}. Based in Dubai (immediate joiner) with ~3 yrs full-stack & AI engineering ownership. Would love to connect!`;
  copyText(note, 'LinkedIn Connect Note copied — paste when messaging HR!');
  const targetUrl = app.outreach?.contactLinks?.[linkIdx]?.url ||
    `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${app.company} technical recruiter OR talent acquisition`)}`;
  openJobFromCard(targetUrl, 'linkedin');
}

async function completeActiveMissionOutreach(appId, channel = 'hr_outreach', targetStatus = 'contacted') {
  const app = cachedAppsList.find((a) => a.id === appId);
  if (!app) return;
  const nowIso = new Date().toISOString();
  const statusCode = targetStatus === 'not_found' ? 'not_found' : 'contacted';
  await window.copilotAPI.upsertApplication({
    ...app,
    outreachStatus: statusCode,
    outreachSentAt: statusCode === 'contacted' ? nowIso : null,
    outreachChannel: statusCode === 'not_found' ? 'none' : channel
  });
  await updateQueuedJobStatus({ url: app.url, company: app.company, role: app.role }, statusCode);
  if (statusCode === 'contacted') incrementOutreachToday();
  markMatchingCardsApplied(app.url, app.company, app.role, true);
  await syncAppliedJobKeys();
  const nextPending = pendingHrApps[0];
  activeMissionAppId = nextPending ? nextPending.id : null;
  renderActiveMissionBanner();
  loadCRM().catch(() => {});
  if (statusCode === 'not_found') {
    showToast(`${app.company} marked Contact Not Found`);
    speakJarvis(`Marked ${app.company} as contact not found. Moving to next company.`);
  } else {
    showToast(`✓✓ ${app.company} Application + HR Contacted!`);
    speakJarvis(`${app.company} application and HR outreach complete. Ready for next opportunity.`);
  }
}

let activeApplyingJob = null;
let lastPhase2ApplyDebug = null;
let autoCraftPromise = null;
let defaultMasterResumePath = '';

async function openSpecificPdf(filePath) {
  if (!filePath) return showToast('No tailored PDF saved yet for this job.');
  if (window.copilotAPI.openResumePdf) {
    const ok = await window.copilotAPI.openResumePdf(filePath);
    if (ok) return;
  }
  await window.copilotAPI.showResumeFile(filePath);
}

async function useMasterResumeForFocus() {
  if (!defaultMasterResumePath && window.copilotAPI.listGeneratedPdfs) {
    const listRes = await window.copilotAPI.listGeneratedPdfs();
    const master = (listRes?.files || []).find((f) => /resume\.pdf$/i.test(f.name)) || (listRes?.files || [])[0];
    if (master?.path) defaultMasterResumePath = master.path;
  }
  if (!defaultMasterResumePath) return showToast('No Master PDF found in generated folder.');
  await window.copilotAPI.setActivePdf(defaultMasterResumePath);
  if (studioProfile) studioProfile.resumePath = defaultMasterResumePath;
  if (activeApplyingJob) {
    activeApplyingJob.tailoredPdfName = defaultMasterResumePath.split(/[\\/]/).pop();
    activeApplyingJob.tailoredPdfPath = defaultMasterResumePath;
    renderActiveMissionBanner();
  }
  showToast('Switched back to Master CV PDF!');
}

function evaluateJobShield(jdText = '', company = '', title = '', baseScore = null) {
  const rawBody = String(jdText || '');
  const bodyNoSeo = rawBody.replace(/\bKeywords\s*[:\n][\s\S]{0,600}$/i, '');
  const txt = `${title}\n${bodyNoSeo}`.toLowerCase();
  const warnings = [];
  let penalty = 0;

  if (/\bposted\s+30\+\s+days\s+ago\b/i.test(txt)) {
    warnings.push('Stale listing: Posted 30+ days ago (likely closed)');
    penalty += 28;
  }
  if (/\b(uae\s+nationals?\s+only|emirati\s+only|emiratisation\s+role|family\s+book|khulasat)\b/i.test(txt)) {
    warnings.push('Emiratization / UAE Nationals Only requirement');
    penalty += 28;
  }
  const yrsMatch = txt.match(/\b(6|7|8|9|10|12)\+?\s*(?:to\s*\d+\s*)?(?:years?|yrs?)\s+(?:of\s+)?(?:experience|exp)/i);
  if (yrsMatch) {
    warnings.push(`Strict seniority gate (${yrsMatch[1]}+ yrs experience vs ~3 yrs)`);
    penalty += Number(yrsMatch[1]) >= 8 ? 22 : 14;
  }
  if (/\b(security\s+clearance|ts\/sci)\b/i.test(txt)) {
    warnings.push('Government clearance requirement detected');
    penalty += 24;
  }
  if (/\b(india|vadodara|bengaluru|bangalore|mumbai|hyderabad|pune|chennai|delhi|noida|gurgaon|gurugram)\b/i.test(txt) && !/\b(dubai|uae|abu\s*dhabi|sharjah|ajman|ras\s*al\s*khaimah|fujairah|umm\s*al\s*quwain|al\s*ain|united\s*arab\s*emirates)\b/i.test(txt)) {
    warnings.push('Non-UAE location detected (India)');
    penalty += 26;
  }
  if (/\b(contractual\s+basis|\bcth\b|contract[- ]to[- ]hire)\b/i.test(txt)) {
    warnings.push('Contractual / CTH staffing role');
    penalty += 10;
  }
  if (rawBody.length >= 350) {
    const bodyLow = bodyNoSeo.toLowerCase();
    const mismatchHits = [];
    if (/\bflutter\b/i.test(bodyLow)) mismatchHits.push('Flutter');
    if (/\bspring\s*boot\b/i.test(bodyLow) || /\bjava\b(?!\s*script)/i.test(bodyLow)) mismatchHits.push('Java/Spring');
    if (/\b(\.net|c#|laravel|php|liferay|strapi|ruby\s+on\s+rails|c\+\+)\b/i.test(bodyLow)) mismatchHits.push('Java/.NET/PHP/Legacy');
    const hasCoreNodeReact = /\b(node\.?js|react(?:\.?js)?|next\.?js|typescript)\b/i.test(bodyLow);
    if (mismatchHits.length > 0 && !hasCoreNodeReact) {
      warnings.push(`Mandatory stack mismatch in JD: ${mismatchHits.join(' + ')} (Node/React only in SEO Keywords)`);
      penalty += 24;
    }
  }
  const salMatch = rawBody.match(/\bAED\s*([\d,]{4,7})(?:\s*[-–to]+\s*(?:AED\s*)?([\d,]{4,7}))?(?:\s*\/?\s*(?:mo|month))?/i);
  if (salMatch) {
    const lo = parseInt(salMatch[1].replace(/,/g, ''), 10);
    const hi = salMatch[2] ? parseInt(salMatch[2].replace(/,/g, ''), 10) : lo;
    if (hi >= 2000 && hi < 11000 && !/year|annual|yr/i.test(salMatch[0])) {
      warnings.push(`Low salary disclosed (Max AED ${hi.toLocaleString()}/mo vs AED 14,000 target)`);
      penalty += 20;
    }
  }
  const coLow = String(company || '').trim().toLowerCase();
  const normRole = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const badCrmRoleRe = /^(\d+\s+notifications?|thank you for applying|careers at\b|jobs at\b|target role$)/i;
  const tiNorm = normRole(title);
  if (coLow && coLow.length >= 2) {
    const coApps = (cachedAppsList || []).filter((a) => String(a.company || '').trim().toLowerCase() === coLow);
    const exactHit = tiNorm.length >= 4 && coApps.find((a) => {
      const aRole = String(a.role || '').trim();
      if (!aRole || badCrmRoleRe.test(aRole)) return false;
      const aNorm = normRole(aRole);
      return aNorm === tiNorm || (aNorm.length >= 8 && tiNorm.includes(aNorm)) || (tiNorm.length >= 8 && aNorm.includes(tiNorm));
    });
    if (exactHit) {
      warnings.push(`Already applied to this exact role: ${exactHit.company} (${exactHit.role}) on ${String(exactHit.createdAt || exactHit.appliedAt || '').slice(0, 10)}`);
      penalty += 35;
    } else if (coApps.length > 0) {
      warnings.push(`Note: applied to another role at ${coApps[0].company} earlier (verify before re-applying)`);
    }
  }

  const stackCheck = [
    ['Node.js', /\bnode(?:\.js)?\b/i],
    ['TypeScript', /\btypescript\b/i],
    ['React', /\breact(?:\.js)?\b/i],
    ['Next.js', /\bnext\.?js\b/i],
    ['Python', /\bpython\b/i],
    ['PostgreSQL', /\bpostgres(?:ql)?\b/i],
    ['MongoDB', /\bmongodb\b/i],
    ['AWS', /\baws\b/i],
    ['Docker', /\bdocker\b/i],
    ['LLMs / RAG', /\b(?:llm|rag|langchain|agentic|genai|generative ai)\b/i]
  ];
  const matched = [];
  const missing = [];
  for (const [lbl, re] of stackCheck) {
    if (re.test(txt)) matched.push(lbl);
  }
  const jdLower = txt;
  if (/\bkubernetes|k8s\b/i.test(jdLower)) missing.push('Kubernetes');
  if (/\bgraphql\b/i.test(jdLower)) missing.push('GraphQL');
  if (/\bnext\.?js\b/i.test(jdLower)) missing.push('Next.js');
  if (/\bazure\b/i.test(jdLower)) missing.push('Azure');
  if (/\bgcp|google cloud\b/i.test(jdLower)) missing.push('GCP');

  const startScore = Number.isFinite(Number(baseScore)) ? Number(baseScore) : 82;
  const honestScore = Math.max(18, Math.min(98, startScore - penalty));
  return {
    checked: Boolean(jdText && jdText.length > 80),
    warnings,
    honestScore,
    skipRecommended: penalty >= 20,
    matched,
    missing: missing.slice(0, 3)
  };
}

async function skipActiveTrapAndNext() {
  if (!activeApplyingJob) return openNextQueuedJob();
  const j = activeApplyingJob;
  const reason = (j.shield?.warnings || []).join(' · ') || 'Mismatch spotted in Full-JD Shield';
  await window.copilotAPI.recordJobFeedback({
    url: j.url,
    company: j.company,
    title: j.title,
    action: 'skip',
    reason: reason.slice(0, 120)
  });
  await updateQueuedJobStatus({ id: j.id, url: j.url, company: j.company, role: j.title }, 'skipped');
  activeApplyingJob = null;
  showToast(`Skipped ${j.company} & trained AI filter!`);
  return openNextQueuedJob();
}

async function inspectOpenJobShieldForActiveJob() {
  if (!activeApplyingJob) return;
  try {
    const wv = getActiveWebview();
    let jdText = activeApplyingJob.description || '';
    if (wv) {
      const page = await window.PortalBridge.extractPage(wv).catch(() => null);
      if (page?.text && page.text.length > jdText.length) jdText = page.text;
    }
    if (!jdText) return;
    activeApplyingJob.description = jdText;
    const shield = evaluateJobShield(jdText, activeApplyingJob.company, activeApplyingJob.title, activeApplyingJob._baseProbabilityScore ?? activeApplyingJob.probabilityScore);
    activeApplyingJob.shield = shield;
    if (shield.warnings.length > 0 && Number.isFinite(shield.honestScore)) {
      activeApplyingJob.probabilityScore = shield.honestScore;
    }
    renderActiveMissionBanner();
  } catch {}
}

async function craftAndSaveTailoredPdfForJob(job = {}, { silent = true, jdOverride = '' } = {}) {
  if (autoCraftPromise) return autoCraftPromise;
  autoCraftPromise = (async () => {
    try {
      const baseProfile = studioProfile || await window.copilotAPI.getProfile();
      if (!defaultMasterResumePath && baseProfile?.resumePath) defaultMasterResumePath = baseProfile.resumePath;
      const copyProfile = JSON.parse(JSON.stringify(baseProfile));
      const fullJd = jdOverride || job.description || job.title || '';
      try {
        const tRes = await window.copilotAPI.tailorResume({
          jobData: { title: `${job.company || ''} ${job.title || ''}`, text: fullJd },
          options: { model: selectedModel, preferCloud, geminiKey }
        });
        const t = tRes?.tailored || {};
        if (t.headline) copyProfile.headline = t.headline;
        if (t.summary) copyProfile.summary = t.summary;
        if (Array.isArray(t.bulletOrder) && copyProfile.experience?.[0]?.highlights?.length) {
          const orig = copyProfile.experience[0].highlights;
          copyProfile.experience[0].highlights = t.bulletOrder.map((i) => orig[i]).filter(Boolean);
        }
      } catch {}

      const safeCo = String(job.company || 'Target').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 22) || 'Target';
      const pdfRes = await window.copilotAPI.exportResumePdf({
        profileInput: copyProfile,
        fileName: `Mohamed_Thawfeeq_${safeCo}`,
        setAsActive: true,
        persistProfile: false
      });
      if (studioProfile && pdfRes?.filePath) studioProfile.resumePath = pdfRes.filePath;
      const lbl = document.getElementById('activeResumeLabel');
      if (lbl && pdfRes?.fileName) lbl.textContent = `Active PDF: ${pdfRes.fileName}`;

      if (activeApplyingJob && (!job.company || activeApplyingJob.company === job.company)) {
        activeApplyingJob.tailoredPdfName = pdfRes?.fileName || '';
        activeApplyingJob.tailoredPdfPath = pdfRes?.filePath || '';
        renderActiveMissionBanner();
      }
      if (pdfRes?.fileName) {
        await updateQueuedJobStatus(
          { id: job.id, url: job.url || job.applyUrl, company: job.company, role: job.title },
          null,
          { tailoredPdfName: pdfRes.fileName, tailoredPdfPath: pdfRes.filePath || '' }
        );
      }
      if (!silent && pdfRes?.fileName) showToast(`Crafted & saved ${pdfRes.fileName}!`);
      return pdfRes;
    } catch {
      return null;
    } finally {
      autoCraftPromise = null;
    }
  })();
  return autoCraftPromise;
}

async function startGuidedApplyFromQueue(jobId) {
  const jobs = await window.copilotAPI.getJobsQueue();
  const target = (jobs || []).find((j) => j.id === jobId);
  if (!target) return showToast('Job not found in queue.');
  return startGuidedApplyJob(target);
}

let lastOpenedJobScanToken = 0;

async function autoScanOpenedJobJd(jobSnapshot, token) {
  try {
    const wv = getActiveWebview();
    if (wv) {
      await waitForWebviewIdle(wv, 8500);
    }
    await new Promise((r) => setTimeout(r, 1100));
    if (token !== lastOpenedJobScanToken) return;
    await inspectOpenJobShieldForActiveJob();
    await analyzeActiveJob({ targetJobId: jobSnapshot.id || '', autoTriggered: true, jobFallback: jobSnapshot });
  } catch {}
}

function startGuidedApplyJob(job = {}) {
  const url = job.applyUrl || job.jobUrl || job.url || '';
  const scanToken = ++lastOpenedJobScanToken;
  lastPhase2ApplyDebug = null;
  scannedQuestions = [];
  if (typeof dismissWhisper === 'function') dismissWhisper();
  activeApplyingJob = {
    id: job.id || '',
    company: job.company || 'Company',
    title: job.title || 'Target Role',
    portal: job.portal || 'linkedin',
    location: formatJobLoc(job),
    url,
    probabilityScore: job.probabilityScore ?? job.score ?? null,
    _baseProbabilityScore: job.probabilityScore ?? job.score ?? null,
    description: job.description || job.snippet || '',
    whyYouWin: job.classification?.whyYouWin || '',
    watchOut: job.classification?.watchOut || '',
    tailoredPdfName: job.tailoredPdfName || '',
    tailoredPdfPath: job.tailoredPdfPath || '',
    shield: evaluateJobShield(job.description || job.snippet || '', job.company, job.title, job.probabilityScore ?? job.score ?? null),
    step: 'opened',
    applyDebug: null
  };
  lastAnalysis = {
    ...(lastAnalysis || {}),
    company: activeApplyingJob.company,
    roleTitle: activeApplyingJob.title,
    jdText: activeApplyingJob.description || '',
    probabilityScore: activeApplyingJob.probabilityScore
  };
  missionBannerDismissed = false;
  missionBannerExpanded = true;
  if (url) openJobFromCard(url, activeApplyingJob.portal);
  switchPage('portals');
  switchSubtab('jobs');
  const fitCard = document.getElementById('fitResultCard');
  if (fitCard) {
    const savedScore = job.probabilityScore ?? job.score ?? null;
    if (job.jdVerdict && job.jdVerdict !== 'RETRY') {
      const vColor = job.jdVerdict === 'APPLY' ? '#34d399' : (job.jdVerdict === 'STRETCH' ? '#fbbf24' : '#fca5a5');
      fitCard.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
          <span class="score-badge" style="color:${vColor};">Pre-Scanned: ${esc(job.jdVerdict)}</span>
          <span style="font-weight:700;font-size:13px;color:var(--text-strong);">${savedScore ?? '—'}% Fit</span>
        </div>
        <div style="font-size:13px;font-weight:700;margin-top:6px;color:var(--text-strong);">${esc(activeApplyingJob.title)}${activeApplyingJob.company ? ` @ ${esc(activeApplyingJob.company)}` : ''}</div>
        <div class="intel-why" style="margin-top:5px;font-size:11.5px;">${esc(job.jdReason || job.classification?.whyYouWin || 'Passed Sniper Batch Scan')}</div>
        <div class="muted" style="margin-top:5px;font-size:11px;">Already filtered by Sniper Batch Scan — click <strong>Scan Open JD</strong> above anytime if you want to re-scan.</div>`;
    } else {
      fitCard.innerHTML = `<div class="muted">Opened <strong>${esc(activeApplyingJob.title)}</strong>${activeApplyingJob.company ? ` @ ${esc(activeApplyingJob.company)}` : ''}. Click <strong>Scan Open JD</strong> above if you want a full AI fit scan before applying.</div>`;
    }
  }
  renderActiveMissionBanner();
  if (!activeApplyingJob.tailoredPdfPath) {
    craftAndSaveTailoredPdfForJob(activeApplyingJob, { silent: true }).catch(() => {});
  } else {
    window.copilotAPI.setActivePdf(activeApplyingJob.tailoredPdfPath).catch(() => {});
  }
}

async function markApplyingJobAsApplied() {
  if (!activeApplyingJob) return;
  const target = activeApplyingJob;
  await markCardAppliedManually({
    url: target.url,
    portal: target.portal,
    company: target.company,
    title: target.title,
    score: target.probabilityScore,
    description: target.description,
    tailoredPdfName: target.tailoredPdfName,
    tailoredPdfPath: target.tailoredPdfPath
  });
}

async function updateQueuedJobStatus(meta = {}, newStatus = 'applied', extraFields = {}) {
  try {
    const q = await window.copilotAPI.getJobsQueue();
    const uKey = normalizeCardJobKey(meta.url, meta.company, meta.role || meta.title);
    const coRole = `${String(meta.company || '').trim().toLowerCase()}::${String(meta.role || meta.title || '').trim().toLowerCase()}`;
    let changed = false;
    const next = (q || []).map((j) => {
      const jk = normalizeCardJobKey(j.applyUrl || j.jobUrl || j.url, j.company, j.title);
      const jCoRole = `${String(j.company || '').trim().toLowerCase()}::${String(j.title || '').trim().toLowerCase()}`;
      if ((uKey && jk === uKey) || (coRole && jCoRole === coRole) || (meta.id && j.id === meta.id)) {
        changed = true;
        return {
          ...j,
          ...extraFields,
          status: newStatus !== null && newStatus !== undefined ? newStatus : j.status,
          updatedAt: new Date().toISOString()
        };
      }
      return j;
    });
    if (changed) {
      await window.copilotAPI.saveJobsQueue(next);
      await updateScannedQueueBadge();
    }
  } catch {}
}

function renderCompanyAvatar(company = '') {
  const clean = String(company || 'CO').replace(/\b(llc|l\.l\.c|inc|ltd|dmcc|corp|group)\b\.?/gi, '').trim() || 'CO';
  const words = clean.split(/[\s\-_./]+/).filter(Boolean);
  const initials = words.length >= 2
    ? `${words[0][0]}${words[1][0]}`.toUpperCase()
    : clean.slice(0, 2).toUpperCase();
  const palette = [
    ['rgba(79,130,247,0.16)', '#8ab4f8'],
    ['rgba(16,185,129,0.16)', '#34d399'],
    ['rgba(129,140,248,0.16)', '#a5b4fc'],
    ['rgba(20,184,166,0.16)', '#5eead4'],
    ['rgba(245,158,11,0.16)', '#fbbf24'],
    ['rgba(167,139,250,0.16)', '#c4b5fd']
  ];
  let hash = 0;
  for (let i = 0; i < clean.length; i++) hash = ((hash << 5) - hash) + clean.charCodeAt(i);
  const [bg, fg] = palette[Math.abs(hash) % palette.length];
  return `<div class="co-avatar" style="background:${bg};color:${fg};">${esc(initials || 'CO')}</div>`;
}

function renderSvgNodeStepper(steps = []) {
  return `<div class="svg-stepper">${steps.map((s, i) => {
    const icon = s.state === 'done'
      ? `<svg width="15" height="15" viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="7" fill="rgba(16,185,129,0.18)" stroke="#34d399" stroke-width="1.4"/><polyline points="4.8 8.2 7 10.4 11.4 5.8" stroke="#34d399" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`
      : (s.state === 'active'
        ? `<svg width="15" height="15" viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="7" fill="rgba(79,130,247,0.18)" stroke="#4f82f7" stroke-width="1.4"/><circle cx="8" cy="8" r="2.8" fill="#8ab4f8"/></svg>`
        : `<svg width="15" height="15" viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="6.5" stroke="rgba(255,255,255,0.22)" stroke-width="1.3"/></svg>`);
    const line = i < steps.length - 1
      ? `<div class="svg-step-line ${s.state === 'done' ? 'done' : ''}"></div>`
      : '';
    return `<div class="svg-step-item ${s.state}">${icon}<span>${esc(s.label)}</span></div>${line}`;
  }).join('')}</div>`;
}

function toggleRailStatusPopover(force) {
  const pop = document.getElementById('railStatusPopover');
  if (!pop) return;
  const open = typeof force === 'boolean' ? force : (pop.style.display === 'none' || !pop.style.display);
  pop.style.display = open ? 'flex' : 'none';
}

document.addEventListener('click', (e) => {
  const pop = document.getElementById('railStatusPopover');
  const trg = document.getElementById('railStatusTrigger');
  if (pop && pop.style.display === 'flex' && !pop.contains(e.target) && (!trg || !trg.contains(e.target))) {
    pop.style.display = 'none';
  }
});

function renderOddsRingSvg(pct, label = 'Odds') {
  const safePct = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
  const r = 16;
  const c = +(2 * Math.PI * r).toFixed(2);
  const offset = +(c * (1 - safePct / 100)).toFixed(2);
  const color = safePct >= 85 ? '#10b981' : (safePct >= 75 ? '#3b82f6' : '#f59e0b');
  return `
    <div class="odds-ring-wrap" title="${esc(label)} ${safePct}%">
      <svg class="odds-ring-svg" viewBox="0 0 40 40">
        <circle class="odds-ring-bg" cx="20" cy="20" r="${r}"></circle>
        <circle class="odds-ring-arc" cx="20" cy="20" r="${r}" stroke="${color}" stroke-dasharray="${c}" stroke-dashoffset="${offset}"></circle>
        <text class="odds-ring-val" x="20" y="23.5" text-anchor="middle">${safePct}%</text>
      </svg>
      <span class="odds-ring-sub">${esc(label)}</span>
    </div>`;
}

function formatJobLoc(j = {}) {
  const raw = String(j.location || '').trim()
    .replace(/^\d+\s*[-–to]+\s*\d+\s*Years\s*/i, '');
  if (raw && !/^undefined$/i.test(raw) && !/^null$/i.test(raw) && !/^summary:/i.test(raw) && raw.length <= 55) return raw;
  const wm = j.classification?.workMode;
  if (wm && !/verify/i.test(wm)) return `Dubai / ${wm}`;
  return 'Dubai, UAE';
}

async function autofillAndCheckPage() {
  const wv = getActiveWebview();
  if (wv) {
    try {
      const page = await window.PortalBridge.extractPage(wv);
      if (page?.hasLinkedInChat && (/linkedin\.com\/messaging/i.test(page.url || '') || !page.hasForm)) {
        await runLinkedInDmAndAttach({
          skipAttachIfAlreadySent: /\.pdf\b|attachment/i.test(page.linkedInChat?.threadPreview || '')
        });
        return;
      }
    } catch {}
  }
  const filledOk = await runSmartAutofill({ silentEmpty: false });
  if (typeof checkFormBeforeSubmit === 'function' && (filledOk !== false || scannedQuestions.length > 0)) {
    checkFormBeforeSubmit({ stayInCurrentTab: true }).catch(() => {});
  }
}

async function syncScannedQueueClean() {
  try {
    const q = await window.copilotAPI.getJobsQueue();
    if (!Array.isArray(q) || !q.length) return;
    const legacyNoiseRe = /(dynamics\s*nav|ls\s*retail|hebrew[\s-]*speaking|french[\s-]*speaking|german[\s-]*speaking|arabic[\s-]*speaking|\bdevops\s*(?:&|\/|\s)*(?:cloud\s*)?engineer\b|\bstrapi\s*(?:developer|engineer)\b|\bliferay\b|java\s+microservices|angular\s+and\s+typescript|\bc\+\+\s+software\s+developer\b)/i;
    let changed = false;
    const cleaned = [];
    for (const j of q) {
      const titleStr = String(j.title || '');
      const coStr = String(j.company || '');
      const isApplied = ['applied', 'contacted', 'not_found'].includes(j.status);
      if (!isApplied && (legacyNoiseRe.test(titleStr) || (/techmantra/i.test(coStr) && /fullstack/i.test(titleStr)) || (/og importing/i.test(coStr)) || (/^employer$/i.test(coStr) && /contractual/i.test(titleStr)))) {
        changed = true;
        continue;
      }
      const cleanTitle = titleStr.replace(/\s*\(\s*job\s*\)/gi, '').replace(/\s{2,}/g, ' ').trim();
      const fixedLoc = formatJobLoc(j);
      const expStr = `${j.experienceHint || ''} ${j.classification?.seniority || ''}`.trim();
      const expNums = [...expStr.matchAll(/(\d{1,2})/g)].map((m) => parseInt(m[1], 10));
      const minY = expNums[0] || 0;
      const maxY = expNums[1] || minY;
      let nextTier = j.fitTier;
      if (!nextTier) {
        nextTier = (Number(j.probabilityScore || j.score || 0) >= 75 && minY < 4) ? 'best' : 'stretch';
      }
      if (minY >= 4 || maxY >= 7 || /\b(senior|lead|sr\.|staff|manager)\b/i.test(cleanTitle)) {
        nextTier = 'stretch';
      }
      if (fixedLoc !== j.location || cleanTitle !== titleStr || nextTier !== j.fitTier) {
        changed = true;
        cleaned.push({ ...j, title: cleanTitle, location: fixedLoc, fitTier: nextTier });
      } else {
        cleaned.push(j);
      }
    }
    if (changed) {
      await window.copilotAPI.saveJobsQueue(cleaned);
      await updateScannedQueueBadge();
    }
  } catch {}
}

function renderActiveMissionBanner() {
  const box = document.getElementById('activeMissionBanner');
  const subpanel = document.getElementById('subpanel-jobs');
  if (!box) return;
  if (missionBannerDismissed) {
    box.style.display = 'none';
    if (subpanel) subpanel.classList.remove('focus-active');
    return;
  }

  if (activeApplyingJob) {
    if (subpanel) subpanel.classList.add('focus-active');
    const j = activeApplyingJob;
    const dbg = j.applyDebug || lastPhase2ApplyDebug;
    const filledDone = j.step === 'autofilled';
    const dbgSummary = dbg
      ? `${dbg.filledCount || 0}/${dbg.detectedCount || 0} fields filled${dbg.cvAttached ? ` · CV: ${dbg.cvAttached}` : ''}`
      : 'Waiting for Autofill or form page';
    const dbgRowsHtml = dbg?.fields?.length
      ? dbg.fields.map((f) => `<div style="font-size:11.5px;border-bottom:1px solid var(--border);padding:4px 0;"><strong>${esc(f.label)}</strong> <span class="muted">(${esc(f.type)})</span> &rarr; <span style="color:${f.source === 'skipped' ? '#fbbf24' : '#34d399'};">${esc(f.source === 'skipped' ? (f.skippedReason || 'Verify/Manual') : f.value)}</span></div>`).join('')
      : '<div class="muted">Click <strong>Autofill &amp; Check</strong> when the application form opens to inspect every field live.</div>';

    const shield = j.shield || {};
    const shieldWarnings = Array.isArray(shield.warnings) ? shield.warnings : [];
    const shieldMissing = Array.isArray(shield.missing) ? shield.missing : [];
    const shieldRow = shieldWarnings.length
      ? `<div class="inspector-row">
           <span class="inspector-dot warn"></span>
           <div style="flex:1;min-width:0;">
             <span class="inspector-k" style="color:#fbbf24;">Dealbreaker Alert:</span>${esc(shieldWarnings.join(' · '))}
             <div style="margin-top:5px;"><button class="chip-btn" style="padding:3px 8px;border-color:rgba(245,158,11,0.45);color:#fde68a;" onclick="skipActiveTrapAndNext()">Skip Trap &amp; Next Job &rarr;</button></div>
           </div>
         </div>`
      : (shield.checked
        ? `<div class="inspector-row"><span class="inspector-dot ok"></span><div><span class="inspector-k">Shield Clear:</span>Clean fit${shieldMissing.length ? ` &middot; Missing keywords: <code>${esc(shieldMissing.join(', '))}</code>` : ''}</div></div>`
        : '');

    const audit = j.mistakeAudit;
    const auditRow = audit
      ? `<div class="inspector-row"><span class="inspector-dot ${audit.overallRisk === 'Safe' ? 'ok' : 'warn'}"></span><div><span class="inspector-k">Mistake Guard (${esc(audit.overallRisk || 'Checked')}):</span>${esc(audit.summary || 'Looks clean!')}</div></div>`
      : '';

    const edgeRow = j.whyYouWin
      ? `<div class="inspector-row"><span class="inspector-dot info"></span><div><span class="inspector-k">Your Edge:</span>${esc(j.whyYouWin)}</div></div>`
      : '';

    const cvName = j.tailoredPdfName || (studioProfile?.resumePath || '').split(/[\\/]/).pop() || '';
    const cvRow = cvName
      ? `<div class="inspector-row" style="align-items:center;">
           <span class="inspector-dot ok" style="margin-top:0;"></span>
           <div style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
             <span class="inspector-k">CV:</span><code>${esc(cvName)}</code>
           </div>
           <div style="display:flex;gap:5px;flex-shrink:0;">
             <button class="chip-btn" style="padding:2px 8px;color:var(--code-fg);" onclick="attachResumePdf()" title="Upload this tailored CV into the open application form">Attach</button>
             ${j.tailoredPdfPath ? `<button class="chip-btn" style="padding:2px 8px;" onclick="openSpecificPdf(${attrJson(j.tailoredPdfPath)})">Preview</button>` : ''}
             <button class="chip-btn" style="padding:2px 8px;" onclick="useMasterResumeForFocus()" title="Switch back to Master CV PDF">Master</button>
           </div>
         </div>`
      : `<div class="inspector-row" style="align-items:center;">
           <span class="inspector-dot info" style="margin-top:0;"></span>
           <div style="flex:1;" class="muted">Crafting tailored CV PDF for ${esc(j.company)}…</div>
           <button class="chip-btn" style="padding:2px 8px;" onclick="craftAndSaveTailoredPdfForJob(activeApplyingJob, {silent:false})">Craft Now</button>
         </div>`;

    box.style.display = 'flex';
    box.innerHTML = `
      <div class="mission-focus-topbar">
        <button class="chip-btn" onclick="activeApplyingJob=null;renderActiveMissionBanner()" title="Return to portal stages &amp; scanner">&larr; Portals &amp; Scanner</button>
        <div style="display:flex;gap:5px;">
          <button class="chip-btn" onclick="openNextQueuedJob()" title="Jump to next queued job">Next Saved &rarr;</button>
          <button class="chip-btn" onclick="dismissActiveMissionBanner()" title="Close guide">&times;</button>
        </div>
      </div>
      ${renderSvgNodeStepper([
        { label: '1. Open', state: 'done' },
        { label: '2. Autofill', state: filledDone ? 'done' : 'active' },
        { label: '3. Find HR', state: filledDone ? 'active' : 'pending' }
      ])}
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
        <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">
          ${renderCompanyAvatar(j.company)}
          <div style="min-width:0;flex:1;">
            <strong style="font-size:14px;color:var(--text-strong);display:block;line-height:1.35;">${esc(j.company)} — ${esc(j.title)}</strong>
            <div class="muted" style="font-size:12px;margin-top:1px;">${esc(j.portal)} &bull; ${esc(formatJobLoc(j))}</div>
          </div>
        </div>
        ${j.probabilityScore ? renderOddsRingSvg(j.probabilityScore, 'Odds') : ''}
      </div>
      <div class="focus-inspector-sheet">
        ${shieldRow}
        ${auditRow}
        ${edgeRow}
        ${cvRow}
      </div>
      <button class="primary-btn mission-primary-cta" onclick="autofillAndCheckPage()">Autofill &amp; Check Form</button>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <button class="icon-btn" style="flex:1;" onclick="craftAndSaveTailoredPdfForJob(activeApplyingJob, {silent:false})">Re-Craft CV</button>
        <button class="icon-btn" style="flex:1;" onclick="generateSolutionBriefForActive(activeApplyingJob)" title="Generate 1-page Week-1 Architecture Brief PDF">Solution Brief</button>
        <button class="green-btn" style="flex:1.3;" onclick="markApplyingJobAsApplied()">Submitted &rarr; Find HR ✓</button>
      </div>
      <details class="card-details">
        <summary>Apply Debugger (${esc(dbgSummary)})</summary>
        <div class="scan-debugger-box" style="max-height:160px;overflow-y:auto;">
          ${dbgRowsHtml}
          <div class="muted" style="margin-top:4px;">Report: <code>data/last-debug-phase2-apply.json</code></div>
        </div>
      </details>`;
    return;
  }

  const app = cachedAppsList.find((a) => a.id === activeMissionAppId) || pendingHrApps[0];
  if (!app) {
    box.style.display = 'none';
    if (subpanel) subpanel.classList.remove('focus-active');
    return;
  }

  const isDone = isApplicationComplete(app);
  const outreach = app.outreach || {};
  const badEmailRe = /(error-lite|@duckduckgo\.|@google\.|@bing\.|@yahoo\.|noreply|example\.com)/i;
  const verifiedEmails = (Array.isArray(outreach.verifiedEmails) ? outreach.verifiedEmails : []).filter((e) => !badEmailRe.test(e));
  const primaryEmail = (outreach.primaryHrEmail && !badEmailRe.test(outreach.primaryHrEmail)) ? outreach.primaryHrEmail : (verifiedEmails[0] || '');
  const connectNote = outreach.connectionNote || `Hi, just applied for ${app.role} at ${app.company} (Dubai resident, immediate joiner). Would love to connect!`;
  const pendingSelectHtml = pendingHrApps.length > 1
    ? `<select class="skip-select" onchange="selectActiveMissionApp(this.value)" title="Switch pending company">${pendingHrApps.map((p) => `<option value="${esc(p.id)}" ${p.id === app.id ? 'selected' : ''}>${esc(p.company)} — Pending HR</option>`).join('')}</select>`
    : '';

  const suggestedPillsHtml = (!primaryEmail && Array.isArray(outreach.suggestedPatterns) && outreach.suggestedPatterns.length)
    ? `<div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:5px;">${outreach.suggestedPatterns.map((p) => `<button class="chip-btn" style="padding:2px 7px;font-size:11px;color:var(--code-fg);" onclick="const inp=document.getElementById('manualMissionEmailInput');if(inp)inp.value=${attrJson(p)};">${esc(p)}</button>`).join('')}</div>`
    : '';
  const emailInfoHtml = primaryEmail
    ? `<span style="font-size:11.5px;color:#34d399;">Found HR Email: <code>${esc(primaryEmail)}</code></span>`
    : `<span class="muted" style="font-size:11.5px;">${esc(outreach.emailSourceNote || 'No direct email found automatically — try manual links below')}</span>${suggestedPillsHtml}`;
  const poster = Array.isArray(app.hiringTeam) && app.hiringTeam[0] ? app.hiringTeam[0] : null;
  const posterBtnHtml = poster
    ? `<button class="icon-btn" style="flex:1;border-color:rgba(16,185,129,0.45);color:#34d399;" onclick="copyText(${attrJson(connectNote)},'Connect note copied!');openJobFromCard(${attrJson(poster.profileUrl)},'linkedin')">Message ${esc(poster.name)} (Poster)</button>`
    : '';
  const coachNextTip = outreach.coachTip || `Message HR / Hiring Manager at ${app.company} within 2 hours while your application is fresh. Follow-up due ${app.followUpAt || 'in 3 days'}.`;
  const hrDbgText = outreach.debugTrace ? JSON.stringify(outreach.debugTrace) : 'Pending Find HR run';

  if (!missionBannerExpanded && !isDone) {
    if (subpanel) subpanel.classList.remove('focus-active');
    box.style.display = 'flex';
    box.innerHTML = `
      <div class="mission-compact-bar">
        <div style="display:flex;align-items:center;gap:8px;min-width:0;flex:1;">
          <span style="width:7px;height:7px;border-radius:50%;background:#f59e0b;flex-shrink:0;"></span>
          <span style="font-size:12.5px;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
            <strong style="color:var(--text-strong);">Pending HR (${pendingHrApps.length}):</strong> ${esc(app.company)}
          </span>
        </div>
        <div style="display:flex;gap:5px;flex-shrink:0;">
          <button class="chip-btn" style="padding:3px 9px;" onclick="toggleMissionBannerExpand(true)">Contact HR</button>
          <button class="chip-btn" style="padding:3px 7px;" onclick="completeActiveMissionOutreach(${attrJson(app.id)})" title="Mark HR Done">✓</button>
        </div>
      </div>`;
    return;
  }

  if (subpanel) subpanel.classList.add('focus-active');
  box.style.display = 'flex';
  box.innerHTML = `
    <div class="mission-focus-topbar">
      <button class="chip-btn" onclick="toggleMissionBannerExpand(false)" title="Collapse HR bar to 1 line &amp; return to portal scanner">&larr; Portals &amp; Scanner</button>
      <div style="display:flex;align-items:center;gap:4px;">
        ${pendingSelectHtml}
        <button class="chip-btn" onclick="dismissActiveMissionBanner()" title="Hide bar">&times;</button>
      </div>
    </div>
    ${renderSvgNodeStepper([
      { label: '1. Applied', state: 'done' },
      { label: isDone ? '2. Contacted' : '2. Find HR', state: isDone ? 'done' : 'active' },
      { label: '3. Next Job', state: isDone ? 'done' : 'pending' }
    ])}
    <div style="display:flex;align-items:center;gap:10px;">
      ${renderCompanyAvatar(app.company)}
      <div style="min-width:0;flex:1;">
        <strong style="font-size:14px;color:var(--text-strong);display:block;">${esc(app.company)}</strong>
        <div class="muted" style="font-size:12px;">${esc(app.role)}</div>
      </div>
    </div>
    <div class="focus-inspector-sheet">
      <div class="inspector-row">
        <span class="inspector-dot ${primaryEmail ? 'ok' : 'warn'}"></span>
        <div style="flex:1;min-width:0;">${emailInfoHtml}</div>
      </div>
      <div class="inspector-row">
        <span class="inspector-dot info"></span>
        <div><span class="inspector-k">Next Step:</span>${esc(coachNextTip)}</div>
      </div>
      <div class="inspector-row" style="align-items:center;">
        <span class="inspector-dot ok" style="margin-top:0;"></span>
        <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"><span class="inspector-k">Pitch:</span>${esc(connectNote)}</span>
        <button class="chip-btn" style="padding:2px 8px;flex-shrink:0;" onclick="copyText(${attrJson(connectNote)},'HR outreach note copied!')">Copy</button>
      </div>
    </div>
    <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
      <span class="muted" style="font-size:11px;margin-right:2px;">Persona:</span>
      <button class="chip-btn ${outreach.persona === 'founder' ? 'ctrl-active' : ''}" style="padding:2px 8px;font-size:11px;" onclick="regenerateMissionPitchWithPersona(${attrJson(app.id)}, 'founder')">Founder</button>
      <button class="chip-btn ${outreach.persona === 'cto' ? 'ctrl-active' : ''}" style="padding:2px 8px;font-size:11px;" onclick="regenerateMissionPitchWithPersona(${attrJson(app.id)}, 'cto')">CTO</button>
      <button class="chip-btn ${outreach.persona === 'recruiter' ? 'ctrl-active' : ''}" style="padding:2px 8px;font-size:11px;" onclick="regenerateMissionPitchWithPersona(${attrJson(app.id)}, 'recruiter')">Recruiter</button>
      <button class="chip-btn" style="margin-left:auto;padding:2px 8px;font-size:11px;color:var(--code-fg);" onclick="generateSolutionBriefForActive(${attrJson({ company: app.company, title: app.role, description: app.notes || '' })})">Week-1 Brief PDF</button>
    </div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;">
      ${posterBtnHtml}
      <button class="chip-btn" onclick="findHrForActiveMission(${attrJson(app.id)})">${primaryEmail ? 'Re-Check HR' : 'Scan Company HR'}</button>
      <button class="icon-btn" style="flex:1;" onclick="openLinkedInHrForMission(${attrJson(app.id)}, 0)">Find HR LinkedIn</button>
      ${outreach.hrGoogleSearchUrl ? `<button class="chip-btn" onclick="openJobFromCard(${attrJson(outreach.hrGoogleSearchUrl)},'custom')">Google HR</button>` : ''}
    </div>
    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
      <input class="studio-input" id="manualMissionEmailInput" value="${esc(primaryEmail)}" placeholder="Paste/type HR email if found…" style="flex:1;min-width:150px;height:32px;font-size:12px;padding:4px 9px;">
      <button class="primary-btn" onclick="openGmailEmailFlow({ appId: ${attrJson(app.id)}, company: ${attrJson(app.company)}, role: ${attrJson(app.role)}, to: document.getElementById('manualMissionEmailInput')?.value?.trim() || ${attrJson(primaryEmail)}, context: ${attrJson(app.notes || '')} })">Open &amp; Fill Gmail</button>
    </div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;">
      <button class="green-btn" style="flex:1.2;" onclick="completeActiveMissionOutreach(${attrJson(app.id)}, 'hr_outreach', 'contacted')">HR Contacted ✓</button>
      <button class="icon-btn" style="flex:1;border-color:rgba(245,158,11,0.4);color:#fbbf24;" onclick="completeActiveMissionOutreach(${attrJson(app.id)}, 'none', 'not_found')">Contact Not Found</button>
      <button class="chip-btn" onclick="openNextQueuedJob()" title="Move to next job in Saved Jobs">Next Saved &rarr;</button>
    </div>
    <details class="card-details">
      <summary>HR &amp; Next-Step Debugger</summary>
      <div class="scan-debugger-box">
        <div>Status: <code>${esc(app.outreachStatus || 'pending_hr')}</code> &bull; Follow-up: <code>${esc(app.followUpAt || '3d')}</code></div>
        <div class="muted" style="margin-top:3px;">Trace: <code>${esc(hrDbgText)}</code></div>
        <div class="muted" style="margin-top:2px;">Report: <code>data/last-debug-phase3-hr.json</code></div>
      </div>
    </details>`;
}

function toggleMissionBannerExpand(force) {
  missionBannerExpanded = typeof force === 'boolean' ? force : !missionBannerExpanded;
  renderActiveMissionBanner();
}

function toggleFilterDrawer(force) {
  const bar = document.getElementById('radarScopeBar');
  const btn = document.getElementById('toggleFilterBarBtn');
  if (!bar) return;
  const open = typeof force === 'boolean' ? force : (bar.style.display === 'none' || !bar.style.display);
  bar.style.display = open ? 'flex' : 'none';
  if (btn) btn.classList.toggle('ctrl-active', open);
}

async function renderDefaultJobsFeedLanding() {
  const feed = document.getElementById('jobsFeed');
  if (!feed || feed.querySelector('.stage-result-card, .msg')) return;
  let queued = [];
  try {
    const q = await window.copilotAPI.getJobsQueue();
    queued = (q || []).filter((j) => !['applied', 'contacted', 'not_found', 'skipped'].includes(j.status)).slice(0, 4);
  } catch {}
  const pendingRows = (pendingHrApps || []).slice(0, 4);

  const listHtml = queued.length
    ? `
      <div class="desk-section-head"><span>Ready to Apply</span><span style="color:var(--code-fg);cursor:pointer;text-transform:none;font-weight:500;" onclick="switchPage('saved')">View all &rarr;</span></div>
      <div class="desk-list">
        ${queued.map((j) => `
          <div class="desk-list-row" onclick="startGuidedApplyFromQueue('${esc(j.id)}')">
            ${renderCompanyAvatar(j.company || j.portal)}
            <div style="min-width:0;flex:1;">
              <div style="font-size:13px;font-weight:500;color:var(--text-strong);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(j.title)}</div>
              <div class="desk-list-meta">${esc(j.company || j.portal)} &middot; ${esc(j.portal)} &middot; ${Math.round(Number(j.probabilityScore || j.score || 80))}%</div>
            </div>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" style="color:var(--text-muted);flex-shrink:0;"><polyline points="9 18 15 12 9 6"/></svg>
          </div>`).join('')}
      </div>`
    : (pendingRows.length
      ? `
      <div class="desk-section-head"><span>Pending HR Outreach (${pendingHrApps.length})</span><span style="color:var(--code-fg);cursor:pointer;text-transform:none;font-weight:500;" onclick="switchPage('digest')">Open CRM &rarr;</span></div>
      <div class="desk-list">
        ${pendingRows.map((a) => `
          <div class="desk-list-row" onclick="selectActiveMissionApp('${esc(a.id)}');missionBannerExpanded=true;renderActiveMissionBanner();">
            ${renderCompanyAvatar(a.company)}
            <div style="min-width:0;flex:1;">
              <div style="font-size:13px;font-weight:500;color:var(--text-strong);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(a.company)}</div>
              <div class="desk-list-meta">${esc(a.role)}</div>
            </div>
            <span style="width:6px;height:6px;border-radius:50%;background:#f59e0b;flex-shrink:0;"></span>
          </div>`).join('')}
      </div>`
      : '');

  feed.innerHTML = `
    <div class="desk-default-landing">
      <div class="desk-hero">
        <div class="desk-hero-title">Work Desk</div>
        <div class="desk-hero-sub">Pick a portal above to scan listings, auto-fill forms 1-by-1 without submitting automatically, and message hiring contacts.</div>
        <div style="display:flex;gap:8px;margin-top:4px;">
          <button class="primary-btn" style="flex:1;padding:8px 14px;" onclick="runGuidedPlatformStage(0)">Start LinkedIn Scan &rarr;</button>
          <button class="icon-btn" onclick="switchPage('digest')">Tracker</button>
        </div>
      </div>
      ${listHtml}
    </div>`;
}

function appendJobCard(htmlContent) {
  const feed = document.getElementById('jobsFeed');
  if (!feed) return appendChatCard(htmlContent);
  const welcome = feed.querySelector(':scope > .desk-default-landing, :scope > .card:not(.stage-result-card)');
  if (welcome) welcome.remove();
  const div = document.createElement('div');
  div.className = 'msg ai';
  div.innerHTML = htmlContent;
  feed.prepend(div);
  feed.scrollTop = 0;
  return div;
}

function toggleMoreToolsMenu(force) {
  const pop = document.getElementById('moreToolsPopover');
  if (!pop) return;
  const next = typeof force === 'boolean' ? force : (pop.style.display === 'none' || !pop.style.display);
  pop.style.display = next ? 'flex' : 'none';
}

async function copyPortalDomDiagnostic() {
  switchSubtab('chat');
  const card = appendChatCard('Capturing active portal DOM & scanner diagnostic…');
  try {
    const diag = await window.PortalBridge.getDomDiagnostic(getActiveWebview());
    const json = JSON.stringify(diag, null, 2);
    window.__lastDomDiagnosticJson = json;
    const saved = await window.copilotAPI.saveDomDiagnostic(json).catch(() => ({ ok: false }));
    if (!saved?.ok) copyText(json, 'Copied DOM Diagnostic!');
    else showToast('Full JSON copied + saved to last-dom-debug.json ✓');
    card.innerHTML = `
      <div style="font-weight:700;color:#34d399;">Portal DOM Diagnostic Ready ✓</div>
      <div class="muted" style="margin-top:2px;">Items found: <strong>${diag.scanResult?.itemCount ?? 0}</strong> &bull; Clipboard: <strong>Copied Full JSON</strong>${saved?.ok ? ' &bull; File Saved ✓' : ''}</div>
      <pre class="md-pre" style="max-height:220px;overflow:auto;">${esc(JSON.stringify({ scanResultCount: diag.scanResult?.itemCount, domMeta: diag.domMeta }, null, 2).slice(0, 3500))}</pre>
      <button id="copyFullDomDebugBtn" class="chip-btn">Copy Full JSON Again</button>`;
    const btn = card.querySelector('#copyFullDomDebugBtn');
    if (btn) btn.addEventListener('click', () => copyText(window.__lastDomDiagnosticJson || json, 'Full DOM JSON copied to clipboard ✓'));
  } catch (err) {
    card.textContent = 'Diagnostic error: ' + err.message;
  }
}

function toggleAiControlsDrawer() {
  const bar = document.getElementById('aiControlBar');
  const btn = document.getElementById('toggleAiControlsBtn');
  if (!bar) return;
  const open = bar.style.display === 'none' || !bar.style.display;
  bar.style.display = open ? 'flex' : 'none';
  if (btn) btn.classList.toggle('ctrl-active', open);
}

function toggleCollapsedStage(wrapId) {
  const el = document.getElementById(wrapId);
  if (!el) return;
  const body = el.querySelector('.stage-body-wrap');
  const pill = el.querySelector('.stage-collapsed-pill');
  if (!body || !pill) return;
  const collapsed = body.style.display === 'none';
  body.style.display = collapsed ? 'block' : 'none';
  pill.style.display = collapsed ? 'none' : 'flex';
}

function collapseFinishedStages(exceptCard = null) {
  document.querySelectorAll('#jobsFeed .stage-result-card, #chatFeed .stage-result-card').forEach((card) => {
    if (card === exceptCard) return;
    const body = card.querySelector('.stage-body-wrap');
    const pill = card.querySelector('.stage-collapsed-pill');
    if (body && pill) {
      body.style.display = 'none';
      pill.style.display = 'flex';
    }
  });
}

function cleanFinishedChatItems() {
  collapseFinishedStages(null);
  let removed = 0;
  document.querySelectorAll('#jobsFeed .msg, #chatFeed .msg').forEach((msg) => {
    if (msg.querySelector('.stage-result-card')) {
      msg.querySelectorAll('.job-card.card-complete').forEach((jc) => { jc.remove(); removed++; });
      return;
    }
    const txt = (msg.textContent || '').trim();
    if (/^(Stage \d+\/\d+:|Starting Radar|Scanning visible|✓ Auto-Saved:|✓ Step 1 Auto-Saved:|Executed tool:|Wope on)/i.test(txt) && !msg.querySelector('.job-card')) {
      msg.remove();
      removed++;
    }
  });
  showToast(removed > 0 ? `Cleaned ${removed} finished items` : 'Collapsed older stages');
}

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.style.display = 'block';
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.style.display = 'none'; }, 2800);
}

function esc(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function attrJson(val) {
  return esc(JSON.stringify(val));
}

function copyText(text, label = 'Copied!') {
  const s = String(text || '');
  if (window.copilotAPI?.copyClipboard) {
    window.copilotAPI.copyClipboard(s).then((ok) => {
      if (ok) showToast(label);
      else navigator.clipboard.writeText(s).then(() => showToast(label)).catch(() => {});
    }).catch(() => {});
  } else {
    navigator.clipboard.writeText(s).then(() => showToast(label)).catch(() => {});
  }
}

function toggleWideChat() {
  isWideChat = !isWideChat;
  const w = isWideChat ? 660 : (Number(localStorage.getItem('eh_copilot_w')) || 455);
  document.documentElement.style.setProperty('--copilot-width', `${w}px`);
  const btn = document.getElementById('wideChatBtn');
  if (btn) btn.textContent = isWideChat ? 'Restore Width' : 'Wide Chat';
}

function initSplitResizer() {
  const savedW = Number(localStorage.getItem('eh_copilot_w'));
  if (savedW >= 340 && savedW <= 900) {
    document.documentElement.style.setProperty('--copilot-width', `${savedW}px`);
  }
  const handle = document.getElementById('splitResizer');
  if (!handle) return;
  let dragging = false;
  handle.addEventListener('mousedown', (e) => {
    e.preventDefault();
    dragging = true;
    handle.classList.add('dragging');
  });
  window.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    const w = Math.min(880, Math.max(340, window.innerWidth - e.clientX));
    document.documentElement.style.setProperty('--copilot-width', `${w}px`);
    localStorage.setItem('eh_copilot_w', String(Math.round(w)));
  });
  window.addEventListener('mouseup', () => {
    if (!dragging) return;
    dragging = false;
    handle.classList.remove('dragging');
  });
}

function toggleLeftRail() {
  const rail = document.getElementById('leftRail');
  const showBtn = document.getElementById('showRailBtn');
  if (!rail) return;
  const collapsed = rail.classList.toggle('collapsed');
  if (showBtn) showBtn.style.display = collapsed ? 'inline-flex' : 'none';
}

function openPortalFromRail(portal) {
  switchPage('portals');
  selectPortal(portal);
  if (portal === 'gmail') {
    setTimeout(() => { scanGmailRepliesIntoCrm({ silent: true }).catch(() => {}); }, 2500);
  }
}

function toggleAutoMode() {
  autoFillOnOpen = !autoFillOnOpen;
  localStorage.setItem('eh_autofill_on_open', autoFillOnOpen ? 'true' : 'false');
  const pill = document.getElementById('autoFillModePill');
  if (pill) {
    pill.className = 'status-pill ' + (autoFillOnOpen ? 'auto-on' : 'off');
    pill.innerHTML = `<span>${autoFillOnOpen ? 'Auto-Fill: ON' : 'Auto-Fill: OFF'}</span>`;
  }
  showToast(autoFillOnOpen ? 'Auto-Fill ON: forms fill automatically when opened' : 'Auto-Fill paused');
}

function speakJarvis(text) {
  if (!jarvisVoiceOn || !window.speechSynthesis || !text) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(String(text).replace(/[*#`_]/g, '').slice(0, 260));
    u.rate = 1.04;
    u.pitch = 0.98;
    window.speechSynthesis.speak(u);
  } catch {}
}

function toggleJarvisVoice() {
  jarvisVoiceOn = !jarvisVoiceOn;
  localStorage.setItem('eh_jarvis_voice', jarvisVoiceOn ? 'true' : 'false');
  renderJarvisPills();
  if (jarvisVoiceOn) speakJarvis('Jarvis voice enabled.');
  else if (window.speechSynthesis) window.speechSynthesis.cancel();
}

function toggleAmbientEyes() {
  ambientEyesOn = !ambientEyesOn;
  localStorage.setItem('eh_ambient_eyes', ambientEyesOn ? 'true' : 'false');
  renderJarvisPills();
  if (!ambientEyesOn) dismissWhisper();
  showToast(ambientEyesOn ? 'Jarvis Eyes ON: monitoring job & Gmail tabs' : 'Jarvis Eyes paused');
}

function renderJarvisPills() {
  const ePill = document.getElementById('ambientEyesPill');
  const vPill = document.getElementById('jarvisVoicePill');
  if (ePill) {
    ePill.className = 'status-pill ' + (ambientEyesOn ? 'auto-on' : 'off');
    ePill.textContent = ambientEyesOn ? 'Eyes: ON' : 'Eyes: OFF';
  }
  if (vPill) {
    vPill.className = 'status-pill ' + (jarvisVoiceOn ? 'auto-on' : 'off');
    vPill.textContent = jarvisVoiceOn ? 'Voice: ON' : 'Voice: OFF';
  }
}

function cycleAiControl(key) {
  if (key === 'length') aiControls.length = aiControls.length === 'normal' ? 'short' : 'normal';
  if (key === 'tone') aiControls.tone = aiControls.tone === 'technical' ? 'warm' : 'technical';
  if (key === 'criticMode') aiControls.criticMode = aiControls.criticMode === 'draft' ? 'strict' : 'draft';
  localStorage.setItem('eh_ctrl_len', aiControls.length);
  localStorage.setItem('eh_ctrl_tone', aiControls.tone);
  localStorage.setItem('eh_ctrl_critic', aiControls.criticMode);
  renderAiControls();
}

function renderAiControls() {
  const lBtn = document.getElementById('ctrl-length');
  const tBtn = document.getElementById('ctrl-tone');
  const cBtn = document.getElementById('ctrl-critic');
  if (lBtn) {
    lBtn.textContent = aiControls.length === 'short' ? 'Length: Short' : 'Length: Normal';
    lBtn.classList.toggle('ctrl-active', aiControls.length === 'short');
  }
  if (tBtn) {
    tBtn.textContent = aiControls.tone === 'warm' ? 'Tone: Warm' : 'Tone: Technical';
    tBtn.classList.toggle('ctrl-active', aiControls.tone === 'warm');
  }
  if (cBtn) {
    cBtn.textContent = aiControls.criticMode === 'strict' ? 'Mode: Strict Critic' : 'Mode: Draft';
    cBtn.classList.toggle('ctrl-active', aiControls.criticMode === 'strict');
  }
}

function switchPage(pageId) {
  document.querySelectorAll('.page').forEach((p) => p.classList.remove('active'));
  document.querySelectorAll('.nav-tab').forEach((t) => t.classList.remove('active'));
  document.getElementById(`page-${pageId}`)?.classList.add('active');
  document.getElementById(`nav-${pageId}`)?.classList.add('active');

  const isPortals = pageId === 'portals';
  const actions = document.getElementById('browserActions');
  const urlIn = document.getElementById('urlInput');
  if (actions) actions.style.display = isPortals ? 'flex' : 'none';
  if (urlIn) urlIn.style.display = isPortals ? 'block' : 'none';

  if (pageId === 'resume') loadResumeStudio();
  if (pageId === 'saved') loadSavedJobsPage();
  if (pageId === 'digest') loadCRM();
  if (pageId === 'interview') loadMockInterviewPage();
  if (pageId === 'rag') loadRagAndProfile();
  if (pageId === 'settings') { refreshAiHealth(); refreshTelemetry(); loadCustomBoards(); refreshVoiceLockStatus(); loadAutofillVault(); }
}

function switchSubtab(tabId) {
  document.querySelectorAll('.subtab').forEach((t) => t.classList.remove('active'));
  document.querySelectorAll('.subpanel').forEach((p) => p.classList.remove('active'));
  document.getElementById(`sub-${tabId}`)?.classList.add('active');
  document.getElementById(`subpanel-${tabId}`)?.classList.add('active');
}

function getActiveWebview() {
  return document.getElementById(`wv-${activePortal}`);
}

function selectPortal(portal, { skipLazyLoad = false } = {}) {
  activePortal = portal;
  document.querySelectorAll('.portal-tab').forEach((b) => b.classList.toggle('active', b.dataset.portal === portal));
  document.querySelectorAll('.portal-webview').forEach((w) => w.classList.toggle('active', w.id === `wv-${portal}`));
  const wv = getActiveWebview();
  if (wv) {
    const lazyUrl = wv.getAttribute('data-src');
    if (lazyUrl && (!wv.getAttribute('src') || wv.getAttribute('src') === 'about:blank')) {
      if (skipLazyLoad) return;
      wv.setAttribute('src', lazyUrl);
      document.getElementById('urlInput').value = lazyUrl;
      return;
    }
    try { document.getElementById('urlInput').value = wv.getURL(); } catch {}
    clearTimeout(ambientTimer);
    ambientTimer = setTimeout(() => maybeRunAmbientWhisper(wv), 900);
  }
}

function navigateUrl(rawUrl, targetPortal = null) {
  if (targetPortal) selectPortal(targetPortal, { skipLazyLoad: true });
  const wv = getActiveWebview();
  if (!wv) return;
  const target = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
  document.getElementById('urlInput').value = target;
  const curSrc = wv.getAttribute('src') || '';
  if (!curSrc || curSrc === 'about:blank') {
    wv.setAttribute('src', target);
    return;
  }
  try {
    if (typeof wv.loadURL === 'function' && wv.getURL()) {
      Promise.resolve(wv.loadURL(target)).catch(() => wv.setAttribute('src', target));
      return;
    }
  } catch {}
  wv.setAttribute('src', target);
}

function navAction(action) {
  const wv = getActiveWebview();
  if (!wv) return;
  if (action === 'back' && wv.canGoBack()) wv.goBack();
  if (action === 'forward' && wv.canGoForward()) wv.goForward();
  if (action === 'reload') wv.reload();
}

function findHiringContacts() {
  const company = (document.getElementById('outreachCompany')?.value || lastAnalysis?.company || '').trim();
  const q = encodeURIComponent(`${company} engineering recruiter OR hiring manager`.trim());
  navigateUrl(`https://www.linkedin.com/search/results/people/?keywords=${q}`, 'linkedin');
  showToast(company ? `Searching LinkedIn hiring team for ${company}` : 'Opened LinkedIn People search');
}

function openJobFromCard(url, portalHint = 'custom') {
  switchPage('portals');
  const lower = String(url || '').toLowerCase();
  const dest = lower.includes('mail.google.com') ? 'gmail'
    : lower.includes('linkedin.com') ? 'linkedin'
    : lower.includes('naukrigulf.com') ? 'naukrigulf'
    : lower.includes('indeed.com') ? 'indeed'
    : lower.includes('bayt.com') ? 'bayt'
    : (['linkedin', 'naukrigulf', 'indeed', 'bayt', 'gmail'].includes(portalHint) ? portalHint : 'custom');
  if (dest === 'custom') {
    const customTab = document.querySelector('.portal-tab[data-portal="custom"]');
    if (customTab) customTab.textContent = '📝 Apply Tab';
  }
  navigateUrl(url, dest);
  showToast('Opening page — Auto-Fill triggers automatically on forms!');
}

function formatChatTime(ts) {
  try {
    const d = ts ? new Date(ts) : new Date();
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

const activeChatRequestIds = { command: null, personal: null };
const lastChatPrompts = { command: '', personal: '' };

function buildMsgHeaderHtml(author, ts = null, badge = '') {
  const t = formatChatTime(ts);
  const badgeHtml = badge ? `<span style="font-size:9.5px;padding:1px 6px;border-radius:999px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.08);color:#94a3b8;font-weight:500;">${esc(badge)}</span>` : '';
  return `<div class="msg-head"><span class="msg-author">${esc(author)} ${badgeHtml}</span>${t ? `<span class="msg-time">${esc(t)}</span>` : ''}</div>`;
}

function buildStopReasonBannerHtml(mode, stopReason = '', stopMessage = '') {
  if (!stopMessage) return '';
  const isErr = ['error', 'timeout', 'safety'].includes(stopReason);
  const icon = isErr ? '&#9888;' : '&#9208;';
  const label = isErr ? 'Stopped with Error' : (stopReason === 'user_stopped' ? 'Stopped by You' : 'Response Incomplete');
  return `
    <div class="msg-stop-banner${isErr ? ' err' : ''}">
      <div><strong>${icon} ${label}:</strong> ${esc(stopMessage)}</div>
      <div class="msg-stop-actions">
        ${stopReason !== 'safety' ? `<button class="chip-btn" style="padding:3px 9px;font-size:10.5px;border-color:rgba(255,255,255,0.2);color:#fff;" onclick="continueStoppedChat('${mode}')">Continue &rarr;</button>` : ''}
        <button class="chip-btn" style="padding:3px 9px;font-size:10.5px;border-color:rgba(255,255,255,0.2);color:#e2e8f0;" onclick="retryLastChat('${mode}')">Retry</button>
      </div>
    </div>`;
}

function setChatSendBtnStreaming(mode, isStreaming) {
  const id = mode === 'personal' ? 'personalChatSendBtn' : 'chatSendBtn';
  const btn = document.getElementById(id);
  if (!btn) return;
  if (isStreaming) {
    btn.className = 'msg-stop-btn';
    btn.title = 'Stop response';
    btn.innerHTML = '<span class="msg-stop-square"></span>';
  } else {
    btn.className = mode === 'personal'
      ? 'send-circle bg-gradient-to-br from-emerald-500 to-teal-600 hover:brightness-110 text-white shadow-lg shadow-emerald-500/30'
      : 'send-circle bg-gradient-to-br from-blue-500 to-indigo-600 hover:brightness-110 text-white shadow-lg shadow-blue-500/35';
    btn.title = mode === 'personal' ? 'Send reflection (Enter)' : 'Send command (Enter)';
    btn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 7-7 7 7"/><path d="M12 19V5"/></svg>';
  }
}

function onChatSendOrStopClick(mode = 'command') {
  if (activeChatRequestIds[mode]) {
    stopActiveChat(mode);
    return;
  }
  if (mode === 'personal') sendPersonalChat();
  else sendCopilotChat();
}

async function stopActiveChat(mode = 'command') {
  const reqId = activeChatRequestIds[mode];
  if (!reqId) return;
  try {
    await window.copilotAPI.cancelChat?.(reqId);
    showToast('Stopping response…');
  } catch {}
}

function continueStoppedChat(mode = 'command') {
  const text = 'Please continue seamlessly right from where your last message stopped, without repeating what you already wrote.';
  if (mode === 'personal') {
    const inp = document.getElementById('personalChatInput');
    if (inp) { inp.value = text; sendPersonalChat(); }
  } else {
    const inp = document.getElementById('chatInput');
    if (inp) { inp.value = text; sendCopilotChat(); }
  }
}

function retryLastChat(mode = 'command') {
  const prev = lastChatPrompts[mode] || '';
  if (!prev) return showToast('Nothing to retry yet.');
  if (mode === 'personal') {
    const inp = document.getElementById('personalChatInput');
    if (inp) { inp.value = prev; sendPersonalChat(); }
  } else {
    const inp = document.getElementById('chatInput');
    if (inp) { inp.value = prev; sendCopilotChat(); }
  }
}

function appendChatCard(htmlContent, cls = 'ai') {
  const feed = document.getElementById('chatFeed');
  if (!feed) return null;
  const div = document.createElement('div');
  div.className = `msg ${cls}`;
  div.innerHTML = htmlContent;
  feed.appendChild(div);
  feed.scrollTop = feed.scrollHeight;
  return div;
}

function clearAgentChat() {
  const feed = document.getElementById('chatFeed');
  if (feed) feed.innerHTML = '';
  window.copilotAPI.saveChatHistory([]).catch(() => {});
  renderMorningBriefing();
}

function renderAutonomyDial() {
  const btn = document.getElementById('autonomyDialBtn');
  const lbl = document.getElementById('autonomyDialLabel');
  if (!btn || !lbl) return;
  const meta = autonomyMode === 'delegate'
    ? { cls: 'mode-delegate', text: 'Delegate', tip: 'Full Delegate: auto-runs safe local routines (cleanups, insights, prep) — pauses before Submit/Send.' }
    : (autonomyMode === 'copilot'
      ? { cls: 'mode-copilot', text: 'Co-Pilot', tip: 'Co-Pilot: suggests plans & waits for your clicks.' }
      : { cls: 'mode-autoprep', text: 'Auto-Prep', tip: 'Auto-Prep: cleans, fills & preps automatically — pauses before final Submit/Send.' });
  btn.className = `autonomy-pill ${meta.cls}`;
  btn.title = meta.tip;
  lbl.textContent = meta.text;
}

function setAutonomyMode(nextMode) {
  autonomyMode = ['copilot', 'autoprep', 'delegate'].includes(nextMode) ? nextMode : 'autoprep';
  localStorage.setItem('eh_autonomy_mode', autonomyMode);
  renderAutonomyDial();
  const label = autonomyMode === 'delegate' ? 'Full Delegate (auto-safe local)' : (autonomyMode === 'copilot' ? 'Co-Pilot (ask first)' : 'Auto-Prep (pause at Submit)');
  showToast(`Agent freedom set to: ${label}`);
  refreshAgentThought({ useAi: false });
}

function cycleAutonomyMode() {
  const order = ['copilot', 'autoprep', 'delegate'];
  const next = order[(order.indexOf(autonomyMode) + 1) % order.length];
  setAutonomyMode(next);
}

async function refreshAgentThought({ useAi = false } = {}) {
  const el = document.getElementById('agentThoughtCard');
  if (!el || !window.copilotAPI?.agentThinkNextMove) return;
  try {
    const plan = await window.copilotAPI.agentThinkNextMove({
      autonomyMode,
      useAi,
      options: { model: selectedModel, preferCloud: useSmartCloud(true), geminiKey }
    });
    if (!plan) return;
    lastAgentThought = plan;
    el.className = `agent-thought-card${plan.priority === 'high' ? ' prio-high' : ''}`;
    el.style.display = 'flex';
    el.innerHTML = `
      <div class="agent-thought-head">
        <span class="agent-thought-badge">${esc(plan.badge || 'AGENT THOUGHT')}</span>
        <div style="display:flex;align-items:center;gap:4px;">
          <span class="muted" style="font-size:10px;">${esc(plan.modeNote || '')}</span>
          <button class="chip-btn" style="padding:1px 6px;font-size:10px;" onclick="refreshAgentThought({ useAi: true })" title="Ask AI to rethink next move">&#8635;</button>
        </div>
      </div>
      <div style="font-size:12.5px;font-weight:600;color:#f1f5f9;">${esc(plan.headline || '')}</div>
      <div style="font-size:11.3px;color:#cbd5e1;line-height:1.45;">${esc(plan.thought || '')}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:2px;">
        <button class="${plan.priority === 'high' ? 'green-btn' : 'primary-btn'}" style="flex:1;padding:5px 10px;font-size:11.3px;" onclick="executeAgentThoughtPlan()">${esc(plan.actionLabel || 'Run Plan →')}</button>
        <button class="chip-btn" style="padding:5px 9px;font-size:11px;" onclick="askAgentAboutThought()">Ask Why</button>
      </div>`;
  } catch {}
}

async function executeAgentThoughtPlan() {
  const plan = lastAgentThought;
  if (!plan) return refreshAgentThought({ useAi: false });
  const t = plan.actionType;
  if (t === 'apply_top_winner') {
    if (autonomyMode !== 'copilot') {
      await runFullApplyBundle({
        url: plan.actionPayload?.url || '',
        id: plan.actionPayload?.jobId || ''
      });
      return;
    }
    if (plan.actionPayload?.url) {
      openJobFromCard(plan.actionPayload.url);
      switchSubtab('fit');
    } else {
      await openNextSniperJob();
    }
    return;
  }
  if (t === 'open_interviews') {
    await launchMockInterviewForContext({ company: plan.actionPayload?.company || 'Interview', role: plan.actionPayload?.role || 'AI Engineer' });
    return;
  }
  if (t === 'run_sniper_batch') {
    switchPage('saved');
    setTimeout(() => runSniperBatchScan(), 250);
    return;
  }
  if (t === 'start_hr_blitz') {
    switchPage('digest');
    setTimeout(() => runHrBlitzQueue(), 250);
    return;
  }
  if (t === 'scan_linkedin') {
    return runGuidedPlatformStage(0);
  }
}

function askAgentAboutThought() {
  if (!lastAgentThought) return;
  switchPage('portals');
  switchSubtab('chat');
  const inp = document.getElementById('chatInput');
  if (inp) {
    inp.value = `Explain honestly why "${lastAgentThought.headline}" is your top recommendation for me right now based on my real reply rates and pipeline, and give me a crisp 3-step plan.`;
    sendCopilotChat();
  }
}

async function renderCrmOutcomeBrain() {
  const el = document.getElementById('crmOutcomeBrainCard');
  if (!el || !window.copilotAPI?.getOutcomeInsights) return;
  try {
    const ins = await window.copilotAPI.getOutcomeInsights();
    if (!ins || !ins.totalApps) { el.style.display = 'none'; return; }
    const renderBars = (rows = []) => rows.slice(0, 4).map((r) => `
      <div class="ob-bar-row">
        <div style="display:flex;justify-content:space-between;gap:6px;">
          <span style="color:#e2e8f0;font-weight:500;">${esc(r.name)}</span>
          <span class="muted">${r.responseRatePct}% (${r.positive}/${r.total}${r.interviews ? ` · ${r.interviews} IV` : ''})</span>
        </div>
        <div class="ob-bar-track"><div class="ob-bar-fill" style="width:${Math.min(100, Math.max(4, r.responseRatePct))}%;"></div></div>
      </div>`).join('');
    el.style.display = 'flex';
    el.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <div style="display:flex;align-items:center;gap:8px;">
          <span class="agent-thought-badge" style="background:rgba(16,185,129,0.18);color:#6ee7b7;border-color:rgba(52,211,153,0.35);">OUTCOME BRAIN</span>
          <strong style="font-size:13px;color:#f1f5f9;">What Actually Works For You (${ins.totalApps} Apps)</strong>
        </div>
        <span style="font-size:11.5px;color:#93c5fd;font-weight:600;">${ins.baselineRatePct}% reply rate &bull; ${ins.totalInterviews} interview(s) &bull; ${ins.outreach.hasReliableLift ? `HR Lift ${ins.outreach.liftPct >= 0 ? '+' : ''}${ins.outreach.liftPct}%` : `HR: ${ins.outreach.withHr.total}/5 needed`}</span>
      </div>
      <div class="ob-bars-grid">
        <div style="display:flex;flex-direction:column;gap:7px;">
          <div class="section-label">By Portal</div>
          ${renderBars(ins.byPortal)}
        </div>
        <div style="display:flex;flex-direction:column;gap:7px;">
          <div class="section-label">By Role Family</div>
          ${renderBars(ins.byRole)}
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:3px;padding-top:8px;border-top:1px solid rgba(255,255,255,0.06);font-size:11.5px;color:#cbd5e1;">
        ${(ins.takeaways || []).map((t) => `<div>&bull; ${esc(t)}</div>`).join('')}
      </div>`;
  } catch {}
}

async function runFullApplyBundle(jobMeta = {}) {
  switchPage('portals');
  switchSubtab('chat');
  const queue = await window.copilotAPI.getJobsQueue().catch(() => []);
  let target = null;
  if (jobMeta?.id) target = (queue || []).find((j) => j.id === jobMeta.id);
  if (!target && jobMeta?.url) target = (queue || []).find((j) => (j.applyUrl || j.jobUrl || j.url) === jobMeta.url);
  if (!target && !jobMeta?.url) {
    target = (queue || [])
      .filter((j) => !['applied', 'contacted', 'not_found', 'skipped'].includes(j.status) && j.jdVerdict === 'APPLY')
      .sort((a, b) => Number(b.score || b.probabilityScore || 0) - Number(a.score || a.probabilityScore || 0))[0] || null;
  }
  const targetUrl = jobMeta?.url || target?.applyUrl || target?.jobUrl || target?.url || '';
  const co = jobMeta?.company || target?.company || 'Target Company';
  const role = jobMeta?.title || target?.title || 'AI / Full-Stack Role';
  const estScore = Number(jobMeta?.score || target?.score || target?.probabilityScore || 0);

  const steps = [
    { key: 'open', label: `Open ${co} — ${role}`, status: 'pending' },
    { key: 'fit', label: 'Score JD fit & detect traps', status: 'pending' },
    { key: 'cv', label: 'Tailor single-page ATS Resume PDF', status: 'pending' },
    { key: 'brief', label: 'Generate Week-1 Solution Brief PDF (85%+ roles)', status: 'pending' },
    { key: 'fill', label: 'Autofill application form (pause before Submit)', status: 'pending' },
    { key: 'hr', label: 'Prepare HR outreach search / draft', status: 'pending' }
  ];
  const card = appendChatCard('', 'ai');
  const renderBundle = (note = '') => {
    const rows = steps.map((s) => {
      const icon = s.status === 'done' ? '&#10003;' : (s.status === 'run' ? '&#9679;' : (s.status === 'skip' ? '&mdash;' : '&bull;'));
      return `<div class="bundle-row ${s.status === 'done' ? 'done' : (s.status === 'skip' ? 'skip' : '')}"><span>${icon}</span><span>${esc(s.label)}</span></div>`;
    }).join('');
    card.innerHTML = `<div class="goal-loop-card">${buildMsgHeaderHtml('1-Click Apply Bundle', null, co)}<div style="display:flex;flex-direction:column;gap:4px;">${rows}</div>${note ? `<div style="margin-top:4px;font-size:11.2px;color:#fcd34d;">${note}</div>` : ''}</div>`;
  };

  const setStep = (k, status) => { const s = steps.find((x) => x.key === k); if (s) s.status = status; renderBundle(); };
  renderBundle();

  if (targetUrl) {
    setStep('open', 'run');
    openJobFromCard(targetUrl);
    const wv = getActiveWebview();
    await waitForWebviewIdle(wv, 8500);
    await new Promise((r) => setTimeout(r, 1200));
    setStep('open', 'done');
  } else {
    setStep('open', 'skip');
  }

  setStep('fit', 'run');
  try { await analyzeActiveJob(); setStep('fit', 'done'); } catch { setStep('fit', 'skip'); }

  const liveScore = Number(lastAnalysis?.score || estScore || 0);
  setStep('cv', 'run');
  try { await tailorActiveResumeFromPortal(); setStep('cv', 'done'); } catch { setStep('cv', 'skip'); }

  if (liveScore >= 85) {
    setStep('brief', 'run');
    try { await generateSolutionBriefForActive({ company: co, title: role }); setStep('brief', 'done'); } catch { setStep('brief', 'skip'); }
  } else {
    setStep('brief', 'skip');
  }

  setStep('fill', 'run');
  try { await runSmartAutofill({ silentEmpty: true }); setStep('fill', 'done'); } catch { setStep('fill', 'skip'); }

  setStep('hr', 'run');
  try {
    const outInp = document.getElementById('outreachCompany');
    if (outInp && co && co !== 'Target Company') outInp.value = co;
    setStep('hr', 'done');
  } catch { setStep('hr', 'skip'); }

  renderBundle('&#9208; Ready for your final review — EdgeHire paused cleanly BEFORE clicking Submit or Send.');
  refreshAgentThought({ useAi: false });
  return `Apply Bundle prepared for ${co} — ${role} (paused before Submit).`;
}

async function promptAndRunGoalLoop() {
  switchPage('portals');
  switchSubtab('chat');
  const inp = document.getElementById('chatInput');
  if (!inp) return;
  const existing = (inp.value || '').trim();
  if (existing.length >= 6) {
    inp.value = '';
    return runGoalLoop(existing);
  }
  return runGoalLoop('Check my pipeline, audit any pending items or fresh matches, and prepare my highest-priority next action without submitting externally.');
}

async function runGoalLoop(goalText) {
  const goal = String(goalText || '').trim();
  if (!goal) return;
  if (activeChatRequestIds.command) return showToast('Stop the active command first.');
  switchPage('portals');
  switchSubtab('chat');
  const feed = document.getElementById('chatFeed');
  if (!feed) return;

  const uDiv = document.createElement('div');
  uDiv.className = 'msg user';
  uDiv.innerHTML = `${buildMsgHeaderHtml('You · Goal', null, autonomyMode)}<div class="msg-body">${esc(goal)}</div>`;
  feed.appendChild(uDiv);

  const loopCard = appendChatCard('', 'ai');
  const stepsHistory = [];
  const requestId = `goal_${Date.now()}`;
  activeChatRequestIds.command = requestId;
  setChatSendBtnStreaming('command', true);

  const renderLoop = (statusTxt = 'Thinking…', finalTxt = '', stoppedErr = '') => {
    const rows = stepsHistory.map((s, idx) => `
      <div class="goal-step-row">
        <div class="goal-step-thought"><strong>Step ${idx + 1} · ${esc(s.action)}</strong> — ${esc(s.thought)}</div>
        <div class="goal-step-obs">&rarr; ${esc(s.observation)}</div>
      </div>`).join('');
    loopCard.innerHTML = `
      <div class="goal-loop-card">
        ${buildMsgHeaderHtml('Autonomous Goal Loop', null, finalTxt ? 'Complete' : (stoppedErr ? 'Stopped' : `Step ${stepsHistory.length + 1}/6`))}
        <div style="display:flex;flex-direction:column;gap:6px;">${rows}</div>
        ${finalTxt ? `<div class="msg-body" style="margin-top:4px;color:#d1fae5;"><strong>&#10003; Done:</strong> ${esc(finalTxt)}</div>` : (stoppedErr ? `<div class="msg-stop-banner err">${esc(stoppedErr)}</div>` : `<div style="display:flex;align-items:center;gap:8px;font-size:11.5px;color:#bfdbfe;"><span class="eh-spinner"></span><span>${esc(statusTxt)}</span></div>`)}
      </div>`;
    feed.scrollTop = feed.scrollHeight;
  };

  try {
    const maxSteps = 6;
    let finalSummary = '';
    for (let i = 0; i < maxSteps; i++) {
      if (activeChatRequestIds.command !== requestId) {
        renderLoop('', '', 'Stopped by you.');
        return;
      }
      renderLoop(`Planning step ${i + 1} of ${maxSteps}…`);
      let activeSummary = '';
      try {
        const pg = await window.PortalBridge.extractPage(getActiveWebview());
        activeSummary = `${pg.title} (${pg.url})`;
      } catch {}

      const plan = await window.copilotAPI.planGoalStep({
        goal,
        stepsHistory,
        activePageSummary: activeSummary,
        autonomyMode,
        requestId,
        options: { model: selectedModel, preferCloud: useSmartCloud(true), geminiKey }
      });

      if (plan.done || plan.action === 'finish') {
        finalSummary = plan.finalSummary || plan.thought || 'Goal finished.';
        stepsHistory.push({ action: 'finish', thought: plan.thought, observation: finalSummary });
        break;
      }

      if (autonomyMode === 'copilot' && ['apply_bundle_next', 'fill_linkedin_dm', 'run_sniper_batch'].includes(plan.action)) {
        finalSummary = `Co-Pilot paused before running "${plan.action}" (${plan.thought}). Switch to Auto-Prep or click the action manually.`;
        stepsHistory.push({ action: plan.action, thought: plan.thought, observation: 'Paused for Co-Pilot approval.' });
        break;
      }

      renderLoop(`Running ${plan.action}…`);
      let obs = `Completed ${plan.action}.`;
      try {
        if (plan.action === 'scan_portal_page') { await scanAndSaveCurrentPage(); obs = 'Scanned active portal page & saved matches.'; }
        else if (plan.action === 'discover_jobs') { await triggerJobDiscovery('Find fresh UAE and Remote companies'); obs = 'Fetched fresh Direct ATS boards & merged matches.'; }
        else if (plan.action === 'run_sniper_batch') { switchPage('saved'); await runSniperBatchScan(); obs = 'Finished Sniper Batch Scan (duplicates & non-fits removed).'; }
        else if (plan.action === 'apply_bundle_next') { obs = await runFullApplyBundle(); }
        else if (plan.action === 'analyze_open_page') { await analyzeActiveJob(); obs = `Analyzed JD (${lastAnalysis?.score ?? '?'}% — ${lastAnalysis?.verdict || 'done'}).`; }
        else if (plan.action === 'tailor_resume') { await tailorActiveResumeFromPortal(); obs = 'Tailored single-page ATS resume PDF.'; }
        else if (plan.action === 'generate_solution_brief') { await generateSolutionBriefForActive(); obs = 'Generated Week-1 Solution Brief PDF.'; }
        else if (plan.action === 'autofill_open_form') { await runSmartAutofill({ silentEmpty: true }); obs = 'Autofilled visible form fields (paused before Submit).'; }
        else if (plan.action === 'check_form_mistakes') { await checkFormBeforeSubmit(); obs = 'Ran before-submit mistake audit.'; }
        else if (plan.action === 'find_contacts') { findHiringContacts(); obs = 'Opened LinkedIn hiring-team search.'; }
        else if (plan.action === 'run_hr_blitz') { await runHrBlitzQueue(); obs = 'Ran HR Blitz contact discovery.'; }
        else if (plan.action === 'scan_gmail_replies') { await scanGmailRepliesIntoCrm({ silent: true }); obs = 'Checked Gmail inbox for recruiter replies.'; }
        else if (plan.action === 'fill_linkedin_dm') { await runLinkedInDmAndAttach(); obs = 'Drafted LinkedIn DM + attached CV (did not click Send).'; }
        else if (plan.action === 'navigate_app') {
          if (plan.args?.portal) openPortalFromRail(String(plan.args.portal).toLowerCase());
          else if (plan.args?.page) switchPage(String(plan.args.page).toLowerCase());
          obs = `Navigated to ${plan.args?.portal || plan.args?.page || 'workspace'}.`;
        }
      } catch (stepErr) {
        obs = `Warning: ${stepErr.message}`;
      }
      stepsHistory.push({ action: plan.action, thought: plan.thought, observation: obs });
      renderLoop('Evaluating result…');
    }
    renderLoop('', finalSummary || 'Reached max steps safely — review results above.');
    refreshAgentThought({ useAi: false });
  } catch (err) {
    renderLoop('', '', `Goal loop stopped: ${err.message}`);
  } finally {
    if (activeChatRequestIds.command === requestId) activeChatRequestIds.command = null;
    setChatSendBtnStreaming('command', false);
  }
}

async function runMorningAutonomousRoutine({ manual = false } = {}) {
  if (!manual && autonomyMode === 'copilot') return;
  const dayKey = `eh_morning_done_${new Date().toISOString().slice(0, 10)}`;
  if (!manual && localStorage.getItem(dayKey)) return;
  localStorage.setItem(dayKey, new Date().toISOString());

  try {
    showToast('Morning Routine: Syncing Gmail, ATS & Brain…');
    await scanGmailRepliesIntoCrm({ silent: true }).catch(() => {});
    const disc = await window.copilotAPI.discoverJobs('Find fresh UAE and Remote AI Engineer roles', {
      sniperOnly: true,
      deepAudit: false,
      freshnessDays: 1,
      markSeen: false,
      limit: 20,
      model: selectedModel,
      preferCloud,
      geminiKey
    }).catch(() => ({ jobs: [] }));
    let added = 0;
    if ((disc?.jobs || []).length > 0) {
      const m = await window.copilotAPI.mergeScannedJobs(disc.jobs).catch(() => ({ added: 0 }));
      added = m?.added || 0;
      await updateScannedQueueBadge();
    }
    const move = await window.copilotAPI.agentThinkNextMove({ autonomyMode, useAi: false }).catch(() => null);
    await refreshAgentThought({ useAi: false });

    const tgToken = telegramBotToken || localStorage.getItem('eh_tg_token') || '';
    const tgChat = telegramChatId || localStorage.getItem('eh_tg_chat') || '';
    if (tgToken && tgChat && window.copilotAPI.sendTelegramAlert) {
      const ins = move?.insights;
      const msg = [
        `☀️ EdgeHire 9 AM Morning Brief`,
        `Fresh 24h ATS added: +${added} | Active queue: ${ins?.pipeline?.activeQueueCount ?? 0}`,
        `Pending HR: ${ins?.pipeline?.pendingHrCount ?? 0} | Reply rate: ${ins?.baselineRatePct ?? 0}%`,
        `Next Best Move: ${move?.headline || 'Review Saved Jobs'}`
      ].join('\n');
      await window.copilotAPI.sendTelegramAlert({ token: tgToken, chatId: tgChat, text: msg }).catch(() => {});
    }
    showToast(`Morning Routine done (+${added} fresh 24h ATS jobs).`);
  } catch {}
}

function startMorningRoutineScheduler() {
  const check = () => {
    const now = new Date();
    const hour = now.getHours();
    if (hour >= 9 && autonomyMode !== 'copilot') {
      const dayKey = `eh_morning_done_${now.toISOString().slice(0, 10)}`;
      if (!localStorage.getItem(dayKey)) {
        runMorningAutonomousRoutine({ manual: false });
      }
    }
  };
  setTimeout(check, 9000);
  setInterval(check, 10 * 60 * 1000);
}

async function renderMorningBriefing() {
  try {
    const [brief, health] = await Promise.all([
      window.copilotAPI.getMorningBriefing(),
      window.copilotAPI.aiHealth()
    ]);
    const dueHtml = brief.dueFollowUps.length
      ? `<div style="margin-top:7px;padding:6px 8px;border-radius:8px;background:rgba(245,158,11,0.10);border:1px solid rgba(251,191,36,0.28);color:#fde68a;font-size:11.5px;">&#9200; <strong>Follow-ups due today (${brief.dueFollowUps.length}):</strong> ${brief.dueFollowUps.map((a) => esc(a.company)).join(', ')}</div>`
      : '';
    appendChatCard(`
      ${buildMsgHeaderHtml('EdgeHire Command', null, health.online ? health.activeChatModel : 'Offline')}
      <div class="msg-body">
        <div style="font-size:12px;color:#cbd5e1;">
          Engine: <strong>${health.online ? `${esc(health.activeChatModel)} (RTX 4080)` : 'Ollama offline'}</strong> &bull; Saved Apps: <strong>${brief.applicationsCount}</strong>
        </div>
        ${dueHtml}
        <div class="cmd-welcome-grid">
          <button class="cmd-quick-card" onclick="scanAndSaveCurrentPage()">Scan This Page</button>
          <button class="cmd-quick-card" onclick="switchSubtab('fit');analyzeActiveJob()">Check Open JD</button>
          <button class="cmd-quick-card" onclick="runSmartAutofill({ silentEmpty: false })">Autofill Form</button>
          <button class="cmd-quick-card" onclick="runLinkedInDmAndAttach()">Draft DM + CV</button>
        </div>
        <div class="muted" style="margin-top:7px;font-size:11px;">Type any email (<code>hr@company.com ...</code>) to open Gmail Compose, or ask any career/tool command.</div>
      </div>
    `);
  } catch {}
}

async function refreshAiHealth() {
  const pill = document.getElementById('aiHealthPill');
  const tagEl = document.getElementById('composerModelTag');
  const details = document.getElementById('engineDetailsBox');
  const sel = document.getElementById('modelSelect');
  const railSum = document.getElementById('railStatusSummary');
  const railDot = document.getElementById('railStatusDot');
  try {
    const h = await window.copilotAPI.aiHealth();
    if (h.online) {
      if (!h.chatModels.includes(selectedModel) && h.activeChatModel) selectedModel = h.activeChatModel;
      pill.className = 'status-pill ok';
      pill.textContent = `${selectedModel} • Ready`;
      if (railSum) railSum.textContent = `${selectedModel}${h.visionModel ? ' + Vision' : ''} · Ready`;
      if (railDot) railDot.className = 'rail-status-dot ok';
      if (tagEl) tagEl.textContent = `${selectedModel} · Local RTX 4080`;
      if (details) {
        details.innerHTML = `
          <div>Status: <strong style="color:#34d399">ONLINE (Local GPU)</strong></div>
          <div>Chat Models: <code>${esc(h.chatModels.join(', '))}</code></div>
          <div>Vision Eyes: <code>${esc(h.visionModel || 'Not installed (optional: ollama pull qwen2.5vl:7b)')}</code></div>
          <div>Embed Model: <code>${esc(h.activeEmbedModel || 'Not installed')}</code></div>
          <div>3-Layer Circuit Breaker: <code>${esc(h.breakerState)}</code></div>`;
      }
      if (sel) {
        sel.innerHTML = h.chatModels.map((m) => `<option value="${esc(m)}" ${m === selectedModel ? 'selected' : ''}>${esc(m)}</option>`).join('');
      }
    } else {
      pill.className = 'status-pill off';
      pill.textContent = '⚠️ Ollama Offline';
      if (railSum) railSum.textContent = 'Ollama Offline';
      if (railDot) railDot.className = 'rail-status-dot off';
      if (details) details.innerHTML = `<span style="color:#fca5a5">Ollama unreachable (${esc(h.error || 'Start Ollama')})</span>`;
    }
  } catch {
    pill.className = 'status-pill off';
    pill.textContent = '⚠️ AI Check Failed';
    if (railSum) railSum.textContent = 'AI Check Failed';
    if (railDot) railDot.className = 'rail-status-dot off';
  }
}

function detectHiringRealityLabel(j = {}) {
  if (j.classification?.hiringReality) return j.classification.hiringReality;
  const hay = `${j.company || ''} ${j.title || ''} ${j.freshnessHint || ''} ${j.description || j.snippet || ''}`.toLowerCase();
  if (/\b(posted\s+30\+\s+days\s+ago|reposted|staffing|recruitment\s+agency|contract[- ]to[- ]hire|\bcth\b|confidential|halian|dicetek|michael page|hays|tasc|techmantra)\b/i.test(hay)) {
    return 'Agency / Repost Caution';
  }
  return 'Direct & Active';
}

function renderHiringRealityPill(j = {}) {
  const lbl = detectHiringRealityLabel(j);
  const isCaution = /caution|agency|repost|staffing/i.test(lbl);
  return isCaution
    ? `<span style="font-size:10px;font-weight:600;color:#fbbf24;border:1px solid rgba(245,158,11,0.38);background:rgba(245,158,11,0.08);padding:1px 6px;border-radius:3px;">${esc(lbl)}</span>`
    : `<span style="font-size:10px;font-weight:600;color:#34d399;border:1px solid rgba(16,185,129,0.35);background:rgba(16,185,129,0.08);padding:1px 6px;border-radius:3px;">${esc(lbl)}</span>`;
}

function renderClassifiedJobCards(jobs = []) {
  return jobs.map((j, idx) => {
    const c = j.classification || {};
    const boardGroup = j.boardGroup || j.portal || 'Direct';
    const lane = j.actionLane || 'referral_dm';
    const laneLabel = lane === 'quick_strike' ? '⚡ Quick Strike' : (lane === 'referral_dm' ? '🎯 High-ROI + DM' : '🔍 Review');
    const laneColor = lane === 'quick_strike' ? '#34d399' : (lane === 'referral_dm' ? '#93c5fd' : '#fbbf24');
    const cardDomId = `jcard-${Date.now()}-${idx}`;
    const matchedHtml = (c.matchedSkills || []).slice(0, 6).map((k) => `<span class="ats-chip match">+ ${esc(k)}</span>`).join('');
    const contactsHtml = (c.warmContacts || []).map((w) =>
      `<button class="chip-btn" onclick="openJobFromCard('${esc(w.url)}','linkedin')">${esc(w.label)}</button>`
    ).join('');
    const emailsLine = c.mentionedEmails?.length
      ? `<div class="muted" style="font-size:10.5px;">Direct Email in JD: <code>${esc(c.mentionedEmails.join(', '))}</code></div>`
      : '';

    const freshTag = j.seenBefore === true
      ? '<span class="muted" style="font-size:10px;border:1px solid var(--border);padding:1px 5px;border-radius:3px;">Seen Earlier</span>'
      : '<span style="font-size:10px;font-weight:700;color:#34d399;border:1px solid rgba(16,185,129,0.4);padding:1px 5px;border-radius:3px;">NEW</span>';
    const aiTag = j.aiVerified
      ? '<span style="font-size:10px;font-weight:600;color:#a7f3d0;border:1px solid rgba(52,211,153,0.35);padding:1px 5px;border-radius:3px;">AI Checked ✓</span>'
      : '';
    const cardUrl = j.applyUrl || j.jobUrl || '';
    const jobKey = normalizeCardJobKey(cardUrl, j.company, j.title);
    const coRoleKey = `${String(j.company || '').trim().toLowerCase()}::${String(j.title || '').trim().toLowerCase()}`;
    const isApplied = appliedJobKeys.has(jobKey) || appliedJobKeys.has(coRoleKey);
    const isComplete = completedJobKeys.has(jobKey) || completedJobKeys.has(coRoleKey);
    const cardStateCls = isComplete ? 'card-complete' : (isApplied ? 'card-pending-hr' : '');
    const appliedBadgeHtml = isComplete
      ? '<span class="applied-badge" style="font-size:10px;font-weight:700;background:rgba(16,185,129,0.2);color:#34d399;border:1px solid rgba(16,185,129,0.55);padding:1px 6px;border-radius:3px;">Complete ✓✓ (Applied + HR)</span>'
      : (isApplied
        ? '<span class="applied-badge" style="font-size:10px;font-weight:700;background:rgba(245,158,11,0.16);color:#fbbf24;border:1px solid rgba(245,158,11,0.48);padding:1px 6px;border-radius:3px;">Auto-Saved ✓ · Next: Contact HR</span>'
        : '');

    const metaCompact = [
      c.domain || 'AI / SaaS',
      `${c.workMode || 'Hybrid'} · ${c.visaResidency || 'Check'}`,
      c.seniority || 'Standard',
      c.compensation && c.compensation !== 'Not disclosed in JD' ? c.compensation : ''
    ].filter(Boolean).join(' • ');
    const hasRisk = Boolean(c.watchOut && !/^clean fit/i.test(c.watchOut));

    return `
      <div class="job-card ${cardStateCls}" id="${cardDomId}" data-board="${esc(boardGroup)}" data-lane="${esc(lane)}" data-job-key="${esc(jobKey)}" data-company-role="${esc(coRoleKey)}">
        <div class="job-card-head">
          <div>
            <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-bottom:2px;">
              ${appliedBadgeHtml}
              <span class="muted" style="font-size:10px;font-weight:600;border:1px solid var(--border);padding:1px 5px;border-radius:3px;">${esc(boardGroup)}</span>
              ${freshTag}
              ${aiTag}
              ${renderHiringRealityPill(j)}
              <span class="muted" style="font-size:10.5px;">${esc(c.freshness || 'Active')}</span>
            </div>
            <strong style="font-size:12.5px;color:#f8fafc;">${esc(j.company)} — ${esc(j.title)}</strong>
            <div class="muted" style="font-size:11px;">${esc(formatJobLoc(j))}</div>
          </div>
          ${renderOddsRingSvg(j.probabilityScore ?? j.score ?? 0, `Fit ${j.fitScore ?? j.score ?? 0}%`)}
        </div>

        <div class="card-meta-line">${esc(metaCompact)}</div>
        ${c.whyYouWin ? `<div class="intel-why"><strong>Edge:</strong> ${esc(c.whyYouWin)}</div>` : ''}
        ${hasRisk ? `<div class="intel-risk"><strong>Watch:</strong> ${esc(c.watchOut)}</div>` : ''}

        <div style="display:flex;gap:5px;margin-top:2px;align-items:center;flex-wrap:wrap;">
          ${j.isHiringPost && j.posterUrl
            ? `<button class="green-btn" onclick="openHiringPostDmFlow(${attrJson({ url: cardUrl, posterUrl: j.posterUrl, posterName: j.posterName || j.company, company: j.company, title: j.title, location: j.location, score: j.probabilityScore ?? j.score, description: j.description || '', classification: c })})" style="flex:1;">DM Poster + CV</button>
               <button class="icon-btn" onclick="openJobFromCard('${esc(cardUrl)}','linkedin')">View Post</button>`
            : `<button class="green-btn" onclick="startGuidedApplyJob(${attrJson({ url: cardUrl, portal: j.portal, company: j.company, title: j.title, location: j.location, score: j.probabilityScore ?? j.score, description: j.description || '', classification: c })});prepareApplyPack(${attrJson({ url: cardUrl, portal: j.portal, company: j.company, title: j.title, description: j.description || '' })}, this)" style="flex:1;">Prepare &amp; Open</button>`}
          <button class="icon-btn mark-applied-btn" ${isComplete ? 'disabled' : ''} onclick="${isApplied ? `openHrMissionForCard(${attrJson({ url: cardUrl, portal: j.portal, company: j.company, title: j.title, score: j.probabilityScore ?? j.score, description: j.description || '' })})` : `markCardAppliedManually(${attrJson({ url: cardUrl, portal: j.portal, company: j.company, title: j.title, score: j.probabilityScore ?? j.score, description: j.description || '' })}, this)`}">${isComplete ? 'Complete ✓✓' : (isApplied ? 'Contact HR →' : 'Mark Applied ✓')}</button>
          <select class="skip-select" onchange="if(this.value) skipSuggestedJob(${attrJson({ url: j.applyUrl || j.jobUrl, company: j.company, title: j.title, cardDomId })}, this.value)">
            <option value="">Skip…</option>
            <option value="Heavy LeetCode">Skip: Heavy LeetCode</option>
            <option value="Senior 6+ yrs">Skip: Senior 6+ yrs</option>
            <option value="Wrong Domain">Skip: Wrong Domain</option>
            <option value="Low Odds">Skip: Low Odds / Not Fit</option>
          </select>
        </div>

        <details class="card-details">
          <summary>Skills, HR Contacts &amp; Full Details</summary>
          <div style="display:flex;flex-direction:column;gap:6px;margin-top:6px;">
            <div class="intel-grid">
              <div class="intel-cell"><span>Interview Style</span><strong>${esc(c.interviewStyle || 'Applied')}</strong></div>
              <div class="intel-cell"><span>Competition</span><strong>${esc(c.competition || 'Standard')}</strong></div>
              <div class="intel-cell"><span>ATS Match</span><strong>${c.atsScorePct !== null && c.atsScorePct !== undefined ? `${c.atsScorePct}%` : '—'}</strong></div>
              <div class="intel-cell"><span>Compensation</span><strong>${esc(c.compensation || 'Not disclosed')}</strong></div>
            </div>
            ${matchedHtml ? `<div class="ats-chip-row">${matchedHtml}</div>` : ''}
            ${contactsHtml ? `<div class="quick-chips">${contactsHtml}</div>` : ''}
            ${emailsLine}
            <div style="display:flex;gap:5px;">
              <button class="chip-btn" onclick="startGuidedApplyJob(${attrJson({ url: cardUrl, portal: j.portal, company: j.company, title: j.title, location: j.location, score: j.probabilityScore ?? j.score, description: j.description || '', classification: c })})">Guided Open</button>
              <button class="chip-btn" onclick="openGmailEmailFlow({ company: ${attrJson(j.company)}, role: ${attrJson(j.title)}, to: ${attrJson(c.mentionedEmails?.[0] || '')}, context: ${attrJson(c.whyYouWin || '')} })">Draft Gmail</button>
            </div>
          </div>
        </details>
      </div>`;
  }).join('');
}

function filterBoardSection(containerId, boardName, btnEl) {
  const wrap = document.getElementById(containerId);
  if (!wrap) return;
  const bar = document.getElementById(`${containerId}-tabs`);
  if (bar && btnEl) {
    bar.querySelectorAll('.chip-btn').forEach((b) => b.classList.remove('ctrl-active'));
    btnEl.classList.add('ctrl-active');
  }
  wrap.querySelectorAll('.job-card').forEach((card) => {
    card.style.display = (boardName === 'All' || card.dataset.board === boardName) ? 'flex' : 'none';
  });
}

function renderBoardClassifiedSection(jobs = []) {
  if (!jobs.length) return '';
  const containerId = `bsec-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const counts = {};
  for (const j of jobs) {
    const bg = j.boardGroup || j.portal || 'Direct';
    counts[bg] = (counts[bg] || 0) + 1;
  }
  const boardOrder = ['LinkedIn', 'Naukrigulf', 'Bayt', 'Indeed UAE', 'UAE Direct ATS', 'Global Remote'];
  const presentBoards = [
    ...boardOrder.filter((b) => counts[b]),
    ...Object.keys(counts).filter((b) => !boardOrder.includes(b))
  ];
  const tabsHtml = [
    `<button class="chip-btn ctrl-active" onclick="filterBoardSection('${containerId}','All',this)">All (${jobs.length})</button>`,
    ...presentBoards.map((b) => `<button class="chip-btn" onclick="filterBoardSection('${containerId}',${attrJson(b)},this)">${esc(b)} (${counts[b]})</button>`)
  ].join('');

  return `
    <div id="${containerId}-tabs" class="quick-chips" style="margin:6px 0 4px;">${tabsHtml}</div>
    <div id="${containerId}" style="display:flex;flex-direction:column;gap:8px;">${renderClassifiedJobCards(jobs)}</div>`;
}

async function prepareApplyPack(job, btnEl = null) {
  if (btnEl) { btnEl.disabled = true; btnEl.textContent = 'Preparing Pack…'; }
  try {
    const baseProfile = studioProfile || await window.copilotAPI.getProfile();
    const copyProfile = JSON.parse(JSON.stringify(baseProfile));
    try {
      const tRes = await window.copilotAPI.tailorResume({
        jobData: { title: `${job.company} ${job.title}`, text: job.description || job.title || '' },
        options: { model: selectedModel, preferCloud, geminiKey }
      });
      const t = tRes?.tailored || {};
      if (t.headline) copyProfile.headline = t.headline;
      if (t.summary) copyProfile.summary = t.summary;
      if (Array.isArray(t.bulletOrder) && copyProfile.experience?.[0]?.highlights?.length) {
        const orig = copyProfile.experience[0].highlights;
        copyProfile.experience[0].highlights = t.bulletOrder.map((i) => orig[i]).filter(Boolean);
      }
    } catch {}

    const safeCo = String(job.company || 'Target').replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 22);
    const pdfRes = await window.copilotAPI.exportResumePdf({
      profileInput: copyProfile,
      fileName: `Mohamed_Thawfeeq_${safeCo}`,
      setAsActive: true,
      persistProfile: false
    });
    if (studioProfile && pdfRes?.filePath) studioProfile.resumePath = pdfRes.filePath;
    const lbl = document.getElementById('activeResumeLabel');
    if (lbl && pdfRes?.fileName) lbl.textContent = `Active PDF: ${pdfRes.fileName}`;

    const outCo = document.getElementById('outreachCompany');
    if (outCo && job.company) outCo.value = job.company;
    lastAnalysis = { ...(lastAnalysis || {}), company: job.company, roleTitle: job.title, jdText: job.description || '' };

    // Pre-draft recruiter DM quietly in Fit & Outreach
    window.copilotAPI.draftOutreach({
      target: { company: job.company, contactName: 'Hiring Team', role: job.title, context: job.description || '' },
      options: { model: selectedModel, preferCloud, geminiKey, controls: aiControls }
    }).then((o) => {
      const conn = o?.outreach?.connectionNote || o?.connectNote;
      const fu = o?.outreach?.followUpMessage || o?.followUpMessage;
      if (conn && document.getElementById('outreachNoteBox')) document.getElementById('outreachNoteBox').value = conn;
      if (fu && document.getElementById('outreachFollowUpBox')) document.getElementById('outreachFollowUpBox').value = fu;
    }).catch(() => {});

    if (btnEl) { btnEl.disabled = false; btnEl.textContent = 'Pack Ready ✓'; }
    openJobFromCard(job.url, job.portal);
    showToast(`Tailored ${pdfRes?.fileName || 'PDF'} + Recruiter DM pre-drafted — opening ${job.company}!`);
  } catch (err) {
    if (btnEl) { btnEl.disabled = false; btnEl.textContent = 'Prepare & Open'; }
    openJobFromCard(job.url, job.portal);
    showToast('Opened directly (tailor pack skipped: ' + err.message + ')');
  }
}

async function skipSuggestedJob(meta, reason) {
  try {
    await window.copilotAPI.recordJobFeedback({
      url: meta.url,
      company: meta.company,
      title: meta.title,
      action: 'skip',
      reason
    });
    const el = document.getElementById(meta.cardDomId);
    if (el) el.remove();
    showToast(`Skipped ${meta.company} (${reason}) — AI won't push similar roles`);
  } catch (err) {
    showToast('Skip failed: ' + err.message);
  }
}

const GUIDED_STAGES = [
  { id: 'linkedin', label: '1. LinkedIn', portal: 'linkedin' },
  { id: 'naukrigulf', label: '2. Naukrigulf', portal: 'naukrigulf' },
  { id: 'bayt', label: '3. Bayt', portal: 'bayt' },
  { id: 'indeed', label: '4. Indeed', portal: 'indeed' },
  { id: 'ats', label: '5. UAE ATS', portal: null }
];
let activeGuidedStageIdx = 0;
let guidedStageRunToken = 0;
const stagePageNumbers = {};

function renderScanningStatusHtml(title, detail = '') {
  return `<div class="scan-live-box"><span class="eh-spinner"></span><div style="min-width:0;flex:1;"><div style="font-weight:600;color:#eff6ff;">${title}</div>${detail ? `<div class="muted" style="margin-top:2px;font-size:11px;">${detail}</div>` : ''}</div></div>`;
}

function renderGuidedPaginationPromptHtml({ stageIdx = null, portalLabel = '', pageNum = 1, added = 0, totalQueue = 0, hasNext = false, lastPageNum = null }) {
  const totalStages = GUIDED_STAGES.length;
  const cleanName = String(portalLabel || 'Portal').replace(/^\d+\.\s*/, '');
  const nextStage = typeof stageIdx === 'number' && stageIdx < totalStages - 1 ? GUIDED_STAGES[stageIdx + 1] : null;
  const pageInfo = lastPageNum && lastPageNum > pageNum ? `Page ${pageNum} of ${lastPageNum}` : `Page ${pageNum}`;

  if (hasNext) {
    return `
      <div class="scan-guided-prompt">
        <div style="font-weight:700;color:#6ee7b7;font-size:12.5px;">&#10003; ${esc(cleanName)} ${esc(pageInfo)} Complete (+${added} new &bull; Queue: ${totalQueue})</div>
        <div class="muted" style="font-size:11.5px;">More pages are available on ${esc(cleanName)}. Ready for Page ${pageNum + 1}, or done with ${esc(cleanName)}?</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:2px;">
          <button class="primary-btn" style="flex:1;min-width:165px;font-size:11.5px;padding:6px 10px;" onclick="scanNextPortalPage(${stageIdx === null ? 'null' : stageIdx})">Please Next Page &rarr; Scan Page ${pageNum + 1}</button>
          ${nextStage
            ? `<button class="icon-btn" style="font-size:11px;padding:6px 9px;" onclick="runGuidedPlatformStage(${stageIdx + 1})">Move to ${esc(nextStage.label)} &rarr;</button>`
            : `<button class="green-btn" style="font-size:11px;padding:6px 9px;" onclick="switchPage('saved')">Open Saved Jobs (${totalQueue}) &rarr;</button>`}
        </div>
      </div>`;
  }

  return `
    <div class="scan-guided-prompt done-portal">
      <div style="font-weight:700;color:#fcd34d;font-size:12.5px;">&#10003; ${esc(cleanName)} is Over! (All pages scanned &bull; Queue: ${totalQueue})</div>
      <div class="muted" style="font-size:11.5px;">${nextStage ? `You reached the last page of ${esc(cleanName)}. Let's move to the next portal.` : 'All portals done! Open Saved Jobs and click Start Sniper Batch Scan to read every full JD &amp; filter winners.'}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:2px;">
        ${nextStage
          ? `<button class="green-btn" style="flex:1;font-size:11.5px;padding:7px 11px;" onclick="runGuidedPlatformStage(${stageIdx + 1})">Move to Next Portal: ${esc(nextStage.label)} &rarr;</button>`
          : `<button class="green-btn" style="flex:1;font-size:11.5px;padding:7px 11px;" onclick="switchPage('saved')">All Portals Done &rarr; Start Sniper Batch Scan (${totalQueue})</button>`}
      </div>
    </div>`;
}

function setActiveGuidedStepperUI(stageIdx, readyCount = null) {
  activeGuidedStageIdx = stageIdx;
  GUIDED_STAGES.forEach((st, idx) => {
    const el = document.getElementById(`step-btn-${idx}`);
    if (!el) return;
    el.classList.toggle('ctrl-active', idx === stageIdx);
    if (idx === stageIdx && typeof readyCount === 'number') {
      el.classList.add('stage-done');
      el.textContent = `${st.label} (${readyCount})`;
    }
  });
}

function formatDropNotes(dropped = {}) {
  const parts = [];
  if (dropped.nonTechTitle) parts.push(`${dropped.nonTechTitle} non-target`);
  if (dropped.seniorityOrStackGate) parts.push(`${dropped.seniorityOrStackGate} seniority/stack`);
  if (dropped.wrongLocation) parts.push(`${dropped.wrongLocation} non-UAE`);
  if (dropped.staleDate) parts.push(`${dropped.staleDate} older`);
  if (dropped.keywordMismatch) parts.push(`${dropped.keywordMismatch} off-keyword`);
  if (dropped.alreadyAppliedOrSkipped) parts.push(`${dropped.alreadyAppliedOrSkipped} applied/skipped`);
  return parts.join(', ');
}

let activeQueuePortalFilter = 'all';
let activeQueueTierFilter = 'all';

async function updateScannedQueueBadge() {
  try {
    const q = await window.copilotAPI.getJobsQueue();
    const activeCount = (q || []).filter((j) => !['applied', 'contacted', 'not_found', 'skipped'].includes(j.status)).length;
    const badge = document.getElementById('scannedQueueBadge');
    if (badge) badge.textContent = String(activeCount);
    const totalEl = document.getElementById('queueTotalCount');
    if (totalEl) totalEl.textContent = String(activeCount);
    return activeCount;
  } catch {
    return 0;
  }
}

function buildPhase1ResultCardHtml({ portalLabel, pageNum, rawCount, mergeRes, scoredRes, cardGroupId }) {
  const best = scoredRes.bestMatches || [];
  const stretch = scoredRes.stretchMatches || [];
  const review = scoredRes.reviewMatches || [];
  const filteredOut = scoredRes.filteredOut || [];
  const directUrls = (scoredRes.jobs || []).filter((j) => !/search-results\/\?keywords=/i.test(j.applyUrl || j.jobUrl || '')).length;
  const dropText = formatDropNotes(scoredRes.droppedReasons);

  const reviewListHtml = review.length
    ? review.map((r) => {
      const targetUrl = r.applyUrl || r.jobUrl || r.url || '';
      return `
      <div class="filtered-row" style="border-color:rgba(245,158,11,0.35);background:rgba(245,158,11,0.06);">
        <div style="min-width:0;flex:1;">
          <div style="font-weight:600;color:#fef3c7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(r.title)}</div>
          <div class="muted">${esc(r.company || 'Employer')} &bull; ${esc(r.location || '')} &bull; <span style="color:#fbbf24;">${esc(r.reviewReason || 'Uncertain — inspect full JD')} (${r.rejectConfidence ?? 68}% reject conf.)</span></div>
        </div>
        ${targetUrl ? `<button class="green-btn" style="padding:3px 9px;font-size:11px;white-space:nowrap;" onclick="openAndScanJobJd(${attrJson(targetUrl)}, ${attrJson(r.title || '')}, ${attrJson(r.company || '')})">Open &amp; Scan JD &rarr;</button>` : ''}
      </div>`;
    }).join('')
    : '<div class="muted">No borderline roles needing full JD review on this page.</div>';

  const filteredListHtml = filteredOut.length
    ? filteredOut.map((f) => `
      <div class="filtered-row">
        <div style="min-width:0;flex:1;">
          <div style="font-weight:600;color:#e5e7eb;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(f.title)}</div>
          <div class="muted">${esc(f.company || 'Employer')} &bull; ${esc(f.location || '')} &bull; <span style="color:#fca5a5;">${esc(f.reason)}</span></div>
        </div>
        ${f.url ? `<button class="chip-btn" onclick="restoreFilteredJob(${attrJson(f)})" title="Override filter &amp; save to Scanned Jobs">+ Save</button>` : ''}
      </div>`).join('')
    : '<div class="muted">No >=90% confident rejections on this page.</div>';

  return `
    <div style="font-weight:700;color:#34d399;">✓ Scanned ${esc(portalLabel)} (Page ${pageNum || 1}): +${mergeRes?.added ?? 0} New Saved</div>
    <div class="muted" style="margin-top:2px;">Raw cards: <strong>${rawCount}</strong> &bull; Total Saved Queue: <strong>${mergeRes?.total ?? 0}</strong>${scoredRes.aiVerifiedCount ? ` &bull; AI Checked: ${scoredRes.aiVerifiedCount}` : ''} &bull; Only &ge;90% sure rejects hidden</div>
    <div class="scan-tier-tabs">
      <button class="chip-btn ctrl-active" id="${cardGroupId}-tab-best" onclick="switchScanTierPanel('${cardGroupId}','best')">Best Fit (${best.length})</button>
      <button class="chip-btn" id="${cardGroupId}-tab-stretch" onclick="switchScanTierPanel('${cardGroupId}','stretch')">Stretch (${stretch.length})</button>
      <button class="chip-btn" id="${cardGroupId}-tab-review" onclick="switchScanTierPanel('${cardGroupId}','review')" style="${review.length ? 'border-color:rgba(245,158,11,0.5);color:#fcd34d;' : ''}">Needs JD (${review.length})</button>
      <button class="chip-btn" id="${cardGroupId}-tab-filtered" onclick="switchScanTierPanel('${cardGroupId}','filtered')">Rejected 90%+ (${filteredOut.length})</button>
      <button class="green-btn" style="margin-left:auto;padding:3px 9px;font-size:11px;" onclick="switchPage('saved')">Saved Jobs (${mergeRes?.total ?? 0}) &rarr;</button>
    </div>
    <div id="${cardGroupId}-panel-best" style="display:flex;flex-direction:column;gap:8px;">
      ${best.length ? renderClassifiedJobCards(best) : '<div class="muted">No Tier-1 Best Fit roles on this page. Check Stretch or Needs JD tabs, or go to Page 2 and click Scan & Save Page.</div>'}
    </div>
    <div id="${cardGroupId}-panel-stretch" style="display:none;flex-direction:column;gap:8px;">
      ${stretch.length ? renderClassifiedJobCards(stretch) : '<div class="muted">No Stretch roles on this page.</div>'}
    </div>
    <div id="${cardGroupId}-panel-review" style="display:none;flex-direction:column;gap:6px;max-height:260px;overflow-y:auto;">
      ${reviewListHtml}
    </div>
    <div id="${cardGroupId}-panel-filtered" style="display:none;flex-direction:column;gap:4px;max-height:260px;overflow-y:auto;">
      ${filteredListHtml}
    </div>
    <details class="card-details">
      <summary>Phase 1 Scan Debugger (${esc(dropText || 'All clean')} · Direct URLs ${directUrls}/${(scoredRes.jobs || []).length})</summary>
      <div class="scan-debugger-box">
        <div>Portal: <code>${esc(portalLabel)}</code> &bull; Page: <code>${pageNum || 1}</code> &bull; Saved Queue: <code>+${mergeRes?.added ?? 0} new / ${mergeRes?.updated ?? 0} updated</code></div>
        <div>Buckets: <strong>Best=${best.length}</strong> &bull; <strong>Stretch=${stretch.length}</strong> &bull; <strong>NeedsJD=${review.length}</strong> &bull; <strong>Rejected90%=${filteredOut.length}</strong></div>
        <div class="muted" style="margin-top:3px;">Drop counts: <code>${esc(JSON.stringify(scoredRes.droppedReasons || {}))}</code></div>
        <div class="muted" style="margin-top:2px;">Saved report: <code>data/last-debug-phase1-scan.json ✓</code></div>
      </div>
    </details>`;
}

function switchScanTierPanel(groupId, tier) {
  ['best', 'stretch', 'review', 'filtered'].forEach((t) => {
    const p = document.getElementById(`${groupId}-panel-${t}`);
    const b = document.getElementById(`${groupId}-tab-${t}`);
    if (p) p.style.display = t === tier ? 'flex' : 'none';
    if (b) b.classList.toggle('ctrl-active', t === tier);
  });
}

async function openAndScanJobJd(url, title = '', company = '') {
  if (!url) return showToast('Missing job URL.');
  switchPage('portals');
  const wv = getActiveWebview();
  navigateUrl(url);
  switchSubtab('fit');
  const card = document.getElementById('fitResultCard');
  if (card) card.innerHTML = `<div class="muted">Opening <strong>${esc(title || url)}</strong>${company ? ` @ ${esc(company)}` : ''} &amp; waiting for JD to load…</div>`;
  await waitForWebviewIdle(wv, 8000);
  await new Promise((r) => setTimeout(r, 1200));
  await analyzeActiveJob();
}

async function restoreFilteredJob(item) {
  const res = await window.copilotAPI.mergeScannedJobs([{
    ...item,
    fitTier: 'stretch',
    probabilityScore: 68,
    score: 68,
    applyUrl: item.url || item.applyUrl || '',
    jobUrl: item.url || item.jobUrl || '',
    classification: { tier: 'Manual Override', workMode: 'Verify', domain: 'Restored', whyYouWin: 'Manually kept from Phase 1 filter', watchOut: item.reason || 'Verify requirements' }
  }]);
  await updateScannedQueueBadge();
  showToast(`Restored "${item.title}" to Scanned Jobs (Total: ${res.total})`);
}

function buildStageUrlsForPortal(portal, scope, batchIndex = 0) {
  const kw = String(scope.keywordFilter || '').trim();
  const slugLoc = scope.locationFilter === 'custom' && scope.customLocation
    ? scope.customLocation.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'uae'
    : 'uae';
  const locCity = scope.locationFilter === 'custom' && scope.customLocation ? scope.customLocation : 'United Arab Emirates';
  const days = Number(scope.freshnessDays || 7);
  const baytFilter = days > 0 && days <= 14 ? `?filters%5Bjb_last_updated%5D=${days}` : '';
  const indeedAge = days > 0 ? `&fromage=${days}` : '';
  const allTargets = buildSweepTargetsForScope(scope, batchIndex).filter((t) => t.portal === portal);

  if (portal === 'linkedin') {
    const locLabel = scope.locationFilter === 'custom' && scope.customLocation ? scope.customLocation
      : (scope.locationFilter === 'remote_only' ? 'EMEA' : 'United Arab Emirates');
    const daysNum = Number(scope.freshnessDays || 7);
    const liTpr = daysNum === 1 ? 'r86400' : (daysNum <= 3 ? 'r259200' : (daysNum <= 7 ? 'r604800' : (daysNum <= 14 ? 'r1209600' : '')));
    const liExtra = scope.locationFilter === 'remote_only' ? '&f_WT=2' : '';
    const unifiedKw = kw || '"AI Engineer" OR "Forward Deployed" OR "Solutions Engineer" OR "Implementation Engineer" OR "AI Integration" OR "Full Stack"';
    return [
      {
        portal: 'linkedin',
        label: `LinkedIn (${kw || 'AI + FDE + Implementation + Full-Stack'})`,
        url: `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(unifiedKw)}&location=${encodeURIComponent(locLabel)}${liTpr ? `&f_TPR=${liTpr}` : ''}${liExtra}`
      }
    ];
  }
  if (kw && portal !== 'bayt') {
    return allTargets.slice(0, 1);
  }
  if (portal === 'naukrigulf') {
    return [
      { portal: 'naukrigulf', label: `Naukrigulf (AI Engineer ${slugLoc})`, url: `https://www.naukrigulf.com/ai-engineer-jobs-in-${slugLoc}` },
      { portal: 'naukrigulf', label: `Naukrigulf (Solutions Engineer ${slugLoc})`, url: `https://www.naukrigulf.com/solutions-engineer-jobs-in-${slugLoc}` },
      { portal: 'naukrigulf', label: `Naukrigulf (Full-Stack ${slugLoc})`, url: `https://www.naukrigulf.com/full-stack-developer-jobs-in-${slugLoc}` }
    ];
  }
  if (portal === 'bayt') {
    return [
      { portal: 'bayt', label: 'Bayt (AI / Solutions Search)', url: `https://www.bayt.com/en/uae/jobs/${baytFilter}`, forceDomSearch: kw || 'AI Solutions Engineer' },
      { portal: 'bayt', label: 'Bayt (Software & Full-Stack)', url: `https://www.bayt.com/en/uae/jobs/software-developer-jobs/${baytFilter}`, searchFallback: kw || 'Full Stack Developer' }
    ];
  }
  if (portal === 'indeed') {
    return [
      { portal: 'indeed', label: 'Indeed (AI / FDE / Solutions / Implementation)', url: `https://ae.indeed.com/jobs?q=${encodeURIComponent('"AI Engineer" OR "Forward Deployed" OR "Solutions Engineer" OR "Implementation Engineer" OR "AI Integration"')}&l=${encodeURIComponent(locCity)}${indeedAge}&sort=date` },
      { portal: 'indeed', label: 'Indeed (Full-Stack / Node / Python / TS)', url: `https://ae.indeed.com/jobs?q=${encodeURIComponent('"Full Stack" OR "Software Engineer" OR "Node.js" OR "Python" OR "TypeScript"')}&l=${encodeURIComponent(locCity)}${indeedAge}&sort=date` }
    ];
  }
  return allTargets;
}

async function runGuidedPlatformStage(stageIdx = 0, { useCurrentTab = false, sniperOnly = true } = {}) {
  switchPage('portals');
  switchSubtab('jobs');
  const myRunToken = ++guidedStageRunToken;
  const stage = GUIDED_STAGES[stageIdx] || GUIDED_STAGES[0];
  setActiveGuidedStepperUI(stageIdx);
  const scope = getRadarScopeOptions();
  const totalStages = GUIDED_STAGES.length;
  const scopeDesc = `${scope.locationFilter === 'custom' && scope.customLocation ? scope.customLocation : scope.locationFilter} • ${scope.freshnessDays > 0 ? `<= ${scope.freshnessDays}d` : 'All Active'}${scope.keywordFilter ? ` • "${scope.keywordFilter}"` : ''}`;
  const card = appendJobCard(renderScanningStatusHtml(`Stage ${stageIdx + 1}/${totalStages}: Preparing ${esc(stage.label)}`, esc(scopeDesc)));

  try {
    let jobs = [];
    let summaryLine = '';
    let hiddenCount = 0;
    let hasNextInfo = { hasNext: false, currentPage: 1, lastPage: 1 };
    let lastAddedCount = 0;
    let lastTotalQueue = 0;
    let scannedPageNum = stagePageNumbers[stageIdx] || 1;

    if (stage.portal) {
      portalSweepInProgress = true;
      try {
        const collected = [];
        const seenScraped = new Set();
        let blockedReason = null;

        if (useCurrentTab && activePortal === stage.portal) {
          const activeWv = getActiveWebview();
          card.innerHTML = renderScanningStatusHtml(`Scanning Stage ${stageIdx + 1}/${totalStages}: ${esc(stage.label)} — Page ${scannedPageNum}`, 'Scrolling & reading visible job cards…');
          await window.PortalBridge.scrollResultsList(activeWv);
          await new Promise((r) => setTimeout(r, 450));
          const scanned = await scanHydratedPortalCards(activeWv, 6500);
          blockedReason = scanned?.blockedReason || null;
          scannedPageNum = scanned?.pageNum || scannedPageNum;
          stagePageNumbers[stageIdx] = scannedPageNum;
          for (const item of (scanned?.items || [])) {
            const key = normalizeCardJobKey(item.url, item.company, item.title);
            if (!seenScraped.has(key)) { seenScraped.add(key); collected.push(item); }
          }
        } else {
          stagePageNumbers[stageIdx] = 1;
          scannedPageNum = 1;
          const stageTargets = buildStageUrlsForPortal(stage.portal, scope, discoveryBatchCycle);
          for (let tIdx = 0; tIdx < stageTargets.length; tIdx += 1) {
            if (myRunToken !== guidedStageRunToken) { card.remove(); return; }
            const tgt = stageTargets[tIdx];
            card.innerHTML = renderScanningStatusHtml(`Scanning Stage ${stageIdx + 1}/${totalStages}: ${esc(tgt.label)}`, `Search ${tIdx + 1}/${stageTargets.length} — waiting for job cards to load…`);
            navigateUrl(tgt.url, stage.portal);
            const wv = getActiveWebview();
            await new Promise((r) => setTimeout(r, 1400));
            await waitForWebviewIdle(wv, 7500);
            if (myRunToken !== guidedStageRunToken) { card.remove(); return; }
            if (tgt.forceDomSearch) {
              await window.PortalBridge.executeLiveDomCommand(wv, { action: 'search', value: tgt.forceDomSearch }).catch(() => {});
              await new Promise((r) => setTimeout(r, 1500));
              await waitForWebviewIdle(wv, 6000);
            }
            if (stage.portal === 'naukrigulf' && window.PortalBridge.sortPortalByDate) {
              const sorted = await window.PortalBridge.sortPortalByDate(wv).catch(() => false);
              if (sorted) await new Promise((r) => setTimeout(r, 1400));
            }
            await window.PortalBridge.scrollResultsList(wv);
            await new Promise((r) => setTimeout(r, 600));
            let scanned = await scanHydratedPortalCards(wv, 7000);
            if (stage.portal === 'bayt' && (scanned?.pageNotFound || !(scanned?.items?.length))) {
              navigateUrl('https://www.bayt.com/en/uae/jobs/', 'bayt');
              await new Promise((r) => setTimeout(r, 900));
              await waitForWebviewIdle(wv, 6000);
              await window.PortalBridge.executeLiveDomCommand(wv, { action: 'search', value: tgt.searchFallback || 'Software Developer' }).catch(() => {});
              await new Promise((r) => setTimeout(r, 1400));
              await waitForWebviewIdle(wv, 6000);
              await window.PortalBridge.scrollResultsList(wv);
              scanned = await scanHydratedPortalCards(wv, 6000);
            }
            if (scanned?.blockedReason) {
              blockedReason = scanned.blockedReason;
              break;
            }
            for (const item of (scanned?.items || [])) {
              const key = normalizeCardJobKey(item.url, item.company, item.title);
              if (!seenScraped.has(key)) { seenScraped.add(key); collected.push(item); }
            }
          }
        }
        if (myRunToken !== guidedStageRunToken) { card.remove(); return; }

        if (blockedReason && collected.length === 0) {
          const reasonMsg = blockedReason === 'login_required'
            ? `Please sign in to <strong>${esc(stage.portal)}</strong> on the left tab, then click <strong>Scan Open Screen Again</strong>.`
            : `Please complete the human verification check visible on <strong>${esc(stage.portal)}</strong> on the left tab, then click <strong>Scan Open Screen Again</strong>.`;
          card.innerHTML = `
            <div style="font-weight:700;color:#fbbf24;">Stage ${stageIdx + 1}/${totalStages} — ${esc(stage.label)}: Action Needed on Portal</div>
            <div class="muted" style="margin-top:4px;">${reasonMsg}</div>
            <div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap;">
              <button class="green-btn" onclick="runGuidedPlatformStage(${stageIdx}, { useCurrentTab: true })">Scan Open Screen Again</button>
              ${stageIdx < totalStages - 1 ? `<button class="icon-btn" onclick="runGuidedPlatformStage(${stageIdx + 1})">Skip to ${esc(GUIDED_STAGES[stageIdx + 1].label)} &rarr;</button>` : ''}
            </div>`;
          return;
        }

        const rawCount = collected.length;
        const pageNum = collected[0]?.pageNum || scannedPageNum || 1;
        scannedPageNum = pageNum;
        stagePageNumbers[stageIdx] = pageNum;
        card.innerHTML = renderScanningStatusHtml(`Stage ${stageIdx + 1}/${totalStages} (${esc(stage.label)} Page ${pageNum}): Filtering ${rawCount} listings…`, 'Fast card-filter &amp; dedup — full JD AI audit runs later in Start Sniper Batch Scan.');

        const scoredRes = await window.copilotAPI.scorePortalJobs(collected, {
          ...scope,
          portal: stage.label,
          pageNum,
          sniperOnly,
          deepAudit: false,
          markSeen: false,
          limit: sniperOnly ? 30 : 45,
          model: selectedModel,
          preferCloud,
          geminiKey
        });
        jobs = scoredRes.jobs || [];
        hiddenCount = scoredRes.hiddenLowOddsCount || 0;
        const mergeRes = await window.copilotAPI.mergeScannedJobs(jobs.map((j) => ({ ...j, pageNum: j.pageNum || pageNum })));
        lastAddedCount = mergeRes.added || 0;
        lastTotalQueue = mergeRes.total || 0;
        await updateScannedQueueBadge();
        await window.copilotAPI.savePhaseDebug('phase1-scan', {
          scannedAt: new Date().toISOString(),
          portal: stage.label,
          pageNum,
          url: getActiveWebview()?.getURL?.() || '',
          rawCount,
          mergeRes: { added: mergeRes.added, updated: mergeRes.updated, total: mergeRes.total },
          droppedReasons: scoredRes.droppedReasons,
          bestCount: (scoredRes.bestMatches || []).length,
          stretchCount: (scoredRes.stretchMatches || []).length,
          filteredOut: scoredRes.filteredOut || []
        }).catch(() => {});

        if (window.PortalBridge.hasNextPage) {
          hasNextInfo = await window.PortalBridge.hasNextPage(getActiveWebview()).catch(() => ({ hasNext: false, currentPage: pageNum, lastPage: pageNum }));
          if (hasNextInfo?.currentPage && hasNextInfo.currentPage >= pageNum) {
            scannedPageNum = hasNextInfo.currentPage;
            stagePageNumbers[stageIdx] = scannedPageNum;
          }
        }

        const dropText = formatDropNotes(scoredRes.droppedReasons);
        summaryLine = `Page ${scannedPageNum}: Scanned ${rawCount} ${esc(stage.portal)} cards → Saved +${mergeRes.added} new (Queue Total: ${mergeRes.total})${dropText ? ` • Filtered: ${esc(dropText)}` : ''}`;
        if (window.PortalBridge.annotatePortalJobCards) {
          window.PortalBridge.annotatePortalJobCards(getActiveWebview(), jobs).catch(() => {});
        }
        window.__lastStageScoredRes = { scoredRes, mergeRes, rawCount, pageNum: scannedPageNum, portalLabel: stage.label };
      } finally {
        portalSweepInProgress = false;
      }
    } else {
      card.innerHTML = renderScanningStatusHtml(`Stage ${stageIdx + 1}/${totalStages}: Scanning Direct UAE &amp; Remote ATS Boards…`, 'Ziina, Careem, Databricks, UptimeAI, Invygo');
      const disc = await window.copilotAPI.discoverJobs(scope.keywordFilter ? `Find UAE ${scope.keywordFilter} companies` : 'Find weekly UAE companies to apply', {
        sniperOnly,
        deepAudit: false,
        markSeen: false,
        locationFilter: scope.locationFilter,
        customLocation: scope.customLocation,
        freshnessDays: scope.freshnessDays,
        portalItems: [],
        limit: sniperOnly ? 25 : 35,
        model: selectedModel,
        preferCloud,
        geminiKey
      });
      jobs = disc.jobs || [];
      hiddenCount = disc.hiddenLowOddsCount || 0;
      const mergeRes = await window.copilotAPI.mergeScannedJobs(jobs.map((j) => ({ ...j, pageNum: 1 })));
      lastAddedCount = mergeRes.added || 0;
      lastTotalQueue = mergeRes.total || 0;
      await updateScannedQueueBadge();
      summaryLine = `Scanned ${disc.scannedBoardsCount} direct ATS boards → Saved +${mergeRes.added} new (Queue Total: ${mergeRes.total})`;
      window.__lastStageScoredRes = { scoredRes: { ...disc, bestMatches: jobs, stretchMatches: [], filteredOut: [] }, mergeRes, rawCount: jobs.length, pageNum: 1, portalLabel: 'Dubai Direct ATS' };
    }

    setActiveGuidedStepperUI(stageIdx, jobs.length);

    const cardsHtml = window.__lastStageScoredRes
      ? buildPhase1ResultCardHtml({ ...window.__lastStageScoredRes, cardGroupId: `stg-${stageIdx}-${Date.now()}` })
      : (jobs.length ? renderClassifiedJobCards(jobs) : '<div class="muted">No matches passed filter on this page.</div>');

    const paginationPromptHtml = renderGuidedPaginationPromptHtml({
      stageIdx,
      portalLabel: stage.label,
      pageNum: scannedPageNum,
      added: lastAddedCount,
      totalQueue: lastTotalQueue,
      hasNext: stage.portal ? Boolean(hasNextInfo?.hasNext) : false,
      lastPageNum: hasNextInfo?.lastPage || null
    });

    const unfilteredBtn = sniperOnly && hiddenCount > 0
      ? `<button class="chip-btn" onclick="runGuidedPlatformStage(${stageIdx}, { useCurrentTab: true, sniperOnly: false })">Include All (${hiddenCount})</button>`
      : '';

    document.querySelectorAll(`#jobsFeed [data-stage-idx="${stageIdx}"]`).forEach((old) => {
      old.closest('.msg')?.remove();
    });
    const stageCardDomId = `stage-wrap-${Date.now()}`;
    card.innerHTML = `
      <div class="stage-result-card" id="${stageCardDomId}" data-stage-idx="${stageIdx}">
        <div class="stage-collapsed-pill" style="display:none;">
          <span><strong style="color:#34d399;">✓ Stage ${stageIdx + 1}/${totalStages}: ${esc(stage.label)} (Pg ${scannedPageNum})</strong> &bull; ${jobs.length} matched &amp; saved</span>
          <button class="chip-btn" onclick="toggleCollapsedStage('${stageCardDomId}')">Expand</button>
        </div>
        <div class="stage-body-wrap">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
            <div style="font-weight:700;color:#34d399;">Stage ${stageIdx + 1}/${totalStages} — ${esc(stage.label)} · Page ${scannedPageNum} (${jobs.length} Matched)</div>
            <div style="display:flex;gap:4px;">
              ${unfilteredBtn}
              <button class="chip-btn" onclick="toggleCollapsedStage('${stageCardDomId}')">Collapse</button>
            </div>
          </div>
          <div class="muted" style="margin-top:2px;">${summaryLine}</div>
          ${paginationPromptHtml}
          <div style="display:flex;flex-direction:column;gap:8px;margin-top:8px;">${cardsHtml}</div>
        </div>
      </div>`;
    collapseFinishedStages(card.querySelector('.stage-result-card'));
    const cleanVoice = stage.label.replace(/^\d+\.\s*/, '');
    if (stage.portal && !hasNextInfo?.hasNext) {
      const nextPortal = stageIdx < totalStages - 1 ? GUIDED_STAGES[stageIdx + 1].label.replace(/^\d+\.\s*/, '') : 'Saved Jobs Sniper Batch Scan';
      speakJarvis(`${cleanVoice} is complete. No more pages left. Ready to move to ${nextPortal}.`);
    } else if (stage.portal) {
      speakJarvis(`${cleanVoice} page ${scannedPageNum} scanned, saved ${lastAddedCount} new roles. Click next page when ready.`);
    } else {
      speakJarvis(`All portals complete. Saved ${lastAddedCount} direct ATS roles. Ready for Sniper Batch Scan.`);
    }
  } catch (err) {
    card.textContent = `Stage error (${stage.label}): ${err.message}`;
  }
}

function isPortalLandingWithoutSearch(url = '', portalId = '') {
  const clean = String(url || '').split('?')[0].toLowerCase().replace(/\/+$/, '');
  if (!clean) return true;
  if (portalId === 'linkedin' || clean.includes('linkedin.com')) {
    return /^https?:\/\/(?:www\.)?linkedin\.com(?:\/jobs|\/feed)?$/i.test(clean);
  }
  if (portalId === 'naukrigulf' || clean.includes('naukrigulf.com')) {
    const isNgResults = /-jobs(?:-in-|\/|$)/i.test(clean);
    const isNgDetail = /-jid-|job-listings|jobseeker\/simjobs/i.test(clean);
    return !isNgResults && !isNgDetail;
  }
  if (portalId === 'indeed' || clean.includes('indeed.com')) {
    return !String(url || '').toLowerCase().includes('/jobs?') && !clean.includes('viewjob');
  }
  if (portalId === 'bayt' || clean.includes('bayt.com')) {
    return /^https?:\/\/(?:www\.)?bayt\.com(?:\/en(?:\/uae(?:\/jobs)?)?)?$/i.test(clean);
  }
  if (portalId === 'naukri' || clean.includes('naukri.com')) {
    return /^https?:\/\/(?:www\.)?naukri\.com(?:\/mnjuser.*|\/nlogin.*)?$/i.test(clean);
  }
  return false;
}

async function scanAndSaveCurrentPage({ forceSearchLoad = false } = {}) {
  switchSubtab('jobs');
  const btn = document.getElementById('scanListBtn');
  const hdrBtn = document.getElementById('scanTabHeaderBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Scanning Page…'; }
  if (hdrBtn) { hdrBtn.disabled = true; hdrBtn.textContent = 'Scanning…'; }
  const scope = getRadarScopeOptions();
  const wv = getActiveWebview();
  const preUrl = wv?.getURL?.() || '';
  if (!forceSearchLoad && activePortal === 'linkedin' && /linkedin\.com\/(?:search\/results\/content|feed\/?$)/i.test(preUrl)) {
    if (btn) { btn.disabled = false; btn.textContent = 'Scan Page'; }
    if (hdrBtn) { hdrBtn.disabled = false; hdrBtn.textContent = 'Scan & Save'; }
    return runLinkedInHiringPostsScan({ useCurrentTab: true });
  }
  const card = appendJobCard('Checking active portal page & filters…');
  try {
    const curUrl = wv?.getURL?.() || '';
    const isLanding = forceSearchLoad || isPortalLandingWithoutSearch(curUrl, activePortal);
    if (isLanding && ['linkedin', 'naukrigulf', 'indeed', 'bayt', 'naukri'].includes(activePortal)) {
      const stageTargets = buildStageUrlsForPortal(activePortal, scope, discoveryBatchCycle);
      const tgt = stageTargets[0];
      if (tgt?.url) {
        const locLabel = scope.locationFilter === 'custom' && scope.customLocation ? scope.customLocation : scope.locationFilter;
        card.textContent = `Opening ${tgt.label} (${locLabel} · ${scope.freshnessDays > 0 ? `${scope.freshnessDays}d` : 'All'}) & waiting for jobs to load…`;
        navigateUrl(tgt.url, activePortal);
        await new Promise((r) => setTimeout(r, 1700));
        await waitForWebviewIdle(wv, 8500);
        await new Promise((r) => setTimeout(r, 1100));
        if (tgt.forceDomSearch) {
          await window.PortalBridge.executeLiveDomCommand(wv, { action: 'search', value: tgt.forceDomSearch }).catch(() => {});
          await new Promise((r) => setTimeout(r, 1500));
          await waitForWebviewIdle(wv, 6000);
        }
      }
    }

    if (activePortal === 'naukrigulf' && window.PortalBridge.sortPortalByDate) {
      const sorted = await window.PortalBridge.sortPortalByDate(wv).catch(() => false);
      if (sorted) await new Promise((r) => setTimeout(r, 1400));
    }

    card.textContent = 'Hydrating job cards on screen & applying your 2.5yr role/stack filter…';
    let scanned = await scanHydratedPortalCards(wv, 9000);
    if (activePortal === 'bayt' && (scanned?.pageNotFound || !(scanned?.items?.length))) {
      navigateUrl('https://www.bayt.com/en/uae/jobs/', 'bayt');
      await new Promise((r) => setTimeout(r, 1000));
      await waitForWebviewIdle(wv, 6500);
      await window.PortalBridge.executeLiveDomCommand(wv, { action: 'search', value: scope.keywordFilter || 'Software Developer' }).catch(() => {});
      await new Promise((r) => setTimeout(r, 1500));
      scanned = await scanHydratedPortalCards(wv, 6500);
    }

    if (scanned?.blockedReason && !(scanned?.items?.length)) {
      const msg = scanned.blockedReason === 'login_required'
        ? `Please sign in to <strong>${esc(scanned.portal || activePortal)}</strong> on the left tab first, then click <strong>Scan &amp; Save Page</strong>.`
        : `Complete the verification check on <strong>${esc(scanned.portal || activePortal)}</strong> on the left, then click <strong>Scan &amp; Save Page</strong>.`;
      card.innerHTML = `<div style="font-weight:700;color:#fbbf24;">Action Needed on ${esc(scanned.portal || activePortal)}</div><div class="muted" style="margin-top:4px;">${msg}</div>`;
      return;
    }

    if (!scanned?.items?.length) {
      card.innerHTML = `<div style="font-weight:700;color:#fbbf24;">No job cards detected on this screen yet</div>
        <div class="muted" style="margin-top:4px;">Open a search results list on the left or click <strong>Search &amp; Scan</strong> inside <code>UAE+Rem · 7d ▾</code>.</div>
        <div class="muted" style="margin-top:4px;">URL checked: <code>${esc((scanned?.url || '').slice(0, 90))}</code></div>`;
      return;
    }
    const pageNum = scanned.pageNum || 1;
    card.innerHTML = renderScanningStatusHtml(`Filtering ${scanned.items.length} cards on ${esc(scanned.portal)} Page ${pageNum}…`, 'Fast card filter &amp; save — full JD audit runs later in Start Sniper Batch Scan.');
    const scoredRes = await window.copilotAPI.scorePortalJobs(scanned.items, {
      ...scope,
      portal: scanned.portal,
      pageNum,
      sniperOnly: true,
      deepAudit: false,
      markSeen: false,
      limit: 30,
      model: selectedModel,
      preferCloud,
      geminiKey
    });
    const jobs = scoredRes.jobs || [];
    const mergeRes = await window.copilotAPI.mergeScannedJobs(jobs.map((j) => ({ ...j, pageNum: j.pageNum || pageNum })));
    await updateScannedQueueBadge();
    if (window.PortalBridge.annotatePortalJobCards) {
      window.PortalBridge.annotatePortalJobCards(wv, jobs).catch(() => {});
    }
    const pageInfo = window.PortalBridge.hasNextPage
      ? await window.PortalBridge.hasNextPage(wv).catch(() => ({ hasNext: false, currentPage: pageNum, lastPage: pageNum }))
      : { hasNext: false, currentPage: pageNum, lastPage: pageNum };
    const effectivePage = pageInfo?.currentPage && pageInfo.currentPage >= pageNum ? pageInfo.currentPage : pageNum;
    const matchedStageIdx = GUIDED_STAGES.findIndex((s) => s.portal === activePortal);
    if (matchedStageIdx >= 0) stagePageNumbers[matchedStageIdx] = effectivePage;
    await window.copilotAPI.savePhaseDebug('phase1-scan', {
      scannedAt: new Date().toISOString(),
      portal: scanned.portal,
      pageNum: effectivePage,
      autoLoadedFromHome: isLanding,
      url: scanned.url,
      rawNodeCount: scanned.rawNodeCount,
      rawCount: scanned.items.length,
      mergeRes: { added: mergeRes.added, updated: mergeRes.updated, total: mergeRes.total },
      droppedReasons: scoredRes.droppedReasons,
      bestCount: (scoredRes.bestMatches || []).length,
      stretchCount: (scoredRes.stretchMatches || []).length,
      filteredOut: scoredRes.filteredOut || []
    }).catch(() => {});

    const promptHtml = renderGuidedPaginationPromptHtml({
      stageIdx: matchedStageIdx >= 0 ? matchedStageIdx : null,
      portalLabel: scanned.portal,
      pageNum: effectivePage,
      added: mergeRes.added || 0,
      totalQueue: mergeRes.total || 0,
      hasNext: Boolean(pageInfo?.hasNext),
      lastPageNum: pageInfo?.lastPage || null
    });
    card.innerHTML = promptHtml + buildPhase1ResultCardHtml({
      portalLabel: scanned.portal,
      pageNum: effectivePage,
      rawCount: scanned.items.length,
      mergeRes,
      scoredRes,
      cardGroupId: `scan-${Date.now()}`
    });
    showToast(`Saved +${mergeRes.added} jobs from ${scanned.portal} Page ${effectivePage} (Total Queue: ${mergeRes.total})`);
  } catch (err) {
    card.textContent = 'Scan & Save error: ' + err.message;
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Scan & Save Page'; }
    if (hdrBtn) { hdrBtn.disabled = false; hdrBtn.textContent = 'Scan & Save'; }
  }
}

function buildLinkedInPostSearchTargets(scope = getRadarScopeOptions()) {
  const kw = String(scope.keywordFilter || '').trim();
  const loc = scope.locationFilter === 'custom' && scope.customLocation
    ? scope.customLocation.trim()
    : (scope.locationFilter === 'remote_only' ? 'Remote' : 'UAE');
  const locAlt = scope.locationFilter === 'custom' && scope.customLocation
    ? scope.customLocation.trim()
    : (scope.locationFilter === 'remote_only' ? 'Remote' : 'Dubai');
  const days = Number(scope.freshnessDays || 7);
  const datePosted = days === 1 ? '"past-24h"' : (days <= 7 ? '"past-week"' : '"past-month"');
  const makeUrl = (q, withDate = true) =>
    `https://www.linkedin.com/search/results/content/?keywords=${encodeURIComponent(q)}&sortBy=${encodeURIComponent('"date_posted"')}${withDate ? `&datePosted=${encodeURIComponent(datePosted)}` : ''}`;

  if (kw) {
    return [
      { label: `hiring ${kw} ${loc}`, url: makeUrl(`hiring ${kw} ${loc}`, true) },
      { label: `hiring ${kw} ${locAlt}`, url: makeUrl(`hiring ${kw} ${locAlt}`, false) }
    ];
  }
  return [
    { label: `hiring AI Engineer ${loc}`, url: makeUrl(`hiring AI Engineer ${loc}`, true) },
    { label: `hiring Full Stack Developer ${loc}`, url: makeUrl(`hiring Full Stack Developer ${loc}`, true) },
    { label: `hiring Software Engineer ${locAlt}`, url: makeUrl(`hiring Software Engineer ${locAlt}`, true) },
    { label: `hiring Solutions Engineer ${loc}`, url: makeUrl(`hiring Solutions Engineer ${loc}`, false) }
  ];
}

async function openHiringPostDmFlow(meta = {}) {
  startGuidedApplyJob({
    url: meta.url || meta.posterUrl,
    portal: 'LinkedIn Post',
    company: meta.company || meta.posterName,
    title: meta.title,
    location: meta.location || 'UAE',
    score: meta.score,
    description: meta.description || '',
    classification: meta.classification || {}
  });
  await prepareApplyPack({
    url: meta.posterUrl || meta.url,
    portal: 'linkedin',
    company: meta.company || meta.posterName,
    title: meta.title,
    description: meta.description || ''
  });
  showToast(`Opened ${meta.posterName || 'Poster'} — click Message, then Tools -> Fill Open DM + Attach CV!`);
}

async function runLinkedInHiringPostsScan({ useCurrentTab = false } = {}) {
  switchPage('portals');
  switchSubtab('jobs');
  openPortalFromRail('linkedin');
  const scope = getRadarScopeOptions();
  const wv = getActiveWebview();
  const card = appendJobCard('Searching LinkedIn Hiring Posts across UAE…');

  try {
    const curUrl = wv?.getURL?.() || '';
    const onPostsAlready = useCurrentTab && /linkedin\.com\/(?:search\/results\/content|feed)/i.test(curUrl);
    const collected = [];
    const seenKeys = new Set();
    let blockedReason = null;

    const collectFromCurrentScreen = async () => {
      for (let s = 0; s < 2; s += 1) {
        await window.PortalBridge.scrollResultsList(wv);
        await new Promise((r) => setTimeout(r, 750));
      }
      const scanned = await window.PortalBridge.scanLinkedInHiringPosts(wv);
      if (scanned?.blockedReason) blockedReason = scanned.blockedReason;
      for (const item of (scanned?.items || [])) {
        const k = (item.url || `${item.posterName}::${item.title}`).toLowerCase();
        if (!seenKeys.has(k)) {
          seenKeys.add(k);
          collected.push(item);
        }
      }
    };

    if (onPostsAlready) {
      card.textContent = 'Scanning visible LinkedIn feed / post search results…';
      await collectFromCurrentScreen();
    } else {
      const targets = buildLinkedInPostSearchTargets(scope);
      for (let i = 0; i < targets.length; i += 1) {
        const tgt = targets[i];
        card.textContent = `Searching LinkedIn Posts (${i + 1}/${targets.length}): "${tgt.label}"…`;
        navigateUrl(tgt.url, 'linkedin');
        await new Promise((r) => setTimeout(r, 1700));
        await waitForWebviewIdle(wv, 8500);
        await collectFromCurrentScreen();
        if (blockedReason && !collected.length) break;
        if (collected.length >= 12) break;
      }
    }

    if (blockedReason && !collected.length) {
      card.innerHTML = `<div style="font-weight:700;color:#fbbf24;">Sign in to LinkedIn first</div><div class="muted" style="margin-top:4px;">Sign in on the left tab, then click <strong>LI Posts</strong> again.</div>`;
      return;
    }
    if (!collected.length) {
      card.innerHTML = `<div style="font-weight:700;color:#fbbf24;">No hiring posts matched yet</div>
        <div class="muted" style="margin-top:4px;">Try typing a simpler keyword (e.g. <code>Node</code>, <code>React</code>, <code>Python</code>) in <code>UAE+Rem · 7d ▾</code> or open your LinkedIn Feed and click <strong>Scan Page</strong>.</div>`;
      return;
    }

    card.textContent = `Found ${collected.length} hiring posts — scoring fit & extracting emails…`;
    const scoredRes = await window.copilotAPI.scorePortalJobs(collected, {
      ...scope,
      portal: 'LinkedIn Post',
      pageNum: 1,
      sniperOnly: true,
      markSeen: false,
      limit: 24,
      model: selectedModel,
      preferCloud,
      geminiKey
    });
    const jobs = scoredRes.jobs || [];
    const mergeRes = await window.copilotAPI.mergeScannedJobs(jobs.map((j) => ({ ...j, pageNum: 1 })));
    await updateScannedQueueBadge();

    card.innerHTML = buildPhase1ResultCardHtml({
      portalLabel: 'LinkedIn Hiring Posts (UAE)',
      pageNum: 1,
      rawCount: collected.length,
      mergeRes,
      scoredRes,
      cardGroupId: `liposts-${Date.now()}`
    });
    showToast(`Found ${collected.length} hiring posts — saved +${mergeRes.added} leads!`);
  } catch (err) {
    card.textContent = 'LinkedIn Posts scan error: ' + err.message;
  }
}

async function scanNextPortalPage(stageIdx = null) {
  const wv = getActiveWebview();
  if (!wv) return;
  if (!window.PortalBridge?.clickNextPortalPage) return scanAndSaveCurrentPage();
  const moved = await window.PortalBridge.clickNextPortalPage(wv).catch(() => ({ ok: false, isLastPage: true }));
  if (!moved?.ok) {
    const resolvedIdx = typeof stageIdx === 'number' && stageIdx >= 0 ? stageIdx : GUIDED_STAGES.findIndex((s) => s.portal === activePortal);
    const label = resolvedIdx >= 0 ? GUIDED_STAGES[resolvedIdx].label : activePortal;
    const queue = await window.copilotAPI.getJobsQueue().catch(() => []);
    const pageNum = resolvedIdx >= 0 ? (stagePageNumbers[resolvedIdx] || 1) : 1;
    appendJobCard(renderGuidedPaginationPromptHtml({
      stageIdx: resolvedIdx >= 0 ? resolvedIdx : null,
      portalLabel: label,
      pageNum,
      added: 0,
      totalQueue: (queue || []).length,
      hasNext: false,
      lastPageNum: pageNum
    }));
    showToast(moved?.reason || `${label} is over — ready for next portal!`);
    return;
  }
  const nextPg = typeof stageIdx === 'number' && stageIdx >= 0 ? (stagePageNumbers[stageIdx] || 1) + 1 : null;
  if (nextPg !== null) stagePageNumbers[stageIdx] = nextPg;
  const statusCard = appendJobCard(renderScanningStatusHtml(`Opening ${nextPg ? `Page ${nextPg}` : 'Next Page'}…`, 'Waiting for portal results to load before scanning.'));
  await new Promise((r) => setTimeout(r, 1700));
  await waitForWebviewIdle(wv, 8000);
  await new Promise((r) => setTimeout(r, 900));
  statusCard.remove();
  if (typeof stageIdx === 'number' && stageIdx >= 0 && stageIdx <= 3) {
    return runGuidedPlatformStage(stageIdx, { useCurrentTab: true });
  }
  return scanAndSaveCurrentPage();
}

async function scanVisiblePortalList() {
  return scanAndSaveCurrentPage();
}

function getRadarScopeOptions() {
  const locEl = document.getElementById('radarLocationSelect');
  const custEl = document.getElementById('radarCustomCity');
  const freshEl = document.getElementById('radarFreshnessSelect');
  const kwEl = document.getElementById('radarKeywordInput');
  const locationFilter = locEl?.value || radarLocationFilter || 'uae_remote';
  const customLocation = (custEl?.value ?? radarCustomCity ?? '').trim();
  const freshnessDays = freshEl !== null && freshEl !== undefined ? Number(freshEl.value) : radarFreshnessDays;
  const keywordFilter = (kwEl?.value ?? radarKeywordFilter ?? '').trim();
  return { locationFilter, customLocation, freshnessDays, keywordFilter };
}

function renderRadarControls() {
  const locEl = document.getElementById('radarLocationSelect');
  const custEl = document.getElementById('radarCustomCity');
  const freshEl = document.getElementById('radarFreshnessSelect');
  const kwEl = document.getElementById('radarKeywordInput');
  const sweepBtn = document.getElementById('sweepPortalsToggle');
  if (locEl) locEl.value = radarLocationFilter;
  if (custEl) {
    custEl.value = radarCustomCity;
    custEl.style.display = radarLocationFilter === 'custom' ? 'inline-block' : 'none';
  }
  if (freshEl) freshEl.value = String(radarFreshnessDays);
  if (kwEl && kwEl.value !== radarKeywordFilter) kwEl.value = radarKeywordFilter;
  if (sweepBtn) {
    sweepBtn.textContent = portalSweepOn ? 'Portals: ON' : 'Portals: OFF';
    sweepBtn.classList.toggle('ctrl-active', portalSweepOn);
  }
  const fBtn = document.getElementById('toggleFilterBarBtn');
  if (fBtn) {
    const locShort = radarLocationFilter === 'custom' && radarCustomCity ? radarCustomCity
      : (radarLocationFilter === 'uae_only' ? 'All UAE'
      : (radarLocationFilter === 'gcc_remote' ? 'GCC+Rem'
      : (radarLocationFilter === 'remote_only' ? 'Remote' : 'UAE+Rem')));
    const dayShort = radarFreshnessDays > 0 ? `${radarFreshnessDays}d` : 'All';
    const kwShort = radarKeywordFilter ? ` · ${radarKeywordFilter.slice(0, 10)}` : '';
    fBtn.textContent = `${locShort} · ${dayShort}${kwShort} ▾`;
  }
}

let radarSaveTimer = null;
function onRadarFilterChange() {
  const scope = getRadarScopeOptions();
  radarLocationFilter = scope.locationFilter;
  radarCustomCity = scope.customLocation;
  radarFreshnessDays = scope.freshnessDays;
  radarKeywordFilter = scope.keywordFilter;
  localStorage.setItem('eh_radar_loc', radarLocationFilter);
  localStorage.setItem('eh_radar_custom', radarCustomCity);
  localStorage.setItem('eh_radar_days', String(radarFreshnessDays));
  localStorage.setItem('eh_radar_kw', radarKeywordFilter);
  renderRadarControls();

  clearTimeout(radarSaveTimer);
  radarSaveTimer = setTimeout(async () => {
    try {
      const p = await window.copilotAPI.getProfile();
      p.preferences = p.preferences || {};
      p.preferences.searchLocation = radarLocationFilter;
      p.preferences.searchCustomLocation = radarCustomCity;
      p.preferences.searchFreshnessDays = radarFreshnessDays;
      await window.copilotAPI.saveProfile(p);
    } catch {}
  }, 450);
}

function togglePortalAutoSweep() {
  portalSweepOn = !portalSweepOn;
  localStorage.setItem('eh_portal_sweep', portalSweepOn ? 'true' : 'false');
  renderRadarControls();
  showToast(portalSweepOn ? 'Portals Auto-Sweep ON (LinkedIn + Naukrigulf + Bayt + Indeed)' : 'Portals Auto-Sweep OFF (ATS Boards only)');
}

async function initRadarScopeControls() {
  try {
    const p = await window.copilotAPI.getProfile();
    if (p?.preferences?.searchLocation) radarLocationFilter = p.preferences.searchLocation;
    if (p?.preferences?.searchCustomLocation !== undefined) radarCustomCity = p.preferences.searchCustomLocation;
    if (p?.preferences?.searchFreshnessDays !== undefined) radarFreshnessDays = Number(p.preferences.searchFreshnessDays);
  } catch {}
  renderRadarControls();
}

function buildSweepTargetsForScope(scope, batchIndex = 0) {
  const days = Number(scope.freshnessDays || 7);
  const liTpr = days === 1 ? 'r86400' : (days <= 3 ? 'r259200' : (days <= 7 ? 'r604800' : (days <= 14 ? 'r1209600' : '')));
  const mode = String(scope.locationFilter || 'uae_remote').toLowerCase();
  let locLabel = 'United Arab Emirates';
  let slugLoc = 'uae';
  let liExtra = '';
  if (mode === 'custom' && scope.customLocation) {
    locLabel = scope.customLocation;
    slugLoc = locLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'uae';
  } else if (mode === 'remote_only') {
    locLabel = 'EMEA';
    slugLoc = 'uae';
    liExtra = '&f_WT=2';
  } else if (mode === 'gcc_remote') {
    locLabel = 'United Arab Emirates';
    slugLoc = 'uae';
  }

  const baytFilter = days > 0 && days <= 14 ? `?filters%5Bjb_last_updated%5D=${days}` : '';
  const indeedAge = days > 0 ? `&fromage=${days}` : '';
  const customKw = String(scope.keywordFilter || '').trim();
  const customSlug = customKw ? customKw.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') : '';

  const themes = [
    {
      liA: customKw || 'AI Engineer OR Forward Deployed OR Solutions Engineer',
      liB: customKw || 'Full Stack Developer Node React',
      ngSlug: customSlug ? `${customSlug}-jobs-in-${slugLoc}` : `ai-engineer-jobs-in-${slugLoc}`,
      ngLabel: `Naukrigulf (${customKw || 'AI Engineer'})`,
      baytSlug: customSlug ? `${customSlug}-jobs` : 'software-developer-jobs',
      baytLabel: `Bayt (${customKw || 'Software & AI'})`,
      indeedQ: customKw || '"AI Engineer" OR "Forward Deployed" OR "Solutions Engineer"'
    },
    {
      liA: customKw || 'Full Stack Engineer TypeScript Node.js',
      liB: customKw || 'React Developer OR Software Developer',
      ngSlug: customSlug ? `${customSlug}-jobs-in-${slugLoc}` : `solutions-architect-jobs-in-${slugLoc}`,
      ngLabel: `Naukrigulf (${customKw || 'Solutions Architect'})`,
      baytSlug: customSlug ? `${customSlug}-jobs` : 'software-developer-jobs',
      baytLabel: `Bayt (${customKw || 'Software & AI'})`,
      indeedQ: customKw || 'Full Stack Developer OR Software Engineer'
    },
    {
      liA: customKw || 'Backend Engineer Python FastAPI Node',
      liB: customKw || 'Implementation Engineer OR Solutions Architect ERP',
      ngSlug: customSlug ? `${customSlug}-jobs-in-${slugLoc}` : `software-developer-jobs-in-${slugLoc}`,
      ngLabel: `Naukrigulf (${customKw || 'Software Dev'})`,
      baytSlug: customSlug ? `${customSlug}-jobs` : 'python-developer-jobs',
      baytLabel: `Bayt (${customKw || 'Python / Backend'})`,
      indeedQ: customKw || 'Solutions Engineer OR Backend Node Python'
    }
  ];
  const th = themes[Math.abs(batchIndex) % themes.length];
  return [
    {
      portal: 'linkedin',
      label: `LinkedIn (${customKw || (batchIndex % 3 === 0 ? 'AI & Solutions' : (batchIndex % 3 === 1 ? 'Full-Stack TS' : 'Backend Python'))})`,
      url: `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(th.liA)}&location=${encodeURIComponent(locLabel)}${liTpr ? `&f_TPR=${liTpr}` : ''}${liExtra}`
    },
    {
      portal: 'linkedin',
      label: `LinkedIn (${customKw || (batchIndex % 3 === 0 ? 'Full-Stack Node/React' : (batchIndex % 3 === 1 ? 'React / Software' : 'Implementation / ERP'))})`,
      url: `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(th.liB)}&location=${encodeURIComponent(locLabel)}${liTpr ? `&f_TPR=${liTpr}` : ''}${liExtra}`
    },
    {
      portal: 'naukrigulf',
      label: th.ngLabel,
      url: `https://www.naukrigulf.com/${th.ngSlug}`
    },
    {
      portal: 'bayt',
      label: th.baytLabel,
      url: `https://www.bayt.com/en/uae/jobs/${th.baytSlug}/${baytFilter}`
    },
    {
      portal: 'indeed',
      label: `Indeed UAE (${customKw || 'AI & Full-Stack'})`,
      url: `https://ae.indeed.com/jobs?q=${encodeURIComponent(th.indeedQ)}&l=${encodeURIComponent(locLabel.split(',')[0])}${indeedAge}`
    }
  ];
}

async function scanHydratedPortalCards(wv, maxWaitMs = 6500) {
  const started = Date.now();
  let last = null;
  let scrolled = false;
  while ((Date.now() - started) < maxWaitMs) {
    try {
      if (wv && typeof wv.isLoading === 'function' && wv.isLoading()) {
        await new Promise((r) => setTimeout(r, 400));
        continue;
      }
      last = await window.PortalBridge.scanSearchList(wv);
      if (last?.blockedReason || last?.pageNotFound || (Array.isArray(last?.items) && last.items.length >= 6)) {
        return last;
      }
      if (!scrolled && (Date.now() - started) >= 900) {
        scrolled = true;
        await window.PortalBridge.scrollResultsList(wv).catch(() => {});
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  if (last) return last;
  try {
    return await window.PortalBridge.scanSearchList(wv);
  } catch {
    let curUrl = '';
    try { curUrl = wv?.getURL?.() || ''; } catch {}
    return { portal: activePortal || 'Portal', url: curUrl, blockedReason: null, items: [] };
  }
}

async function runSignedInPortalSweep(scope, onProgress = () => {}, batchIndex = 0) {
  if (!portalSweepOn) return { portalItems: [], notes: [] };
  const targets = buildSweepTargetsForScope(scope, batchIndex);
  const prevPortal = activePortal;
  const portalItems = [];
  const seenUrls = new Set();
  const notes = [];
  portalSweepInProgress = true;
  const skipPortalIfBlocked = new Set();

  try {
    for (const tgt of targets) {
      if (skipPortalIfBlocked.has(tgt.portal)) continue;
      onProgress(`Sweeping ${tgt.label} (${scope.freshnessDays > 0 ? `<= ${scope.freshnessDays}d` : 'all'})…`);
      navigateUrl(tgt.url, tgt.portal);
      const wv = getActiveWebview();
      await new Promise((r) => setTimeout(r, 950));
      await waitForWebviewIdle(wv, 6000);
      try {
        const scanned = await scanHydratedPortalCards(wv, 6200);
        if (scanned?.blockedReason) {
          skipPortalIfBlocked.add(tgt.portal);
          notes.push(`${tgt.portal}: ${scanned.blockedReason === 'login_required' ? 'sign-in needed' : 'verification check'} (skipped)`);
        } else if (Array.isArray(scanned?.items) && scanned.items.length > 0) {
          let added = 0;
          for (const item of scanned.items) {
            const k = normalizeCardJobKey(item.url, item.company, item.title);
            if (seenUrls.has(k)) continue;
            seenUrls.add(k);
            portalItems.push(item);
            added += 1;
          }
          notes.push(`${tgt.label}: ${added}`);
        } else {
          notes.push(`${tgt.label}: 0`);
        }
      } catch {
        notes.push(`${tgt.label}: scan error`);
      }
    }
  } finally {
    portalSweepInProgress = false;
    if (prevPortal) selectPortal(prevPortal);
  }
  return { portalItems, notes };
}

async function triggerJobDiscovery(queryText = "Find today's companies to apply", sniperOnly = true, rotateBatch = false) {
  switchSubtab('jobs');
  if (rotateBatch) discoveryBatchCycle = (discoveryBatchCycle + 1) % 3;
  const scope = getRadarScopeOptions();

  const scopeDesc = `${scope.locationFilter === 'custom' && scope.customLocation ? scope.customLocation : scope.locationFilter} • ${scope.freshnessDays > 0 ? `Last ${scope.freshnessDays}d` : 'Any Active'}`;
  const loadingCard = appendJobCard(`Starting Radar (${scopeDesc})…`);
  try {
    const sweep = await runSignedInPortalSweep(scope, (msg) => {
      loadingCard.textContent = `${msg} (${scopeDesc})`;
    }, discoveryBatchCycle);
    loadingCard.textContent = `Running AI Full-JD Deep Audit on ${sweep.portalItems.length} portal cards + 32 ATS boards (${scopeDesc})…`;

    const res = await window.copilotAPI.discoverJobs(queryText, {
      sniperOnly,
      markSeen: true,
      locationFilter: scope.locationFilter,
      customLocation: scope.customLocation,
      freshnessDays: scope.freshnessDays,
      portalItems: sweep.portalItems,
      model: selectedModel,
      preferCloud,
      geminiKey
    });
    const jobs = res.jobs || [];
    const jobCardsHtml = jobs.length
      ? renderBoardClassifiedSection(jobs)
      : '<div class="muted" style="margin-top:6px;">No high-probability unseen roles matched this exact Location + Freshness filter. Try expanding Freshness or clicking Reset Seen!</div>';

    const portalButtons = (res.portalSearches || []).map((p) =>
      `<button class="chip-btn" onclick="openJobFromCard('${esc(p.url)}','${esc(p.portal)}')">${esc(p.label)}</button>`
    ).join('');

    const showAllBtn = res.sniperOnly && res.hiddenLowOddsCount > 0
      ? `<button class="chip-btn" onclick="triggerJobDiscovery('Show all unfiltered jobs', false)">Show All (${res.hiddenLowOddsCount} filtered out)</button>`
      : '';
    const batchBtns = `
      <button class="chip-btn" onclick="triggerJobDiscovery('Find fresh new companies to apply (next topic batch)', true, true)">Next Fresh Batch</button>
      <button class="chip-btn" onclick="resetSeenJobsHistory()">Reset Seen</button>`;
    const sweepSummary = sweep.notes.length ? ` • Live sweep: ${sweep.notes.join(' | ')}` : '';
    const aiAuditSummary = res.aiVerifiedCount ? ` • AI Deep-JD Checked ${res.aiVerifiedCount} (rejected ${res.aiRejectedCount || 0} mismatches)` : '';

    loadingCard.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
        <div style="font-weight:700;color:#34d399;">Board-Classified Top ${jobs.length} Picks (${res.freshCount ?? jobs.length} new${esc(aiAuditSummary)}${esc(sweepSummary)})</div>
        <div style="display:flex;gap:4px;flex-wrap:wrap;">${batchBtns}${showAllBtn}</div>
      </div>
      ${jobCardsHtml}
      <div style="margin-top:8px;font-size:11px;font-weight:600;color:#8b949e;">Direct Portal Links (${esc(scopeDesc)}):</div>
      <div class="quick-chips" style="margin-top:4px;">${portalButtons}</div>`;
  } catch (err) {
    loadingCard.textContent = 'Job discovery error: ' + err.message;
  }
}

let lastScannedJdMeta = null;

function renderJdScanVerdictCard({ a = {}, shield = {}, ats = {}, title = '', company = '', jdText = '', url = '', reality = 'Direct & Active' }) {
  const aiScore = Number(a.score ?? shield.honestScore ?? 75);
  const blendedScore = shield.checked && Number.isFinite(shield.honestScore)
    ? Math.round((aiScore + shield.honestScore) / 2)
    : aiScore;
  const isFallback = Boolean(a._isFallback || a.verdict === 'AI Retry Needed');
  const hasHardTrap = Boolean(shield.skipRecommended || (shield.warnings || []).some((w) => /emirati|30\+|india|strict seniority|language|mismatch|already applied to this exact role/i.test(w)));
  const isApply = !isFallback && !hasHardTrap && blendedScore >= 72 && a.suitYou !== false;
  const isStretch = !isFallback && !isApply && !hasHardTrap && blendedScore >= 55;
  const actionDecision = isFallback ? 'RETRY' : (isApply ? 'APPLY' : (isStretch ? 'STRETCH' : 'SKIP'));
  const suitVerdict = isFallback
    ? { label: 'RETRY — AI Scan Incomplete', cls: 'warn-badge', color: '#fcd34d' }
    : (isApply
      ? { label: 'YES — APPLY (Suits You)', cls: 'score-badge', color: '#34d399' }
      : (isStretch
        ? { label: 'MAYBE — STRETCH (Tailor & Apply)', cls: 'warn-badge', color: '#fbbf24' }
        : { label: 'NO — SKIP (Mismatch / Risk)', cls: 'warn-badge', color: '#fca5a5' }));

  const whyFitList = (a.matchingStrengths || shield.matched || []).filter(Boolean);
  const whyRiskList = [...(shield.warnings || []), ...(a.gapsOrRisks || [])].filter(Boolean);
  const decisionReason = isFallback
    ? 'AI verdict timed out or returned invalid JSON — click Scan Open JD to retry.'
    : (isApply
      ? `Apply (${blendedScore}%): ${whyFitList[0] || a.pitchAngle || 'Strong alignment with your ~3 yr GCC full-stack & AI profile.'}`
      : (isStretch
        ? `Stretch (${blendedScore}%): ${whyRiskList[0] || 'Partial gap detected — tailor CV before applying.'}`
        : `Skip (${blendedScore}%): ${whyRiskList[0] || 'Low fit or hard requirement trap detected.'}`));

  const coName = a.company || company || 'Target Company';
  const roleName = a.roleTitle || title || 'Target Role';
  lastScannedJdMeta = { company: coName, title: roleName, jdText, url, score: blendedScore, suitLabel: suitVerdict.label, jdVerdict: actionDecision, jdReason: decisionReason };
  lastAnalysis = { ...a, company: coName, roleTitle: roleName, url, jdText, probabilityScore: blendedScore, jdVerdict: actionDecision, jdReason: decisionReason };
  if (coName && document.getElementById('outreachCompany')) document.getElementById('outreachCompany').value = coName;

  if (typeof updateQueuedJobStatus === 'function') {
    updateQueuedJobStatus(
      { id: activeApplyingJob?.id || '', url, company: coName, role: roleName },
      null,
      isFallback
        ? { jdVerdict: 'RETRY', jdReason: decisionReason, jdScannedAt: '' }
        : {
            probabilityScore: blendedScore,
            score: blendedScore,
            jdVerdict: actionDecision,
            jdReason: decisionReason,
            jdScannedAt: new Date().toISOString(),
            fitTier: isApply ? 'best' : (isStretch ? 'stretch' : 'skip_suggested'),
            isSniper90: isApply && blendedScore >= 88 && !hasHardTrap
          }
    ).catch(() => {});
  }
  if (activeApplyingJob && (!activeApplyingJob.url || activeApplyingJob.url === url || activeApplyingJob.company === coName)) {
    activeApplyingJob.probabilityScore = blendedScore;
    activeApplyingJob.jdVerdict = actionDecision;
    activeApplyingJob.jdReason = decisionReason;
    if (typeof renderActiveMissionBanner === 'function') renderActiveMissionBanner();
  }

  const warningsHtml = (shield.warnings || []).length
    ? `<div class="intel-risk" style="margin-top:6px;"><strong>Shield Warnings:</strong> ${shield.warnings.map(esc).join(' &bull; ')}</div>`
    : `<div class="intel-why" style="margin-top:6px;"><strong>Shield Clear:</strong> No residency, years-gate, or legacy stack traps detected.</div>`;

  const atsLine = typeof ats?.scorePct === 'number'
    ? `<span class="chip-btn" style="padding:2px 7px;font-size:10.5px;cursor:default;">ATS Keywords: ${ats.scorePct}% (${(ats.matched || []).length}/${ats.totalJdKeywords || 0})</span>`
    : '';
  const realityPill = renderHiringRealityPill({ company: coName, title: roleName, description: jdText, classification: { hiringReality: reality } });

  const emailMatch = String(jdText || '').match(/\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/);
  const jdEmail = emailMatch ? emailMatch[0] : '';
  const emailBtnHtml = jdEmail
    ? `<button class="chip-btn" onclick="openGmailEmailFlow({ company: ${attrJson(coName)}, role: ${attrJson(roleName)}, to: ${attrJson(jdEmail)}, context: ${attrJson(jdText.slice(0, 1800))}, purpose: 'Direct Application with CV' })">Gmail &rarr; ${esc(jdEmail)}</button>`
    : '';

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
      <span class="${suitVerdict.cls}" style="color:${suitVerdict.color};">${esc(suitVerdict.label)}</span>
      <span style="font-weight:700;font-size:13px;color:var(--text-strong);">${blendedScore}% Fit</span>
    </div>
    <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;margin-top:5px;">
      ${realityPill}
      ${atsLine}
      ${a.codingRisk ? `<span class="muted" style="font-size:11px;">${esc(a.codingRisk)}</span>` : ''}
    </div>
    <div style="font-size:13px;font-weight:700;margin-top:6px;color:var(--text-strong);">${esc(roleName)}${coName ? ` @ ${esc(coName)}` : ''}</div>
    <div class="${isApply ? 'intel-why' : 'intel-risk'}" style="margin-top:5px;font-size:11.5px;"><strong>${isApply ? 'Why Apply:' : (isStretch ? 'Why Stretch:' : 'Why Skip:')}</strong> ${esc(decisionReason)}</div>
    ${a.pitchAngle ? `<div class="muted" style="margin-top:4px;">${esc(a.pitchAngle)}</div>` : ''}
    ${warningsHtml}
    <div style="font-size:11.5px;margin-top:6px;"><strong style="color:#34d399;">Why It Fits:</strong> ${(whyFitList).map(esc).join(' &bull; ') || 'Full-stack / AI experience alignment'}</div>
    <div style="font-size:11.5px;margin-top:3px;"><strong style="color:#fbbf24;">Watch Out / Gaps:</strong> ${(whyRiskList.length ? whyRiskList : (ats?.missing || [])).map(esc).join(' &bull; ') || 'None noted'}</div>
    <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:8px;padding-top:6px;border-top:1px solid var(--border);">
      <button class="chip-btn" onclick="saveScannedJdToQueue()">Save to Queue</button>
      <button class="chip-btn" onclick="tailorActiveResumeFromPortal()">Tailor CV</button>
      <button class="chip-btn" onclick="generateSolutionBriefForActive({ company: ${attrJson(coName)}, title: ${attrJson(roleName)}, description: ${attrJson(jdText.slice(0, 3000))} })">Brief PDF</button>
      ${emailBtnHtml}
      <button class="chip-btn" onclick="openNextQueuedJob()">Next Saved Job &rarr;</button>
      <button class="green-btn" style="padding:3px 9px;font-size:11px;" onclick="launchMockInterviewForContext({ company: ${attrJson(coName)}, role: ${attrJson(roleName)}, jdText: ${attrJson(jdText.slice(0, 2600))} })">Mock Interview &rarr;</button>
    </div>`;
}

async function saveScannedJdToQueue() {
  if (!lastScannedJdMeta) return showToast('Scan or paste a JD first.');
  const res = await window.copilotAPI.mergeScannedJobs([{
    portal: lastScannedJdMeta.url ? 'Direct JD Scan' : 'Pasted JD',
    pageNum: 1,
    company: lastScannedJdMeta.company,
    title: lastScannedJdMeta.title,
    location: 'Dubai, UAE',
    url: lastScannedJdMeta.url || `pasted://${encodeURIComponent((lastScannedJdMeta.company + '-' + lastScannedJdMeta.title).toLowerCase().slice(0, 60))}`,
    probabilityScore: lastScannedJdMeta.score,
    score: lastScannedJdMeta.score,
    fitTier: lastScannedJdMeta.score >= 76 ? 'best' : 'stretch',
    description: lastScannedJdMeta.jdText.slice(0, 3500),
    classification: {
      whyYouWin: lastAnalysis?.pitchAngle || 'Scanned via JD Fit Checker',
      hiringReality: detectHiringRealityLabel({ company: lastScannedJdMeta.company, title: lastScannedJdMeta.title, description: lastScannedJdMeta.jdText })
    }
  }]);
  await updateScannedQueueBadge();
  showToast(`Saved "${lastScannedJdMeta.title}" to Saved Jobs (Total: ${res.total})`);
}

async function scanPastedJdFit() {
  const txt = (document.getElementById('pastedJdInput')?.value || '').trim();
  const hint = (document.getElementById('pastedJdCompanyInput')?.value || '').trim();
  const card = document.getElementById('fitResultCard');
  const btn = document.getElementById('scanPastedJdBtn');
  if (txt.length < 40) return showToast('Paste a job description (at least a few lines) first.');
  if (btn) { btn.disabled = true; btn.textContent = 'Scanning JD…'; }
  if (card) card.innerHTML = '<div class="muted">Running Full-JD Shield, ATS Keyword Check &amp; AI Suit Verdict…</div>';
  try {
    const shield = evaluateJobShield(txt, hint, hint || 'Target Role', 84);
    const res = await window.copilotAPI.analyzeJob({ title: hint || 'Pasted Job Description', url: '', text: txt }, { model: selectedModel, preferCloud: useSmartCloud(true), geminiKey });
    const summaryHtml = renderJdScanVerdictCard({
      a: res.analysis || {},
      shield,
      ats: res.atsCoverage || {},
      title: hint || res.analysis?.roleTitle || 'Scanned Role',
      company: res.analysis?.company || hint || 'Company',
      jdText: txt,
      url: ''
    });
    if (card) card.innerHTML = summaryHtml;
    showToast('JD Scan complete!');
  } catch (err) {
    if (card) card.innerHTML = `<div style="color:#fca5a5;">JD Scan error: ${esc(err.message)}</div>`;
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Check Does This Suit Me? →'; }
  }
}

async function analyzeActiveJob(opts = {}) {
  const btn = document.getElementById('analyzeBtn');
  const card = document.getElementById('fitResultCard');
  if (typeof switchSubtab === 'function') switchSubtab('fit');
  if (btn) { btn.disabled = true; btn.textContent = 'Scanning JD…'; }
  if (card) card.innerHTML = '<div class="muted">Extracting open JD from page &amp; running Full-JD AI Match Scan…</div>';
  try {
    const wv = getActiveWebview();
    let page = wv ? await window.PortalBridge.extractPage(wv).catch(() => null) : null;
    if ((!page?.text || page.text.trim().length < 50) && opts.jobFallback?.description && opts.jobFallback.description.trim().length >= 50) {
      page = {
        title: opts.jobFallback.title || '',
        url: opts.jobFallback.url || '',
        activeCompany: opts.jobFallback.company || '',
        activeRole: opts.jobFallback.title || '',
        text: opts.jobFallback.description
      };
    }
    if (!page?.text || page.text.trim().length < 50) {
      if (card) card.innerHTML = '<div style="color:#fbbf24;">Could not read enough JD text from this page yet. Wait for it to finish loading, or paste the JD text below and click <strong>Check Does This Suit Me?</strong></div>';
      if (!opts.autoTriggered) showToast('No readable JD text found — wait for load or paste below.');
      return;
    }
    const shield = evaluateJobShield(page.text, page.activeCompany || opts.jobFallback?.company || '', page.activeRole || page.title || opts.jobFallback?.title || '', 84);
    const res = await window.copilotAPI.analyzeJob(page, { model: selectedModel, preferCloud: useSmartCloud(true), geminiKey });
    const summaryHtml = renderJdScanVerdictCard({
      a: res.analysis || {},
      shield,
      ats: res.atsCoverage || {},
      title: page.activeRole || opts.jobFallback?.title || page.title,
      company: page.activeCompany || opts.jobFallback?.company || res.analysis?.company || '',
      jdText: page.text,
      url: page.url || opts.jobFallback?.url || ''
    });
    if (card) card.innerHTML = summaryHtml;
    appendChatCard(summaryHtml);
    const verdictTxt = lastScannedJdMeta?.jdVerdict ? `${lastScannedJdMeta.jdVerdict} (${lastScannedJdMeta.score}%)` : 'Done';
    showToast(`JD Scan: ${verdictTxt}`);
  } catch (err) {
    if (card) card.innerHTML = `<div style="color:#fca5a5;">JD Scan error: ${esc(err.message)}</div>`;
    showToast('JD Scan error: ' + err.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Scan Open JD'; }
  }
}

async function scanPortalQuestions() {
  const box = document.getElementById('formQuestionsContainer');
  try {
    scannedQuestions = await window.PortalBridge.scanQuestions(getActiveWebview());
    if (!scannedQuestions.length) {
      if (box) box.innerHTML = '<div class="card muted">No visible form inputs detected yet.</div>';
      return [];
    }
    if (box) {
      box.innerHTML = scannedQuestions.map((q) => `
        <div class="card field-block">
          <label>[${q.index + 1}] ${q.section ? `[${esc(q.section)}] ` : ''}${esc(q.label)}${q.required ? ' *' : ''}</label>
          <textarea id="q-ans-${q.index}" rows="2" placeholder="Ready to autofill…">${esc(typeof q.currentValue === 'string' ? q.currentValue : '')}</textarea>
        </div>`).join('');
    }
    return scannedQuestions;
  } catch (err) {
    showToast('Scan failed: ' + err.message);
    return [];
  }
}

async function attachTailoredResumeIfAvailable(wv) {
  if (!wv) return { attached: false };
  try {
    const profile = await window.copilotAPI.getProfile();
    const curPageInfo = await window.PortalBridge.extractPage(wv).catch(() => ({ title: '', activeCompany: '', activeRole: '', text: '' }));
    const activeCo = activeApplyingJob?.company || curPageInfo?.activeCompany || lastAnalysis?.company || '';
    const activeRole = activeApplyingJob?.title || curPageInfo?.activeRole || lastAnalysis?.roleTitle || curPageInfo?.title || '';
    const activeJd = activeApplyingJob?.description || curPageInfo?.text || lastAnalysis?.jdText || '';

    if (activeApplyingJob && !activeApplyingJob.tailoredPdfPath && typeof craftAndSaveTailoredPdfForJob === 'function') {
      await craftAndSaveTailoredPdfForJob(activeApplyingJob, { silent: true, jdOverride: activeJd });
    } else if (!activeApplyingJob && activeCo && !/^(linkedin|bayt|indeed|naukrigulf|gmail|target role)/i.test(activeCo) && typeof craftAndSaveTailoredPdfForJob === 'function') {
      const safeCoCheck = `Mohamed_Thawfeeq_${String(activeCo).replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 22)}`;
      if (!(profile.resumePath || '').includes(safeCoCheck)) {
        await craftAndSaveTailoredPdfForJob({ company: activeCo, title: activeRole, description: activeJd, url: wv?.getURL?.() || '' }, { silent: true, jdOverride: activeJd });
      }
    }

    const latestProfile = await window.copilotAPI.getProfile();
    const targetPdf = activeApplyingJob?.tailoredPdfPath || latestProfile.resumePath;
    if (!targetPdf) return { attached: false };
    return await window.copilotAPI.attachResumeFile(wv.getWebContentsId(), targetPdf);
  } catch (err) {
    return { attached: false, message: err.message };
  }
}

async function attachResumePdf() {
  const wv = getActiveWebview();
  if (!wv) return;
  const res = await attachTailoredResumeIfAvailable(wv);
  if (res?.portalError) showToast(`Portal upload note: ${res.portalError} (PDF is ${res.fileSizeKB || '?'} KB)`);
  else if (res?.attached) showToast(`📎 Attached CV (${res.fileSizeKB || '?'} KB): ${res.fileName}!`);
  else if (res?.message) showToast(res.message);
}

async function runSmartAutofill({ silentEmpty = true } = {}) {
  if (autoFillRunning) return;
  clearTimeout(ambientTimer);
  autoFillRunning = true;
  const btn = document.getElementById('smartAutofillBtn');
  const topBtn = document.getElementById('quickAutofillTopBtn');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Auto-Filling…'; }
  if (topBtn) { topBtn.disabled = true; topBtn.textContent = '⏳ Filling…'; }

  try {
    const wv = getActiveWebview();
    const fields = await scanPortalQuestions();
    if (!fields.length) {
      const cvOnlyRes = await attachTailoredResumeIfAvailable(wv);
      if (cvOnlyRes?.attached) {
        await window.PortalBridge.highlightNextOrSubmit(wv);
        await window.PortalBridge.installSubmitWatcher(wv);
        lastPhase2ApplyDebug = {
          at: new Date().toISOString(),
          url: wv?.getURL?.() || '',
          company: activeApplyingJob?.company || lastAnalysis?.company || '',
          role: activeApplyingJob?.title || lastAnalysis?.roleTitle || '',
          detectedCount: 0,
          filledCount: 0,
          cvAttached: cvOnlyRes.fileName,
          cvVerifiedUi: Boolean(cvOnlyRes.verifiedUi),
          selectedInput: cvOnlyRes.selectedMeta || '',
          fields: []
        };
        if (activeApplyingJob) {
          activeApplyingJob.step = 'autofilled';
          activeApplyingJob.applyDebug = lastPhase2ApplyDebug;
          renderActiveMissionBanner();
        }
        window.copilotAPI.savePhaseDebug('phase2-apply', lastPhase2ApplyDebug).catch(() => {});
        showToast(cvOnlyRes.portalError
          ? `Portal upload note: ${cvOnlyRes.portalError} (PDF is ${cvOnlyRes.fileSizeKB || '?'} KB)`
          : (cvOnlyRes.verifiedUi
            ? `📎 Uploaded CV (${cvOnlyRes.fileSizeKB || '?'} KB): ${cvOnlyRes.fileName}!`
            : `Sent ${cvOnlyRes.fileName} (${cvOnlyRes.fileSizeKB || '?'} KB) — click Select file if portal blocked auto-drop`));
        return true;
      }
      if (!silentEmpty) showToast('No application form inputs or resume upload found on this screen.');
      return false;
    }

    const [profile, formMemory] = await Promise.all([
      window.copilotAPI.getProfile(),
      window.copilotAPI.getFormMemory().catch(() => ({}))
    ]);
    const fillPayloads = [];
    const customAiQuestions = [];
    const autofillState = { usedLinks: new Set(), hostUrl: wv?.getURL?.() || '' };
    const qaLog = [];
    const filledLabelCount = new Map();

    for (const q of fields) {
      const curLow = String(q.currentValue || '').toLowerCase();
      if (profile.links?.github && curLow.includes('github.com')) autofillState.usedLinks.add('github');
      if (profile.links?.portfolio && curLow.includes(String(profile.links.portfolio).toLowerCase().replace(/^https?:\/\//, ''))) autofillState.usedLinks.add('portfolio');
      if (profile.links?.linkedin && curLow.includes('linkedin.com')) autofillState.usedLinks.add('linkedin');
    }

    for (const q of fields) {
      if (q.type === 'checkbox') {
        fillPayloads.push({ fieldIndex: q.index, frameId: q.frameId, frameUrl: q.frameUrl, frameIndex: q.frameIndex, highlightOnly: true });
        continue;
      }
      if (String(q.currentValue || '').trim()) {
        qaLog.push({ question: q.label, answer: String(q.currentValue).trim() });
        continue;
      }
      const normLbl = String(q.label || '').toLowerCase().trim();
      const sameLblCount = filledLabelCount.get(normLbl) || 0;
      const isRepeatableOptional = /\b(optional|links?|add\s+another|other\s+url)\b/i.test(normLbl);
      if (isRepeatableOptional && sameLblCount >= 2) continue;

      const matched = window.AutofillEngine.matchProfileField(q, profile, autofillState, formMemory);
      if (matched && matched.skip) {
        continue;
      } else if (matched && matched.value) {
        const el = document.getElementById(`q-ans-${q.index}`);
        if (el) el.value = matched.value;
        fillPayloads.push({ fieldIndex: q.index, frameId: q.frameId, frameUrl: q.frameUrl, frameIndex: q.frameIndex, answer: matched.value });
        qaLog.push({ question: q.label, answer: matched.value });
        filledLabelCount.set(normLbl, sameLblCount + 1);
      } else if (q.tag !== 'fieldset' && sameLblCount === 0) {
        customAiQuestions.push(q);
        filledLabelCount.set(normLbl, sameLblCount + 1);
      } else if (q.tag === 'fieldset' && !String(q.currentValue || '').trim()) {
        customAiQuestions.push(q);
      }
    }

    let filledCount = 0;
    const allPayloads = [...fillPayloads];
    if (fillPayloads.length > 0) {
      filledCount += await window.PortalBridge.fillReviewedAnswers(wv, fillPayloads);
    }

    const aiPayloads = [];
    const pendingUserItems = [];
    const draftAiTask = async () => {
      if (customAiQuestions.length === 0) return;
      try {
        const page = await window.PortalBridge.extractPage(wv);
        const res = await window.copilotAPI.draftFormAnswers({
          questions: customAiQuestions,
          jobContext: `${page.title}\n${page.text.slice(0, 1500)}`,
          options: { model: selectedModel, preferCloud: useSmartCloud(true), geminiKey, controls: aiControls, autonomyMode }
        });
        const list = Array.isArray(res?.answers)
          ? res.answers
          : (Array.isArray(res?.answers?.answers) ? res.answers.answers : []);
        list.forEach((item, idx) => {
          const targetQ = customAiQuestions[(item.index || idx + 1) - 1] || customAiQuestions[idx];
          if (!targetQ) return;
          if (item.needsUserInput || !item.answer) {
            pendingUserItems.push({
              q: targetQ,
              suggestion: item.suggestion || item.answer || '',
              reason: item.reason || 'AI recommends your confirmation on this choice'
            });
            const el = document.getElementById(`q-ans-${targetQ.index}`);
            if (el && (item.suggestion || item.answer)) el.value = item.suggestion || item.answer;
            aiPayloads.push({ fieldIndex: targetQ.index, frameId: targetQ.frameId, frameUrl: targetQ.frameUrl, frameIndex: targetQ.frameIndex, highlightOnly: true });
            return;
          }
          const el = document.getElementById(`q-ans-${targetQ.index}`);
          if (el) el.value = item.answer;
          aiPayloads.push({ fieldIndex: targetQ.index, frameId: targetQ.frameId, frameUrl: targetQ.frameUrl, frameIndex: targetQ.frameIndex, answer: item.answer });
          qaLog.push({ question: targetQ.label, answer: item.answer });
        });
      } catch (aiErr) {
        console.warn('AI form draft warning:', aiErr);
      }
    };

    const [, cvRes] = await Promise.all([
      draftAiTask(),
      attachTailoredResumeIfAvailable(wv)
    ]);

    if (aiPayloads.length > 0) {
      allPayloads.push(...aiPayloads);
      filledCount += await window.PortalBridge.fillReviewedAnswers(wv, aiPayloads);
    }

    if (pendingUserItems.length > 0) {
      const box = document.getElementById('formQuestionsContainer');
      if (box) {
        const pendingHtml = pendingUserItems.map(({ q, suggestion, reason }) => {
          const opts = Array.isArray(q.options) ? q.options : [];
          const controlHtml = opts.length >= 2
            ? `<select id="q-ans-${q.index}" class="studio-input">${opts.map((o) => {
                const v = String(o.text || o.value || '');
                const sel = suggestion && v.toLowerCase().includes(suggestion.toLowerCase().slice(0, 12)) ? 'selected' : '';
                return `<option value="${esc(v)}" ${sel}>${esc(v)}</option>`;
              }).join('')}</select>`
            : `<textarea id="q-ans-${q.index}" rows="2" placeholder="Enter your choice…">${esc(suggestion)}</textarea>`;
          return `
            <div class="card field-block" style="border-color:rgba(245,158,11,0.55);background:rgba(245,158,11,0.06);">
              <label style="color:#fcd34d;">Needs Your Input: ${esc(q.label)}${q.required ? ' *' : ''}</label>
              <div class="muted" style="font-size:11px;margin:2px 0 5px;">AI suggestion: <strong>${esc(suggestion || 'Choose manually')}</strong> — ${esc(reason)}</div>
              ${controlHtml}
            </div>`;
        }).join('');
        box.innerHTML = `
          <div class="card" style="border-color:rgba(245,158,11,0.6);background:rgba(245,158,11,0.08);">
            <div style="font-weight:700;color:#fcd34d;">⏸ Waiting for Your Input (${pendingUserItems.length} field${pendingUserItems.length === 1 ? '' : 's'})</div>
            <div class="muted" style="font-size:11px;margin:3px 0 6px;">Confirm or adjust the suggested choices below, then apply directly to the form.</div>
            <button class="green-btn" style="width:100%;" onclick="fillApprovedAnswers()">Apply My Selections to Form &rarr;</button>
          </div>` + pendingHtml + box.innerHTML;
      }
      switchSubtab('form');
    }
    await window.PortalBridge.highlightNextOrSubmit(wv);
    await window.PortalBridge.installSubmitWatcher(wv);

    let cvMsg = '';
    let attachedCvName = '';
    if (cvRes?.attached) {
      attachedCvName = cvRes.fileName;
      cvMsg = ` • 📎 Attached <strong>${esc(cvRes.fileName)}</strong>`;
    }

    const debugFields = fields.map((q) => {
      if (q.type === 'checkbox') return { label: q.label, type: q.type, source: 'skipped', value: '', skippedReason: 'Consent/Checkbox — confirm manually' };
      const hit = allPayloads.find((p) => p.fieldIndex === q.index);
      if (hit && hit.answer) {
        const isAi = customAiQuestions.some((cq) => cq.index === q.index);
        return { label: q.label, type: q.type, source: isAi ? 'ai_draft' : 'profile', value: String(hit.answer).slice(0, 80) };
      }
      return { label: q.label, type: q.type, source: 'skipped', value: '', skippedReason: hit?.highlightOnly ? 'Sensitive/Consent confirm' : 'No confident match' };
    });
    lastPhase2ApplyDebug = {
      at: new Date().toISOString(),
      url: wv?.getURL?.() || '',
      company: activeApplyingJob?.company || lastAnalysis?.company || '',
      role: activeApplyingJob?.title || lastAnalysis?.roleTitle || '',
      detectedCount: fields.length,
      filledCount,
      cvAttached: attachedCvName,
      fields: debugFields
    };
    if (activeApplyingJob) {
      activeApplyingJob.step = 'autofilled';
      activeApplyingJob.applyDebug = lastPhase2ApplyDebug;
      renderActiveMissionBanner();
    }
    window.copilotAPI.savePhaseDebug('phase2-apply', lastPhase2ApplyDebug).catch(() => {});

    lastSubmittedQA = qaLog;
    if (filledCount > 0) {
      appendChatCard(`
        <div style="font-weight:700;color:#34d399;">⚡ Smart Autofill Complete (${filledCount}/${fields.length} fields)${cvMsg}</div>
        <div class="muted" style="margin-top:4px;">Check the green boxes &amp; tick any amber Privacy Policy checkbox, then click <strong>Submit</strong>.</div>
      `);
      showToast(`✅ Auto-filled ${filledCount} fields!`);
    } else {
      showToast('Scanned fields — open Phase 2 Apply Debugger to see skipped fields');
    }
  } catch (err) {
    if (!silentEmpty) showToast('Autofill note: ' + err.message);
  } finally {
    autoFillRunning = false;
    if (btn) { btn.disabled = false; btn.textContent = '1-Click Smart Autofill Everything'; }
    if (topBtn) { topBtn.disabled = false; topBtn.textContent = 'Autofill & Check'; }
  }
}

async function fillApprovedAnswers() {
  if (!scannedQuestions.length) return showToast('Scan or open a form first.');
  const hostUrl = getActiveWebview()?.getURL?.() || '';
  const pairs = scannedQuestions.map((q) => ({
    fieldIndex: q.index,
    frameId: q.frameId,
    frameUrl: q.frameUrl,
    frameIndex: q.frameIndex,
    label: q.label,
    answer: (document.getElementById(`q-ans-${q.index}`)?.value || '').trim()
  })).filter((p) => p.answer.length > 0);
  lastSubmittedQA = scannedQuestions
    .map((q) => ({ question: q.label, answer: (document.getElementById(`q-ans-${q.index}`)?.value || '').trim() }))
    .filter((x) => x.answer.length > 0);
  const count = await window.PortalBridge.fillReviewedAnswers(getActiveWebview(), pairs);
  for (const p of pairs) {
    if (p.label && p.answer.length <= 220 && !/\b(cover\s*letter|why\s+do\s+you|describe|summary|project)\b/i.test(p.label)) {
      window.copilotAPI.saveFormMemoryEntry?.({ hostUrl: p.frameUrl || hostUrl, label: p.label, answer: p.answer }).catch(() => {});
    }
  }
  showToast(`Filled ${count} fields on page (+ learned for this site)!`);
}

async function completeApplicationWorkflow({ company, role, portal, url, fitScore = null, jdText = '', qa = [], hiringTeam = [], tailoredPdfName = '', tailoredPdfPath = '' }) {
  const dedupKey = normalizeCardJobKey(url, company, role);
  if (dedupKey && lastSubmittedDedup.key === dedupKey && (Date.now() - lastSubmittedDedup.at) < 10000) {
    return null;
  }
  lastSubmittedDedup = { key: dedupKey, at: Date.now() };
  const resolvedHiringTeam = (Array.isArray(hiringTeam) && hiringTeam.length)
    ? hiringTeam
    : (Array.isArray(lastAnalysis?.hiringTeam) ? lastAnalysis.hiringTeam : []);
  const activePdfPath = tailoredPdfPath || activeApplyingJob?.tailoredPdfPath || studioProfile?.resumePath || '';
  const activePdfName = tailoredPdfName || activeApplyingJob?.tailoredPdfName || (activePdfPath ? activePdfPath.split(/[\\/]/).pop() : '');

  const saved = await window.copilotAPI.upsertApplication({
    company: company || 'Company',
    role: role || 'Target Role',
    portal: portal || activePortal,
    url: url || '',
    status: 'Applied',
    outreachStatus: 'pending_hr',
    hiringTeam: resolvedHiringTeam,
    tailoredPdfName: activePdfName,
    tailoredPdfPath: activePdfPath,
    fitScore,
    submittedQA: qa,
    notes: lastAnalysis?.pitchAngle || 'Saved & Coached by EdgeHire'
  });

  const applyingQueueId = activeApplyingJob?.id;
  activeApplyingJob = null;
  await updateQueuedJobStatus({ id: applyingQueueId, url: saved.url, company: saved.company, role: saved.role }, 'applied', { tailoredPdfName: activePdfName, tailoredPdfPath: activePdfPath });
  missionBannerDismissed = false;
  missionBannerExpanded = true;
  activeMissionAppId = saved.id;
  markMatchingCardsApplied(saved.url, saved.company, saved.role, false);
  await syncAppliedJobKeys();
  loadCRM().catch(() => {});
  loadSavedJobsPage().catch(() => {});

  const coachCard = appendChatCard(`
    <div style="font-weight:700;color:#fbbf24;">✓ Step 1 Auto-Saved: ${esc(saved.company)} — ${esc(saved.role)}</div>
    <div class="muted">Saved ${qa.length} Q&amp;A answers • Step 2 Next: Finding HR email &amp; LinkedIn Hiring Team to complete this application…</div>
  `, 'coach');

  try {
    const coach = await window.copilotAPI.postApplyCoach({
      application: saved,
      jdText,
      options: { model: selectedModel, preferCloud, geminiKey }
    });
    await syncAppliedJobKeys();
    renderActiveMissionBanner();
    window.copilotAPI.savePhaseDebug('phase3-hr', {
      at: new Date().toISOString(),
      applicationId: saved.id,
      company: saved.company,
      role: saved.role,
      url: saved.url,
      primaryHrEmail: coach.primaryHrEmail || '',
      emailSourceNote: coach.emailSourceNote || '',
      contactLinks: coach.contactLinks || [],
      coachTip: coach.coachTip || '',
      debugTrace: coach.debugTrace || null
    }).catch(() => {});
    const linksHtml = (coach.contactLinks || []).map((c, idx) =>
      `<button class="chip-btn" onclick="openLinkedInHrForMission(${attrJson(saved.id)}, ${idx})">${esc(c.label)}</button>`
    ).join('');
    const verifiedEmails = Array.isArray(coach.verifiedEmails) ? coach.verifiedEmails : (coach.mentionedEmails || []);
    const primaryEmail = coach.primaryHrEmail || verifiedEmails[0] || '';
    const emailsHtml = verifiedEmails.length
      ? `<div class="intel-why" style="margin-top:6px;">📧 <strong>${esc(coach.emailSourceNote || 'Found HR/Talent emails')}:</strong> <code>${esc(verifiedEmails.join(', '))}</code></div>`
      : `<div class="muted" style="margin-top:6px;">📧 ${esc(coach.emailSourceNote || 'No public email in posting')}</div>`;

    coachCard.innerHTML = `
      <div style="font-weight:700;color:#34d399;">✓ Auto-Saved: ${esc(saved.company)} — ${esc(saved.role)}</div>
      <div class="muted"><strong>Next Step to Complete:</strong> Find &amp; contact HR via LinkedIn or Gmail below, then click <strong>Complete ✓</strong>.</div>
      ${emailsHtml}
      <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap;">
        <button class="icon-btn" style="flex:1;border-color:rgba(59,130,246,0.45);color:#93c5fd;" onclick="openGmailEmailFlow({ appId: ${attrJson(saved.id)}, company: ${attrJson(saved.company)}, role: ${attrJson(saved.role)}, to: ${attrJson(primaryEmail)}, context: ${attrJson(jdText.slice(0, 600))} })">${primaryEmail ? `Mail HR (${esc(primaryEmail)}) in Gmail` : `Draft &amp; Mail ${esc(saved.company)} in Gmail`}</button>
        ${coach.hrGoogleSearchUrl ? `<button class="icon-btn" onclick="openJobFromCard(${attrJson(coach.hrGoogleSearchUrl)},'custom')">Find HR Email</button>` : ''}
      </div>
      <div style="margin-top:8px;font-size:11.5px;font-weight:700;color:#7dd3fc;">👥 Find &amp; Message Hiring Team on LinkedIn:</div>
      <div class="quick-chips" style="margin-top:4px;">${linksHtml}</div>
      <div class="dm-box">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <strong style="color:#38bdf8;">LinkedIn Connect Note (&lt; 275 chars)</strong>
          <button class="chip-btn" onclick="copyText(${attrJson(coach.connectionNote)},'Connect note copied!')">📋 Copy Note</button>
        </div>
        <div>${esc(coach.connectionNote)}</div>
      </div>
      <div style="display:flex;gap:6px;margin-top:8px;align-items:center;flex-wrap:wrap;">
        <button class="green-btn" style="flex:1;" onclick="completeActiveMissionOutreach(${attrJson(saved.id)}, 'hr_outreach', 'contacted')">HR Contacted ✓</button>
        <button class="icon-btn" style="border-color:rgba(245,158,11,0.4);color:#fbbf24;" onclick="completeActiveMissionOutreach(${attrJson(saved.id)}, 'none', 'not_found')">Contact Not Found</button>
      </div>`;
    showToast(`✓ ${saved.company} Auto-Saved — Next: Contact HR above!`);
  } catch {}
  return saved;
}

async function markCardAppliedManually(meta, btnEl = null) {
  if (btnEl) { btnEl.disabled = true; btnEl.textContent = 'Saving…'; }
  switchSubtab('jobs');
  await completeApplicationWorkflow({
    company: meta.company,
    role: meta.title,
    portal: meta.portal,
    url: meta.url,
    fitScore: meta.score ?? null,
    jdText: meta.description || '',
    tailoredPdfName: meta.tailoredPdfName || '',
    tailoredPdfPath: meta.tailoredPdfPath || '',
    qa: lastSubmittedQA
  });
}

async function handleAutoSubmitted(info) {
  let page = { title: info.title || '', url: info.url || '', text: '', activeCompany: '', activeRole: '', pageEmails: [] };
  try { page = await window.PortalBridge.extractPage(getActiveWebview()); } catch {}
  const finalUrl = info.url || page.url || '';
  if (/linkedin\.com\/jobs\/search|linkedin\.com\/jobs\/?$|linkedin\.com\/search\/|indeed\.com\/jobs|bayt\.com\/en\/.*\/jobs\/?$|naukrigulf\.com\/.*jobs-in-|\/auth\/|\/login|\/signin|\/signup|\/create-an-account|\/settings\/profile|\/mnjuser\/profile|\/mnj\/userProfile|\/my-activity|\/candidate\/signup|mail\.google\.com/i.test(finalUrl)) {
    return;
  }

  let inferredCompany = activeApplyingJob?.company || info.company || page.activeCompany || lastAnalysis?.company ||
    document.getElementById('outreachCompany')?.value.trim() ||
    (page.title.split(/[-|@]/).pop() || '').trim().slice(0, 60);
  if ((!inferredCompany || /^(success|thank you|confirmation|linkedin|bayt|indeed|indeed uae|naukrigulf|naukrigulf\.com|naukri|mynaukri|gmail|search|jobs|company|profile|login|create an account|talentmate\.com)$/i.test(inferredCompany)) && finalUrl) {
    try {
      const hostParts = new URL(finalUrl).hostname.replace(/^(www|external|careers|jobs)\./i, '').split('.');
      if (hostParts[0] && hostParts[0].length >= 3) inferredCompany = hostParts[0].replace(/groupcareers|careers|jobs/gi, '').trim();
    } catch {}
  }
  if (!inferredCompany || /^(linkedin|bayt|indeed|indeed uae|naukrigulf|naukrigulf\.com|naukri|mynaukri|gmail|search|jobs|company|profile|login|create an account|talentmate\.com|employer)$/i.test(inferredCompany)) {
    return;
  }
  const confirmBannerRe = /^(your application (?:was|has been) (?:submitted|sent|received)!?|thank(?:s| you) for applying!?|application (?:submitted|received|complete)|applied!?|\d+\s+notifications?|careers\s+at\b.*|jobs\s+at\b.*|linkedin|messaging|sign\s+in)$/i;
  let candidateRole = activeApplyingJob?.title || info.role || page.activeRole || lastAnalysis?.roleTitle || page.title.split(/[-|@]/)[0]?.trim() || 'Target Role';
  if (confirmBannerRe.test(candidateRole.trim())) {
    candidateRole = activeApplyingJob?.title || lastAnalysis?.roleTitle || page.activeRole || '';
  }
  if (!candidateRole || confirmBannerRe.test(candidateRole.trim())) {
    const existingForCo = (cachedAppsList || []).find((a) => String(a.company || '').toLowerCase() === String(inferredCompany).toLowerCase() && String(a.createdAt || '').slice(0, 10) === new Date().toISOString().slice(0, 10));
    if (existingForCo) return;
    candidateRole = 'Target Role';
  }
  const inferredRole = candidateRole;
  if (Array.isArray(lastSubmittedQA) && lastSubmittedQA.length > 0) {
    for (const qItem of lastSubmittedQA) {
      if (qItem.question && qItem.answer && qItem.answer.length <= 220 && !/\b(cover\s*letter|why\s+do\s+you|describe|summary|project)\b/i.test(qItem.question)) {
        window.copilotAPI.saveFormMemoryEntry?.({ hostUrl: activeApplyingJob?.url || finalUrl, label: qItem.question, answer: qItem.answer }).catch(() => {});
      }
    }
  }
  const freePageEmails = Array.isArray(page.pageEmails) && page.pageEmails.length ? ('\nContact Emails: ' + page.pageEmails.join(', ')) : '';

  await completeApplicationWorkflow({
    company: inferredCompany,
    role: inferredRole,
    portal: activeApplyingJob?.portal || activePortal,
    url: activeApplyingJob?.url || finalUrl,
    fitScore: activeApplyingJob?.probabilityScore ?? lastAnalysis?.score ?? null,
    jdText: (activeApplyingJob?.description || lastAnalysis?.jdText || page.text || '') + freePageEmails,
    tailoredPdfName: activeApplyingJob?.tailoredPdfName || '',
    tailoredPdfPath: activeApplyingJob?.tailoredPdfPath || '',
    hiringTeam: (Array.isArray(info.hiringTeam) && info.hiringTeam.length) ? info.hiringTeam : (page.hiringTeam || []),
    qa: lastSubmittedQA
  });
}

async function draftOutreachNote() {
  const company = document.getElementById('outreachCompany').value.trim() || lastAnalysis?.company || 'Hiring Team';
  const contactName = document.getElementById('outreachContact').value.trim() || 'Hiring Manager';
  const role = lastAnalysis?.roleTitle || 'Forward-Deployed / AI Solutions Engineer';
  try {
    const res = await window.copilotAPI.draftOutreach({
      target: { company, contactName, role, context: lastAnalysis?.pitchAngle || '' },
      options: { model: selectedModel, preferCloud, geminiKey }
    });
    document.getElementById('outreachNoteBox').value = res.outreach.connectionNote || '';
    document.getElementById('outreachFollowUpBox').value = res.outreach.followUpMessage || '';
    incrementOutreachToday();
    showToast('Outreach messages drafted!');
  } catch (err) {
    showToast('Failed: ' + err.message);
  }
}

async function saveCurrentToTracker() {
  const wv = getActiveWebview();
  const saved = await window.copilotAPI.upsertApplication({
    company: document.getElementById('outreachCompany')?.value.trim() || lastAnalysis?.company || 'Company',
    role: lastAnalysis?.roleTitle || (wv ? wv.getTitle() : 'Role'),
    portal: activePortal,
    url: wv ? wv.getURL() : '',
    status: 'Applied',
    fitScore: lastAnalysis?.score ?? null,
    submittedQA: lastSubmittedQA,
    notes: lastAnalysis?.pitchAngle || ''
  });
  showToast(`Saved ${saved.company} to CRM!`);
}

async function checkFormBeforeSubmit({ stayInCurrentTab = false } = {}) {
  if (!stayInCurrentTab) switchSubtab('form');
  const box = document.getElementById('mistakeGuardBox');
  const btn = document.getElementById('checkMistakesBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Auditing…'; }
  if (box) box.innerHTML = '<div class="card muted">Jarvis checking CV match, traps &amp; answer quality…</div>';
  try {
    const wv = getActiveWebview();
    const page = await window.PortalBridge.extractPage(wv);
    const fields = scannedQuestions.length ? scannedQuestions : await scanPortalQuestions();
    const profile = await window.copilotAPI.getProfile();
    const attachedCvName = (profile.resumePath || '').split(/[\\/]/).pop() || 'Not set';
    const snapshotFields = fields.map((q) => ({
      index: q.index,
      label: q.label || q.placeholder || 'Field',
      value: document.getElementById(`q-ans-${q.index}`)?.value ?? q.currentValue ?? ''
    }));
    const res = await window.copilotAPI.checkFormMistakes({
      formSnapshot: { attachedCvName, fields: snapshotFields },
      pageContext: page,
      options: { model: selectedModel, preferCloud, geminiKey }
    });
    const audit = res.audit || {};
    if (activeApplyingJob) {
      activeApplyingJob.mistakeAudit = audit;
      renderActiveMissionBanner();
    }
    const riskColor = audit.overallRisk === 'Stop' ? '#fca5a5' : (audit.overallRisk === 'Caution' ? '#fbbf24' : '#34d399');
    const alertsHtml = (audit.alerts || []).map((a, idx) => `
      <div class="intel-risk" style="margin-top:6px;">
        <div><strong>${esc(a.fieldLabel || 'Check')}:</strong> ${esc(a.issue)}</div>
        ${a.suggestedFix ? `<div class="muted" style="font-size:11px;margin-top:3px;"><strong>Suggested Fix:</strong> ${esc(a.suggestedFix)}</div>` : ''}
        ${typeof a.fieldIndex === 'number' && a.suggestedFix ? `<button class="chip-btn" style="margin-top:4px;" onclick="applyMistakeFix(${a.fieldIndex}, ${attrJson(a.suggestedFix)})">Apply Fix to Form</button>` : ''}
      </div>`).join('');

    if (box) {
      box.innerHTML = `
        <div class="card" style="border-color:${riskColor};">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="color:${riskColor};font-size:12px;">Mistake Guard: ${esc(audit.overallRisk || 'Checked')}</strong>
            <span class="muted" style="font-size:10.5px;">CV: ${esc(attachedCvName)}</span>
          </div>
          <div class="muted" style="font-size:11.5px;">${esc(audit.summary || 'No critical mistakes spotted.')}</div>
          ${alertsHtml}
        </div>`;
    }
    if (audit.overallRisk !== 'Safe') speakJarvis(audit.summary);
    else if (stayInCurrentTab) showToast(`Mistake Guard: Safe ✓ (CV: ${attachedCvName})`);
  } catch (err) {
    if (box) box.innerHTML = `<div class="card" style="color:#fca5a5;">Guard error: ${esc(err.message)}</div>`;
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Catch Mistakes'; }
  }
}

async function applyMistakeFix(fieldIndex, fixedText) {
  const el = document.getElementById(`q-ans-${fieldIndex}`);
  if (el) el.value = fixedText;
  const qMeta = scannedQuestions.find((q) => q.index === fieldIndex);
  await window.PortalBridge.fillReviewedAnswers(getActiveWebview(), [{
    fieldIndex,
    frameId: qMeta?.frameId,
    frameUrl: qMeta?.frameUrl,
    frameIndex: qMeta?.frameIndex,
    answer: fixedText
  }]);
  showToast('Applied Jarvis fix directly onto the form!');
}

async function openGmailEmailFlow(preset = {}) {
  switchPage('portals');
  switchSubtab('chat');
  const card = appendChatCard('Finding HR contact email & drafting Gmail outreach…');
  try {
    let page = { title: '', url: '', text: '', isGmail: false };
    try { page = await window.PortalBridge.extractPage(getActiveWebview()); } catch {}
    const coName = preset.company || lastAnalysis?.company || '';
    const badEmailRe = /(error-lite|@duckduckgo\.|@google\.|@bing\.|@yahoo\.|noreply|example\.com)/i;
    let resolvedTo = (preset.to && !badEmailRe.test(preset.to)) ? preset.to : '';
    if (!resolvedTo && coName && window.copilotAPI.findHrEmail) {
      try {
        const hrRes = await window.copilotAPI.findHrEmail({ company: coName, url: page.url || '', jdText: preset.context || page.text || '' });
        if (hrRes?.primaryHrEmail && !badEmailRe.test(hrRes.primaryHrEmail)) resolvedTo = hrRes.primaryHrEmail;
      } catch {}
    }
    const res = await window.copilotAPI.draftGmailEmail({
      emailInput: {
        company: coName,
        role: preset.role || lastAnalysis?.roleTitle || page.title || '',
        purpose: preset.purpose || (page.isGmail ? 'Reply to recruiter email thread' : 'Direct application / recruiter follow-up'),
        mentionedEmail: resolvedTo,
        emailContext: preset.context || page.text || ''
      },
      options: { model: selectedModel, preferCloud: useSmartCloud(true), geminiKey, controls: aiControls, autonomyMode }
    });
    const d = res.draft || {};
    const toAddr = (d.to && !badEmailRe.test(d.to)) ? d.to : (resolvedTo || '');
    const sub = d.subject || `Application — ${preset.role || lastAnalysis?.roleTitle || 'AI & Solutions Engineer'}`;
    const body = d.body || '';
    const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(toAddr)}&su=${encodeURIComponent(sub)}&body=${encodeURIComponent(body)}`;
    navigateUrl(gmailUrl, 'gmail');
    const gmailWv = document.getElementById('wv-gmail');
    if (gmailWv && window.PortalBridge?.fillGmailCompose) {
      setTimeout(() => { window.PortalBridge.fillGmailCompose(gmailWv, { to: toAddr, subject: sub, body }); }, 1900);
      setTimeout(() => { window.PortalBridge.fillGmailCompose(gmailWv, { to: toAddr, subject: sub, body }); }, 4200);
    }
    copyText(body, 'Email body copied too — click Send in Gmail, then mark Complete ✓!');
    const matchedApp = preset.appId
      ? cachedAppsList.find((a) => a.id === preset.appId)
      : cachedAppsList.find((a) => a.company && coName && a.company.toLowerCase() === coName.toLowerCase() && !isApplicationComplete(a));
    card.innerHTML = `
      <div style="font-weight:700;color:#34d399;">Opened Gmail Compose Inside EdgeHire</div>
      <div class="muted">To: <code>${esc(toAddr || '(enter recipient email)')}</code> &bull; Subject: <strong>${esc(sub)}</strong></div>
      ${d.attachHint ? `<div class="intel-why" style="margin-top:6px;">Attach hint: ${esc(d.attachHint)}</div>` : ''}
      <div class="dm-box">${esc(body)}</div>
      <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap;">
        <button class="chip-btn" onclick="copyText(${attrJson(body)},'Email body copied!')">Copy Body</button>
        <button class="chip-btn" onclick="window.copilotAPI.openExternal(${attrJson(gmailUrl)})">Open in Default Chrome</button>
        ${matchedApp ? `<button class="green-btn" style="flex:1;" onclick="completeActiveMissionOutreach(${attrJson(matchedApp.id)}, 'gmail')">Mail Sent &rarr; Complete ${esc(matchedApp.company)} ✓</button>` : ''}
      </div>`;
  } catch (err) {
    card.textContent = 'Gmail draft error: ' + err.message;
  }
}

async function triggerCompanyXRay() {
  switchSubtab('chat');
  const card = appendChatCard('Building 30-second Company X-Ray intelligence briefing…');
  try {
    const page = await window.PortalBridge.extractPage(getActiveWebview());
    const res = await window.copilotAPI.companyXRay({
      jobData: page,
      options: { model: selectedModel, preferCloud, geminiKey }
    });
    const x = res.xray || {};
    const qs = (x.smartQuestions || []).map((q) => `<li>${esc(q)}</li>`).join('');
    const intelTag = res.liveIntelMeta?.source && res.liveIntelMeta.source !== 'none'
      ? ` · ${res.liveIntelMeta.source}${res.liveIntelMeta.fromCache ? ' (cached)' : ''}`
      : '';
    const modelTag = res.meta?.model ? ` · ${res.meta.model}` : '';
    card.innerHTML = `
      <div style="font-weight:700;color:#93c5fd;">Company X-Ray: ${esc(x.companyName || page.activeCompany || page.title)}</div>
      <div class="muted" style="font-size:10.5px;margin-top:2px;">Engine${esc(modelTag + intelTag)}</div>
      <div class="muted" style="margin-top:4px;"><strong>Focus:</strong> ${esc(x.companySummary || '')}</div>
      <div class="intel-risk" style="margin-top:6px;"><strong>Likely Pain Point:</strong> ${esc(x.likelyPainPoint || '')}</div>
      <div class="intel-why" style="margin-top:6px;"><strong>Your Killer Story:</strong> ${esc(x.killerStory || '')}</div>
      ${qs ? `<div style="margin-top:6px;font-size:11.5px;"><strong>Ask Them:</strong><ul class="md-ul">${qs}</ul></div>` : ''}`;
    speakJarvis(`${x.companyName || 'Company'} X-Ray ready.`);
  } catch (err) {
    card.textContent = 'X-Ray error: ' + err.message;
  }
}

async function resetSeenJobsHistory() {
  try {
    await window.copilotAPI.recordJobFeedback({ action: 'reset_seen' });
    showToast('Cleared seen history — earlier companies can appear again!');
  } catch (err) {
    showToast('Reset failed: ' + err.message);
  }
}

async function runMorningMission(rotateBatch = false) {
  switchSubtab('jobs');
  if (rotateBatch) discoveryBatchCycle = (discoveryBatchCycle + 1) % 3;
  const btn = document.getElementById('morningMissionBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Preparing Mission…'; }
  const scope = getRadarScopeOptions();
  const scopeDesc = `${scope.locationFilter === 'custom' && scope.customLocation ? scope.customLocation : scope.locationFilter} • ${scope.freshnessDays > 0 ? `<= ${scope.freshnessDays}d` : 'Any Active'}`;
  const card = appendJobCard(`Jarvis running Weekly Mission (${scopeDesc})…`);
  try {
    const sweep = await runSignedInPortalSweep(scope, (msg) => {
      card.textContent = msg;
    }, discoveryBatchCycle);
    card.textContent = `Scoring ${sweep.portalItems.length} portal cards + 32 ATS boards & tailoring 3 PDF resumes…`;

    const res = await window.copilotAPI.runMorningMission({
      model: selectedModel,
      preferCloud,
      geminiKey,
      locationFilter: scope.locationFilter,
      customLocation: scope.customLocation,
      freshnessDays: scope.freshnessDays,
      portalItems: sweep.portalItems
    });
    const picksHtml = (res.picks || []).map((p, idx) => {
      const mUrl = p.applyUrl || p.jobUrl || '';
      const mKey = normalizeCardJobKey(mUrl, p.company, p.title);
      const mCoRole = `${String(p.company || '').trim().toLowerCase()}::${String(p.title || '').trim().toLowerCase()}`;
      const mApplied = appliedJobKeys.has(mKey) || appliedJobKeys.has(mCoRole);
      const freshTag = p.seenBefore
        ? '<span class="muted" style="font-size:10px;border:1px solid var(--border);padding:1px 5px;border-radius:3px;">Seen Earlier</span>'
        : '<span style="font-size:10px;font-weight:700;color:#34d399;border:1px solid rgba(16,185,129,0.4);padding:1px 5px;border-radius:3px;">NEW</span>';
      const appliedTag = mApplied
        ? '<span class="applied-badge" style="font-size:10px;font-weight:700;background:rgba(16,185,129,0.18);color:#34d399;border:1px solid rgba(16,185,129,0.5);padding:1px 6px;border-radius:3px;">Applied ✓</span>'
        : '';
      return `
      <div class="job-card" data-job-key="${esc(mKey)}" data-company-role="${esc(mCoRole)}">
        <div class="job-card-head">
          <div>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              ${appliedTag}
              <span class="tool-action-tag" style="margin:0;">Mission ${idx + 1}</span>
              ${freshTag}
              <span class="muted" style="font-size:10.5px;">${esc(p.classification?.freshness || 'Active')} &bull; ${esc(p.portal || '')}</span>
            </div>
            <strong style="font-size:12.5px;color:#f8fafc;display:block;margin-top:3px;">${esc(p.company)} — ${esc(p.title)}</strong>
            <div class="muted" style="font-size:11px;">Tailored PDF Ready: <code>${esc(p.preparedPdfName)}</code></div>
          </div>
          <span class="score-badge">Odds ${p.probabilityScore ?? p.score}%</span>
        </div>
        ${p.classification?.whyYouWin ? `<div class="intel-why">${esc(p.classification.whyYouWin)}</div>` : ''}
        <div style="display:flex;gap:5px;margin-top:4px;flex-wrap:wrap;">
          <button class="green-btn" style="flex:1;" onclick="launchMissionPick(${attrJson({ url: mUrl, portal: p.portal, pdfPath: p.preparedPdfPath, pdfName: p.preparedPdfName, company: p.company, role: p.title })}, this)">Activate PDF &amp; Launch</button>
          <button class="icon-btn mark-applied-btn" ${mApplied ? 'disabled' : ''} onclick="markCardAppliedManually(${attrJson({ url: mUrl, portal: p.portal, company: p.company, title: p.title, score: p.probabilityScore ?? p.score, description: p.description || '' })}, this)">${mApplied ? 'Applied ✓' : 'Mark Applied ✓'}</button>
          <button class="icon-btn" onclick="openGmailEmailFlow({ company: ${attrJson(p.company)}, role: ${attrJson(p.title)}, to: ${attrJson(p.classification?.mentionedEmails?.[0] || '')}, context: ${attrJson(p.classification?.whyYouWin || '')} })">Gmail</button>
          <button class="icon-btn" onclick="skipSuggestedJob(${attrJson({ url: mUrl, company: p.company, title: p.title, cardDomId: '' })}, 'User skipped Mission');this.closest('.job-card')?.remove();">Skip</button>
        </div>
      </div>`;
    }).join('');

    const moreList = Array.isArray(res.moreOptions) ? res.moreOptions : [];
    const moreHtml = moreList.length ? `
      <div style="margin-top:10px;border-top:1px solid var(--border);padding-top:8px;">
        <div style="font-size:11.5px;font-weight:700;color:#93c5fd;margin-bottom:2px;">Board-Classified Options (+${moreList.length} High-Odds Picks)</div>
        ${renderBoardClassifiedSection(moreList)}
      </div>` : '';

    const dueHtml = (res.dueFollowUps || []).length
      ? res.dueFollowUps.map((d) => `<button class="chip-btn" onclick="openGmailEmailFlow({ company: ${attrJson(d.company)}, role: ${attrJson(d.role)}, purpose: '3-day application follow-up' })">Follow-Up ${esc(d.company)} in Gmail</button>`).join('')
      : '<span class="muted">No overdue follow-ups today.</span>';

    const portalBtns = (res.portalSearches || []).map((p) =>
      `<button class="chip-btn" onclick="openJobFromCard('${esc(p.url)}','${esc(p.portal)}')">${esc(p.label)}</button>`
    ).join('');
    const sweepNote = sweep.notes.length ? ` • Live sweep: ${sweep.notes.join(' | ')}` : '';
    const aiNote = res.aiVerifiedCount ? ` • AI Deep-JD Checked ${res.aiVerifiedCount} (rejected ${res.aiRejectedCount || 0})` : '';

    card.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
        <div style="font-weight:700;color:#34d399;">Morning Mission Complete (${res.picks?.length || 0} Pre-Tailored + ${moreList.length} More)</div>
        <div style="display:flex;gap:4px;">
          <button class="chip-btn" onclick="runMorningMission(true)">Next Fresh Batch</button>
          <button class="chip-btn" onclick="resetSeenJobsHistory()">Reset Seen</button>
        </div>
      </div>
      <div class="muted">Scope: ${esc(scopeDesc)} • Scanned ${res.scannedBoardsCount} boards • ${res.freshCount ?? 0} unseen new${esc(aiNote)}${esc(sweepNote)}</div>
      ${picksHtml}
      ${moreHtml}
      <div style="margin-top:8px;font-size:11px;font-weight:600;color:#fbbf24;">Due CRM Follow-Ups:</div>
      <div class="quick-chips" style="margin-top:4px;">${dueHtml}</div>
      ${portalBtns ? `<div style="margin-top:8px;font-size:11px;font-weight:600;color:#8b949e;">Direct Portal Searches (${esc(scopeDesc)}):</div><div class="quick-chips" style="margin-top:4px;">${portalBtns}</div>` : ''}`;
    speakJarvis(`Morning mission complete. ${res.picks?.length || 0} tailored missions and ${moreList.length} extra options ready.`);
  } catch (err) {
    card.textContent = 'Morning Mission error: ' + err.message;
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Run Morning Mission'; }
  }
}

async function launchMissionPick(item, btnEl = null) {
  try {
    if (item.pdfPath && window.copilotAPI.setActivePdf) {
      await window.copilotAPI.setActivePdf(item.pdfPath);
      if (studioProfile) studioProfile.resumePath = item.pdfPath;
      const lbl = document.getElementById('activeResumeLabel');
      if (lbl) lbl.textContent = `Active PDF: ${item.pdfName || item.pdfPath.split(/[\\/]/).pop()}`;
    }
    if (btnEl) btnEl.textContent = 'Launched ✓';
    const outCo = document.getElementById('outreachCompany');
    if (outCo && item.company) outCo.value = item.company;
    lastAnalysis = { ...(lastAnalysis || {}), company: item.company, roleTitle: item.role };
    openJobFromCard(item.url, item.portal);
    showToast(`Activated ${item.pdfName || 'tailored PDF'} & opening ${item.company}!`);
  } catch (err) {
    showToast('Launch error: ' + err.message);
  }
}

async function critiqueComposerDraft() {
  const inp = document.getElementById('chatInput');
  const draft = (inp?.value || '').trim();
  if (!draft) {
    return showToast('Type your planned HR reply or answer in the chat box first, then click Critique My Draft.');
  }
  inp.value = '';
  const uDiv = document.createElement('div');
  uDiv.className = 'msg user';
  uDiv.textContent = `[Critique Request]\n${draft}`;
  document.getElementById('chatFeed').appendChild(uDiv);
  const aiDiv = appendChatCard('Running Strict Dubai Hiring Manager critique…');
  let contextText = '';
  try {
    const page = await window.PortalBridge.extractPage(getActiveWebview());
    contextText = `${page.title}\n${page.text.slice(0, 1200)}`;
  } catch {}
  try {
    const res = await window.copilotAPI.strictCritique({
      userDraft: draft,
      contextText,
      options: { model: selectedModel, preferCloud, geminiKey }
    });
    aiDiv.innerHTML = (window.MarkdownLite ? window.MarkdownLite.render(res.text) : `<pre>${esc(res.text)}</pre>`) +
      `<div class="msg-toolbar"><span>Strict Mentor · ${esc(res.model)}</span><button class="chip-btn" onclick="copyText(${attrJson(res.text)},'Critique copied!')">Copy</button></div>`;
  } catch (err) {
    aiDiv.textContent = 'Critique error: ' + err.message;
  }
}

function dismissWhisper() {
  const bar = document.getElementById('jarvisWhisperBar');
  if (bar) bar.style.display = 'none';
}

async function runLinkedInDmAndAttach({ skipAttachIfAlreadySent = false, userInstruction = '' } = {}) {
  const wv = getActiveWebview();
  if (!wv) return showToast('Open LinkedIn tab first.');
  showToast('Reading open chat, drafting DM & attaching CV…');
  try {
    const page = await window.PortalBridge.extractPage(wv);
    if (!page?.hasLinkedInChat) {
      return showToast('Open a LinkedIn message chat box ("Write a message…") on the left first.');
    }
    const lc = page.linkedInChat || {};
    if (lc.recipientName && document.getElementById('outreachContact')) {
      document.getElementById('outreachContact').value = lc.recipientName;
    }
    const candidateCo = String(lastScannedJdMeta?.company || lastAnalysis?.company || '').trim();
    const headAndThread = `${lc.recipientHeadline || ''} ${lc.threadPreview || ''}`.toLowerCase();
    const companyMatchesChat = Boolean(candidateCo && candidateCo.length >= 3 && headAndThread.includes(candidateCo.toLowerCase()));
    const relevantJd = companyMatchesChat ? (lastScannedJdMeta?.jdText || lastAnalysis?.jdText || '') : '';

    const dmRes = await window.copilotAPI.draftLinkedInDm({
      target: {
        recipientName: lc.recipientName || document.getElementById('outreachContact')?.value || '',
        recipientHeadline: lc.recipientHeadline || '',
        threadPreview: lc.threadPreview || '',
        jdContext: relevantJd,
        userInstruction: String(userInstruction || '').trim()
      },
      options: { model: selectedModel, preferCloud: useSmartCloud(true), geminiKey }
    });
    const draftMsg = dmRes?.message || '';
    if (!draftMsg) return showToast('Could not draft DM — check AI engine.');

    if (document.getElementById('outreachFollowUpBox')) {
      document.getElementById('outreachFollowUpBox').value = draftMsg;
    }
    const fillRes = await window.PortalBridge.fillLinkedInMessage(wv, draftMsg);

    let cvStatus = '';
    if (!skipAttachIfAlreadySent) {
      try {
        const profile = await window.copilotAPI.getProfile();
        let targetPdf = '';
        if (companyMatchesChat && activeApplyingJob?.tailoredPdfPath) {
          targetPdf = activeApplyingJob.tailoredPdfPath;
        } else {
          if (!defaultMasterResumePath && window.copilotAPI.listGeneratedPdfs) {
            const listRes = await window.copilotAPI.listGeneratedPdfs();
            const master = (listRes?.files || []).find((f) => /^mohamed_thawfeeq_resume\.pdf$/i.test(f.name))
              || (listRes?.files || []).find((f) => /resume\.pdf$/i.test(f.name));
            if (master?.path) defaultMasterResumePath = master.path;
          }
          targetPdf = companyMatchesChat ? (profile.resumePath || defaultMasterResumePath) : (defaultMasterResumePath || profile.resumePath);
        }
        if (targetPdf) {
          const upRes = await window.copilotAPI.attachResumeFile(wv.getWebContentsId(), targetPdf);
          if (upRes?.attached) cvStatus = ` + attached CV (${upRes.fileName})`;
          else cvStatus = ' (click paperclip icon if CV did not attach automatically)';
        }
      } catch {
        cvStatus = ' (attach CV via paperclip if needed)';
      }
    }

    if (fillRes?.ok) {
      showToast(`Filled DM for ${lc.recipientName || 'contact'}${cvStatus} — review & click Send!`);
      appendChatCard(`
        <div class="tool-action-tag">LINKEDIN DM FILLED · READY TO SEND</div>
        <div style="font-size:12px;"><strong>To:</strong> ${esc(lc.recipientName || 'Recipient')} <span class="muted">${esc(lc.recipientHeadline || '')}</span></div>
        <div class="muted" style="font-size:11.5px;margin-top:4px;white-space:pre-wrap;">${esc(draftMsg)}</div>
        <div style="margin-top:6px;display:flex;gap:6px;">
          <button class="chip-btn" onclick="copyText(${attrJson(draftMsg)},'DM copied!')">Copy Message</button>
          <button class="chip-btn" onclick="attachResumePdf()">Re-Attach CV</button>
        </div>`);
    } else {
      copyText(draftMsg, 'DM copied to clipboard (paste into chat)');
    }
  } catch (err) {
    showToast('LinkedIn DM error: ' + err.message);
  }
}

async function runWhisperAction() {
  if (!lastWhisperState) return;
  const act = lastWhisperState.suggestedAction;
  if (act === 'linkedin_dm') {
    await runLinkedInDmAndAttach();
  } else if (act === 'gmail_reply') {
    await openGmailEmailFlow({ company: lastWhisperState.detectedCompany, purpose: 'Reply to recruiter email thread' });
  } else if (act === 'tailor') {
    await tailorActiveResumeFromPortal();
  } else if (act === 'autofill') {
    await runSmartAutofill({ silentEmpty: false });
  } else if (act === 'check_mistakes') {
    await checkFormBeforeSubmit();
  } else if (act === 'scan_list') {
    await scanVisiblePortalList();
  } else if (act === 'xray') {
    await triggerCompanyXRay();
  } else {
    await analyzeActiveJob();
  }
}

async function maybeRunAmbientWhisper(wv, { force = false, speak = true } = {}) {
  if (!ambientEyesOn || !wv || wv.id !== `wv-${activePortal}` || ambientRunning || micListening || portalSweepInProgress) return;
  if (typeof wv.isLoading === 'function' && wv.isLoading()) return;
  const fullUrl = wv.getURL() || '';
  if (!fullUrl || fullUrl === 'about:blank') return;
  ambientRunning = true;
  try {
    const page = await window.PortalBridge.extractPage(wv);
    if (page?.isConfirmationScreen) {
      handleAutoSubmitted({ url: page.url, title: page.title, company: page.activeCompany, role: page.activeRole, hiringTeam: page.hiringTeam, reason: 'ambient-confirm' });
      return;
    }
    if (!page?.text || page.text.length < 40) return;
    const key = `${fullUrl}::${(page.title || '').slice(0, 40)}::${page.text.slice(0, 140)}::${Boolean(page.hasForm)}::${Boolean(page.hasLinkedInChat)}::${page.linkedInChat?.recipientName || ''}`;
    if (!force && whisperSeenKeys.has(key)) return;
    whisperSeenKeys.add(key);

    if (page.hasLinkedInChat && page.linkedInChat?.recipientName) {
      const lc = page.linkedInChat;
      const dmState = {
        kind: 'page',
        detectedCompany: lc.recipientName,
        headline: 'LinkedIn DM Ready',
        whisper: `Chat open with ${lc.recipientName}${lc.recipientHeadline ? ` (${lc.recipientHeadline.slice(0, 55)})` : ''} — draft message & attach CV.`,
        suggestedAction: 'linkedin_dm'
      };
      lastWhisperState = dmState;
      const ctxCard = document.getElementById('contextActionCard');
      if (ctxCard) {
        ctxCard.style.display = 'flex';
        ctxCard.innerHTML = `
          <div style="min-width:0;flex:1;">
            <div style="font-size:10.5px;font-weight:700;color:#34d399;">AI EYES • LINKEDIN DM READY</div>
            <div style="font-size:11.5px;color:#e5e7eb;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(dmState.whisper)}</div>
          </div>
          <button class="green-btn" style="flex-shrink:0;" onclick="runLinkedInDmAndAttach()">Fill DM + Attach CV</button>`;
      }
      const bar = document.getElementById('jarvisWhisperBar');
      const badge = document.getElementById('whisperBadge');
      const txt = document.getElementById('whisperText');
      const actBtn = document.getElementById('whisperActionBtn');
      if (bar && txt && badge && actBtn) {
        badge.textContent = 'JARVIS • LINKEDIN DM';
        txt.textContent = dmState.whisper;
        actBtn.textContent = 'Fill DM + Attach CV';
        actBtn.style.display = 'inline-flex';
        bar.style.display = 'flex';
      }
      return;
    }

    const res = await window.copilotAPI.ambientWhisper({
      pageData: page,
      options: { model: selectedModel, preferCloud, geminiKey }
    });
    const w = res?.whisper;
    if (!w || !w.whisper) return;
    lastWhisperState = w;
    if (Array.isArray(page.hiringTeam) && page.hiringTeam.length) {
      lastAnalysis = { ...(lastAnalysis || {}), hiringTeam: page.hiringTeam, company: w.detectedCompany || page.activeCompany || lastAnalysis?.company };
    }
    const labelMap = {
      gmail_reply: 'Reply in Gmail',
      tailor: 'Tailor CV',
      autofill: 'Autofill Page',
      check_mistakes: 'Catch Mistakes',
      scan_list: 'Scan This Page',
      xray: 'X-Ray',
      score: 'Check Fit'
    };
    const ctaText = labelMap[w.suggestedAction] || 'Check Fit';
    const ctxCard = document.getElementById('contextActionCard');
    if (ctxCard) {
      const posterHint = page.hiringTeam?.[0] ? ` • Poster: ${page.hiringTeam[0].name}` : '';
      const permHint = w.suggestedAction === 'autofill' ? ' (Review fields, then Submit yourself)' : '';
      ctxCard.style.display = 'flex';
      ctxCard.innerHTML = `
        <div style="min-width:0;flex:1;">
          <div style="font-size:10.5px;font-weight:700;color:#93c5fd;">AI EYES • ${esc((w.headline || w.kind || 'LIVE').toUpperCase())}${esc(posterHint)}</div>
          <div style="font-size:11.5px;color:#e5e7eb;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(w.whisper)}${esc(permHint)}</div>
        </div>
        ${w.suggestedAction && w.suggestedAction !== 'none' ? `<button class="green-btn" style="flex-shrink:0;" onclick="runWhisperAction()">${esc(ctaText)}</button>` : ''}`;
    }

    const bar = document.getElementById('jarvisWhisperBar');
    const badge = document.getElementById('whisperBadge');
    const txt = document.getElementById('whisperText');
    const actBtn = document.getElementById('whisperActionBtn');
    if (bar && txt && badge && actBtn) {
      badge.textContent = `JARVIS • ${(w.headline || w.kind || 'LIVE').toUpperCase()}`;
      txt.textContent = w.whisper;
      actBtn.textContent = ctaText;
      actBtn.style.display = w.suggestedAction && w.suggestedAction !== 'none' ? 'inline-flex' : 'none';
      bar.style.display = 'flex';
    }
    if (speak) speakJarvis(w.whisper);
  } catch {
  } finally {
    ambientRunning = false;
  }
}

function downsampleTo16k(buffer, inputRate) {
  if (inputRate === 16000) return buffer;
  const ratio = inputRate / 16000;
  const outLen = Math.floor(buffer.length / ratio);
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(buffer.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += buffer[j];
    out[i] = end > start ? sum / (end - start) : buffer[start] || 0;
  }
  return out;
}

function captureVoiceClip({ maxMs = 5200, minSpeechMs = 600 } = {}) {
  return new Promise(async (resolve, reject) => {
    let stream = null;
    let ctx = null;
    let proc = null;
    let src = null;
    let finished = false;
    const chunks = [];

    const finish = () => {
      if (finished) return;
      finished = true;
      activeMicStopFn = null;
      try { proc?.disconnect(); } catch {}
      try { src?.disconnect(); } catch {}
      try { stream?.getTracks().forEach((t) => t.stop()); } catch {}
      const rate = ctx?.sampleRate || 48000;
      try { ctx?.close(); } catch {}

      const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
      const merged = new Float32Array(totalLen);
      let off = 0;
      for (const c of chunks) { merged.set(c, off); off += c.length; }
      resolve(Array.from(downsampleTo16k(merged, rate)));
    };

    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
      try {
        ctx = new AudioContext({ sampleRate: 16000 });
      } catch {
        ctx = new AudioContext();
      }
      if (ctx.state === 'suspended') await ctx.resume();
      src = ctx.createMediaStreamSource(stream);
      proc = ctx.createScriptProcessor(4096, 1, 1);
      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;

      const tStart = Date.now();
      let heardSpeechAt = 0;
      let lastLoudAt = Date.now();

      proc.onaudioprocess = (e) => {
        if (finished) return;
        const input = e.inputBuffer.getChannelData(0);
        chunks.push(new Float32Array(input));
        let rms = 0;
        for (let i = 0; i < input.length; i++) rms += input[i] * input[i];
        rms = Math.sqrt(rms / input.length);
        const now = Date.now();
        if (rms > 0.008) {
          if (!heardSpeechAt) heardSpeechAt = now;
          lastLoudAt = now;
        }
        if (heardSpeechAt && (now - heardSpeechAt) >= minSpeechMs && (now - lastLoudAt) > 1100) {
          finish();
        } else if ((now - tStart) >= maxMs) {
          finish();
        }
      };

      src.connect(proc);
      proc.connect(silentGain);
      silentGain.connect(ctx.destination);
      activeMicStopFn = finish;
    } catch (err) {
      finish();
      reject(err);
    }
  });
}

async function refreshVoiceLockStatus() {
  if (!window.copilotAPI.voiceStatus) return;
  try {
    const st = await window.copilotAPI.voiceStatus();
    const pill = document.getElementById('voiceLockPill');
    if (pill) {
      pill.className = 'status-pill ' + (st.enrolled ? 'auto-on' : 'off');
      pill.innerHTML = st.enrolled
        ? `<span>Voice Lock: Locked (${st.meanPitchHz || '--'}Hz)</span>`
        : '<span>Voice Lock: Unset (Click)</span>';
    }
    const box = document.getElementById('voiceLockSettingsStatus');
    if (box) {
      box.innerHTML = `
        <div>Offline Whisper Engine: <strong style="color:${st.whisperReady ? '#34d399' : '#fca5a5'}">${st.whisperReady ? `READY (${esc(st.modelName || 'whisper-cli.exe')})` : 'Missing'}</strong></div>
        <div>Owner Voiceprint Lock: <strong style="color:${st.enrolled ? '#34d399' : '#fbbf24'}">${st.enrolled ? `ACTIVE (${st.samplesCount} samples • ${st.meanPitchHz || '--'} Hz)` : 'Not Enrolled'}</strong></div>`;
    }
  } catch {}
}

async function clearOwnerVoiceprint() {
  await window.copilotAPI.voiceClear();
  await refreshVoiceLockStatus();
  showToast('Voiceprint lock cleared.');
}

function openVoiceEnrollmentCard() {
  switchPage('portals');
  switchSubtab('chat');
  enrollmentSamples = [];
  const phrases = [
    'Jarvis open LinkedIn Dubai',
    'Jarvis check mistakes and autofill',
    'Jarvis scroll down and click apply'
  ];
  const card = appendChatCard(`
    <div style="font-weight:700;color:#93c5fd;">Enroll Your Voice Lock (My Voice Only)</div>
    <div class="muted" style="margin-top:4px;">Record 3 short phrases (~2s each) so Jarvis executes live actions <strong>ONLY for your voice</strong> and blocks anyone else.</div>
    <div id="enrollStepsBox" style="display:flex;flex-direction:column;gap:6px;margin-top:8px;">
      ${phrases.map((ph, idx) => `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 8px;background:var(--surface);border:1px solid var(--border);border-radius:4px;">
          <span style="font-size:11.5px;"><strong>${idx + 1}/3:</strong> "${esc(ph)}"</span>
          <button class="icon-btn" id="enrollBtn-${idx}" onclick="recordEnrollSample(${idx})">Record</button>
        </div>`).join('')}
    </div>
  `);
  return card;
}

async function recordEnrollSample(idx) {
  const btn = document.getElementById(`enrollBtn-${idx}`);
  if (btn) { btn.disabled = true; btn.textContent = 'Speak now…'; }
  if (window.speechSynthesis) window.speechSynthesis.cancel();
  try {
    const clip = await captureVoiceClip({ maxMs: 3800, minSpeechMs: 800 });
    await window.copilotAPI.voiceValidateSample({ samples: clip });
    enrollmentSamples[idx] = clip;
    if (btn) { btn.textContent = 'Saved ✓'; btn.style.borderColor = '#10b981'; btn.style.color = '#34d399'; }
    if (enrollmentSamples.filter(Boolean).length === 3) {
      const res = await window.copilotAPI.voiceEnroll({ samplesList: enrollmentSamples });
      await refreshVoiceLockStatus();
      appendChatCard(`<div style="color:#34d399;font-weight:700;">Voice Lock Active (${res.meanPitchHz || '--'} Hz)! Only your voice can trigger commands now.</div>`);
      speakJarvis('Voice lock enabled. Only your voice is authorized.');
    }
  } catch (err) {
    enrollmentSamples[idx] = null;
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Retry';
      btn.style.borderColor = '#f59e0b';
      btn.style.color = '#fbbf24';
    }
    showToast('Retry Sample ' + (idx + 1) + ': ' + err.message.replace(/^Error[^:]*:\s*/i, ''));
  }
}

function isCompoundInstruction(cmd = '') {
  const hasActionKw = /\b(open|click|scroll|search|scan|autofill|fill|draft|apply|check|tailor|naukri|naukrigulf|linkedin|indeed|bayt|gmail|mock|blitz|brief)\b/i.test(cmd);
  if (!hasActionKw) return false;
  return /\b(and|then)\b|\bsearch\b|\bfind\b.+\b(in|on)\b|,/i.test(cmd);
}

function buildPortalSearchUrl(portal, query = '', location = 'United Arab Emirates') {
  const q = String(query || '').trim() || 'AI Solutions Engineer';
  const loc = String(location || 'United Arab Emirates').trim();
  const slug = q.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'ai-engineer';
  const locSlug = /^(uae|united arab emirates)$/i.test(loc)
    ? 'uae'
    : (loc.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'uae');
  if (portal === 'linkedin') {
    return `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(q)}&location=${encodeURIComponent(loc)}&f_TPR=r604800`;
  }
  if (portal === 'indeed') {
    return `https://ae.indeed.com/jobs?q=${encodeURIComponent(q)}&l=${encodeURIComponent(loc)}`;
  }
  if (portal === 'naukrigulf') {
    return `https://www.naukrigulf.com/${slug}-jobs-in-${locSlug}`;
  }
  if (portal === 'naukri') {
    return `https://www.naukri.com/${slug}-jobs-in-${locSlug}`;
  }
  if (portal === 'bayt') {
    return `https://www.bayt.com/en/uae/jobs/${slug}-jobs/`;
  }
  return '';
}

function waitForWebviewIdle(wv, timeoutMs = 6500) {
  return new Promise((resolve) => {
    if (!wv) return setTimeout(resolve, 600);
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      wv.removeEventListener('did-stop-loading', onStop);
      wv.removeEventListener('did-finish-load', onStop);
      wv.removeEventListener('dom-ready', onReady);
      setTimeout(resolve, 900);
    };
    const onStop = () => finish();
    const onReady = () => {
      try { if (typeof wv.isLoading === 'function' && !wv.isLoading()) finish(); } catch {}
    };
    wv.addEventListener('did-stop-loading', onStop);
    wv.addEventListener('did-finish-load', onStop);
    wv.addEventListener('dom-ready', onReady);
    setTimeout(finish, timeoutMs);
  });
}

async function executePlanStep(step) {
  const act = String(step?.action || '').toLowerCase();
  if (act === 'open_portal') {
    const p = step.portal || 'linkedin';
    openPortalFromRail(p);
    await waitForWebviewIdle(getActiveWebview(), 4500);
    return `Opened ${p}`;
  }
  if (act === 'open_page') {
    switchPage(step.target || 'resume');
    return `Switched to ${step.target || 'resume'}`;
  }
  if (act === 'search_portal') {
    const p = step.portal || activePortal;
    const url = buildPortalSearchUrl(p, step.query || '', step.location || 'United Arab Emirates');
    if (url) {
      openPortalFromRail(p);
      navigateUrl(url, p);
      await waitForWebviewIdle(getActiveWebview(), 6500);
      return `Searched "${step.query}" on ${p}`;
    }
    const domRes = await window.PortalBridge.executeLiveDomCommand(getActiveWebview(), { action: 'search', value: step.query || '' });
    await waitForWebviewIdle(getActiveWebview(), 4500);
    return domRes.ok ? `Searched "${step.query}"` : (domRes.reason || 'Search skipped');
  }
  if (act === 'scan_list') { await scanVisiblePortalList(); return 'Scanned Top 3 results'; }
  if (act === 'discover_jobs') { await triggerJobDiscovery(step.query || 'Find today jobs in Dubai'); return 'Ran Sniper Job Discovery'; }
  if (act === 'morning_mission') { await runMorningMission(); return 'Completed Morning Mission'; }
  if (act === 'score_job') { await analyzeActiveJob(); return 'Scored open job'; }
  if (act === 'company_xray') { await triggerCompanyXRay(); return 'Generated Company X-Ray'; }
  if (act === 'tailor_resume') { await tailorActiveResumeFromPortal(); return 'Tailored resume'; }
  if (act === 'autofill') { await runSmartAutofill({ silentEmpty: false }); return 'Ran Smart Autofill'; }
  if (act === 'check_mistakes') { await checkFormBeforeSubmit(); return 'Audited form for mistakes'; }
  if (act === 'gmail_draft') { await openGmailEmailFlow(); return 'Opened Gmail Compose'; }
  if (act === 'read_tab') {
    whisperSeenKeys.clear();
    await maybeRunAmbientWhisper(getActiveWebview(), { force: true, speak: true });
    return 'Read active tab';
  }
  if (['click', 'check', 'uncheck', 'type', 'scroll'].includes(act)) {
    const domRes = await window.PortalBridge.executeLiveDomCommand(getActiveWebview(), {
      action: act,
      target: step.target || '',
      value: step.value || '',
      direction: step.direction || 'down'
    });
    if (domRes.needsConfirm) {
      pendingSubmitConfirm = domRes.matchedLabel;
      speakJarvis('Safety pause. Say confirm submit to submit.');
      throw new Error(`Paused for Submit safety confirmation on "${domRes.matchedLabel}"`);
    }
    if (!domRes.ok) return domRes.reason || `Skipped ${act}`;
    if (act === 'click') await waitForWebviewIdle(getActiveWebview(), 2500);
    return `${act}: ${domRes.matchedLabel}`;
  }
  return `Ignored unknown step: ${act}`;
}

async function runVoiceActionPlan(commandText) {
  if (!window.copilotAPI.planVoiceActions) return false;
  let activeSummary = '';
  try {
    const p = await window.PortalBridge.extractPage(getActiveWebview());
    activeSummary = `${p.title} (${p.url})\n${p.text.slice(0, 600)}`;
  } catch {}

  const plan = await window.copilotAPI.planVoiceActions({
    command: commandText,
    activePageSummary: activeSummary,
    activePortal,
    options: { model: selectedModel, preferCloud, geminiKey }
  });
  if (!plan?.understood || !Array.isArray(plan.steps) || !plan.steps.length) {
    return false;
  }

  const card = appendChatCard(`
    <div style="font-weight:700;color:#93c5fd;">Jarvis Live Plan (${plan.steps.length} steps)</div>
    <div id="livePlanSteps" style="display:flex;flex-direction:column;gap:4px;margin-top:6px;">
      ${plan.steps.map((s, idx) => `
        <div id="plan-step-${idx}" class="muted" style="font-size:11.5px;">
          [${idx + 1}] ${esc(s.action)}${s.portal ? ` (${esc(s.portal)})` : ''}${s.query ? `: "${esc(s.query)}"` : (s.target ? `: "${esc(s.target)}"` : '')} — <span>Pending</span>
        </div>`).join('')}
    </div>
  `);
  if (plan.replySpeech) speakJarvis(plan.replySpeech);

  for (let i = 0; i < plan.steps.length; i++) {
    const row = card?.querySelector(`#plan-step-${i}`);
    if (row) row.querySelector('span').textContent = 'Running…';
    try {
      const outcome = await executePlanStep(plan.steps[i]);
      if (row) {
        row.style.color = '#34d399';
        row.querySelector('span').textContent = `Done ✓ (${outcome})`;
      }
    } catch (err) {
      if (row) {
        row.style.color = '#fbbf24';
        row.querySelector('span').textContent = err.message;
      }
      break;
    }
  }
  return true;
}

async function executeVoiceCommandText(rawCmd) {
  const cmd = String(rawCmd || '').replace(/^jarvis[,:\s]*/i, '').trim();
  if (!cmd) return false;

  if (/^(stop speaking|mute|quiet|silence)/i.test(cmd)) {
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    if (jarvisVoiceOn) toggleJarvisVoice();
    return true;
  }
  if (/^(unmute|voice on|speak on)/i.test(cmd)) {
    if (!jarvisVoiceOn) toggleJarvisVoice();
    return true;
  }
  if (/^confirm\s+submit/i.test(cmd) && pendingSubmitConfirm) {
    const target = pendingSubmitConfirm;
    pendingSubmitConfirm = null;
    const res = await window.PortalBridge.executeLiveDomCommand(getActiveWebview(), { action: 'click', target, confirmed: true });
    showToast(res.ok ? `Submitted via "${res.matchedLabel}"!` : (res.reason || 'Submit click failed'));
    return true;
  }

  // Compound or search instructions go directly to Safe Action Planner for multi-step execution
  if (isCompoundInstruction(cmd)) {
    return false;
  }

  if (/^(read tab|monitor|check tab|what am i looking at|status)/i.test(cmd)) {
    whisperSeenKeys.clear();
    await maybeRunAmbientWhisper(getActiveWebview(), { force: true, speak: true });
    if (lastWhisperState?.whisper) {
      appendChatCard(`<strong style="color:#93c5fd;">Jarvis Live Monitor:</strong> ${esc(lastWhisperState.whisper)}`);
    }
    return true;
  }

  // Portal & Workspace Navigation (including phonetic tolerance for UAE/Indian portals)
  if (/\b(naukri\s*gulf|nakuri\s*gulf|nakri\s*gulf)\b/i.test(cmd)) {
    openPortalFromRail('naukrigulf');
    speakJarvis('Opening Naukrigulf');
    return true;
  }
  if (/\b(naukri|nakuri|nokri|nookri|nakri|naukary)\b/i.test(cmd)) {
    openPortalFromRail('naukri');
    speakJarvis('Opening Naukri');
    return true;
  }
  if (/\b(linked\s*in|link\s*in)\b/i.test(cmd)) {
    openPortalFromRail('linkedin');
    speakJarvis('Opening LinkedIn');
    return true;
  }
  if (/\b(indeed)\b/i.test(cmd)) {
    openPortalFromRail('indeed');
    speakJarvis('Opening Indeed UAE');
    return true;
  }
  if (/\b(bayt|bait)\b/i.test(cmd)) {
    openPortalFromRail('bayt');
    speakJarvis('Opening Bayt');
    return true;
  }
  if (/\b(open|go\s+to|check|show)\s+(gmail|g\s*mail|inbox)\b/i.test(cmd)) {
    openPortalFromRail('gmail');
    speakJarvis('Opening Gmail');
    return true;
  }
  if (/\b(open|go\s+to)\s+(apply\s*tab|custom\s*tab)\b/i.test(cmd)) {
    openPortalFromRail('custom');
    return true;
  }
  if (/\b(open|go\s+to|show)\s+(resume\s*studio|my\s*resume)\b/i.test(cmd)) {
    switchPage('resume');
    speakJarvis('Opening Resume Studio');
    return true;
  }
  if (/\b(open|go\s+to|show)\s+(queue|crm|applications)\b/i.test(cmd)) {
    switchPage('digest');
    speakJarvis('Opening Queue and CRM');
    return true;
  }
  if (/\b(open|go\s+to|show)\s+(rag|vectors)\b/i.test(cmd)) {
    switchPage('rag');
    return true;
  }
  if (/\b(open|go\s+to|show)\s+(settings|engine)\b/i.test(cmd)) {
    switchPage('settings');
    return true;
  }

  // App-level fast voice actions
  if (/\b(morning mission|run mission)\b/i.test(cmd)) { await runMorningMission(); return true; }
  if (/\b(scan list|scan search|scan open|top 3|pick 3)\b/i.test(cmd)) { await scanVisiblePortalList(); return true; }
  if (/\b(check mistakes|catch mistakes|audit form)\b/i.test(cmd)) { await checkFormBeforeSubmit(); return true; }
  if (/\b(autofill|fill form|fill this)\b/i.test(cmd)) { await runSmartAutofill({ silentEmpty: false }); return true; }
  if (/\b(x-?ray|company x-?ray)\b/i.test(cmd)) { await triggerCompanyXRay(); return true; }
  if (/\b(tailor resume|tailor cv)\b/i.test(cmd)) { await tailorActiveResumeFromPortal(); return true; }
  if (/\b(draft email|send email|reply email|gmail email)\b/i.test(cmd)) { await openGmailEmailFlow(); return true; }
  if (/\b(score job|score open|analyze job|analyze page)\b/i.test(cmd)) { await analyzeActiveJob(); return true; }
  if (/\b(hiring team|find contacts|find recruiters)\b/i.test(cmd)) { findHiringContacts(); return true; }

  // Live DOM webpage commands: scroll / check / uncheck / type / click
  const scrollMatch = cmd.match(/\bscroll\s+(down|up|top|bottom)\b/i);
  if (scrollMatch) {
    const res = await window.PortalBridge.executeLiveDomCommand(getActiveWebview(), { action: 'scroll', direction: scrollMatch[1] });
    showToast(`Scrolled ${res.matchedLabel}`);
    return true;
  }
  const uncheckMatch = cmd.match(/^(?:uncheck|untick)\s+(.+)$/i);
  if (uncheckMatch) {
    const res = await window.PortalBridge.executeLiveDomCommand(getActiveWebview(), { action: 'uncheck', target: uncheckMatch[1] });
    showToast(res.ok ? `Unchecked "${res.matchedLabel}"` : res.reason);
    return true;
  }
  const checkMatch = cmd.match(/^(?:check|tick|select)\s+(.+)$/i);
  if (checkMatch) {
    const res = await window.PortalBridge.executeLiveDomCommand(getActiveWebview(), { action: 'check', target: checkMatch[1] });
    showToast(res.ok ? `Checked "${res.matchedLabel}"` : res.reason);
    if (res.ok) speakJarvis(`Checked ${res.matchedLabel}`);
    return true;
  }
  const typeMatch = cmd.match(/^(?:type|write|enter)\s+(.+?)\s+(?:in|into|on)\s+(.+)$/i);
  if (typeMatch) {
    const res = await window.PortalBridge.executeLiveDomCommand(getActiveWebview(), { action: 'type', value: typeMatch[1], target: typeMatch[2] });
    showToast(res.ok ? `Typed into "${res.matchedLabel}"` : res.reason);
    return true;
  }
  const clickMatch = cmd.match(/^(?:click|press|tap|hit|open)\s+(.+)$/i);
  if (clickMatch) {
    const res = await window.PortalBridge.executeLiveDomCommand(getActiveWebview(), { action: 'click', target: clickMatch[1] });
    if (res.needsConfirm) {
      pendingSubmitConfirm = res.matchedLabel;
      appendChatCard(`<div class="intel-risk"><strong>Submit Guard:</strong> Highlighted "${esc(res.matchedLabel)}". Say or type <strong>"Confirm Submit"</strong> to submit!</div>`);
      speakJarvis('Safety check. Say confirm submit to submit.');
    } else {
      showToast(res.ok ? `Clicked "${res.matchedLabel}"` : res.reason);
      if (res.ok) speakJarvis(`Clicked ${res.matchedLabel}`);
    }
    return true;
  }

  return false;
}

function setMicBtnState(listening, label = null) {
  micListening = listening;
  const btn = document.getElementById('micCmdBtn');
  if (btn) {
    btn.textContent = label || (listening ? 'Listening…' : 'Mic Cmd');
    btn.classList.toggle('ctrl-active', listening);
  }
}

async function toggleJarvisMic() {
  if (micListening && activeMicStopFn) {
    activeMicStopFn();
    return;
  }
  if (window.speechSynthesis) window.speechSynthesis.cancel();

  try {
    const st = await window.copilotAPI.voiceStatus();
    if (!st.whisperReady) {
      showToast('Whisper engine missing — run setup first or type command.');
      return;
    }
    if (!st.enrolled) {
      openVoiceEnrollmentCard();
      speakJarvis('Please record 3 quick samples first so Jarvis responds only to your voice.');
      return;
    }

    setMicBtnState(true, 'Listening…');
    const clip = await captureVoiceClip({ maxMs: 5200, minSpeechMs: 450 });
    setMicBtnState(true, 'Verifying…');
    const res = await window.copilotAPI.voiceProcessAudio({ samples: clip });
    setMicBtnState(false);

    if (!res.authorized) {
      appendChatCard(`<div class="intel-risk"><strong>Voice Rejected (${res.similarityPct ?? 0}%):</strong> ${esc(res.reason)} — No action executed.</div>`);
      showToast(`Voice blocked: ${res.reason}`);
      return;
    }

    const transcript = (res.transcript || '').trim();
    if (!transcript) {
      showToast('Could not catch clear words — try speaking closer to mic.');
      return;
    }

    appendChatCard(`<div class="muted" style="font-size:11px;"><strong>Owner Voice (${res.similarityPct}%):</strong> "${esc(transcript)}"</div>`, 'user');
    let handled = await executeVoiceCommandText(transcript);
    if (!handled) {
      handled = await runVoiceActionPlan(transcript);
    }
    if (!handled) {
      const wordCount = transcript.split(/\s+/).filter(Boolean).length;
      const isClearQuestion = wordCount >= 6 || /^(what|how|why|when|where|can|explain|write|tell|help|check)\b/i.test(transcript);
      if (isClearQuestion) {
        const inp = document.getElementById('chatInput');
        if (inp) inp.value = transcript;
        await sendCopilotChat();
      } else {
        appendChatCard(`
          <div style="font-weight:600;color:#fbbf24;">Unclear command: "${esc(transcript)}"</div>
          <div class="muted" style="margin-top:4px;">Say e.g. <em>"Open LinkedIn and search AI Solutions in Dubai"</em> or tap:</div>
          <div class="quick-chips" style="margin-top:6px;">
            <button class="chip-btn" onclick="openPortalFromRail('naukri')">Naukri</button>
            <button class="chip-btn" onclick="openPortalFromRail('naukrigulf')">Naukrigulf</button>
            <button class="chip-btn" onclick="openPortalFromRail('linkedin')">LinkedIn</button>
            <button class="chip-btn" onclick="openPortalFromRail('gmail')">Gmail</button>
            <button class="chip-btn" onclick="runChatTextPrompt(${attrJson(transcript)})">Ask AI Chat</button>
          </div>
        `);
        speakJarvis('Command unclear. Please repeat.');
      }
    }
  } catch (err) {
    setMicBtnState(false);
    showToast('Mic error: ' + err.message);
  }
}

async function runChatTextPrompt(txt) {
  const inp = document.getElementById('chatInput');
  if (inp) inp.value = txt;
  await sendCopilotChat();
}

async function restoreAgentChatHistory() {
  const feed = document.getElementById('chatFeed');
  if (!feed || !window.copilotAPI.getChatHistory) return;
  try {
    const history = await window.copilotAPI.getChatHistory();
    if (!Array.isArray(history) || history.length === 0) return;
    history.slice(-6).forEach((turn) => {
      if (!turn?.content) return;
      const txt = String(turn.content).trim();
      if (/^Executed tool:/i.test(txt) || /^Wope on/i.test(txt)) return;
      if (turn.role === 'user') {
        const div = document.createElement('div');
        div.className = 'msg user';
        div.innerHTML = `${buildMsgHeaderHtml('You', turn.ts)}<div class="msg-body" style="white-space:pre-wrap;">${esc(txt)}</div>`;
        feed.appendChild(div);
      } else if (turn.role === 'assistant') {
        const rendered = window.MarkdownLite ? window.MarkdownLite.render(txt) : `<pre>${esc(txt)}</pre>`;
        const stopBanner = turn.partial && turn.stopMessage ? buildStopReasonBannerHtml('command', turn.stopReason, turn.stopMessage) : '';
        appendChatCard(`${buildMsgHeaderHtml('EdgeHire Command', turn.ts)}<div class="msg-body">${rendered}</div>${stopBanner}`, 'ai');
      }
    });
  } catch {}
}

async function executeAgentToolCall(tc, userMessage) {
  const name = tc?.function?.name;
  let args = tc?.function?.arguments || {};
  if (typeof args === 'string') {
    try { args = JSON.parse(args); } catch { args = {}; }
  }
  if (name === 'discover_jobs') {
    await triggerJobDiscovery(args.query || userMessage);
    return 'discover_jobs';
  }
  if (name === 'analyze_open_page') {
    await analyzeActiveJob();
    return 'analyze_open_page';
  }
  if (name === 'tailor_resume') {
    await tailorActiveResumeFromPortal();
    return 'tailor_resume';
  }
  if (name === 'autofill_open_form') {
    await runSmartAutofill();
    return 'autofill_open_form';
  }
  if (name === 'find_contacts') {
    if (args.company) {
      const inp = document.getElementById('outreachCompany');
      if (inp) inp.value = String(args.company);
    }
    findHiringContacts();
    return 'find_contacts';
  }
  if (name === 'company_xray') {
    await triggerCompanyXRay();
    return 'company_xray';
  }
  if (name === 'draft_gmail_email') {
    await openGmailEmailFlow({ company: args.company || '', to: args.to || '', purpose: userMessage, context: userMessage });
    return 'draft_gmail_email';
  }
  if (name === 'scan_portal_page') {
    await scanAndSaveCurrentPage();
    return 'scan_portal_page';
  }
  if (name === 'run_hr_blitz') {
    await runHrBlitzQueue();
    return 'run_hr_blitz';
  }
  if (name === 'scan_gmail_replies') {
    await scanGmailRepliesIntoCrm({ silent: false });
    return 'scan_gmail_replies';
  }
  if (name === 'fill_linkedin_dm') {
    await runLinkedInDmAndAttach({ userInstruction: userMessage });
    return 'fill_linkedin_dm';
  }
  if (name === 'generate_solution_brief') {
    await generateSolutionBriefForActive({ company: args.company || '', title: args.role || '' });
    return 'generate_solution_brief';
  }
  if (name === 'start_mock_interview') {
    await launchMockInterviewForContext({ company: args.company || 'ClearGrid', role: args.role || 'AI & Solutions Engineer' });
    return 'start_mock_interview';
  }
  if (name === 'check_form_mistakes') {
    await checkFormBeforeSubmit();
    return 'check_form_mistakes';
  }
  if (name === 'visual_check_form') {
    await runVisualFormInspect();
    return 'visual_check_form';
  }
  if (name === 'navigate_app') {
    if (args.portal) openPortalFromRail(String(args.portal).toLowerCase());
    else if (args.page) switchPage(String(args.page).toLowerCase());
    return 'navigate_app';
  }
  return null;
}

const QURAN_HOPE_VERSES = [
  { ref: 'Qur\'an 94:5–6', surah: 'Ash-Sharh', arabic: 'فَإِنَّ مَعَ الْعُسْرِ يُسْرًا', english: '"For indeed, with hardship [will be] ease. Indeed, with hardship [will be] ease."', reflection: 'Allah promised ease twice alongside every single hardship — never lose heart during a slow week.' },
  { ref: 'Qur\'an 65:2–3', surah: 'At-Talaq', arabic: 'وَمَن يَتَوَكَّلْ عَلَى اللَّهِ فَهُوَ حَسْبُهُ', english: '"Whoever fears Allah — He will make for him a way out, and provide for him from where he does not expect. Whoever relies upon Allah — He is sufficient for him."', reflection: 'Your rizq is written by Al-Razzaq; you bring sincere effort, and Allah opens unexpected doors.' },
  { ref: 'Qur\'an 2:286', surah: 'Al-Baqarah', arabic: 'لَا يُكَلِّفُ اللَّهُ نَفْسًا إِلَّا وُسْعَهَا', english: '"Allah does not charge a soul except [with that within] its capacity."', reflection: 'You are never placed in a test or interview beyond the strength Allah already placed inside you.' },
  { ref: 'Qur\'an 93:3–5', surah: 'Ad-Duha', arabic: 'وَلَسَوْفَ يُعْطِيكَ رَبُّكَ فَتَرْضَىٰ', english: '"Your Lord has not taken leave of you, nor has He detested you... And your Lord is going to give you, and you will be satisfied."', reflection: 'Delays are not rejection. Keep building calmly — satisfaction is coming.' },
  { ref: 'Qur\'an 3:159', surah: 'Al-Imran', arabic: 'فَإِذَا عَزَمْتَ فَتَوَكَّلْ عَلَى اللَّهِ', english: '"And when you have decided, then rely upon Allah. Indeed, Allah loves those who rely [upon Him]."', reflection: 'Overthinking drains peace. Weigh your options, pray Istikhara, decide, and leave the result to Allah.' },
  { ref: 'Qur\'an 12:87', surah: 'Yusuf', arabic: 'لَا تَيْأَسُوا مِن رَّوْحِ اللَّهِ', english: '"And despair not of relief from Allah. Indeed, no one despairs of relief from Allah except the disbelieving people."', reflection: 'Even when doors look locked, Yusuf went from a prison cell to stewardship by Allah\'s mercy.' },
  { ref: 'Qur\'an 13:28', surah: 'Ar-Ra\'d', arabic: 'أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ', english: '"Unquestionably, by the remembrance of Allah hearts are assured."', reflection: 'Pause for 30 seconds of dhikr before opening your applications or stepping into an interview.' },
  { ref: 'Qur\'an 2:216', surah: 'Al-Baqarah', arabic: 'وَعَسَىٰ أَن تَكْرَهُوا شَيْئًا وَهُوَ خَيْرٌ لَّكُمْ', english: '"Perhaps you hate a thing and it is good for you; and perhaps you love a thing and it is bad for you. And Allah knows, while you know not."', reflection: 'A missed role is often Allah redirecting you toward a healthier company, team, and rizq.' },
  { ref: 'Qur\'an 29:69', surah: 'Al-Ankabut', arabic: 'وَالَّذِينَ جَاهَدُوا فِينَا لَنَهْدِيَنَّهُمْ سُبُلَنَا', english: '"And those who strive for Us — We will surely guide them to Our ways. And indeed, Allah is with the doers of good."', reflection: 'Consistent honest striving invites Allah\'s direct guidance to the right path.' },
  { ref: 'Qur\'an 3:139', surah: 'Al-Imran', arabic: 'وَلَا تَهِنُوا وَلَا تَحْزَنُوا وَأَنتُمُ الْأَعْلَوْنَ', english: '"So do not weaken and do not grieve, and you will be superior if you are [true] believers."', reflection: 'Stand tall on your real skills and dignity — self-doubt is Shaytan\'s whisper, not reality.' },
  { ref: 'Qur\'an 20:25–26', surah: 'Taha', arabic: 'رَبِّ اشْرَحْ لِي صَدْرِي وَيَسِّرْ لِي أَمْرِي', english: '"My Lord, expand for me my breast [with assurance] and ease for me my task."', reflection: 'Say this du\'a of Musa (AS) before every recruiter call and coding interview.' },
  { ref: 'Qur\'an 11:88', surah: 'Hud', arabic: 'وَمَا تَوْفِيقِي إِلَّا بِاللَّهِ', english: '"And my success is not but through Allah. Upon Him I have relied, and to Him I return."', reflection: 'Tawfiq (true alignment and success) comes from Allah alone, not from stressful perfectionism.' },
  { ref: 'Qur\'an 14:7', surah: 'Ibrahim', arabic: 'لَئِن شَكَرْتُمْ لَأَزِيدَنَّكُمْ', english: '"If you are grateful, I will surely increase you [in favor]."', reflection: 'Being grateful for the interviews, skills, and roof you have today unlocks Barakah and increase.' },
  { ref: 'Qur\'an 2:153', surah: 'Al-Baqarah', arabic: 'إِنَّ اللَّهَ مَعَ الصَّابِرِينَ', english: '"O you who have believed, seek help through patience and prayer. Indeed, Allah is with the patient."', reflection: 'Patience in the job search is active worship when paired with Salah.' },
  { ref: 'Qur\'an 40:60', surah: 'Ghafir', arabic: 'ادْعُونِي أَسْتَجِبْ لَكُمْ', english: '"And your Lord says, \'Call upon Me; I will respond to you.\'"', reflection: 'Ask Allah specifically for halal, blessed work in Dubai that honors your growth and peace.' },
  { ref: 'Qur\'an 3:173', surah: 'Al-Imran', arabic: 'حَسْبُنَا اللَّهُ وَنِعْمَ الْوَكِيلُ', english: '"Sufficient for us is Allah, and [He is] the best Disposer of affairs."', reflection: 'Hand over every submitted CV to Al-Wakeel and rest your mind.' },
  { ref: 'Qur\'an 51:58', surah: 'Adh-Dhariyat', arabic: 'إِنَّ اللَّهَ هُوَ الرَّزَّاقُ ذُو الْقُوَّةِ الْمَتِينُ', english: '"Indeed, it is Allah who is the [continual] Provider, the firm possessor of strength."', reflection: 'Recruiters are only an avenue; Allah Himself sustains you.' },
  { ref: 'Qur\'an 39:53', surah: 'Az-Zumar', arabic: 'لَا تَقْنَطُوا مِن رَّحْمَةِ اللَّهِ', english: '"Do not despair of the mercy of Allah."', reflection: 'Never count yourself out — Allah\'s mercy covers every mistake and delay.' }
];

let quranVerseIdx = Math.floor(Math.random() * QURAN_HOPE_VERSES.length);
function renderCurrentQuranVerse() {
  const v = QURAN_HOPE_VERSES[quranVerseIdx % QURAN_HOPE_VERSES.length];
  const refEl = document.getElementById('quranRefLabel');
  const arEl = document.getElementById('quranArabicLabel');
  const enEl = document.getElementById('quranEnglishLabel');
  const barEl = document.getElementById('quranHopeBar');
  if (refEl) refEl.textContent = `${v.surah} (${v.ref.replace("Qur'an ", '')})`;
  if (arEl) arEl.textContent = v.arabic;
  if (enEl) enEl.textContent = v.english;
  if (barEl) barEl.title = `${v.ref} (${v.surah}): ${v.english}\n${v.reflection}`;
}

function advanceQuranVerse(manual = false) {
  quranVerseIdx = (quranVerseIdx + 1) % QURAN_HOPE_VERSES.length;
  renderCurrentQuranVerse();
  if (manual) showToast(`${QURAN_HOPE_VERSES[quranVerseIdx].ref} — ${QURAN_HOPE_VERSES[quranVerseIdx].surah}`);
}

function reflectCurrentQuranVerse() {
  const v = QURAN_HOPE_VERSES[quranVerseIdx % QURAN_HOPE_VERSES.length];
  switchPage('portals');
  switchSubtab('personal');
  const inp = document.getElementById('personalChatInput');
  if (inp) {
    inp.value = `Please reflect with me on ${v.ref} (${v.surah}): ${v.english} — how does this bring calm, perspective, and one steady step for my life and career today?`;
    sendPersonalChat();
  }
}

function toggleChatToolsDrawer(force) {
  const dr = document.getElementById('chatToolsDrawer');
  const btn = document.getElementById('chatToolsToggleBtn');
  if (!dr) return;
  const open = typeof force === 'boolean' ? force : !dr.classList.contains('open');
  dr.classList.toggle('open', open);
  if (btn) btn.classList.toggle('ctrl-active', open);
}

function askEmotionalGuidancePreset(kind) {
  switchPage('portals');
  switchSubtab('personal');
  const inp = document.getElementById('personalChatInput');
  if (!inp) return;
  if (kind === 'doubt') {
    inp.value = "I'm feeling self-doubt right now — like my ~3 years or rejections aren't enough. Calm me with Islamic perspective on rizq & tawakkul, remind me gently of my real growth, and give me one steady step for today.";
  } else if (kind === 'decision') {
    inp.value = "I have a hard decision on my mind right now and want Allah's guidance. Walk me through a calm Istikhara + practical reflection framework so I can decide peacefully without guilt or panic.";
  } else if (kind === 'stress') {
    inp.value = "I'm carrying a lot of stress and mental pressure right now. Help me slow down, breathe, find peace in remembrance of Allah, and reset my focus gently.";
  } else if (kind === 'gratitude') {
    inp.value = "Remind me of the real blessings, progress, and strengths I already have right now, and share a short grounding shukr reflection and du'a.";
  }
  sendPersonalChat();
}

function renderPersonalWelcome() {
  const feed = document.getElementById('personalChatFeed');
  if (!feed) return;
  const v = QURAN_HOPE_VERSES[quranVerseIdx % QURAN_HOPE_VERSES.length];
  const card = document.createElement('div');
  card.className = 'personal-welcome-card';
  card.innerHTML = `
    <div style="font-weight:600;color:#6ee7b7;font-size:13px;">Assalamu Alaikum, Mohamed</div>
    <div style="font-size:12px;color:#d1fae5;margin-top:4px;line-height:1.55;">
      This is your <strong>private Personal Companion</strong> — completely separate from job commands and portal tools. Talk freely about stress, decisions, family, faith, or gratitude.
    </div>
    <div style="margin-top:9px;padding-top:8px;border-top:1px solid rgba(52,211,153,0.18);">
      <div style="font-size:13.5px;color:#a7f3d0;direction:rtl;text-align:right;">${esc(v.arabic)}</div>
      <div style="font-size:11.5px;color:#ecfdf5;margin-top:3px;font-style:italic;">${esc(v.english)}</div>
      <div style="font-size:10.5px;color:#6ee7b7;margin-top:2px;">— ${esc(v.ref)} (${esc(v.surah)})</div>
    </div>`;
  feed.appendChild(card);
}

async function restorePersonalChatHistory() {
  const feed = document.getElementById('personalChatFeed');
  if (!feed) return;
  feed.innerHTML = '';
  renderPersonalWelcome();
  if (!window.copilotAPI.getPersonalChatHistory) return;
  try {
    const history = await window.copilotAPI.getPersonalChatHistory();
    if (!Array.isArray(history) || history.length === 0) return;
    history.slice(-12).forEach((turn) => {
      if (!turn?.content) return;
      const txt = String(turn.content).trim();
      if (turn.role === 'user') {
        const div = document.createElement('div');
        div.className = 'msg user';
        div.innerHTML = `${buildMsgHeaderHtml('You', turn.ts)}<div class="msg-body" style="white-space:pre-wrap;">${esc(txt)}</div>`;
        feed.appendChild(div);
      } else if (turn.role === 'assistant') {
        const div = document.createElement('div');
        div.className = 'msg ai';
        const rendered = window.MarkdownLite ? window.MarkdownLite.render(txt) : `<pre>${esc(txt)}</pre>`;
        const stopBanner = turn.partial && turn.stopMessage ? buildStopReasonBannerHtml('personal', turn.stopReason, turn.stopMessage) : '';
        div.innerHTML = `${buildMsgHeaderHtml('Personal Companion', turn.ts)}<div class="msg-body">${rendered}</div>${stopBanner}`;
        feed.appendChild(div);
      }
    });
    feed.scrollTop = feed.scrollHeight;
  } catch {}
}

function clearPersonalChat() {
  const feed = document.getElementById('personalChatFeed');
  if (feed) feed.innerHTML = '';
  if (window.copilotAPI.savePersonalChatHistory) {
    window.copilotAPI.savePersonalChatHistory([]).catch(() => {});
  }
  renderPersonalWelcome();
  showToast('Personal Companion reset cleanly.');
}

async function sendPersonalChat() {
  const inp = document.getElementById('personalChatInput');
  const feed = document.getElementById('personalChatFeed');
  if (!inp || !feed) return;
  const userMessage = (inp.value || '').trim();
  if (!userMessage) return;
  inp.value = '';
  lastChatPrompts.personal = userMessage;
  const sendTs = new Date().toISOString();

  const uDiv = document.createElement('div');
  uDiv.className = 'msg user';
  uDiv.innerHTML = `${buildMsgHeaderHtml('You', sendTs)}<div class="msg-body" style="white-space:pre-wrap;">${esc(userMessage)}</div>`;
  feed.appendChild(uDiv);
  feed.scrollTop = feed.scrollHeight;

  const aiDiv = document.createElement('div');
  aiDiv.className = 'msg ai';
  const bodyEl = document.createElement('div');
  bodyEl.className = 'msg-body';
  bodyEl.innerHTML = '<div style="display:flex;align-items:center;gap:8px;color:#a7f3d0;"><span class="eh-spinner" style="border-top-color:#34d399;border-color:rgba(52,211,153,0.22);"></span><span>Reflecting carefully…</span></div>';
  aiDiv.innerHTML = buildMsgHeaderHtml('Personal Companion', sendTs, 'Private');
  aiDiv.appendChild(bodyEl);
  feed.appendChild(aiDiv);
  feed.scrollTop = feed.scrollHeight;

  const requestId = `personal_${Date.now()}`;
  activeChatRequestIds.personal = requestId;
  setChatSendBtnStreaming('personal', true);
  let streamedText = '';
  const unsub = window.copilotAPI.onChatChunk(({ requestId: rid, text }) => {
    if (rid === requestId) {
      streamedText = text || streamedText;
      bodyEl.innerHTML = window.MarkdownLite ? window.MarkdownLite.render(text) : esc(text);
      feed.scrollTop = feed.scrollHeight;
    }
  });

  try {
    const res = await window.copilotAPI.chatStream({
      requestId,
      mode: 'personal',
      userMessage,
      activePageSummary: '',
      options: { model: selectedModel, preferCloud: useSmartCloud(true), geminiKey, controls: { ...aiControls, tone: 'coaching', purpose: 'guidance' }, enableTools: false }
    });
    const replyText = res.text || streamedText || '';
    const rendered = replyText
      ? (window.MarkdownLite ? window.MarkdownLite.render(replyText) : `<pre>${esc(replyText)}</pre>`)
      : '<span class="muted">No response received.</span>';
    const stopBanner = res.partial && res.stopMessage ? buildStopReasonBannerHtml('personal', res.stopReason, res.stopMessage) : '';
    const statusBadge = res.partial ? 'Stopped Early' : (res.provider === 'gemini-backup' ? 'Gemini' : 'Local');
    aiDiv.innerHTML = `${buildMsgHeaderHtml('Personal Companion', new Date().toISOString(), statusBadge)}<div class="msg-body">${rendered}</div>${stopBanner}<div class="msg-toolbar"><span>${esc(res.model || 'companion')}</span>${replyText ? `<button class="chip-btn" style="padding:2px 8px;font-size:10.5px;" onclick="copyText(${attrJson(replyText)},'Copied!')">Copy</button>` : ''}</div>`;
    refreshTelemetry();
  } catch (err) {
    const partialHtml = streamedText ? `<div class="msg-body">${window.MarkdownLite ? window.MarkdownLite.render(streamedText) : esc(streamedText)}</div>` : '';
    aiDiv.innerHTML = `${buildMsgHeaderHtml('Personal Companion', new Date().toISOString(), 'Interrupted')}${partialHtml}${buildStopReasonBannerHtml('personal', 'error', err.message || 'Connection interrupted.')}`;
  } finally {
    unsub();
    if (activeChatRequestIds.personal === requestId) activeChatRequestIds.personal = null;
    setChatSendBtnStreaming('personal', false);
    feed.scrollTop = feed.scrollHeight;
  }
}

async function tryDirectChatFeatureAction(msg) {
  const raw = String(msg || '').trim();
  const low = raw.toLowerCase();
  if (!low) return false;

  // 1. Explicit Email Address + mail context -> open Gmail Compose, fill To + Subject + Context Body
  const emailHit = raw.match(/\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/);
  if (emailHit && /\b(mail|email|gmail|send|write|reply|reach|contact|follow|apply|message|ask)\b/i.test(raw)) {
    await openGmailEmailFlow({ to: emailHit[0], purpose: raw, context: raw });
    return true;
  }

  // 2. LinkedIn DM intent (reads active LinkedIn chat thread + follows user's custom context)
  if (/\b(linkedin\s+(?:dm|message|chat)|fill\s+(?:this\s+|open\s+)?(?:linkedin\s+)?dm|draft\s+(?:this\s+|open\s+)?(?:linkedin\s+)?dm|message\s+(?:him|her|them|recruiter|hr)\b|reply\s+(?:in|on)\s+linkedin|write\s+in\s+(?:linkedin|chat)|attach\s+cv\s+to\s+dm)\b/i.test(raw)) {
    await runLinkedInDmAndAttach({ userInstruction: raw });
    return true;
  }

  // 3. Single-click JD Fit / Suit check
  if (/\b(scan\s+(?:this\s+|open\s+)?jd|analyze\s+(?:this\s+|open\s+)?jd|check\s+(?:this\s+)?(?:open\s+)?jd|does\s+this\s+(?:job|role|jd)\s+suit|should\s+i\s+apply|check\s+fit)\b/i.test(raw)) {
    await analyzeActiveJob();
    return true;
  }

  // 4. Autofill active form
  if (/\b(autofill|auto[- ]fill|fill\s+(?:this|the|open)\s+form)\b/i.test(raw)) {
    await autofillAndCheckPage();
    return true;
  }

  if (low.length > 110) return false;
  if (/^(run\s+)?hr\s*blitz\b/.test(low)) { await runHrBlitzQueue(); return true; }
  if (/^(scan|check)\s+gmail(\s+replies)?\b/.test(low)) { await scanGmailRepliesIntoCrm({ silent: false }); return true; }
  if (/^(create|generate|make)\s+(a\s+)?(week[- ]?1\s+)?solution\s+brief\b/.test(low)) { await generateSolutionBriefForActive(); return true; }
  if (/^(scan|save)\s+(this|current)?\s*page\b/.test(low)) { await scanAndSaveCurrentPage(); return true; }
  if (/^(tailor)\s+(my\s+)?(cv|resume)\b/.test(low)) { await tailorActiveResumeFromPortal(); return true; }
  if (/^(x-?ray|company\s+x-?ray)\b/.test(low)) { await triggerCompanyXRay(); return true; }
  if (/^(open|go\s+to)\s+saved(\s+jobs)?\b/.test(low)) { switchPage('saved'); return true; }
  if (/^(open|go\s+to)\s+mock\s*interview\b/.test(low)) { await loadMockInterviewPage(); switchPage('interview'); return true; }
  if (/mock\s+interview\s+(?:for|with)\s+(.+)$/i.test(low)) {
    const co = msg.match(/mock\s+interview\s+(?:for|with)\s+(.+)$/i)?.[1]?.trim() || 'ClearGrid';
    await launchMockInterviewForContext({ company: co, role: 'AI & Solutions Engineer' });
    return true;
  }
  if (/^(visual\s+check|check\s+visual)\b/.test(low)) { await runVisualFormInspect(); return true; }
  if (/^apply\s+next(\s+best)?\b/.test(low)) { await openNextQueuedJob(); return true; }
  return false;
}

async function sendCopilotChat() {
  const inp = document.getElementById('chatInput');
  const feed = document.getElementById('chatFeed');
  const userMessage = (inp.value || '').trim();
  if (!userMessage) return;
  inp.value = '';

  if (await executeVoiceCommandText(userMessage)) {
    return;
  }
  if (/^(?:goal\s*:|run\s+(?:autonomous\s+)?goal\b|handle\s+my\s+(?:morning|top|day)\b|plan\s+and\s+run\b)/i.test(userMessage)) {
    return runGoalLoop(userMessage.replace(/^goal\s*:\s*/i, '').trim() || userMessage);
  }
  if (await tryDirectChatFeatureAction(userMessage)) {
    return;
  }

  lastChatPrompts.command = userMessage;
  const sendTs = new Date().toISOString();

  const uDiv = document.createElement('div');
  uDiv.className = 'msg user';
  uDiv.innerHTML = `${buildMsgHeaderHtml('You', sendTs)}<div class="msg-body" style="white-space:pre-wrap;">${esc(userMessage)}</div>`;
  feed.appendChild(uDiv);
  feed.scrollTop = feed.scrollHeight;

  if (/^jarvis\b/i.test(userMessage) || isCompoundInstruction(userMessage)) {
    if (await runVoiceActionPlan(userMessage)) {
      return;
    }
  }

  if (/^(find|show)\s+(today'?s?\s+)?(companies|jobs|openings)\s*(to apply|in dubai|for me)?$/i.test(userMessage)) {
    return triggerJobDiscovery(userMessage);
  }

  clearTimeout(ambientTimer);
  const aiDiv = document.createElement('div');
  aiDiv.className = 'msg ai';
  const bodyEl = document.createElement('div');
  bodyEl.className = 'msg-body';
  bodyEl.innerHTML = '<div style="display:flex;align-items:center;gap:8px;color:#bfdbfe;"><span class="eh-spinner"></span><span>Processing command…</span></div>';
  aiDiv.innerHTML = buildMsgHeaderHtml('EdgeHire Command', sendTs, 'Live');
  aiDiv.appendChild(bodyEl);
  feed.appendChild(aiDiv);
  feed.scrollTop = feed.scrollHeight;

  let activeSummary = '';
  try {
    const page = await window.PortalBridge.extractPage(getActiveWebview());
    activeSummary = `${page.title} (${page.url})\n${page.text.slice(0, 1500)}`;
  } catch {}

  const requestId = `req_${Date.now()}`;
  activeChatRequestIds.command = requestId;
  setChatSendBtnStreaming('command', true);
  let gotFirstChunk = false;
  let streamedText = '';
  const slowNoticeTimer = setTimeout(() => {
    if (!gotFirstChunk) {
      bodyEl.innerHTML = '<div style="display:flex;align-items:center;gap:8px;color:#fde68a;"><span class="eh-spinner"></span><span>Warming up model in GPU VRAM / waiting on provider…</span></div>';
    }
  }, 4000);
  const unsub = window.copilotAPI.onChatChunk(({ requestId: rid, text }) => {
    if (rid === requestId) {
      gotFirstChunk = true;
      streamedText = text || streamedText;
      bodyEl.innerHTML = window.MarkdownLite ? window.MarkdownLite.render(text) : esc(text);
      feed.scrollTop = feed.scrollHeight;
    }
  });

  try {
    const res = await window.copilotAPI.chatStream({
      requestId,
      mode: 'command',
      userMessage,
      activePageSummary: activeSummary,
      options: { model: selectedModel, preferCloud: useSmartCloud(true), geminiKey, controls: aiControls, autonomyMode }
    });
    clearTimeout(slowNoticeTimer);
    const executedTools = [];
    if (Array.isArray(res.toolCalls) && res.toolCalls.length > 0) {
      for (const tc of res.toolCalls) {
        const ran = await executeAgentToolCall(tc, userMessage);
        if (ran) executedTools.push(ran);
      }
    }
    const toolTagsHtml = executedTools.length
      ? `<div style="margin-bottom:6px;display:flex;flex-wrap:wrap;gap:4px;">${executedTools.map((t) => `<span class="tool-action-tag">Action: ${esc(t)}</span>`).join('')}</div>`
      : '';
    const replyText = res.text || streamedText || (executedTools.length ? `Completed action: ${executedTools.join(', ')}.` : '');
    const rendered = replyText
      ? (window.MarkdownLite ? window.MarkdownLite.render(replyText) : `<pre>${esc(replyText)}</pre>`)
      : '<span class="muted">No response received.</span>';
    const stopBanner = res.partial && res.stopMessage ? buildStopReasonBannerHtml('command', res.stopReason, res.stopMessage) : '';
    const statusBadge = res.partial ? 'Stopped Early' : (res.provider === 'gemini-backup' ? 'Gemini' : 'Local');
    const speedTag = res.stats?.tokPerSec ? ` · ${res.stats.tokPerSec} tok/s` : '';
    aiDiv.innerHTML = `${buildMsgHeaderHtml('EdgeHire Command', new Date().toISOString(), statusBadge)}<div class="msg-body">${toolTagsHtml}${rendered}</div>${stopBanner}<div class="msg-toolbar"><span>${esc(res.model || '')} · ${esc(res.ragMode || '')}${esc(speedTag)}</span>${replyText ? `<button class="chip-btn" style="padding:2px 8px;font-size:10.5px;" onclick="copyText(${attrJson(replyText)},'Response copied!')">Copy</button>` : ''}</div>`;
    refreshTelemetry();
  } catch (err) {
    const partialHtml = streamedText ? `<div class="msg-body">${window.MarkdownLite ? window.MarkdownLite.render(streamedText) : esc(streamedText)}</div>` : '';
    aiDiv.innerHTML = `${buildMsgHeaderHtml('EdgeHire Command', new Date().toISOString(), 'Interrupted')}${partialHtml}${buildStopReasonBannerHtml('command', 'error', err.message || 'Connection interrupted.')}`;
  } finally {
    clearTimeout(slowNoticeTimer);
    unsub();
    if (activeChatRequestIds.command === requestId) activeChatRequestIds.command = null;
    setChatSendBtnStreaming('command', false);
    feed.scrollTop = feed.scrollHeight;
  }
}

// ===== RESUME STUDIO CONTROLLER =====
async function loadResumeStudio() {
  studioProfile = await window.copilotAPI.getProfile();
  if (!Array.isArray(studioProfile.skillGroups)) studioProfile.skillGroups = [];
  if (!Array.isArray(studioProfile.experience)) studioProfile.experience = [];
  if (!Array.isArray(studioProfile.projects)) studioProfile.projects = [];
  if (!Array.isArray(studioProfile.education)) studioProfile.education = [];

  const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ''; };
  setVal('st-name', studioProfile.name);
  setVal('st-headline', studioProfile.headline);
  setVal('st-location', studioProfile.location);
  setVal('st-phone', studioProfile.phone);
  setVal('st-email', studioProfile.email);
  setVal('st-linkedin', studioProfile.links?.linkedin);
  setVal('st-github', studioProfile.links?.github);
  setVal('st-portfolio', studioProfile.links?.portfolio);
  setVal('st-notice', studioProfile.preferences?.noticePeriod);
  setVal('st-salary', studioProfile.preferences?.expectedSalaryMonthly);
  setVal('st-summary', studioProfile.summary);

  ['st-name', 'st-headline', 'st-location', 'st-phone', 'st-email', 'st-linkedin', 'st-github', 'st-portfolio', 'st-notice', 'st-salary']
    .forEach((id) => {
      const el = document.getElementById(id);
      if (el && !el._boundPreview) {
        el._boundPreview = true;
        el.addEventListener('input', scheduleResumePreview);
      }
    });

  const activeName = (studioProfile.resumePath || '').split(/[\\/]/).pop() || 'Not set';
  const lbl = document.getElementById('activeResumeLabel');
  if (lbl) lbl.textContent = `Active PDF: ${activeName}`;

  renderStudioSkillGroups();
  renderStudioExperience();
  renderStudioProjects();
  renderStudioEducation();
  await refreshGeneratedPdfList();
  await refreshResumePreviewNow();
}

async function refreshGeneratedPdfList() {
  const sel = document.getElementById('generatedPdfSelect');
  if (!sel || !window.copilotAPI.listGeneratedPdfs) return;
  try {
    const data = await window.copilotAPI.listGeneratedPdfs();
    const active = data.activePath || '';
    const opts = [];
    if (active && !data.files.some((f) => f.path === active)) {
      opts.push(`<option value="${esc(active)}" selected>Master: ${esc(active.split(/[\\/]/).pop())}</option>`);
    }
    data.files.forEach((f) => {
      const selAttr = f.path === active ? 'selected' : '';
      opts.push(`<option value="${esc(f.path)}" ${selAttr}>${esc(f.name)} (${Math.round(f.sizeBytes / 1024)} KB)</option>`);
    });
    if (!opts.length) opts.push('<option value="">No exported PDFs yet</option>');
    sel.innerHTML = opts.join('');
  } catch {}
}

async function onSelectGeneratedPdf(filePath) {
  if (!filePath || !window.copilotAPI.setActivePdf) return;
  try {
    await window.copilotAPI.setActivePdf(filePath);
    if (studioProfile) studioProfile.resumePath = filePath;
    const lbl = document.getElementById('activeResumeLabel');
    if (lbl) lbl.textContent = `Active PDF: ${filePath.split(/[\\/]/).pop()}`;
    showToast(`Active resume set to ${filePath.split(/[\\/]/).pop()}`);
  } catch (err) {
    showToast('Switch error: ' + err.message);
  }
}

function collectStudioProfile() {
  const p = JSON.parse(JSON.stringify(studioProfile || {}));
  const val = (id) => (document.getElementById(id)?.value || '').trim();
  p.name = val('st-name');
  const parts = p.name.split(/\s+/);
  p.firstName = parts[0] || p.firstName || '';
  p.lastName = parts.slice(1).join(' ') || p.lastName || '';
  p.headline = val('st-headline');
  p.location = val('st-location');
  p.phone = val('st-phone');
  p.email = val('st-email');
  p.summary = val('st-summary');
  p.links = { ...(p.links || {}), linkedin: val('st-linkedin'), github: val('st-github'), portfolio: val('st-portfolio') };
  p.preferences = { ...(p.preferences || {}), noticePeriod: val('st-notice'), expectedSalaryMonthly: val('st-salary') };

  p.skillGroups = [...document.querySelectorAll('#st-skills-list .studio-item-box')].map((row) => ({
    category: row.querySelector('.sk-cat').value.trim(),
    items: row.querySelector('.sk-items').value.trim()
  })).filter((g) => g.category || g.items);

  p.experience = [...document.querySelectorAll('#st-exp-list .studio-item-box')].map((row, i) => ({
    ...(p.experience[i] || {}),
    company: row.querySelector('.exp-co').value.trim(),
    role: row.querySelector('.exp-role').value.trim(),
    period: row.querySelector('.exp-period').value.trim(),
    location: row.querySelector('.exp-loc').value.trim(),
    highlights: row.querySelector('.exp-bullets').value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  }));

  p.projects = [...document.querySelectorAll('#st-proj-list .studio-item-box')].map((row) => ({
    name: row.querySelector('.pr-name').value.trim(),
    stack: row.querySelector('.pr-stack').value.trim(),
    description: row.querySelector('.pr-desc').value.trim()
  })).filter((x) => x.name);

  p.education = [...document.querySelectorAll('#st-edu-list .studio-item-box')].map((row, i) => ({
    ...(p.education[i] || {}),
    school: row.querySelector('.ed-school').value.trim(),
    degree: row.querySelector('.ed-degree').value.trim(),
    faculty: row.querySelector('.ed-faculty').value.trim(),
    period: row.querySelector('.ed-period').value.trim()
  }));

  studioProfile = p;
  return p;
}

function renderStudioSkillGroups() {
  const box = document.getElementById('st-skills-list');
  box.innerHTML = (studioProfile.skillGroups || []).map((g, i) => `
    <div class="studio-item-box">
      <div class="studio-item-head">
        <input class="studio-input sk-cat" value="${esc(g.category)}" placeholder="Category" oninput="scheduleResumePreview()">
        <button class="icon-btn" onclick="moveSkillGroupTop(${i})" title="Move to top">▲</button>
        <button class="icon-btn" onclick="removeStudioItem('skillGroups',${i})">✕</button>
      </div>
      <textarea class="studio-textarea sk-items" rows="2" oninput="scheduleResumePreview()">${esc(g.items)}</textarea>
    </div>`).join('');
}

function renderStudioExperience() {
  const box = document.getElementById('st-exp-list');
  box.innerHTML = (studioProfile.experience || []).map((e, i) => `
    <div class="studio-item-box">
      <div class="studio-item-head">
        <strong style="font-size:11.5px;color:#38bdf8;">Role ${i + 1}</strong>
        <button class="icon-btn" onclick="removeStudioItem('experience',${i})">✕ Remove</button>
      </div>
      <div class="studio-grid-2">
        <input class="studio-input exp-co" value="${esc(e.company)}" placeholder="Company" oninput="scheduleResumePreview()">
        <input class="studio-input exp-role" value="${esc(e.role)}" placeholder="Job Title" oninput="scheduleResumePreview()">
        <input class="studio-input exp-period" value="${esc(e.period)}" placeholder="Period (e.g. 04/2024 – 11/2026)" oninput="scheduleResumePreview()">
        <input class="studio-input exp-loc" value="${esc(e.location)}" placeholder="Location" oninput="scheduleResumePreview()">
      </div>
      <label class="muted" style="font-size:11px;">Bullet points (1 per line):</label>
      <textarea class="studio-textarea exp-bullets" rows="5" oninput="scheduleResumePreview()">${esc((e.highlights || []).join('\n'))}</textarea>
    </div>`).join('');
}

function renderStudioProjects() {
  const box = document.getElementById('st-proj-list');
  box.innerHTML = (studioProfile.projects || []).map((p, i) => `
    <div class="studio-item-box">
      <div class="studio-item-head">
        <input class="studio-input pr-name" value="${esc(p.name)}" placeholder="Project Name" oninput="scheduleResumePreview()">
        <button class="icon-btn" onclick="removeStudioItem('projects',${i})">✕</button>
      </div>
      <input class="studio-input pr-stack" value="${esc(p.stack)}" placeholder="Tech stack / link" oninput="scheduleResumePreview()">
      <textarea class="studio-textarea pr-desc" rows="2" oninput="scheduleResumePreview()">${esc(p.description)}</textarea>
    </div>`).join('');
}

function renderStudioEducation() {
  const box = document.getElementById('st-edu-list');
  box.innerHTML = (studioProfile.education || []).map((ed, i) => `
    <div class="studio-item-box">
      <div class="studio-item-head">
        <strong style="font-size:11.5px;color:#38bdf8;">Degree ${i + 1}</strong>
        <button class="icon-btn" onclick="removeStudioItem('education',${i})">✕</button>
      </div>
      <div class="studio-grid-2">
        <input class="studio-input ed-school" value="${esc(ed.school)}" placeholder="University / School" oninput="scheduleResumePreview()">
        <input class="studio-input ed-degree" value="${esc(ed.degree)}" placeholder="Degree" oninput="scheduleResumePreview()">
        <input class="studio-input ed-faculty" value="${esc(ed.faculty)}" placeholder="Faculty / Major" oninput="scheduleResumePreview()">
        <input class="studio-input ed-period" value="${esc(ed.period)}" placeholder="2020 – 2024" oninput="scheduleResumePreview()">
      </div>
    </div>`).join('');
}

function addStudioSkillGroup() { collectStudioProfile(); studioProfile.skillGroups.push({ category: 'New Category', items: '' }); renderStudioSkillGroups(); scheduleResumePreview(); }
function addStudioExperience() { collectStudioProfile(); studioProfile.experience.push({ company: '', role: '', period: '', location: '', highlights: [] }); renderStudioExperience(); scheduleResumePreview(); }
function addStudioProject() { collectStudioProfile(); studioProfile.projects.push({ name: '', stack: '', description: '' }); renderStudioProjects(); scheduleResumePreview(); }
function addStudioEducation() { collectStudioProfile(); studioProfile.education.push({ school: '', degree: '', faculty: '', period: '' }); renderStudioEducation(); scheduleResumePreview(); }
function removeStudioItem(key, idx) {
  collectStudioProfile();
  studioProfile[key].splice(idx, 1);
  if (key === 'skillGroups') renderStudioSkillGroups();
  if (key === 'experience') renderStudioExperience();
  if (key === 'projects') renderStudioProjects();
  if (key === 'education') renderStudioEducation();
  scheduleResumePreview();
}
function moveSkillGroupTop(idx) {
  collectStudioProfile();
  if (idx > 0 && idx < studioProfile.skillGroups.length) {
    const [picked] = studioProfile.skillGroups.splice(idx, 1);
    studioProfile.skillGroups.unshift(picked);
    renderStudioSkillGroups();
    scheduleResumePreview();
  }
}

function scheduleResumePreview() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(refreshResumePreviewNow, 220);
}

async function refreshResumePreviewNow() {
  const frame = document.getElementById('resumePreviewFrame');
  if (!frame) return;
  const current = collectStudioProfile();
  const tpl = document.getElementById('resumeTemplateSelect')?.value || selectedResumeTemplate || 'consulting';
  const html = await window.copilotAPI.renderResumeHtml(current, { template: tpl });
  frame.srcdoc = html;
}

async function saveStudioProfile(syncRag = true) {
  const updated = collectStudioProfile();
  await window.copilotAPI.saveProfile(updated);
  if (syncRag) {
    const res = await window.copilotAPI.ragSync(true);
    showToast(`Saved profile & embedded ${res.embeddedCount}/${res.totalChunks} RAG vectors!`);
  } else {
    showToast('Profile saved!');
  }
}

async function exportAndActivateResumePdf() {
  const btn = document.getElementById('exportPdfBtn');
  btn.disabled = true;
  btn.textContent = 'Generating…';
  try {
    const updated = collectStudioProfile();
    const fileName = document.getElementById('pdfFileNameInput')?.value.trim() || 'Mohamed_Thawfeeq_Resume';
    const tpl = document.getElementById('resumeTemplateSelect')?.value || selectedResumeTemplate || 'consulting';
    const res = await window.copilotAPI.exportResumePdf({ profileInput: updated, fileName, template: tpl, setAsActive: true });
    studioProfile.resumePath = res.filePath;
    const lbl = document.getElementById('activeResumeLabel');
    if (lbl) lbl.textContent = `Active PDF: ${res.filePath.split(/[\\/]/).pop()} (${Math.round(res.sizeBytes / 1024)} KB)`;
    await refreshGeneratedPdfList();
    showToast(`Exported & activated ${res.filePath.split(/[\\/]/).pop()} for Autofill!`);
  } catch (err) {
    showToast('PDF export error: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Export PDF & Use';
  }
}

async function downloadCommonResumePdf() {
  const btn = document.getElementById('downloadCommonPdfBtn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Preparing…';
  }
  try {
    const tpl = document.getElementById('resumeTemplateSelect')?.value || selectedResumeTemplate || 'consulting';
    const res = await window.copilotAPI.downloadCommonResume({ template: tpl, setAsActive: false });
    await refreshGeneratedPdfList();
    if (res?.saved && res.filePath) {
      showToast(`Saved Common Resume PDF (${Math.round((res.sizeBytes || 0) / 1024)} KB) — ready to share!`);
    } else if (res?.canceled) {
      showToast('Common Resume refreshed in generated/Mohamed_Thawfeeq_Resume.pdf');
    }
  } catch (err) {
    showToast('Common Resume download error: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Download Common PDF';
    }
  }
}

async function openActivePdfInFolder() {
  const pathToOpen = studioProfile?.resumePath || (await window.copilotAPI.getProfile()).resumePath;
  const ok = await window.copilotAPI.showResumeFile(pathToOpen);
  if (!ok) showToast('Generate or set a PDF first.');
}

async function tailorActiveResumeFromPortal() {
  switchPage('resume');
  await loadResumeStudio();
  await tailorResumeToOpenJob();
}

function renderAtsCoverageCard(ats) {
  const card = document.getElementById('atsCoverageCard');
  if (!card) return;
  if (!ats || typeof ats.scorePct !== 'number') {
    card.style.display = 'none';
    card.innerHTML = '';
    return;
  }
  const matchedHtml = (ats.matched || []).map((k) => `<span class="ats-chip match">+ ${esc(k)}</span>`).join('');
  const missingHtml = (ats.missing || []).map((k) => `<span class="ats-chip miss">? ${esc(k)}</span>`).join('');
  card.style.display = 'flex';
  card.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
      <strong style="font-size:12.5px;color:#eceef2;">ATS Keyword Coverage</strong>
      <span class="score-badge">${ats.scorePct}% (${ats.matched.length}/${ats.totalJdKeywords} JD terms)</span>
    </div>
    <div style="font-size:11px;" class="muted">Matched in your verified CV:</div>
    <div class="ats-chip-row">${matchedHtml || '<span class="muted">No specific stack tags detected</span>'}</div>
    ${ats.missing?.length ? `<div style="font-size:11px;margin-top:4px;" class="muted">Missing from CV (add ONLY if genuinely true):</div><div class="ats-chip-row">${missingHtml}</div>` : ''}`;
}

async function tailorResumeToOpenJob() {
  const btn = document.getElementById('tailorResumeBtn');
  btn.disabled = true;
  btn.textContent = 'Tailoring…';
  try {
    const page = await window.PortalBridge.extractPage(getActiveWebview());
    if (!page?.text || page.text.length < 60) {
      showToast('Open a specific job posting on the left tab first.');
      return;
    }
    masterResumeSnapshot = JSON.parse(JSON.stringify(collectStudioProfile()));
    const res = await window.copilotAPI.tailorResume({
      jobData: page,
      options: { model: selectedModel, preferCloud, geminiKey }
    });
    const t = res.tailored || {};
    if (t.headline) document.getElementById('st-headline').value = t.headline;
    if (t.summary) document.getElementById('st-summary').value = t.summary;
    if (t.primarySkillCategory && studioProfile?.skillGroups?.length) {
      const idx = studioProfile.skillGroups.findIndex((g) => g.category.toLowerCase().includes(t.primarySkillCategory.toLowerCase()));
      if (idx > 0) moveSkillGroupTop(idx);
    }
    if (Array.isArray(t.bulletOrder) && studioProfile?.experience?.[0]?.highlights?.length) {
      const origBullets = studioProfile.experience[0].highlights;
      if (t.bulletOrder.length === origBullets.length) {
        studioProfile.experience[0].highlights = t.bulletOrder.map((idx) => origBullets[idx]);
        renderStudioExperience();
      }
    }
    renderAtsCoverageCard(res.atsCoverage);
    const safeRole = (page.title || 'Tailored').split(/[-|@]/)[0].trim().replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 26);
    const fnEl = document.getElementById('pdfFileNameInput');
    if (fnEl && safeRole) fnEl.value = `Mohamed_Thawfeeq_${safeRole}`;
    const undoBtn = document.getElementById('undoTailorBtn');
    if (undoBtn) undoBtn.style.display = 'inline-flex';
    await refreshResumePreviewNow();
    showToast(`Tailored CV & bullet order (${res.atsCoverage?.scorePct ?? '--'}% ATS match)!`);
  } catch (err) {
    showToast('Tailor error: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Tailor to Open Job';
  }
}

async function undoResumeTailor() {
  if (!masterResumeSnapshot) return;
  studioProfile = JSON.parse(JSON.stringify(masterResumeSnapshot));
  masterResumeSnapshot = null;
  document.getElementById('st-headline').value = studioProfile.headline || '';
  document.getElementById('st-summary').value = studioProfile.summary || '';
  renderStudioSkillGroups();
  renderStudioExperience();
  renderAtsCoverageCard(null);
  const fnEl = document.getElementById('pdfFileNameInput');
  if (fnEl) fnEl.value = 'Mohamed_Thawfeeq_Resume';
  const undoBtn = document.getElementById('undoTailorBtn');
  if (undoBtn) undoBtn.style.display = 'none';
  await refreshResumePreviewNow();
  showToast('Restored pre-tailor Master CV');
}

async function launchPlaywrightSpaAssist() {
  const wv = getActiveWebview();
  const url = (wv?.getURL?.() || document.getElementById('urlInput')?.value || '').trim();
  if (!url || !/^https?:\/\//i.test(url)) {
    showToast('Open an application page URL first.');
    return;
  }
  const btn = document.getElementById('playwrightSpaBtn');
  if (btn) btn.disabled = true;
  showToast('Opening Playwright SPA browser window & attaching CV…');
  try {
    const res = await window.copilotAPI.playwrightAssist({
      url,
      answers: Array.isArray(scannedQuestions) ? scannedQuestions : []
    });
    showToast(`Playwright ready (${res.browser}): filled ${res.filledCount}/${res.inspectedCount} fields${res.resumeAttached ? ' + CV attached!' : ''}`);
  } catch (err) {
    showToast('Playwright SPA error: ' + err.message);
  } finally {
    if (btn) btn.disabled = false;
  }
}
window.launchPlaywrightSpaAssist = launchPlaywrightSpaAssist;

async function refreshTelemetry() {
  if (!window.copilotAPI.getTelemetry) return;
  try {
    const t = await window.copilotAPI.getTelemetry();
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('tel-tok', t.inference?.lastTokPerSec ? `${t.inference.lastTokPerSec} tok/s` : 'Ready');
    const ragModeLabel = t.rag?.lanceDbActive ? `LanceDB · ${t.rag?.lastLatencyMs ?? 0}ms` : (t.rag?.lastLatencyMs !== null ? `${t.rag.lastLatencyMs} ms` : 'Ready');
    set('tel-rag', ragModeLabel);
    set('tel-breaker', t.inference?.breakerState || 'CLOSED');
    const cloudTotal = (t.inference?.totalCloudCalls || 0) || (t.inference?.totalCloudFallbacks || 0);
    set('tel-calls', `${t.inference?.totalLocalCalls || 0} / ${cloudTotal}`);
    if (t.tavily) {
      set('tel-tavily', `${t.tavily.dailyUsed || 0}/${t.tavily.dailyCap || 30}d · ${t.tavily.monthlyUsed || 0}/${t.tavily.monthlyCap || 950}m (${t.tavily.totalSavedByCache || 0} cached)`);
    }
    if (t.rag?.embedModel) {
      set('tel-rag-model', `${t.rag.embedModel}${t.inference?.lastModel ? ` · ${t.inference.lastModel}` : ''}`);
    }
  } catch {}
}

// ===== CRM & RAG INSPECTORS =====
async function ingestDailyDigest() {
  const txt = document.getElementById('digestInput').value.trim();
  if (!txt) return showToast('Paste job alert text or URLs first.');
  const btn = document.getElementById('ingestBtn');
  btn.disabled = true;
  btn.textContent = '🧠 Scoring…';
  try {
    const res = await window.copilotAPI.ingestDigest(txt);
    showToast(`Added & scored ${res.addedCount} jobs!`);
    document.getElementById('digestInput').value = '';
    loadCRM();
  } catch (err) {
    showToast('Digest error: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '🧠 Parse & Score with Local AI';
  }
}

let activeQueueStatusFilter = 'to_apply';
let queueFastSort = false;
let activeCrmStatusFilter = 'all';

function setQueuePortalFilter(portalKey) {
  activeQueuePortalFilter = portalKey || 'all';
  loadSavedJobsPage();
}

function setQueueStatusFilter(stKey) {
  activeQueueStatusFilter = stKey || 'to_apply';
  loadSavedJobsPage();
}

function toggleQueueFastSort() {
  queueFastSort = !queueFastSort;
  const btn = document.getElementById('qFastSortBtn');
  if (btn) {
    btn.classList.toggle('ctrl-active', queueFastSort);
    btn.textContent = queueFastSort ? 'Fast High-Odds: ON' : 'Fast High-Odds: OFF';
  }
  loadSavedJobsPage();
}

function setCrmFilter(fKey) {
  activeCrmStatusFilter = fKey || 'all';
  loadCRM();
}

function setQueueTierFilter(tierKey) {
  activeQueueTierFilter = tierKey || 'all';
  const map = {
    all: 'qTierAllBtn',
    apply_only: 'qTierApplyBtn',
    sniper: 'qTierSniperBtn',
    best: 'qTierBestBtn',
    stretch: 'qTierStretchBtn',
    review: 'qTierReviewBtn',
    skip_only: 'qTierSkipBtn'
  };
  Object.entries(map).forEach(([k, id]) => {
    document.getElementById(id)?.classList.toggle('ctrl-active', activeQueueTierFilter === k);
  });
  loadSavedJobsPage();
}

let sniperBatchRunning = false;
let sniperBatchStopRequested = false;

function stopSniperBatchScan() {
  if (!sniperBatchRunning) return;
  sniperBatchStopRequested = true;
  const curEl = document.getElementById('sniperBatchCurrent');
  if (curEl) curEl.textContent = 'Stopping after current job finishes…';
}

function updateSniperBatchUi({ show = true, done = 0, total = 0, applyCount = 0, stretchCount = 0, skipCount = 0, noJdCount = 0, currentText = '', spinning = true, btnText = 'Stop Scan' } = {}) {
  const panel = document.getElementById('sniperBatchPanel');
  if (panel) panel.style.display = show ? 'block' : 'none';
  const spinner = document.getElementById('sniperBatchSpinner');
  if (spinner) spinner.style.display = spinning ? 'inline-block' : 'none';
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  const countEl = document.getElementById('sniperBatchCount');
  const pctEl = document.getElementById('sniperBatchPct');
  const fillEl = document.getElementById('sniperBatchFill');
  const statsEl = document.getElementById('sniperBatchStats');
  const curEl = document.getElementById('sniperBatchCurrent');
  const stopBtn = document.getElementById('sniperBatchStopBtn');
  if (countEl) countEl.textContent = `${done} / ${total} completed`;
  if (pctEl) pctEl.textContent = `${pct}%`;
  if (fillEl) fillEl.style.width = `${pct}%`;
  if (statsEl) statsEl.textContent = `Top Chance: ${applyCount} · Stretch: ${stretchCount} · Removed: ${skipCount}${noJdCount ? ` · Retry: ${noJdCount}` : ''}`;
  if (curEl && currentText) curEl.textContent = currentText;
  if (stopBtn) {
    stopBtn.textContent = btnText;
    stopBtn.style.display = spinning ? 'inline-flex' : 'none';
  }
}

async function runSniperBatchScan({ forceRescan = false } = {}) {
  if (sniperBatchRunning) return showToast('Sniper Batch Scan is already running.');
  const [allJobs, appliedApps] = await Promise.all([
    window.copilotAPI.getJobsQueue(),
    window.copilotAPI.getApplications().catch(() => [])
  ]);

  const cleanExactCo = (s) => String(s || '')
    .toLowerCase()
    .replace(/\b(llc|inc|ltd|limited|corp|corporation|group|dmcc|fzco|fze|w\.?l\.?l\.?|pjsc|technologies|technology|solutions|services|co|pvt)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const cleanExactRole = (s) => String(s || '')
    .toLowerCase()
    .replace(/\([^)]{1,24}\)/g, ' ')
    .replace(/\s*[-–|•]\s*(?:dubai|uae|abu\s*dhabi|sharjah|ajman|remote|hybrid|on-?site).*$/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const appliedUrlKeys = new Set();
  const appliedRoleSigs = new Set();
  for (const app of (appliedApps || [])) {
    const uk = normalizeCardJobKey(app.url || '', app.company || '', app.role || '');
    if (uk && /^https?:\/\//i.test(app.url || '')) appliedUrlKeys.add(uk);
    const co = cleanExactCo(app.company);
    const rl = cleanExactRole(app.role || app.title);
    if (co.length >= 2 && rl.length >= 4) appliedRoleSigs.add(`${co}::${rl}`);
  }
  const isJobAlreadyApplied = (j) => {
    const u = j.applyUrl || j.jobUrl || j.url || '';
    const uk = normalizeCardJobKey(u, j.company || '', j.title || '');
    if (uk && /^https?:\/\//i.test(u) && appliedUrlKeys.has(uk)) return true;
    const co = cleanExactCo(j.company);
    const rl = cleanExactRole(j.title || j.role);
    return Boolean(co.length >= 2 && rl.length >= 4 && appliedRoleSigs.has(`${co}::${rl}`));
  };

  // Strip already-applied items from Saved Jobs immediately so we never re-scan them
  let preRemovedApplied = 0;
  const remainingQueue = [];
  for (const j of (allJobs || [])) {
    if (!['applied', 'contacted', 'not_found', 'skipped'].includes(j.status) && isJobAlreadyApplied(j)) {
      preRemovedApplied += 1;
      continue;
    }
    remainingQueue.push(j);
  }
  if (preRemovedApplied > 0) {
    await window.copilotAPI.saveJobsQueue(remainingQueue);
    await updateScannedQueueBadge();
    loadSavedJobsPage();
  }

  const candidates = remainingQueue.filter((j) =>
    !['applied', 'contacted', 'not_found', 'skipped'].includes(j.status) &&
    !isSavedJobStale(j) &&
    (forceRescan || !j.jdScannedAt || j.jdVerdict === 'RETRY') &&
    Boolean(j.applyUrl || j.jobUrl || j.url || (j.description && j.description.length >= 50))
  );
  if (!candidates.length) {
    showToast(preRemovedApplied > 0
      ? `Removed ${preRemovedApplied} already-applied job(s). All other fresh jobs are already scanned!`
      : 'All fresh saved jobs are already JD-scanned! Use Top Chance (APPLY) filter to apply.');
    setQueueTierFilter('apply_only');
    return;
  }

  const wv = document.getElementById('wv-custom');
  if (!wv) return showToast('Background scanner view unavailable.');
  if (!wv.getAttribute('src') || wv.getAttribute('src') === 'about:blank') {
    wv.setAttribute('src', 'about:blank');
    await new Promise((r) => setTimeout(r, 350));
  }

  sniperBatchRunning = true;
  sniperBatchStopRequested = false;
  const startBtn = document.getElementById('sniperBatchScanBtn');
  if (startBtn) { startBtn.disabled = true; startBtn.textContent = 'Scanning…'; }

  let applyCount = 0;
  let stretchCount = 0;
  let skipCount = 0;
  let noJdCount = 0;
  let done = 0;
  const total = candidates.length;

  updateSniperBatchUi({
    show: true,
    done: 0,
    total,
    applyCount,
    stretchCount,
    skipCount,
    noJdCount,
    spinning: true,
    currentText: `Starting Sniper Batch Scan across ${total} saved job(s)…`
  });

  try {
    for (let i = 0; i < total; i++) {
      if (sniperBatchStopRequested) break;
      const job = candidates[i];
      const targetUrl = job.applyUrl || job.jobUrl || job.url || '';
      const label = `${job.title || 'Role'} @ ${job.company || job.portal || 'Company'} (${job.portal || 'Web'})`;

      updateSniperBatchUi({
        show: true,
        done,
        total,
        applyCount,
        stretchCount,
        skipCount,
        noJdCount,
        spinning: true,
        currentText: `Scanning (${i + 1}/${total}): ${label}`
      });

      let page = null;
      try {
        if (targetUrl && /^https?:\/\//i.test(targetUrl)) {
          if (typeof wv.loadURL === 'function') {
            await Promise.resolve(wv.loadURL(targetUrl)).catch(() => wv.setAttribute('src', targetUrl));
          } else {
            wv.setAttribute('src', targetUrl);
          }
          await waitForWebviewIdle(wv, 7500);
          await new Promise((r) => setTimeout(r, /linkedin\.com|naukrigulf\.com/i.test(targetUrl) ? 1350 : 950));
          page = await window.PortalBridge.extractPage(wv).catch(() => null);
          if ((!page?.text || page.text.trim().length < 60) && /linkedin\.com|naukrigulf\.com/i.test(targetUrl)) {
            await new Promise((r) => setTimeout(r, 1500));
            page = await window.PortalBridge.extractPage(wv).catch(() => null);
          }
        }
      } catch {}

      if ((!page?.text || page.text.trim().length < 60) && (job.description || job.snippet || '').trim().length >= 50) {
        page = {
          title: job.title || '',
          url: targetUrl,
          activeCompany: job.company || '',
          activeRole: job.title || '',
          text: job.description || job.snippet || ''
        };
      }

      if (!page?.text || page.text.trim().length < 60) {
        noJdCount += 1;
        await updateQueuedJobStatus(
          { id: job.id, url: targetUrl, company: job.company, role: job.title },
          null,
          { jdReason: 'Could not read JD automatically — click card to inspect manually' }
        );
      } else {
        try {
          const shield = evaluateJobShield(page.text, page.activeCompany || job.company || '', page.activeRole || job.title || page.title || '', job.probabilityScore ?? job.score ?? 80);
          const res = await window.copilotAPI.analyzeJob(page, { model: selectedModel, preferCloud: useSmartCloud(true), geminiKey });
          const a = res?.analysis || {};
          const isFallback = Boolean(res?.meta?.isFallback || a._isFallback || a.verdict === 'AI Retry Needed');
          if (isFallback) {
            noJdCount += 1;
            const errNote = String(res?.meta?.error || (a.gapsOrRisks || [])[0] || 'AI timeout or invalid JSON').slice(0, 120);
            await updateQueuedJobStatus(
              { id: job.id, url: targetUrl, company: job.company, role: job.title },
              null,
              {
                jdVerdict: 'RETRY',
                jdReason: `Retry needed: ${errNote}`,
                jdScannedAt: ''
              }
            );
          } else {
            const aiScore = Number(a.score ?? shield.honestScore ?? 70);
            const blendedScore = shield.checked && Number.isFinite(shield.honestScore)
              ? Math.round((aiScore + shield.honestScore) / 2)
              : aiScore;
            const hasHardTrap = Boolean(shield.skipRecommended || (shield.warnings || []).some((w) => /emirati|30\+|india|strict seniority|language|mismatch|already applied to this exact role/i.test(w)));
            const isApply = !hasHardTrap && blendedScore >= 72 && a.suitYou !== false;
            const isStretch = !isApply && !hasHardTrap && blendedScore >= 55;
            const verdict = isApply ? 'APPLY' : (isStretch ? 'STRETCH' : 'SKIP');
            const aiStrengths = Array.isArray(a.matchingStrengths) ? a.matchingStrengths.filter((s) => s && String(s).trim().length > 6) : [];
            const matchedSkillStr = Array.isArray(shield.matched) && shield.matched.length ? `Matched skills: ${shield.matched.slice(0, 4).join(', ')}` : '';
            const bestApplyWhy = aiStrengths[0] || a.pitchAngle || matchedSkillStr || 'Strong fit with ~3 yr GCC AI/Full-Stack profile.';
            const whyRisk = [...(shield.warnings || []), ...(a.gapsOrRisks || [])].filter(Boolean);
            const reason = isApply
              ? `Apply (${blendedScore}%): ${bestApplyWhy}`
              : (isStretch
                ? `Stretch (${blendedScore}%): ${whyRisk[0] || 'Minor gap — tailor CV if applying.'}`
                : `Skip (${blendedScore}%): ${whyRisk[0] || 'Low match or hard trap detected.'}`);

            if (verdict === 'APPLY') {
              applyCount += 1;
            } else if (verdict === 'STRETCH') {
              stretchCount += 1;
            } else {
              skipCount += 1;
              // Remove confirmed non-match jobs straight out of Saved Jobs so only real chances remain
              const curQueue = await window.copilotAPI.getJobsQueue();
              const filteredQueue = (curQueue || []).filter((x) => x.id !== job.id);
              await window.copilotAPI.saveJobsQueue(filteredQueue);
              await updateScannedQueueBadge();
            }

            if (verdict !== 'SKIP') {
              await updateQueuedJobStatus(
                { id: job.id, url: targetUrl, company: job.company, role: job.title },
                null,
                {
                  probabilityScore: blendedScore,
                  score: blendedScore,
                  jdVerdict: verdict,
                  jdReason: reason,
                  jdScannedAt: new Date().toISOString(),
                  fitTier: isApply ? 'best' : 'stretch',
                  isSniper90: isApply && blendedScore >= 88 && !hasHardTrap
                }
              );
            }
          }
        } catch {
          noJdCount += 1;
        }
      }

      done += 1;
      updateSniperBatchUi({
        show: true,
        done,
        total,
        applyCount,
        stretchCount,
        skipCount,
        noJdCount,
        spinning: true,
        currentText: `Completed ${done}/${total} — last: ${label}`
      });
      if (done % 3 === 0 || done === total) {
        loadSavedJobsPage();
      }
      await new Promise((r) => setTimeout(r, 1100));
    }

    const stoppedTxt = sniperBatchStopRequested ? ' (stopped early — progress saved)' : '';
    const appliedSkipTxt = preRemovedApplied > 0 ? ` · Skipped ${preRemovedApplied} already-applied` : '';
    updateSniperBatchUi({
      show: true,
      done,
      total,
      applyCount,
      stretchCount,
      skipCount,
      noJdCount,
      spinning: false,
      currentText: `✓ Finished ${done} / ${total} jobs${stoppedTxt} — Kept ${applyCount + stretchCount} real chance(s) (${applyCount} Top Chance · ${stretchCount} Stretch), removed ${skipCount} non-fit(s)${appliedSkipTxt}!`
    });
    showToast(`Sniper Batch Scan done: Kept ${applyCount + stretchCount} · Removed ${skipCount} non-fits${appliedSkipTxt}`);
    loadSavedJobsPage();
  } finally {
    sniperBatchRunning = false;
    sniperBatchStopRequested = false;
    if (startBtn) { startBtn.disabled = false; startBtn.textContent = 'Start Sniper Batch Scan'; }
  }
}

function isSavedJobStale(j = {}) {
  if (!j) return false;
  const fHint = String(j.freshnessHint || '').toLowerCase();
  if (/30\+\s*days|\b[1-9]\+?\s*months?\s+ago\b/.test(fHint)) return true;
  if (Number(j.ageDays || 0) >= 28) return true;
  const ts = Date.parse(j.firstScannedAt || j.scannedAt || '');
  if (Number.isFinite(ts) && (Date.now() - ts) > (28 * 86400000)) return true;
  return false;
}

async function archiveStaleQueuedJobs() {
  const q = await window.copilotAPI.getJobsQueue();
  let archived = 0;
  const next = (q || []).map((j) => {
    if (!['applied', 'contacted', 'not_found', 'skipped'].includes(j.status) && isSavedJobStale(j)) {
      archived += 1;
      return { ...j, status: 'skipped', skipReason: 'Auto-archived stale (30+ days)' };
    }
    return j;
  });
  if (archived > 0) {
    await window.copilotAPI.saveJobsQueue(next);
    await updateScannedQueueBadge();
    showToast(`Archived ${archived} stale (30+d) job(s)!`);
  } else {
    showToast('Queue is clean — no 30+ day stale jobs found.');
  }
  loadSavedJobsPage();
}

async function openNextSniperJob() {
  const jobs = (await window.copilotAPI.getJobsQueue()).filter((j) => !['applied', 'contacted', 'not_found', 'skipped'].includes(j.status) && !isSavedJobStale(j));
  const sorted = [...jobs].sort((a, b) => {
    const aSnip = a.isSniper90 || Number(a.probabilityScore || a.score || 0) >= 88 ? 1 : 0;
    const bSnip = b.isSniper90 || Number(b.probabilityScore || b.score || 0) >= 88 ? 1 : 0;
    if (aSnip !== bSnip) return bSnip - aSnip;
    const aDir = a.sourceType === 'Direct' ? 1 : 0;
    const bDir = b.sourceType === 'Direct' ? 1 : 0;
    if (aDir !== bDir) return bDir - aDir;
    return Number(b.probabilityScore || b.score || 0) - Number(a.probabilityScore || a.score || 0);
  });
  const next = sorted[0];
  if (!next) return showToast('No fresh saved jobs yet — run Scan & Save Page first.');
  showToast(`Sniper Session: Opening ${next.title} @ ${next.company} (${next.probabilityScore ?? next.score ?? 0}%)`);
  startGuidedApplyJob(next);
}

async function clearQueuedJobs() {
  await window.copilotAPI.saveJobsQueue([]);
  await updateScannedQueueBadge();
  showToast('Cleared Saved Jobs queue');
  loadSavedJobsPage();
}

async function auditSavedQueueWithBrowser() {
  const btn = document.getElementById('verifyQueueJdsBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Checking JDs…'; }
  try {
    const q = await window.copilotAPI.getJobsQueue();
    const candidates = (q || []).filter((j) =>
      !['applied', 'contacted', 'not_found', 'skipped'].includes(j.status) &&
      /naukrigulf|bayt|indeed/i.test(String(j.portal || '')) &&
      !j._jdVerifiedAt &&
      (j.applyUrl || j.jobUrl || j.url)
    );
    if (!candidates.length) {
      showToast('All Naukrigulf / Bayt / Indeed queued JDs are already verified!');
      return;
    }
    let removed = 0;
    let updated = 0;
    const removedSet = new Set();
    const patchMap = new Map();
    const wv = document.getElementById('wv-custom');
    if (!wv) return showToast('Custom browser view unavailable.');
    if (!wv.src && wv.dataset?.src) wv.src = wv.dataset.src;

    for (let i = 0; i < candidates.length; i++) {
      const j = candidates[i];
      const targetUrl = j.applyUrl || j.jobUrl || j.url;
      if (btn) btn.textContent = `Verifying ${i + 1}/${candidates.length}…`;
      try {
        await new Promise((resolve) => {
          let done = false;
          const finish = () => { if (!done) { done = true; resolve(); } };
          wv.addEventListener('did-finish-load', finish, { once: true });
          setTimeout(finish, 4800);
          if (!wv.getAttribute('src')) wv.src = targetUrl;
          else wv.loadURL(targetUrl).catch(finish);
        });
        await new Promise((r) => setTimeout(r, 1100));
        const page = await window.PortalBridge.extractPage(wv).catch(() => null);
        const bodyTxt = String(page?.text || '');
        const shield = evaluateJobShield(bodyTxt, j.company, j.title, j.probabilityScore ?? j.score ?? 80);
        const isClosed = /job\s+(?:not\s+found|expired|closed|has\s+expired|no\s+longer\s+accepting)/i.test(bodyTxt.slice(0, 2200));
        if (isClosed || shield.skipRecommended || /\bposted\s+30\+\s+days\s+ago\b/i.test(bodyTxt)) {
          removed++;
          removedSet.add(j.id);
          await window.copilotAPI.recordJobFeedback({
            url: targetUrl,
            company: j.company,
            title: j.title,
            action: 'skip',
            reason: (isClosed ? 'Expired / Closed JD' : shield.warnings.join(' · ')).slice(0, 120)
          });
        } else {
          updated++;
          patchMap.set(j.id, {
            ...j,
            description: bodyTxt.slice(0, 3500) || j.description,
            probabilityScore: shield.honestScore,
            score: shield.honestScore,
            fitTier: shield.warnings.length > 0 ? 'stretch' : j.fitTier,
            _jdVerifiedAt: new Date().toISOString()
          });
        }
      } catch {}
    }

    const latest = await window.copilotAPI.getJobsQueue();
    const nextQueue = (latest || []).filter((j) => !removedSet.has(j.id)).map((j) => patchMap.get(j.id) || j);
    await window.copilotAPI.saveJobsQueue(nextQueue);
    await updateScannedQueueBadge();
    await loadSavedJobsPage();
    showToast(`Verified ${candidates.length} JDs: removed ${removed} stale/trap, kept ${updated} active!`);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Verify Full JDs'; }
  }
}

async function openNextQueuedJob() {
  const jobs = (await window.copilotAPI.getJobsQueue()).filter((j) => !['applied', 'contacted', 'not_found', 'skipped'].includes(j.status));
  const next = jobs.find((j) => (j.fitTier || 'best') === 'best') || jobs[0];
  if (!next) return showToast('No saved jobs yet — click Scan & Save Page on any portal first.');
  startGuidedApplyJob(next);
}

function getFastPriorityScore(j = {}) {
  let pts = Number(j.probabilityScore || j.score || 0);
  const hints = `${j.applicantHint || ''} ${j.freshnessHint || ''}`.toLowerCase();
  if (/be an early applicant|easy apply|under 10|fewer than 25/i.test(hints)) pts += 18;
  if (/just now|minute|hour|today|\b1d\b/i.test(hints)) pts += 12;
  if (String(j.portal || '').toLowerCase().includes('ashby') || String(j.portal || '').toLowerCase().includes('greenhouse')) pts += 6;
  return pts;
}

async function loadSavedJobsPage() {
  const qEl = document.getElementById('jobsQueueList');
  const pillsEl = document.getElementById('queuePortalPills');
  const statusPillsEl = document.getElementById('queueStatusPills');
  if (!qEl) return;
  const searchQuery = (document.getElementById('savedJobsSearchInput')?.value || '').trim().toLowerCase();
  const [rawJobs, apps] = await Promise.all([
    window.copilotAPI.getJobsQueue(),
    window.copilotAPI.getApplications()
  ]);

  const appByKey = new Map();
  (apps || []).forEach((a) => {
    const k1 = normalizeCardJobKey(a.url, a.company, a.role);
    const k2 = `${String(a.company || '').trim().toLowerCase()}::${String(a.role || '').trim().toLowerCase()}`;
    if (k1) appByKey.set(k1, a);
    if (k2) appByKey.set(k2, a);
  });

  const resolvedJobs = (rawJobs || []).filter((j) => j.status !== 'skipped').map((j) => {
    const k1 = normalizeCardJobKey(j.applyUrl || j.jobUrl || j.url, j.company, j.title);
    const k2 = `${String(j.company || '').trim().toLowerCase()}::${String(j.title || '').trim().toLowerCase()}`;
    const matchedApp = appByKey.get(k1) || appByKey.get(k2);
    let effStatus = 'to_apply';
    if (matchedApp) {
      const hm = getHrStatusMeta(matchedApp);
      effStatus = hm.code === 'contacted' ? 'contacted' : (hm.code === 'not_found' ? 'not_found' : 'applied');
    } else if (['applied', 'contacted', 'not_found'].includes(j.status)) {
      effStatus = j.status;
    }
    return {
      ...j,
      _effStatus: effStatus,
      _appId: matchedApp?.id || '',
      tailoredPdfName: j.tailoredPdfName || matchedApp?.tailoredPdfName || '',
      tailoredPdfPath: j.tailoredPdfPath || matchedApp?.tailoredPdfPath || ''
    };
  });
  await updateScannedQueueBadge();

  const stCounts = { to_apply: 0, applied: 0, contacted: 0, not_found: 0, all: resolvedJobs.length };
  resolvedJobs.forEach((j) => { if (stCounts[j._effStatus] !== undefined) stCounts[j._effStatus] += 1; });

  if (statusPillsEl) {
    const sDefs = [
      ['to_apply', 'To Apply'], ['applied', 'Applied (Pending HR)'],
      ['contacted', 'HR Contacted ✓'], ['not_found', 'Not Found'], ['all', 'All Saved']
    ];
    statusPillsEl.innerHTML = sDefs.map(([k, lbl]) => `
      <button class="chip-btn ${activeQueueStatusFilter === k ? 'ctrl-active' : ''}" onclick="setQueueStatusFilter('${k}')">${lbl} (${stCounts[k] || 0})</button>
    `).join('');
  }

  let statusFiltered = resolvedJobs.filter((j) => activeQueueStatusFilter === 'all' || j._effStatus === activeQueueStatusFilter);

  const portalGroups = { all: statusFiltered.length, linkedin: 0, naukrigulf: 0, bayt: 0, indeed: 0, naukri: 0, ats: 0 };
  const detectGroup = (j) => {
    const p = String(j.portal || j.boardGroup || '').toLowerCase();
    if (p.includes('linkedin')) return 'linkedin';
    if (p.includes('naukrigulf')) return 'naukrigulf';
    if (p.includes('bayt')) return 'bayt';
    if (p.includes('indeed')) return 'indeed';
    if (p.includes('naukri')) return 'naukri';
    return 'ats';
  };
  statusFiltered.forEach((j) => { portalGroups[detectGroup(j)] += 1; });

  if (pillsEl) {
    const defs = [
      ['all', 'All Platforms'], ['linkedin', 'LinkedIn'], ['naukrigulf', 'Naukrigulf'],
      ['bayt', 'Bayt'], ['indeed', 'Indeed UAE'], ['naukri', 'Naukri'], ['ats', 'Direct ATS (Ashby/GH)']
    ];
    pillsEl.innerHTML = defs.map(([k, lbl]) => `
      <button class="chip-btn ${activeQueuePortalFilter === k ? 'ctrl-active' : ''}" onclick="setQueuePortalFilter('${k}')">${lbl} (${portalGroups[k] || 0})</button>
    `).join('');
  }

  let visibleJobs = statusFiltered.filter((j) => activeQueuePortalFilter === 'all' || detectGroup(j) === activeQueuePortalFilter);
  if (activeQueueStatusFilter === 'to_apply') {
    visibleJobs = visibleJobs.filter((j) => !isSavedJobStale(j));
  }
  if (activeQueueTierFilter === 'apply_only') {
    visibleJobs = visibleJobs.filter((j) => j.jdVerdict === 'APPLY');
  } else if (activeQueueTierFilter === 'sniper') {
    visibleJobs = visibleJobs.filter((j) => j.isSniper90 || (Number(j.probabilityScore || j.score || 0) >= 88 && j.fitTier !== 'review_jd'));
  } else if (activeQueueTierFilter === 'stretch') {
    visibleJobs = visibleJobs.filter((j) => j.jdVerdict === 'STRETCH' || (!j.jdVerdict && j.fitTier === 'stretch'));
  } else if (activeQueueTierFilter === 'review') {
    visibleJobs = visibleJobs.filter((j) => j.jdVerdict === 'RETRY' || (!j.jdScannedAt && j.fitTier === 'review_jd'));
  } else if (activeQueueTierFilter === 'all') {
    visibleJobs = visibleJobs.filter((j) => j.jdVerdict !== 'SKIP');
  }
  if (searchQuery) {
    visibleJobs = visibleJobs.filter((j) =>
      `${j.title || ''} ${j.company || ''} ${j.location || ''} ${j.description || ''}`.toLowerCase().includes(searchQuery)
    );
  }
  visibleJobs.sort((a, b) => {
    if (queueFastSort) {
      return getFastPriorityScore(b) - getFastPriorityScore(a);
    }
    const aSnip = (a.isSniper90 || Number(a.probabilityScore || a.score || 0) >= 88) ? 1 : 0;
    const bSnip = (b.isSniper90 || Number(b.probabilityScore || b.score || 0) >= 88) ? 1 : 0;
    if (aSnip !== bSnip) return bSnip - aSnip;
    const aDir = a.sourceType === 'Agency' ? 1 : 0;
    const bDir = b.sourceType === 'Agency' ? 1 : 0;
    if (aDir !== bDir) return aDir - bDir;
    const ta = (a.fitTier || 'best') === 'best' ? 0 : (a.fitTier === 'stretch' ? 1 : 2);
    const tb = (b.fitTier || 'best') === 'best' ? 0 : (b.fitTier === 'stretch' ? 1 : 2);
    if (ta !== tb) return ta - tb;
    return Number(b.probabilityScore || b.score || 0) - Number(a.probabilityScore || a.score || 0);
  });

  qEl.innerHTML = visibleJobs.length
    ? visibleJobs.map((j) => {
      const targetUrl = j.applyUrl || j.jobUrl || j.url || '';
      const srcBadge = j.sourceType === 'Agency'
        ? `<span class="chip-btn" style="padding:1px 6px;font-size:10px;border-color:rgba(245,158,11,0.35);color:#fcd34d;cursor:default;">Agency</span>`
        : `<span class="chip-btn" style="padding:1px 6px;font-size:10px;border-color:rgba(52,211,153,0.35);color:#6ee7b7;cursor:default;">Direct</span>`;
      const alsoOn = Array.isArray(j.alsoOn) && j.alsoOn.length > 1
        ? `<span class="muted" style="font-size:10px;">+${j.alsoOn.length - 1} portal</span>`
        : '';
      const sniperBadge = (j.isSniper90 || (Number(j.probabilityScore || j.score || 0) >= 88 && j.fitTier !== 'review_jd'))
        ? `<span class="score-badge" style="background:rgba(16,185,129,0.22);border-color:rgba(16,185,129,0.55);color:#6ee7b7;">🎯 Sniper 90%+</span>`
        : '';
      const tierBadge = j.jdVerdict === 'RETRY'
        ? `<span class="warn-badge" style="color:#fcd34d;">AI Retry Needed</span>`
        : (j.jdVerdict === 'APPLY'
          ? `<span class="score-badge">JD: APPLY (${j.probabilityScore ?? j.score ?? 0}%)</span>`
          : (j.jdVerdict === 'SKIP'
            ? `<span class="warn-badge" style="color:#fca5a5;">JD: SKIP (${j.probabilityScore ?? j.score ?? 0}%)</span>`
            : (j.jdVerdict === 'STRETCH'
              ? `<span class="warn-badge">JD: STRETCH (${j.probabilityScore ?? j.score ?? 0}%)</span>`
              : (j.fitTier === 'review_jd'
                ? `<span class="warn-badge" style="color:#fcd34d;">Needs JD Scan</span>`
                : (sniperBadge || ((j.fitTier || 'best') === 'best'
                  ? `<span class="score-badge">Strong Fit</span>`
                  : `<span class="warn-badge">Stretch</span>`))))));
      const stBadge = j._effStatus === 'contacted'
        ? `<span class="score-badge">HR Contacted ✓✓</span>`
        : (j._effStatus === 'not_found'
          ? `<span class="chip-btn" style="padding:1px 6px;font-size:10px;cursor:default;">Contact Not Found</span>`
          : (j._effStatus === 'applied' ? `<span class="warn-badge">Applied · HR Pending</span>` : ''));
      const pageTag = j.pageNum ? `Pg ${j.pageNum}` : 'ATS';
      const whyText = j.jdReason || j.classification?.whyYouWin || j.pitchAngle || j.verdict || '';
      const pdfChip = j.tailoredPdfName
        ? `<button class="chip-btn" style="padding:1px 6px;font-size:10px;border-color:rgba(16,185,129,0.35);color:#a7f3d0;" onclick="event.stopPropagation();openSpecificPdf(${attrJson(j.tailoredPdfPath)})" title="Preview crafted CV">${esc(j.tailoredPdfName)}</button>`
        : '';
      const primaryAction = j._effStatus === 'applied' && j._appId
        ? `<button class="green-btn" onclick="switchPage('portals');selectActiveMissionApp('${esc(j._appId)}');missionBannerExpanded=true;renderActiveMissionBanner();findHrForActiveMission('${esc(j._appId)}')">Contact HR &rarr;</button>`
        : (j._effStatus === 'to_apply' && targetUrl
          ? `<button class="green-btn" onclick="startGuidedApplyFromQueue('${esc(j.id)}')">Apply &rarr;</button>`
          : (targetUrl ? `<button class="icon-btn" onclick="startGuidedApplyFromQueue('${esc(j.id)}')">Re-Open</button>` : ''));
      return `
      <div class="saved-job-card" onclick="startGuidedApplyFromQueue('${esc(j.id)}')">
        <div class="job-card-head">
          <div style="display:flex;align-items:flex-start;gap:10px;min-width:0;flex:1;">
            ${renderCompanyAvatar(j.company || j.portal)}
            <div style="min-width:0;flex:1;">
              <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;margin-bottom:5px;">
                ${stBadge}${tierBadge}${srcBadge}
                ${renderHiringRealityPill(j)}
                <span class="chip-btn" style="padding:1px 7px;font-size:10.5px;cursor:default;">${esc(j.portal)} &middot; ${pageTag}</span>
                ${alsoOn}
                ${j.freshnessHint ? `<span class="muted" style="font-size:11px;">${esc(j.freshnessHint)}</span>` : ''}
              </div>
              <strong style="font-size:14px;color:var(--text-strong);display:block;line-height:1.35;">${esc(j.title)}</strong>
              <div class="muted" style="font-size:12px;margin-top:2px;">${esc(j.company || j.portal)} &bull; ${esc(formatJobLoc(j))}</div>
            </div>
          </div>
          ${renderOddsRingSvg(j.probabilityScore ?? j.score ?? 0, 'Odds')}
        </div>
        ${whyText ? `<div class="intel-why" style="font-size:12px;">${esc(whyText)}</div>` : ''}
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-top:auto;padding-top:4px;flex-wrap:wrap;" onclick="event.stopPropagation()">
          <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap;">
            <span class="muted" style="font-size:11px;">${esc(j.applicantHint || j.classification?.workMode || j.portal)}</span>
            ${pdfChip}
          </div>
          <div style="display:flex;gap:6px;">
            ${primaryAction}
            <button class="icon-btn" onclick="dismissQueuedJob('${esc(j.id)}','${esc(targetUrl)}','${esc(j.company || '')}')" title="Dismiss &amp; Skip">&times;</button>
          </div>
        </div>
      </div>`;
    }).join('')
    : '<div class="card" style="grid-column:1/-1;text-align:center;padding:24px;"><strong style="color:#f3f4f6;">No saved jobs match this filter yet</strong><div class="muted">Open LinkedIn, Naukrigulf, Bayt, or Indeed in Work Desk and click <strong>Scan &amp; Save Page</strong> on Page 1, Page 2, etc.</div></div>';
}

async function openFollowUpBump(appId) {
  const apps = await window.copilotAPI.getApplications();
  const a = apps.find((x) => x.id === appId);
  if (!a) return;
  const email = a.outreach?.primaryHrEmail || '';
  const bumpBody = `Hi,\n\nFollowing up briefly on my application for ${a.role} at ${a.company}. Based in Dubai (immediate joiner) with ~3 years architecting full-stack Node.js/TypeScript platforms and Agentic AI systems. Happy to share a quick demo or discuss how I can contribute right away.\n\nBest regards,\nMohamed Thawfeeq`;
  if (email) {
    return openGmailEmailFlow({ appId: a.id, company: a.company, role: `Follow-Up: ${a.role}`, to: email, context: bumpBody, purpose: 'Day-3 Application Follow-Up' });
  }
  copyText(bumpBody, 'Follow-up note copied — opening LinkedIn HR search!');
  return openLinkedInHrForMission(a.id, 0);
}

async function loadCRM() {
  const aEl = document.getElementById('applicationsList');
  const sumEl = document.getElementById('crmSummaryStrip');
  const fuEl = document.getElementById('crmFollowUpBanner');
  const fpEl = document.getElementById('crmFilterPills');
  if (!aEl) return;
  renderCrmOutcomeBrain();
  await updateScannedQueueBadge();
  const funnelEl = document.getElementById('crmFunnelBar');
  const [apps, queueAll] = await Promise.all([
    window.copilotAPI.getApplications(),
    window.copilotAPI.getJobsQueue().catch(() => [])
  ]);
  const queuedActive = (queueAll || []).filter((j) => (j.status || 'queued') === 'queued').length;
  const today = new Date().toISOString().slice(0, 10);

  const counts = { all: apps.length, pending: 0, contacted: 0, not_found: 0, interviews: 0 };
  const dueFollowUps = [];
  apps.forEach((a) => {
    const hm = getHrStatusMeta(a);
    counts[hm.code] += 1;
    if (['Replied', 'Interview', 'Offer'].includes(a.status)) counts.interviews += 1;
    if (a.status === 'Applied' && hm.code === 'contacted' && a.followUpAt && a.followUpAt <= today) {
      dueFollowUps.push(a);
    }
  });

  if (funnelEl) {
    const totalPool = Math.max(1, queuedActive + counts.all);
    const segments = [
      { label: 'Saved Queue', count: queuedActive, color: '#4f82f7' },
      { label: 'Applied', count: counts.all, color: '#818cf8' },
      { label: 'HR Contacted', count: counts.contacted, color: '#10b981' },
      { label: 'Replies / Interviews', count: counts.interviews, color: '#f59e0b' }
    ];
    let xCursor = 0;
    const svgBars = [
      { count: queuedActive, color: '#4f82f7' },
      { count: counts.pending, color: '#f59e0b' },
      { count: counts.contacted, color: '#10b981' },
      { count: counts.not_found, color: '#6b7280' },
      { count: counts.interviews, color: '#38bdf8' }
    ].map((s) => {
      const wPct = s.count > 0 ? Math.max(2, (s.count / totalPool) * 100) : 0;
      const bar = wPct > 0 ? `<rect x="${xCursor.toFixed(2)}%" y="0" width="${wPct.toFixed(2)}%" height="8" rx="2" fill="${s.color}"></rect>` : '';
      xCursor += wPct;
      return bar;
    }).join('');
    funnelEl.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
        <span style="font-size:12.5px;font-weight:600;color:var(--text-strong);">Pipeline Conversion Funnel</span>
        <div style="display:flex;gap:14px;flex-wrap:wrap;font-size:12px;">
          ${segments.map((s) => `<span style="display:inline-flex;align-items:center;gap:6px;color:var(--text-secondary);"><span style="width:8px;height:8px;border-radius:50%;background:${s.color};display:inline-block;"></span>${s.label}: <strong style="color:var(--text-strong);">${s.count}</strong></span>`).join('')}
        </div>
      </div>
      <svg width="100%" height="8" style="border-radius:99px;background:rgba(255,255,255,0.06);overflow:hidden;display:block;">${svgBars}</svg>
    `;
  }

  if (sumEl) {
    sumEl.innerHTML = `
      <div class="stat-tile"><div class="stat-label">Total Applied</div><div class="stat-val">${counts.all}</div></div>
      <div class="stat-tile"><div class="stat-label">Pending HR</div><div class="stat-val" style="color:#fbbf24;">${counts.pending}</div></div>
      <div class="stat-tile"><div class="stat-label">HR Contacted</div><div class="stat-val" style="color:#34d399;">${counts.contacted}</div></div>
      <div class="stat-tile"><div class="stat-label">Contact Not Found</div><div class="stat-val" style="color:#9ca3af;">${counts.not_found}</div></div>
      <div class="stat-tile"><div class="stat-label">Replies / Interviews</div><div class="stat-val" style="color:#60a5fa;">${counts.interviews}</div></div>
    `;
  }

  const roiEl = document.getElementById('crmChannelRoiCard');
  if (roiEl) {
    const channelStats = {};
    apps.forEach((a) => {
      const p = String(a.portal || 'Direct').trim();
      const key = /linkedin/i.test(p) ? 'LinkedIn' : (/naukrigulf/i.test(p) ? 'Naukrigulf' : (/indeed/i.test(p) ? 'Indeed UAE' : (/bayt/i.test(p) ? 'Bayt' : 'Direct / ATS')));
      channelStats[key] = channelStats[key] || { applied: 0, contacted: 0, replies: 0 };
      channelStats[key].applied += 1;
      if (getHrStatusMeta(a).code === 'contacted') channelStats[key].contacted += 1;
      if (['Replied', 'Interview', 'Offer'].includes(a.status)) channelStats[key].replies += 1;
    });
    const rowsHtml = Object.entries(channelStats)
      .sort((a, b) => b[1].applied - a[1].applied)
      .map(([name, st]) => {
        const replyPct = st.applied ? Math.round((st.replies / st.applied) * 100) : 0;
        return `<div style="display:flex;justify-content:space-between;align-items:center;padding:5px 0;border-bottom:1px solid var(--border);font-size:12px;">
          <strong style="color:var(--text-strong);">${esc(name)}</strong>
          <span class="muted">${st.applied} applied &middot; ${st.contacted} HR &middot; <strong style="color:${st.replies ? '#34d399' : 'var(--text-secondary)'};">${st.replies} reply (${replyPct}%)</strong></span>
        </div>`;
      }).join('');
    roiEl.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong style="font-size:13px;">Portal Conversion ROI</strong>
        <span class="muted" style="font-size:11.5px;">Which channel brings interviews</span>
      </div>
      <div>${rowsHtml || '<div class="muted">No applications logged yet.</div>'}</div>`;
  }
  updateDubaiCompCalc();

  if (fuEl) {
    if (dueFollowUps.length > 0) {
      const nextDue = dueFollowUps[0];
      fuEl.style.display = 'flex';
      fuEl.innerHTML = `
        <span style="font-size:12px;color:#dbeafe;"><strong>${dueFollowUps.length} Follow-Up${dueFollowUps.length > 1 ? 's' : ''} Due Today:</strong> Bump <strong>${esc(nextDue.company)}</strong> (${esc(nextDue.role)}) with a polite Day-3 check-in.</span>
        <button class="primary-btn" onclick="openFollowUpBump(${attrJson(nextDue.id)})">Bump Next Due &rarr;</button>
      `;
    } else {
      fuEl.style.display = 'none';
    }
  }

  if (fpEl) {
    const fDefs = [
      ['all', 'All'], ['pending', 'Pending HR'], ['contacted', 'HR Contacted'],
      ['not_found', 'Not Found'], ['interviews', 'Replies / Interview']
    ];
    fpEl.innerHTML = fDefs.map(([k, lbl]) => `
      <button class="chip-btn ${activeCrmStatusFilter === k ? 'ctrl-active' : ''}" onclick="setCrmFilter('${k}')">${lbl} (${counts[k] || 0})</button>
    `).join('');
  }

  const visibleApps = apps.filter((a) => {
    const hm = getHrStatusMeta(a);
    if (activeCrmStatusFilter === 'pending') return hm.code === 'pending';
    if (activeCrmStatusFilter === 'contacted') return hm.code === 'contacted';
    if (activeCrmStatusFilter === 'not_found') return hm.code === 'not_found';
    if (activeCrmStatusFilter === 'interviews') return ['Replied', 'Interview', 'Offer'].includes(a.status);
    return true;
  });

  aEl.innerHTML = visibleApps.length
    ? visibleApps.map((a) => {
      const hm = getHrStatusMeta(a);
      const isDue = a.status === 'Applied' && a.followUpAt && a.followUpAt <= today && hm.code !== 'not_found';
      const daysOver = isDue ? Math.max(0, Math.floor((Date.parse(today) - Date.parse(a.followUpAt)) / 86400000)) : 0;
      const daysApplied = Number.isFinite(Date.parse(a.appliedAt || a.date || ''))
        ? Math.max(0, Math.floor((Date.now() - Date.parse(a.appliedAt || a.date)) / 86400000))
        : 0;
      const cadenceBadge = a.status === 'Applied' && daysApplied >= 8
        ? `<span class="warn-badge" style="color:#fca5a5;">Day-${daysApplied} Final Bump</span>`
        : (a.status === 'Applied' && daysApplied >= 4
          ? `<span class="warn-badge" style="color:#fcd34d;">Day-${daysApplied} Follow-Up</span>`
          : '');
      const hrBadge = `<span class="${hm.badgeCls}">${hm.label}</span>`;
      const dueBadge = isDue
        ? `<span class="warn-badge">${daysOver === 0 ? 'Follow-Up Due Today' : `Overdue ${daysOver}d`}</span>`
        : `<span class="muted" style="font-size:11px;">Follow-up: ${esc(a.followUpAt || '—')}</span>`;
      const hrContactInfo = a.outreach?.primaryHrEmail
        ? `<span class="muted" style="font-size:11px;">HR: <code>${esc(a.outreach.primaryHrEmail)}</code></span>`
        : '';
      const pdfChip = a.tailoredPdfName
        ? `<button class="chip-btn" style="padding:2px 7px;font-size:10.5px;border-color:rgba(16,185,129,0.35);color:#a7f3d0;" onclick="openSpecificPdf(${attrJson(a.tailoredPdfPath)})">CV: ${esc(a.tailoredPdfName)}</button>`
        : '';
      const statuses = ['Applied', 'Replied', 'Interview', 'Offer', 'Rejected'];
      const statusOpts = statuses.map((s) => `<option value="${s}" ${a.status === s ? 'selected' : ''}>${s}</option>`).join('');
      return `
      <div class="crm-app-card ${hm.code === 'contacted' ? 'hr-complete' : (hm.code === 'pending' ? 'pending-hr' : '')}">
        <div class="crm-app-top">
          <div style="display:flex;align-items:flex-start;gap:11px;min-width:0;flex:1;">
            ${renderCompanyAvatar(a.company)}
            <div style="min-width:0;flex:1;">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px;">
                ${hrBadge}
                ${cadenceBadge}
                ${dueBadge}
                ${pdfChip}
                ${hrContactInfo}
              </div>
              <strong style="font-size:14px;color:var(--text-strong);">${esc(a.company)} — ${esc(a.role)}</strong>
              ${a.notes ? `<div class="muted" style="font-size:12px;margin-top:3px;">${esc(a.notes)}</div>` : ''}
            </div>
          </div>
          <select class="skip-select" onchange="updateAppStatus('${esc(a.id)}', this.value)">${statusOpts}</select>
        </div>
        <div class="crm-app-actions">
          ${hm.code === 'pending' ? `<button class="green-btn" onclick="switchPage('portals');selectActiveMissionApp('${esc(a.id)}');missionBannerExpanded=true;renderActiveMissionBanner();findHrForActiveMission('${esc(a.id)}')">Contact HR &rarr;</button>` : ''}
          ${hm.code === 'pending' ? `<button class="chip-btn" onclick="completeActiveMissionOutreach('${esc(a.id)}', 'none', 'not_found')">Contact Not Found</button>` : ''}
          ${hm.code === 'contacted' && isDue ? `<button class="primary-btn" onclick="openFollowUpBump(${attrJson(a.id)})">Bump Follow-Up &rarr;</button>` : ''}
          <button class="icon-btn" onclick="document.getElementById('qa-${esc(a.id)}').classList.toggle('open')">Q&amp;A (${(a.submittedQA || []).length})</button>
          <button class="icon-btn" onclick="openFollowUpOutreach('${esc(a.id)}')" title="Draft Follow-Up DM">Follow-Up</button>
          <button class="icon-btn" onclick="launchMockInterviewForContext({ company: ${attrJson(a.company)}, role: ${attrJson(a.role)}, jdText: ${attrJson(a.notes || '')} })" title="Practice Voice Mock Interview">Mock Interview</button>
          <button class="icon-btn" onclick="openJobFromCard('https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent((a.company || '') + ' recruiter')}','linkedin')">People</button>
          <button class="icon-btn" style="margin-left:auto;" onclick="deleteApp('${esc(a.id)}')" title="Delete application">&times;</button>
        </div>
        <div class="qa-drawer" id="qa-${esc(a.id)}">
          ${(a.submittedQA || []).length
            ? a.submittedQA.map((q) => `<div><strong style="color:#38bdf8;">${esc(q.question)}:</strong> ${esc(q.answer)}</div>`).join('')
            : '<div class="muted">No form Q&amp;A recorded for this entry.</div>'}
        </div>
      </div>`;
    }).join('')
    : '<div class="card" style="text-align:center;padding:24px;"><strong style="color:#f3f4f6;">No applications in this filter</strong><div class="muted">Applied jobs auto-save here with tailored PDFs, Q&amp;A answers, and HR outreach tracking.</div></div>';
}

async function dismissQueuedJob(id, url, company) {
  await window.copilotAPI.recordJobFeedback({ url, company, action: 'skip', reason: 'Dismissed in Queue' });
  const q = (await window.copilotAPI.getJobsQueue()).filter((j) => j.id !== id);
  await window.copilotAPI.saveJobsQueue(q);
  loadSavedJobsPage();
}

async function updateAppStatus(id, status) {
  const apps = await window.copilotAPI.getApplications();
  const target = apps.find((a) => a.id === id);
  if (!target) return;
  await window.copilotAPI.upsertApplication({ ...target, status });
  showToast(`${target.company} moved to ${status}`);
  loadCRM();
}

async function openFollowUpOutreach(id) {
  const apps = await window.copilotAPI.getApplications();
  const target = apps.find((a) => a.id === id);
  if (!target) return;
  switchPage('portals');
  switchSubtab('fit');
  const coEl = document.getElementById('outreachCompany');
  const ctEl = document.getElementById('outreachContact');
  if (coEl) coEl.value = target.company || '';
  if (ctEl) ctEl.value = target.contactName || '';
  lastAnalysis = { ...(lastAnalysis || {}), company: target.company, roleTitle: target.role, pitchAngle: target.notes || '' };
  await draftOutreachNote();
}

async function markAppInterview(id) {
  return updateAppStatus(id, 'Interview');
}

async function deleteApp(id) {
  await window.copilotAPI.deleteApplication(id);
  loadCRM();
}

async function loadRagAndProfile() {
  const [profile, status] = await Promise.all([
    window.copilotAPI.getProfile(),
    window.copilotAPI.ragStatus()
  ]);
  document.getElementById('profileJsonEditor').value = JSON.stringify(profile, null, 2);
  document.getElementById('ragCountLabel').textContent = `${status.embeddedCount}/${status.totalChunks} vectorized (${status.model || 'nomic-embed-text'})`;
  document.getElementById('ragChunksList').innerHTML = (status.chunks || []).map((c) => `
    <div class="card">
      <div style="display:flex;justify-content:space-between;font-size:12px;">
        <strong style="color:var(--accent);">${esc(c.title)}</strong>
        <span style="color:${c.hasVector ? '#34d399' : '#fca5a5'};">${c.hasVector ? '● 768-d Vector' : '○ Lexical'}</span>
      </div>
      <div class="muted" style="font-size:11.5px;">${esc(c.text)}</div>
    </div>`).join('');
}

async function saveProfileJson() {
  try {
    const parsed = JSON.parse(document.getElementById('profileJsonEditor').value);
    await window.copilotAPI.saveProfile(parsed);
    await rebuildRagVectors();
  } catch (err) {
    showToast('Invalid JSON: ' + err.message);
  }
}

async function rebuildRagVectors() {
  const btn = document.getElementById('syncRagBtn');
  btn.disabled = true;
  btn.textContent = '⏳ Embedding…';
  try {
    const res = await window.copilotAPI.ragSync(true);
    showToast(`Embedded ${res.embeddedCount}/${res.totalChunks} chunks via ${res.embedModel}`);
    loadRagAndProfile();
  } catch (err) {
    showToast('RAG sync error: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '🔄 Rebuild RAG Vectors';
  }
}

function updateDubaiCompCalc() {
  const out = document.getElementById('compCalcOutput');
  if (!out) return;
  const aedMo = Math.max(0, Number(document.getElementById('compAedInput')?.value || 14000));
  const hrsMo = Math.max(40, Number(document.getElementById('compHoursInput')?.value || 160));
  const aedYr = aedMo * 12;
  const usdMo = Math.round(aedMo / 3.6725);
  const usdHr = (usdMo / hrsMo).toFixed(1);
  const basic60 = Math.round(aedMo * 0.6);
  const gratuity1Yr = Math.round((basic60 / 30) * 21);
  out.innerHTML = `Annual: <strong style="color:var(--text-strong);">AED ${aedYr.toLocaleString()}/yr</strong> &bull; Consult Eq: <strong style="color:#8ab4f8;">$${usdHr} USD/hr</strong> ($${usdMo.toLocaleString()}/mo)<br>Est. 60% Basic Gratuity (~21d/yr): <strong style="color:#34d399;">AED ${gratuity1Yr.toLocaleString()}/yr</strong>`;
}

async function saveAndTestTelegramAlert() {
  telegramBotToken = document.getElementById('telegramBotTokenInput')?.value.trim() || '';
  telegramChatId = document.getElementById('telegramChatIdInput')?.value.trim() || '';
  localStorage.setItem('eh_tg_token', telegramBotToken);
  localStorage.setItem('eh_tg_chat', telegramChatId);
  try {
    const p = await window.copilotAPI.getProfile();
    p.integrations = { ...(p.integrations || {}), telegram: { botToken: telegramBotToken, chatId: telegramChatId } };
    await window.copilotAPI.saveProfile(p);
  } catch {}
  if (!telegramBotToken || !telegramChatId) {
    return showToast('Enter both Telegram Bot Token & Chat ID to test.');
  }
  const res = await window.copilotAPI.sendTelegramAlert({
    token: telegramBotToken,
    chatId: telegramChatId,
    text: 'EdgeHire Copilot connected! Interview & hot Dubai job alerts are live.'
  });
  if (res?.ok) {
    showToast('Telegram test ping sent!');
    if (window.copilotAPI.flushTelegramAlerts) {
      window.copilotAPI.flushTelegramAlerts().catch(() => {});
    }
  } else if (/chat not found/i.test(String(res?.error || ''))) {
    showToast('Open @EdgeHire_Alert_Bot in Telegram & tap Start first, then click Save & Test Ping again!');
  } else {
    showToast(`Telegram error: ${res?.error || 'Failed'}`);
  }
}

function saveCloudSettings() {
  geminiKey = document.getElementById('geminiKeyInput').value.trim();
  localStorage.setItem('eh_gemini_key', geminiKey);
  showToast('AI routing settings saved!');
  refreshAiHealth();
}

function openAutofillVault() {
  switchPage('settings');
  setTimeout(() => {
    document.getElementById('autofillVaultCard')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 120);
}

async function loadAutofillVault() {
  try {
    const [p, mem] = await Promise.all([
      window.copilotAPI.getProfile(),
      window.copilotAPI.getFormMemory().catch(() => ({}))
    ]);
    const prefs = p.preferences || {};
    const links = p.links || {};
    const rawPhone = String(p.phone || '').trim();
    const detectedCode = p.phoneCountryCode || rawPhone.match(/^\+\d{1,4}/)?.[0] || '+971';
    const detectedLocal = p.phoneLocal || rawPhone.replace(/^\+\d{1,4}[\s-]*/, '').trim();
    const setV = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ''; };
    setV('vault-name', p.name);
    setV('vault-email', p.email);
    setV('vault-phoneCode', detectedCode);
    setV('vault-phoneLocal', detectedLocal);
    setV('vault-address', p.address);
    setV('vault-address2', p.addressLine2);
    setV('vault-city', p.city || 'Dubai');
    setV('vault-state', p.state || p.city || 'Dubai');
    setV('vault-country', p.country || 'United Arab Emirates');
    setV('vault-postal', p.postalCode);
    setV('vault-nationality', p.nationality);
    setV('vault-visa', prefs.visaStatus);
    setV('vault-notice', prefs.noticePeriod);
    setV('vault-years', prefs.yearsOfExperience);
    setV('vault-curSalary', prefs.currentSalaryMonthly);
    setV('vault-expSalary', prefs.expectedSalaryMonthly);
    setV('vault-license', prefs.drivingLicense);
    setV('vault-languages', prefs.languages || prefs.englishLevel);
    setV('vault-dob', p.dateOfBirth);
    setV('vault-gender', p.gender);
    setV('vault-linkedin', links.linkedin);
    setV('vault-github', links.github);
    setV('vault-portfolio', links.portfolio);
    renderFormMemoryList(mem || {});
  } catch {}
}

async function saveAutofillVault() {
  const statusEl = document.getElementById('vaultSaveStatus');
  try {
    const p = await window.copilotAPI.getProfile();
    const g = (id) => (document.getElementById(id)?.value || '').trim();
    const code = g('vault-phoneCode') || '+971';
    const localNum = g('vault-phoneLocal');
    const fullName = g('vault-name');
    p.name = fullName || p.name;
    if (fullName) {
      const parts = fullName.split(/\s+/);
      p.firstName = parts[0] || p.firstName || '';
      p.lastName = parts.slice(1).join(' ') || p.lastName || '';
    }
    p.email = g('vault-email');
    p.phoneCountryCode = code;
    p.phoneLocal = localNum;
    p.phone = localNum ? `${code} ${localNum}` : p.phone;
    p.address = g('vault-address');
    p.addressLine2 = g('vault-address2');
    p.city = g('vault-city') || 'Dubai';
    p.state = g('vault-state') || p.city;
    p.country = g('vault-country') || 'United Arab Emirates';
    p.postalCode = g('vault-postal');
    p.nationality = g('vault-nationality');
    p.dateOfBirth = g('vault-dob');
    p.gender = g('vault-gender');
    p.links = p.links || {};
    p.links.linkedin = g('vault-linkedin');
    p.links.github = g('vault-github');
    p.links.portfolio = g('vault-portfolio');
    p.preferences = p.preferences || {};
    p.preferences.visaStatus = g('vault-visa');
    p.preferences.noticePeriod = g('vault-notice');
    p.preferences.yearsOfExperience = g('vault-years');
    const curMo = g('vault-curSalary');
    p.preferences.currentSalaryMonthly = curMo;
    p.preferences.currentSalaryAnnual = curMo && /^\d+$/.test(curMo) ? String(Number(curMo) * 12) : '';
    const expMo = g('vault-expSalary');
    p.preferences.expectedSalaryMonthly = expMo;
    p.preferences.expectedSalaryAnnual = expMo && /^\d+$/.test(expMo) ? String(Number(expMo) * 12) : p.preferences.expectedSalaryAnnual;
    p.preferences.drivingLicense = g('vault-license');
    p.preferences.languages = g('vault-languages');
    await window.copilotAPI.saveProfile(p);
    await window.copilotAPI.ragSync?.(false).catch(() => {});
    if (statusEl) statusEl.textContent = `✓ Saved to profile & RAG memory at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} — ready to reuse on every application form.`;
    showToast('Autofill Details Vault saved & synced!');
  } catch (err) {
    if (statusEl) statusEl.textContent = `Error saving: ${err.message}`;
    showToast('Vault save error: ' + err.message);
  }
}

function renderFormMemoryList(mem = {}) {
  const listEl = document.getElementById('formMemoryList');
  if (!listEl) return;
  const entries = Object.entries(mem || {}).sort((a, b) => String(b[1]?.updatedAt || '').localeCompare(String(a[1]?.updatedAt || '')));
  if (!entries.length) {
    listEl.innerHTML = '<div class="muted" style="font-size:11.5px;padding:6px 0;">No custom saved answers yet — add one above (or type on any form) and EdgeHire will remember &amp; reuse it automatically.</div>';
    return;
  }
  listEl.innerHTML = entries.map(([key, item]) => {
    const scope = item.host === 'global' ? 'All Sites' : (item.host || 'global');
    return `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:9px;background:rgba(255,255,255,0.035);border:1px solid rgba(255,255,255,0.07);font-size:11.8px;">
        <div style="min-width:0;flex:1;">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <strong style="color:#f1f5f9;">${esc(item.label || key)}</strong>
            <span style="font-size:9.5px;padding:1px 6px;border-radius:999px;background:${item.host === 'global' ? 'rgba(16,185,129,0.16);color:#6ee7b7' : 'rgba(59,130,246,0.16);color:#93c5fd'};">${esc(scope)}</span>
          </div>
          <div style="color:#cbd5e1;margin-top:2px;word-break:break-word;">${esc(item.answer || '')}</div>
        </div>
        <div style="display:flex;gap:4px;flex-shrink:0;">
          <button class="chip-btn" style="padding:2px 8px;font-size:10.5px;" onclick="editFormMemoryEntryFromUi(${attrJson(key)}, ${attrJson(item.label || '')}, ${attrJson(item.answer || '')}, ${attrJson(item.host || 'global')})">Edit</button>
          <button class="chip-btn" style="padding:2px 8px;font-size:10.5px;color:#fca5a5;" onclick="deleteFormMemoryEntryFromUi(${attrJson(key)})">Delete</button>
        </div>
      </div>`;
  }).join('');
}

async function addFormMemoryEntryFromUi() {
  const lbl = (document.getElementById('fm-label')?.value || '').trim();
  const ans = (document.getElementById('fm-answer')?.value || '').trim();
  const host = (document.getElementById('fm-host')?.value || 'global').trim();
  if (!lbl || !ans) return showToast('Enter both a question label and an answer to save.');
  const updated = await window.copilotAPI.saveFormMemoryEntry({ hostUrl: host, label: lbl, answer: ans });
  document.getElementById('fm-label').value = '';
  document.getElementById('fm-answer').value = '';
  renderFormMemoryList(updated || {});
  showToast(`Saved "${lbl}" for ${host === 'global' ? 'all sites' : host}!`);
}

function editFormMemoryEntryFromUi(key, label, answer, host) {
  const lEl = document.getElementById('fm-label');
  const aEl = document.getElementById('fm-answer');
  const hEl = document.getElementById('fm-host');
  if (lEl) lEl.value = label || '';
  if (aEl) aEl.value = answer || '';
  if (hEl && [...hEl.options].some((o) => o.value === host)) hEl.value = host;
  lEl?.focus();
  showToast('Loaded into editor — update & click + Save & Reuse');
}

async function deleteFormMemoryEntryFromUi(key) {
  if (!key || !window.copilotAPI.deleteFormMemoryEntry) return;
  const updated = await window.copilotAPI.deleteFormMemoryEntry(key);
  renderFormMemoryList(updated || {});
  showToast('Removed saved answer from Form Memory.');
}

async function loadCustomBoards() {
  try {
    const p = await window.copilotAPI.getProfile();
    const el = document.getElementById('customBoardsInput');
    if (el) el.value = Array.isArray(p.customBoards) ? p.customBoards.join('\n') : (p.customBoards || '');
  } catch {}
}

async function saveCustomBoards() {
  const el = document.getElementById('customBoardsInput');
  if (!el) return;
  const boards = el.value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const p = await window.copilotAPI.getProfile();
  p.customBoards = boards;
  await window.copilotAPI.saveProfile(p);
  showToast(`Saved ${boards.length} custom ATS board(s) to watchlist!`);
}

// ===== VOICE MOCK INTERVIEWER & LOCAL MODEL PULLER =====
let mockInterviewState = {
  company: '',
  role: '',
  jdText: '',
  history: [],
  currentQuestion: '',
  round: 0,
  voiceOn: true,
  micRecording: false,
  targets: []
};

function pickNaturalInterviewerVoice() {
  if (!window.speechSynthesis) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  return voices.find((v) => /natural|neural|aria|guy|jenny|ryan/i.test(v.name) && /^en/i.test(v.lang))
    || voices.find((v) => /^en-(us|gb|ae|au)/i.test(v.lang))
    || voices[0] || null;
}

let activeMockAudio = null;

function stopMockVoiceAudio() {
  if (activeMockAudio) {
    try { activeMockAudio.pause(); activeMockAudio.src = ''; } catch {}
    activeMockAudio = null;
  }
  if (window.speechSynthesis) {
    try { window.speechSynthesis.cancel(); } catch {}
  }
}

async function speakMockInterviewer(text) {
  if (!mockInterviewState.voiceOn || !text) return;
  stopMockVoiceAudio();
  const cleanSpeech = String(text).replace(/[*#`_]/g, '').slice(0, 440);
  if (window.copilotAPI?.ttsSpeak) {
    try {
      const res = await window.copilotAPI.ttsSpeak({ text: cleanSpeech, voice: 'af_heart', speed: 1.03 });
      if (!mockInterviewState.voiceOn) return;
      if (res?.ok && res.wavDataUrl) {
        const audio = new Audio(res.wavDataUrl);
        activeMockAudio = audio;
        await audio.play().catch(() => {});
        return;
      }
    } catch {}
  }
  if (!window.speechSynthesis) return;
  try {
    const u = new SpeechSynthesisUtterance(cleanSpeech);
    const chosen = pickNaturalInterviewerVoice();
    if (chosen) u.voice = chosen;
    u.rate = 1.02;
    u.pitch = 0.98;
    window.speechSynthesis.speak(u);
  } catch {}
}

function toggleMockInterviewerVoice() {
  mockInterviewState.voiceOn = !mockInterviewState.voiceOn;
  const btn = document.getElementById('mockVoiceToggleBtn');
  if (btn) {
    btn.classList.toggle('ctrl-active', mockInterviewState.voiceOn);
    btn.textContent = mockInterviewState.voiceOn ? 'AI Voice: ON' : 'AI Voice: OFF';
  }
  if (!mockInterviewState.voiceOn) stopMockVoiceAudio();
}

function replayCurrentMockQuestion() {
  if (mockInterviewState.currentQuestion) speakMockInterviewer(mockInterviewState.currentQuestion);
}

async function launchMockInterviewForContext({ company = '', role = '', jdText = '' } = {}) {
  switchPage('interview');
  await loadMockInterviewPage();
  const sel = document.getElementById('interviewTargetSelect');
  if (sel) {
    const customOptVal = '__custom__';
    let opt = [...sel.options].find((o) => o.value === customOptVal);
    if (!opt) {
      opt = document.createElement('option');
      opt.value = customOptVal;
      sel.prepend(opt);
    }
    opt.textContent = `Active Scan: ${company || 'Target'} — ${role || 'Role'}`;
    sel.value = customOptVal;
    mockInterviewState.company = company || 'Target Company';
    mockInterviewState.role = role || 'AI & Solutions Engineer';
    mockInterviewState.jdText = jdText || '';
    const jdBox = document.getElementById('mockCustomJdInput');
    if (jdBox) jdBox.value = jdText || `${company} — ${role}`;
  }
  await startMockInterview();
}

async function loadMockInterviewPage() {
  window.copilotAPI?.ttsPreload?.().catch(() => {});
  const sel = document.getElementById('interviewTargetSelect');
  if (!sel) return;
  const [apps, queue] = await Promise.all([
    window.copilotAPI.getApplications().catch(() => []),
    window.copilotAPI.getJobsQueue().catch(() => [])
  ]);
  const targets = [];
  (apps || [])
    .filter((a) => ['Interview', 'Replied', 'Offer'].includes(a.status))
    .forEach((a) => {
      targets.push({
        id: `app_${a.id}`,
        label: `[${a.status}] ${a.company} — ${a.role}`,
        company: a.company,
        role: a.role,
        jdText: a.notes || ''
      });
    });
  (queue || [])
    .filter((j) => (j.status || 'queued') === 'queued')
    .sort((a, b) => Number(b.probabilityScore || b.score || 0) - Number(a.probabilityScore || a.score || 0))
    .slice(0, 12)
    .forEach((j) => {
      targets.push({
        id: `job_${j.id}`,
        label: `[${Math.round(Number(j.probabilityScore || j.score || 0))}%] ${j.company || j.portal} — ${j.title}`,
        company: j.company || j.portal,
        role: j.title,
        jdText: j.description || j.snippet || ''
      });
    });
  if (lastScannedJdMeta) {
    targets.unshift({
      id: '__last_scan__',
      label: `[Last Scanned] ${lastScannedJdMeta.company} — ${lastScannedJdMeta.title}`,
      company: lastScannedJdMeta.company,
      role: lastScannedJdMeta.title,
      jdText: lastScannedJdMeta.jdText || ''
    });
  }
  mockInterviewState.targets = targets;
  sel.innerHTML = targets.length
    ? targets.map((t) => `<option value="${esc(t.id)}">${esc(t.label)}</option>`).join('')
    : '<option value="__default__">General AI & Solutions Architect (Dubai)</option>';
  onMockTargetSelectChange();
}

function onMockTargetSelectChange() {
  const sel = document.getElementById('interviewTargetSelect');
  const jdBox = document.getElementById('mockCustomJdInput');
  const hit = (mockInterviewState.targets || []).find((t) => t.id === sel?.value);
  if (hit) {
    mockInterviewState.company = hit.company;
    mockInterviewState.role = hit.role;
    mockInterviewState.jdText = hit.jdText || '';
    if (jdBox) jdBox.value = hit.jdText || `${hit.company} — ${hit.role}`;
  } else {
    mockInterviewState.company = 'Dubai AI / SaaS Company';
    mockInterviewState.role = 'Forward-Deployed / AI Solutions Engineer';
  }
}

async function startMockInterview() {
  const btn = document.getElementById('startMockBtn');
  const stage = document.getElementById('mockQuestionStage');
  const feed = document.getElementById('mockFeedbackFeed');
  const mode = document.getElementById('interviewModeSelect')?.value || 'cto';
  const jdBox = document.getElementById('mockCustomJdInput');
  const jdText = (jdBox?.value || mockInterviewState.jdText || '').trim();
  mockInterviewState.jdText = jdText;
  mockInterviewState.history = [];
  mockInterviewState.round = 1;
  if (feed) feed.innerHTML = '';
  if (btn) { btn.disabled = true; btn.textContent = 'Preparing Q1…'; }
  try {
    const res = await window.copilotAPI.mockInterviewStep({
      targetCompany: mockInterviewState.company || 'Target Company',
      targetRole: mockInterviewState.role || 'AI & Solutions Engineer',
      jdText,
      mode,
      history: [],
      userAnswer: ''
    }, { model: selectedModel, preferCloud, geminiKey });
    const s = res?.step || {};
    const qText = s.question || `Walk me through the hardest reliability problem you solved on your 500-vehicle UAE platform and how that applies at ${mockInterviewState.company || 'our team'}.`;
    mockInterviewState.currentQuestion = qText;
    mockInterviewState.history.push({ role: 'interviewer', text: qText });
    if (stage) stage.style.display = 'flex';
    document.getElementById('mockTopicBadge').textContent = `Q1 · ${s.focusTopic || mode.toUpperCase()}`;
    document.getElementById('mockCurrentQuestionText').textContent = qText;
    document.getElementById('mockCurrentTip').textContent = s.tipBeforeAnswering ? `Tip: ${s.tipBeforeAnswering}` : 'Aim for a concrete 35–55 second answer with numbers.';
    speakMockInterviewer(qText);
  } catch (err) {
    showToast('Mock Interview error: ' + err.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Restart Interview'; }
  }
}

async function gradeAndAdvanceMockAnswer(answerText) {
  const clean = String(answerText || '').trim();
  if (!clean || clean.length < 4) return showToast('Speak or type an answer first.');
  const mode = document.getElementById('interviewModeSelect')?.value || 'cto';
  const submitBtn = document.getElementById('mockSubmitTextBtn');
  const micStatus = document.getElementById('mockMicStatus');
  if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Grading…'; }
  if (micStatus) micStatus.textContent = 'Evaluating answer & preparing follow-up question…';

  try {
    mockInterviewState.history.push({ role: 'candidate', text: clean });
    const res = await window.copilotAPI.mockInterviewStep({
      targetCompany: mockInterviewState.company,
      targetRole: mockInterviewState.role,
      jdText: mockInterviewState.jdText,
      mode,
      history: mockInterviewState.history,
      userAnswer: clean
    }, { model: selectedModel, preferCloud, geminiKey });
    const g = res?.step || {};
    const score = Number(g.scoreOutOf10 || 7);
    const scoreColor = score >= 8 ? '#34d399' : (score >= 6 ? '#fbbf24' : '#fca5a5');
    const feed = document.getElementById('mockFeedbackFeed');
    if (feed) {
      const card = document.createElement('div');
      card.className = 'card';
      card.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <strong style="color:var(--text-strong);font-size:13px;">Round ${mockInterviewState.round} Feedback</strong>
          <span class="score-badge" style="color:${scoreColor};">${score}/10 &middot; ${esc(g.verdictLabel || 'Graded')}</span>
        </div>
        <div class="muted" style="font-size:12px;"><strong>Your Answer:</strong> "${esc(clean)}"</div>
        ${g.whatWorked ? `<div style="font-size:12px;"><strong style="color:#34d399;">What Worked:</strong> ${esc(g.whatWorked)}</div>` : ''}
        ${g.watchOutFix ? `<div style="font-size:12px;"><strong style="color:#fbbf24;">Fix / Watch Out:</strong> ${esc(g.watchOutFix)}</div>` : ''}
        ${g.sharper30sAnswer ? `<div style="font-size:12px;background:rgba(79,130,247,0.08);border:1px solid rgba(79,130,247,0.25);padding:7px 9px;border-radius:6px;"><strong style="color:#93c5fd;">Sharper 30s Version:</strong> ${esc(g.sharper30sAnswer)}</div>` : ''}`;
      feed.prepend(card);
    }

    mockInterviewState.round += 1;
    const nextQ = g.nextQuestion || 'What architectural tradeoff would you make first during your initial 30 days on our team?';
    mockInterviewState.currentQuestion = nextQ;
    mockInterviewState.history.push({ role: 'interviewer', text: nextQ });
    document.getElementById('mockTopicBadge').textContent = `Q${mockInterviewState.round} · ${g.nextFocusTopic || 'Follow-Up'}`;
    document.getElementById('mockCurrentQuestionText').textContent = nextQ;
    document.getElementById('mockCurrentTip').textContent = 'Ready when you are — click Speak Answer or type below.';
    const txtIn = document.getElementById('mockTextAnswerInput');
    if (txtIn) txtIn.value = '';
    if (micStatus) micStatus.textContent = `Graded Round ${mockInterviewState.round - 1} (${score}/10). Listening ready for Q${mockInterviewState.round}.`;

    const spokenSummary = g.watchOutFix
      ? `Score ${score} out of 10. Quick fix: ${g.watchOutFix}. Next question: ${nextQ}`
      : `Score ${score} out of 10. Next question: ${nextQ}`;
    speakMockInterviewer(spokenSummary);
  } catch (err) {
    showToast('Grading error: ' + err.message);
  } finally {
    if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Grade Answer →'; }
  }
}

async function toggleMockMicAnswer() {
  const micBtn = document.getElementById('mockMicBtn');
  const micStatus = document.getElementById('mockMicStatus');
  if (mockInterviewState.micRecording && typeof activeMicStopFn === 'function') {
    activeMicStopFn();
    return;
  }
  if (window.speechSynthesis) window.speechSynthesis.cancel();
  mockInterviewState.micRecording = true;
  if (micBtn) {
    micBtn.textContent = 'Stop & Grade Answer';
    micBtn.className = 'primary-btn';
  }
  if (micStatus) micStatus.textContent = 'Listening via offline Whisper mic… speak your answer naturally.';
  try {
    const clip = await captureVoiceClip({ maxMs: 45000, minSpeechMs: 900 });
    if (micStatus) micStatus.textContent = 'Transcribing answer locally with Whisper…';
    const res = await window.copilotAPI.voiceProcessAudio({ samples: clip, allowUnlocked: true });
    const spoken = String(res?.transcript || '').trim();
    const txtIn = document.getElementById('mockTextAnswerInput');
    if (txtIn && spoken) txtIn.value = spoken;
    if (!spoken || /^\[BLANK_AUDIO\]$/i.test(spoken)) {
      if (micStatus) micStatus.textContent = 'No speech heard — try speaking closer to mic or type below.';
      return;
    }
    await gradeAndAdvanceMockAnswer(spoken);
  } catch (err) {
    if (micStatus) micStatus.textContent = `Mic error: ${err.message}`;
  } finally {
    mockInterviewState.micRecording = false;
    if (micBtn) {
      micBtn.textContent = 'Speak Answer (Whisper Mic)';
      micBtn.className = 'green-btn';
    }
  }
}

function submitMockAnswerText() {
  const txt = document.getElementById('mockTextAnswerInput')?.value || '';
  return gradeAndAdvanceMockAnswer(txt);
}

let pullProgressUnsub = null;
async function pullOllamaModelFromUi(modelName) {
  const statusEl = document.getElementById('ollamaPullStatus');
  if (!window.copilotAPI.pullOllamaModel) return;
  if (pullProgressUnsub) { pullProgressUnsub(); pullProgressUnsub = null; }
  if (window.copilotAPI.onPullProgress) {
    pullProgressUnsub = window.copilotAPI.onPullProgress((p) => {
      if (statusEl && p?.model === modelName) {
        statusEl.textContent = p.pct !== null
          ? `Pulling ${modelName}: ${p.status} (${p.pct}%)…`
          : `Pulling ${modelName}: ${p.status}…`;
      }
    });
  }
  if (statusEl) statusEl.textContent = `Starting Ollama pull for ${modelName}…`;
  showToast(`Downloading ${modelName} via Ollama…`);
  try {
    await window.copilotAPI.pullOllamaModel(modelName);
    if (statusEl) statusEl.innerHTML = `<strong style="color:#34d399;">${esc(modelName)} installed &amp; ready ✓</strong>`;
    showToast(`${modelName} installed & ready!`);
    await refreshAiHealth();
  } catch (err) {
    if (statusEl) statusEl.innerHTML = `<span style="color:#fca5a5;">Pull error (${esc(modelName)}): ${esc(err.message)}</span>`;
    showToast(`Pull failed: ${err.message}`);
  } finally {
    if (pullProgressUnsub) { pullProgressUnsub(); pullProgressUnsub = null; }
  }
}

function __bootEdgeHireApp() {
  if (window.__edgehireBooted) return;
  window.__edgehireBooted = true;
  document.querySelectorAll('.portal-webview').forEach((wv) => {
    wv.addEventListener('did-navigate', (e) => {
      if (e.isMainFrame === false || /cs\.ns1p\.net/i.test(e.url || '')) return;
      if (wv.id === `wv-${activePortal}`) document.getElementById('urlInput').value = e.url;
    });
    wv.addEventListener('did-navigate-in-page', (e) => {
      if (e.isMainFrame === false || /cs\.ns1p\.net/i.test(e.url || '')) return;
      if (wv.id === `wv-${activePortal}`) document.getElementById('urlInput').value = e.url;
      clearTimeout(ambientTimer);
      ambientTimer = setTimeout(() => maybeRunAmbientWhisper(wv), 2400);
    });
    wv.addEventListener('did-finish-load', () => {
      window.PortalBridge.installSubmitWatcher(wv);
      if (autoFillOnOpen && wv.id === `wv-${activePortal}`) {
        const curUrl = (wv.getURL() || '').split('?')[0];
        const isSearchOrLogin = /login|signin|nlogin|authwall|signup|join|checkpoint|oauth|accounts\.google|linkedin\.com\/jobs\/?$|linkedin\.com\/jobs\/search|linkedin\.com\/search\/|indeed\.com\/jobs|bayt\.com\/en\/.*\/jobs|naukrigulf\.com\/.*jobs-in-/i.test(curUrl);
        if (!isSearchOrLogin && !autoFilledUrls.has(curUrl)) {
          setTimeout(async () => {
            try {
              const info = await window.PortalBridge.extractPage(wv);
              if (info?.hasForm) {
                autoFilledUrls.add(curUrl);
                runSmartAutofill({ silentEmpty: true });
              }
            } catch {}
          }, 1400);
        }
      }
      clearTimeout(ambientTimer);
      ambientTimer = setTimeout(() => maybeRunAmbientWhisper(wv), 2600);
    });
    let lastAutoStepFillAt = 0;
    wv.addEventListener('console-message', (e) => {
      if (typeof e.message === 'string' && e.message.startsWith('__EDGEHIRE_SUBMITTED__')) {
        try {
          const info = JSON.parse(e.message.slice('__EDGEHIRE_SUBMITTED__'.length));
          handleAutoSubmitted(info);
        } catch {}
      } else if (typeof e.message === 'string' && e.message.startsWith('__EDGEHIRE_STEP_CHANGED__')) {
        const now = Date.now();
        if (autoFillOnOpen && wv.id === `wv-${activePortal}` && !autoFillRunning && (now - lastAutoStepFillAt) > 5000) {
          lastAutoStepFillAt = now;
          setTimeout(() => runSmartAutofill({ silentEmpty: true }), 550);
        }
      }
    });
    wv.addEventListener('did-fail-load', (e) => {
      if (e.errorCode !== -3 && wv.id === `wv-${activePortal}`) {
        showToast(`Load error (${e.errorDescription}) on ${e.validatedURL}`);
      }
    });
  });

  if (window.copilotAPI.onOpenTabUrl) {
    window.copilotAPI.onOpenTabUrl((url) => {
      openJobFromCard(url, 'custom');
    });
  }

  if (window.copilotAPI.onTelegramGmailScanRequest) {
    window.copilotAPI.onTelegramGmailScanRequest(async (reqId) => {
      try {
        const res = await scanGmailRepliesIntoCrm({ silent: true, autoLoadGmail: true });
        window.copilotAPI.reportTelegramGmailScanResult({ reqId, ...res });
      } catch (err) {
        window.copilotAPI.reportTelegramGmailScanResult({ reqId, scanned: 0, updated: 0, reason: err?.message || 'Scan failed' });
      }
    });
  }

  document.getElementById('geminiKeyInput').value = geminiKey;
  document.getElementById('routingPrefSelect').value = routingMode;
  const tplSel = document.getElementById('resumeTemplateSelect');
  if (tplSel) tplSel.value = selectedResumeTemplate;
  const tgTok = document.getElementById('telegramBotTokenInput');
  const tgChat = document.getElementById('telegramChatIdInput');
  if (tgTok) tgTok.value = telegramBotToken;
  if (tgChat) tgChat.value = telegramChatId;
  window.copilotAPI.getProfile().then((p) => {
    const tg = p?.integrations?.telegram;
    if (tg?.botToken && tg.botToken !== telegramBotToken) {
      telegramBotToken = tg.botToken;
      localStorage.setItem('eh_tg_token', telegramBotToken);
      if (tgTok) tgTok.value = telegramBotToken;
    }
    if (tg?.chatId && String(tg.chatId) !== String(telegramChatId)) {
      telegramChatId = String(tg.chatId);
      localStorage.setItem('eh_tg_chat', telegramChatId);
      if (tgChat) tgChat.value = telegramChatId;
    }
  }).catch(() => {});
  const pill = document.getElementById('autoFillModePill');
  if (pill) {
    pill.className = 'status-pill ' + (autoFillOnOpen ? 'auto-on' : 'off');
    pill.innerHTML = `<span>${autoFillOnOpen ? 'Auto-Fill: ON' : 'Auto-Fill: OFF'}</span>`;
  }
  initSplitResizer();
  renderAutonomyDial();
  renderJarvisPills();
  renderAiControls();
  initRadarScopeControls();
  syncAppliedJobKeys();
  syncScannedQueueClean().then(() => {
    updateScannedQueueBadge();
    refreshAgentThought({ useAi: false });
  });
  refreshVoiceLockStatus();
  refreshAiHealth();
  refreshTelemetry();
  renderMorningBriefing().then(() => Promise.all([restoreAgentChatHistory(), restorePersonalChatHistory()]));
  startMorningRoutineScheduler();

  renderCurrentQuranVerse();
  setInterval(() => { advanceQuranVerse(false); }, 60000);

  setInterval(() => {
    const wv = getActiveWebview();
    if (wv && ambientEyesOn) maybeRunAmbientWhisper(wv);
  }, 7000);

  let cmdPaletteIdx = 0;
  let cmdPaletteFiltered = [];

  const CMD_PALETTE_ITEMS = [
    { group: 'Portal & Apply', label: 'Scan LinkedIn Hiring Posts (All UAE)', desc: 'Find direct hiring feed posts with emails & poster DMs', shortcut: 'Posts', run: () => runLinkedInHiringPostsScan() },
    { group: 'Portal & Apply', label: 'Scan Current Portal Page', desc: 'Extract, score & save matching roles on open page', shortcut: 'Scan', run: () => scanAndSaveCurrentPage() },
    { group: 'Portal & Apply', label: 'Analyze Open Job / Fit Score', desc: 'Deep JD match + shield + gaps analysis', shortcut: 'Match', run: () => analyzeActiveJob() },
    { group: 'Portal & Apply', label: 'Smart Autofill Form', desc: 'Fill open application form fields & attach CV', shortcut: 'Fill', run: () => runSmartAutofill({ silentEmpty: false }) },
    { group: 'Portal & Apply', label: 'Pre-Submit Form Check', desc: 'Verify required fields before submitting', shortcut: 'Audit', run: () => checkFormBeforeSubmit() },
    { group: 'Portal & Apply', label: 'Visual Form Inspect', desc: 'Snapshot open tab & let vision/AI check fields', shortcut: 'Vision', run: () => runVisualFormInspect() },
    { group: 'Portal & Apply', label: 'Download Common Resume PDF (Share Ready)', desc: 'Save clean master Mohamed_Thawfeeq_Resume.pdf to share anywhere', shortcut: 'Share', run: () => downloadCommonResumePdf() },
    { group: 'Portal & Apply', label: 'Tailor Resume PDF for Active Job', desc: 'Generate ATS-tailored PDF for the open role', shortcut: 'PDF', run: () => tailorActiveResumeFromPortal() },
    { group: 'Portal & Apply', label: 'Generate Solutions Brief PDF', desc: 'Build custom Solutions Architect brief for company', shortcut: 'Brief', run: () => generateSolutionBriefForActive() },
    { group: 'Outreach & CRM', label: 'Draft LinkedIn DM + Attach CV', desc: 'Write recruiter outreach message & attach tailored CV PDF', shortcut: 'DM+CV', run: () => runLinkedInDmAndAttach() },
    { group: 'Outreach & CRM', label: 'Run HR Blitz Queue', desc: 'Verify HR emails & prep outreach batch across CRM', shortcut: 'Blitz', run: () => runHrBlitzQueue() },
    { group: 'Outreach & CRM', label: 'Scan Gmail Replies into CRM', desc: 'Check inbox for interview invites & recruiter replies', shortcut: 'Gmail', run: () => scanGmailRepliesIntoCrm({ silent: false }) },
    { group: 'Workflow', label: 'Run Autonomous Goal Loop', desc: 'Multi-step Think → Act → Verify loop inside Commands', shortcut: 'Goal', run: () => promptAndRunGoalLoop() },
    { group: 'Workflow', label: '1-Click Full Apply Bundle (Top Winner)', desc: 'Open → Score → Tailor CV → Brief → Autofill → HR prep', shortcut: 'Bundle', run: () => runFullApplyBundle() },
    { group: 'Workflow', label: 'Run 9 AM Morning Routine Now', desc: 'Gmail sync + 24h ATS scan + Brain refresh + Telegram brief', shortcut: '9AM', run: () => runMorningAutonomousRoutine({ manual: true }) },
    { group: 'Workflow', label: 'Run Morning Mission', desc: 'Daily scan across all UAE & remote target boards', shortcut: 'Mission', run: () => runMorningMission() },
    { group: 'Workflow', label: 'Open Next Queued Saved Job', desc: 'Jump straight to next unapplied role in Saved Queue', shortcut: 'Next', run: () => openNextQueuedJob() },
    { group: 'Personal Companion', label: 'Open Personal Companion (Private)', desc: 'Private space for faith, reflection, emotions & guidance', shortcut: 'Personal', run: () => { switchPage('portals'); switchSubtab('personal'); } },
    { group: 'Personal Companion', label: 'Open Command Center Chat', desc: 'Fast operational AI tools, Gmail, DM, JD scan & autofill', shortcut: 'Commands', run: () => { switchPage('portals'); switchSubtab('chat'); } },
    { group: 'Personal Companion', label: 'Self-Doubt & Hope Support', desc: 'Speak openly in Personal Companion grounded in Qur’an', shortcut: 'Hope', run: () => askEmotionalGuidancePreset('doubt') },
    { group: 'Personal Companion', label: 'Decision Clarity / Istikhara', desc: 'Istikharah mindset & calm decision reflection', shortcut: 'Decision', run: () => askEmotionalGuidancePreset('decision') },
    { group: 'Personal Companion', label: 'Stress Relief & Peace', desc: 'Calm grounding reflection and dhikr reset', shortcut: 'Peace', run: () => askEmotionalGuidancePreset('stress') },
    { group: 'Personal Companion', label: 'Gratitude & Shukr Reset', desc: 'Ground yourself in blessings and real progress', shortcut: 'Shukr', run: () => askEmotionalGuidancePreset('gratitude') },
    { group: 'Personal Companion', label: 'Reflect on Current Qur’an Verse', desc: 'Unpack the displayed hope ayah inside Personal Companion', shortcut: 'Reflect', run: () => reflectCurrentQuranVerse() },
    { group: 'Personal Companion', label: 'Next Qur’an Hope Verse', desc: 'Cycle to the next verified uplifting verse', shortcut: 'Ayah', run: () => advanceQuranVerse(true) },
    { group: 'Navigation', label: 'Go to Work Desk / Portals', desc: 'Switch to main split browser + Copilot view', shortcut: 'Desk', run: () => switchPage('portals') },
    { group: 'Navigation', label: 'Go to Saved Jobs Queue', desc: 'View & batch-manage all saved matching jobs', shortcut: 'Saved', run: () => switchPage('saved') },
    { group: 'Navigation', label: 'Go to Applied & HR CRM', desc: 'Track submitted applications & recruiter follow-ups', shortcut: 'CRM', run: () => switchPage('digest') },
    { group: 'Navigation', label: 'Go to Mock Interview Studio', desc: 'Practice voice interview Q&A against active JD', shortcut: 'Voice', run: () => switchPage('interview') },
    { group: 'Navigation', label: 'Go to Resume Studio', desc: 'Inspect & manage base + tailored resume variants', shortcut: 'CV', run: () => switchPage('resume') },
    { group: 'Navigation', label: 'Go to RAG Vectors', desc: 'Inspect indexed experience & evidence chunks', shortcut: 'RAG', run: () => switchPage('rag') },
    { group: 'Navigation', label: 'Open Autofill Details Vault', desc: 'Edit phone, address, visa, salary & reusable Form Memory', shortcut: 'Vault', run: () => openAutofillVault() },
    { group: 'Navigation', label: 'Go to Settings', desc: 'Configure Ollama models, Telegram bot & preferences', shortcut: 'Prefs', run: () => switchPage('settings') },
    { group: 'Portals', label: 'Open LinkedIn Jobs', desc: 'Navigate active browser tab to LinkedIn', shortcut: 'LI', run: () => openPortalFromRail('linkedin') },
    { group: 'Portals', label: 'Open NaukriGulf', desc: 'Navigate active browser tab to NaukriGulf', shortcut: 'NG', run: () => openPortalFromRail('naukrigulf') },
    { group: 'Portals', label: 'Open Indeed UAE', desc: 'Navigate active browser tab to Indeed UAE', shortcut: 'IN', run: () => openPortalFromRail('indeed') },
    { group: 'Portals', label: 'Open Bayt', desc: 'Navigate active browser tab to Bayt', shortcut: 'BY', run: () => openPortalFromRail('bayt') },
    { group: 'Portals', label: 'Open Gmail', desc: 'Navigate active browser tab to Gmail inbox', shortcut: 'GM', run: () => openPortalFromRail('gmail') },
    { group: 'Workspace', label: 'Toggle Wide Copilot Chat', desc: 'Expand or restore Copilot panel width', shortcut: 'Wide', run: () => toggleWideChat() },
    { group: 'Workspace', label: 'Toggle Voice Mic (Jarvis)', desc: 'Start or stop voice input command', shortcut: 'Ctrl+Shift+J', run: () => toggleJarvisMic() },
    { group: 'Workspace', label: 'Reset Command Center History', desc: 'Clear Command Center conversation cleanly', shortcut: 'Clear', run: () => clearAgentChat() },
    { group: 'Workspace', label: 'Reset Personal Companion History', desc: 'Clear private Personal Companion conversation cleanly', shortcut: 'Reset', run: () => clearPersonalChat() }
  ];

  function openCommandPalette() {
    const backdrop = document.getElementById('cmdPaletteBackdrop');
    const input = document.getElementById('cmdPaletteInput');
    if (!backdrop) return;
    backdrop.style.display = 'flex';
    cmdPaletteIdx = 0;
    if (input) {
      input.value = '';
      setTimeout(() => input.focus(), 10);
    }
    renderCommandPaletteList();
  }

  function closeCommandPalette() {
    const backdrop = document.getElementById('cmdPaletteBackdrop');
    if (backdrop) backdrop.style.display = 'none';
  }

  function renderCommandPaletteList() {
    const listEl = document.getElementById('cmdPaletteList');
    const input = document.getElementById('cmdPaletteInput');
    if (!listEl) return;
    const q = (input?.value || '').trim().toLowerCase();
    cmdPaletteFiltered = q
      ? CMD_PALETTE_ITEMS.filter((it) =>
          it.label.toLowerCase().includes(q) ||
          it.desc.toLowerCase().includes(q) ||
          it.group.toLowerCase().includes(q)
        )
      : CMD_PALETTE_ITEMS.slice();

    if (cmdPaletteIdx >= cmdPaletteFiltered.length) cmdPaletteIdx = Math.max(0, cmdPaletteFiltered.length - 1);

    if (!cmdPaletteFiltered.length) {
      listEl.innerHTML = '<div style="padding:18px;text-align:center;color:var(--text-3);font-size:12.5px;">No matching commands found.</div>';
      return;
    }

    listEl.innerHTML = cmdPaletteFiltered.map((it, idx) => `
      <div class="cmd-item ${idx === cmdPaletteIdx ? 'active' : ''}" data-cmd-idx="${idx}" onclick="runCommandPaletteItem(${idx})">
        <div class="min-w-0 flex-1">
          <div class="text-[12.5px] font-medium text-[var(--text-1)] truncate">${it.label}</div>
          <div class="text-[11px] text-[var(--text-3)] truncate">${it.group} · ${it.desc}</div>
        </div>
        ${it.shortcut ? `<span class="cmd-kbd shrink-0">${it.shortcut}</span>` : ''}
      </div>
    `).join('');

    const activeEl = listEl.querySelector('.cmd-item.active');
    if (activeEl) activeEl.scrollIntoView({ block: 'nearest' });
  }

  function runCommandPaletteItem(idx) {
    const item = cmdPaletteFiltered[idx];
    closeCommandPalette();
    if (item && typeof item.run === 'function') {
      try {
        item.run();
      } catch (err) {
        console.error('Command palette run error:', err);
      }
    }
  }

  function handleCommandPaletteKey(e) {
    if (!cmdPaletteFiltered.length && e.key !== 'Escape') return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      cmdPaletteIdx = (cmdPaletteIdx + 1) % cmdPaletteFiltered.length;
      renderCommandPaletteList();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      cmdPaletteIdx = (cmdPaletteIdx - 1 + cmdPaletteFiltered.length) % cmdPaletteFiltered.length;
      renderCommandPaletteList();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      runCommandPaletteItem(cmdPaletteIdx);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeCommandPalette();
    }
  }

  window.EDGEHIRE_CMD_ITEMS = CMD_PALETTE_ITEMS;
  window.openCommandPalette = () => {
    if (typeof window.__openReactCmdk === 'function') {
      window.__openReactCmdk(true);
      return;
    }
    openCommandPalette();
  };
  window.closeCommandPalette = () => {
    if (typeof window.__openReactCmdk === 'function') {
      window.__openReactCmdk(false);
      return;
    }
    closeCommandPalette();
  };
  window.renderCommandPaletteList = renderCommandPaletteList;
  window.runCommandPaletteItem = runCommandPaletteItem;
  window.handleCommandPaletteKey = handleCommandPaletteKey;

  try {
    window.lucide?.createIcons?.();
  } catch (e) {}

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      if (typeof window.__openReactCmdk === 'function') return;
      e.preventDefault();
      const backdrop = document.getElementById('cmdPaletteBackdrop');
      if (backdrop && backdrop.style.display === 'flex') {
        closeCommandPalette();
      } else {
        openCommandPalette();
      }
      return;
    }
    if (e.key === 'Escape') {
      toggleMoreToolsMenu(false);
      toggleRailStatusPopover(false);
      toggleChatToolsDrawer(false);
      if (typeof window.__openReactCmdk === 'function') return;
      const backdrop = document.getElementById('cmdPaletteBackdrop');
      if (backdrop && backdrop.style.display === 'flex') {
        e.preventDefault();
        closeCommandPalette();
        return;
      }
    }
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'j') {
      e.preventDefault();
      toggleJarvisMic();
    }
  });

  document.addEventListener('click', (e) => {
    const actions = document.getElementById('browserActions');
    const pop = document.getElementById('moreToolsPopover');
    if (pop && pop.style.display !== 'none' && actions && !actions.contains(e.target)) {
      pop.style.display = 'none';
    }
    const chatDrawer = document.getElementById('chatToolsDrawer');
    const chatToggle = document.getElementById('chatToolsToggleBtn');
    if (chatDrawer && chatDrawer.classList.contains('open') && !chatDrawer.contains(e.target) && (!chatToggle || !chatToggle.contains(e.target))) {
      toggleChatToolsDrawer(false);
    }
  });
  window.addEventListener('blur', () => {
    toggleMoreToolsMenu(false);
    toggleRailStatusPopover(false);
  });
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', __bootEdgeHireApp);
} else {
  __bootEdgeHireApp();
}
