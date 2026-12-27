const fs = require('fs');
const path = require('path');
const { DATA_DIR: DEV_DATA_DIR } = require('../config/env');

let customDataDir = null;

function setDataDir(dirPath) {
  if (dirPath) customDataDir = dirPath;
}

function getDataDir() {
  return customDataDir || DEV_DATA_DIR;
}

function ensureDataDir() {
  const dir = getDataDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function seedIfNeeded(filename) {
  const dir = ensureDataDir();
  const target = path.join(dir, filename);
  if (fs.existsSync(target)) return target;
  const fallbackSource = path.join(DEV_DATA_DIR, filename);
  if (customDataDir && fs.existsSync(fallbackSource)) {
    fs.copyFileSync(fallbackSource, target);
  }
  return target;
}

/**
 * Reads JSON cleanly with fallback default when file is absent or invalid.
 */
function readJson(filename, fallback) {
  const fullPath = seedIfNeeded(filename);
  if (!fs.existsSync(fullPath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  } catch {
    return fallback;
  }
}

/**
 * Atomically writes JSON using a temporary sibling file before rename.
 */
function writeJson(filename, data) {
  const dir = ensureDataDir();
  const fullPath = path.join(dir, filename);
  const tmpPath = `${fullPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, fullPath);
}

function getProfile() {
  const live = readJson('profile.json', null);
  if (live) return live;
  const example = readJson('profile.example.json', { name: 'Candidate', skills: [], experience: [] });
  writeJson('profile.json', example);
  return example;
}

function saveProfile(profile) {
  writeJson('profile.json', profile);
  return profile;
}

function getApplications() {
  return readJson('applications.json', []);
}

function upsertApplication(entry) {
  const list = getApplications();
  const now = new Date().toISOString();
  let idx = entry.id ? list.findIndex((item) => item.id === entry.id) : -1;
  if (idx === -1 && entry.url) {
    idx = list.findIndex((item) => item.url && item.url === entry.url);
  }

  const existing = idx >= 0 ? list[idx] : {};
  const nextStatus = entry.status || existing.status || 'Applied';
  const nextOutreachSentAt = entry.outreachSentAt !== undefined ? entry.outreachSentAt : (existing.outreachSentAt || null);
  const defaultOutreachStatus = ['Replied', 'Interview', 'Offer'].includes(nextStatus)
    ? 'contacted'
    : (nextOutreachSentAt ? 'contacted' : 'pending_hr');
  const record = {
    id: existing.id || entry.id || `app_${Date.now()}`,
    company: entry.company || existing.company || 'Unknown Company',
    role: entry.role || existing.role || 'Target Role',
    portal: entry.portal || existing.portal || 'Custom',
    url: entry.url || existing.url || '',
    status: nextStatus,
    outreachStatus: entry.outreachStatus || existing.outreachStatus || defaultOutreachStatus,
    outreachSentAt: nextOutreachSentAt,
    outreachChannel: entry.outreachChannel ?? existing.outreachChannel ?? '',
    tailoredPdfName: entry.tailoredPdfName ?? existing.tailoredPdfName ?? '',
    tailoredPdfPath: entry.tailoredPdfPath ?? existing.tailoredPdfPath ?? '',
    fitScore: typeof entry.fitScore === 'number' ? entry.fitScore : (existing.fitScore ?? null),
    contactName: entry.contactName ?? existing.contactName ?? '',
    contactLinkedIn: entry.contactLinkedIn ?? existing.contactLinkedIn ?? '',
    hiringTeam: Array.isArray(entry.hiringTeam) && entry.hiringTeam.length ? entry.hiringTeam : (existing.hiringTeam || []),
    notes: entry.notes ?? existing.notes ?? '',
    submittedQA: Array.isArray(entry.submittedQA) ? entry.submittedQA : (existing.submittedQA || []),
    outreach: entry.outreach || existing.outreach || null,
    telegramNotifiedAt: entry.telegramNotifiedAt !== undefined ? entry.telegramNotifiedAt : (existing.telegramNotifiedAt || null),
    followUpAt: entry.followUpAt || existing.followUpAt || new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
    createdAt: existing.createdAt || now,
    updatedAt: now
  };

  if (idx >= 0) {
    list[idx] = record;
  } else {
    list.unshift(record);
  }
  writeJson('applications.json', list);
  return record;
}

function deleteApplication(id) {
  const next = getApplications().filter((item) => item.id !== id);
  writeJson('applications.json', next);
  return next;
}

function getJobsQueue() {
  return readJson('jobs.json', []);
}

function saveJobsQueue(jobs) {
  writeJson('jobs.json', jobs);
  return jobs;
}

function normalizeTrackedUrl(url = '') {
  const s = String(url || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    const idKeys = ['jk', 'vjk', 'currentjobid', 'gh_jid', 'jobid'];
    const kept = [];
    for (const [k, v] of u.searchParams.entries()) {
      if (idKeys.includes(k.toLowerCase()) && v) kept.push(`${k.toLowerCase()}=${v}`);
    }
    const base = `${u.origin}${u.pathname}`.replace(/\/application\/?$/, '').replace(/\/+$/, '');
    return kept.length ? `${base}?${kept.sort().join('&')}` : base;
  } catch {
    return s.split('?')[0].replace(/\/application\/?$/, '').replace(/\/+$/, '').trim();
  }
}

/**
 * Merges newly scanned portal jobs into persistent jobs.json without erasing
 * previously scanned pages or other portals. Deduplicates by normalized URL (preserving job IDs like ?jk=) or company+title.
 */
function mergeScannedJobs(newItems = []) {
  const existing = getJobsQueue();
  const makeSig = (item = {}) => {
    const co = String(item.company || '').trim().toLowerCase().replace(/\b(llc|l\.l\.c|inc|ltd|dmcc|corp|group)\b\.?/gi, '').replace(/[^a-z0-9]+/g, ' ').trim();
    const ti = String(item.title || '').trim().toLowerCase().replace(/\s*\([^)]*\)\s*/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
    if (!co || !ti || /^(employer|company|confidential|confidential company)$/.test(co)) return '';
    return `sig:${co}::${ti}`;
  };
  const makeKey = (item = {}) => {
    const rawUrl = normalizeTrackedUrl(item.jobUrl || item.applyUrl || item.url || '').toLowerCase();
    const isGenericSearch = !rawUrl || /linkedin\.com\/jobs\/search|indeed\.com\/jobs\b|bayt\.com\/en\/.*\/jobs\/?$|naukrigulf\.com\/.*jobs-in-/i.test(rawUrl);
    if (rawUrl && !isGenericSearch) return `url:${rawUrl}`;
    return makeSig(item) || `url:${rawUrl}`;
  };

  const byKey = new Map();
  const bySig = new Map();
  for (const item of existing) {
    const k = makeKey(item);
    byKey.set(k, item);
    const sig = makeSig(item);
    if (sig) bySig.set(sig, k);
  }
  let added = 0;
  let updated = 0;
  const addedItems = [];
  const nowIso = new Date().toISOString();

  for (const raw of (newItems || [])) {
    if (!raw || !raw.title) continue;
    const rawKey = makeKey(raw);
    const sig = makeSig(raw);
    const matchedKey = byKey.has(rawKey) ? rawKey : (sig && bySig.has(sig) ? bySig.get(sig) : rawKey);
    const prev = byKey.get(matchedKey);
    const portals = new Set([...(Array.isArray(prev?.alsoOn) ? prev.alsoOn : []), prev?.portal, raw.portal].filter(Boolean));
    const entry = {
      ...(prev || {}),
      ...raw,
      id: prev?.id || raw.id || `scan_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      status: prev?.status || raw.status || 'queued',
      alsoOn: [...portals],
      scannedAt: nowIso,
      firstScannedAt: prev?.firstScannedAt || nowIso
    };
    if (prev) updated++;
    else {
      added++;
      addedItems.push(entry);
    }
    byKey.set(matchedKey, entry);
    if (sig) bySig.set(sig, matchedKey);
  }

  const merged = [...byKey.values()];
  writeJson('jobs.json', merged);
  return { total: merged.length, added, updated, addedItems, jobs: merged };
}

function getRagIndex() {
  return readJson('rag-index.json', { model: '', chunks: [] });
}

function saveRagIndex(index) {
  writeJson('rag-index.json', index);
  return index;
}

function getChatHistory() {
  return readJson('chat-history.json', []);
}

function saveChatHistory(messages) {
  const trimmed = Array.isArray(messages) ? messages.slice(-40) : [];
  writeJson('chat-history.json', trimmed);
  return trimmed;
}

function getPersonalChatHistory() {
  return readJson('personal-chat-history.json', []);
}

function savePersonalChatHistory(messages) {
  const trimmed = Array.isArray(messages) ? messages.slice(-60) : [];
  writeJson('personal-chat-history.json', trimmed);
  return trimmed;
}

// normalizeTrackedUrl defined above to preserve job-identifying query params (?jk=, ?currentJobId=, etc.)

function getJobFeedback() {
  const fb = readJson('feedback.json', {
    skippedUrls: [],
    skippedCompanies: {},
    skippedReasons: {},
    seenUrls: {},
    updatedAt: null
  });
  if (!Array.isArray(fb.skippedUrls)) fb.skippedUrls = [];
  if (!Array.isArray(fb.skipLog)) fb.skipLog = [];
  if (!fb.skippedCompanies || typeof fb.skippedCompanies !== 'object') fb.skippedCompanies = {};
  if (!fb.skippedReasons || typeof fb.skippedReasons !== 'object') fb.skippedReasons = {};
  if (!fb.seenUrls || typeof fb.seenUrls !== 'object') fb.seenUrls = {};
  return fb;
}

function markJobsSeen(urls = []) {
  const fb = getJobFeedback();
  const nowIso = new Date().toISOString();
  let changed = false;
  for (const raw of (urls || [])) {
    const clean = normalizeTrackedUrl(raw);
    if (!clean) continue;
    fb.seenUrls[clean] = nowIso;
    changed = true;
  }
  if (!changed) return fb;

  // Keep newest 400 tracked entries so old unapplied roles can naturally resurface months later
  const entries = Object.entries(fb.seenUrls).sort((a, b) => Date.parse(b[1] || 0) - Date.parse(a[1] || 0));
  if (entries.length > 400) {
    fb.seenUrls = Object.fromEntries(entries.slice(0, 400));
  }
  fb.updatedAt = nowIso;
  writeJson('feedback.json', fb);
  return fb;
}

function recordJobFeedback({ url = '', company = '', title = '', action = 'skip', reason = '' } = {}) {
  const fb = getJobFeedback();
  if (action === 'reset_seen') {
    fb.seenUrls = {};
    fb.updatedAt = new Date().toISOString();
    writeJson('feedback.json', fb);
    return fb;
  }
  const cleanUrl = normalizeTrackedUrl(url);
  if (action === 'skip' && cleanUrl && !fb.skippedUrls.includes(cleanUrl)) {
    fb.skippedUrls.push(cleanUrl);
    if (fb.skippedUrls.length > 300) fb.skippedUrls = fb.skippedUrls.slice(-300);
  }
  const compKey = String(company || '').trim().toLowerCase();
  if (compKey && action === 'skip') {
    fb.skippedCompanies[compKey] = (fb.skippedCompanies[compKey] || 0) + 1;
  }
  const rKey = String(reason || '').trim();
  if (rKey) {
    fb.skippedReasons[rKey] = (fb.skippedReasons[rKey] || 0) + 1;
  }
  if (title && action === 'skip') {
    fb.lastSkippedTitle = String(title).slice(0, 100);
    fb.skipLog.push({
      company: String(company || '').slice(0, 60),
      title: String(title || '').slice(0, 100),
      reason: rKey || 'Skipped',
      at: new Date().toISOString()
    });
    if (fb.skipLog.length > 25) fb.skipLog = fb.skipLog.slice(-25);
  }
  fb.updatedAt = new Date().toISOString();
  writeJson('feedback.json', fb);
  return fb;
}

function getVoiceprint() {
  return readJson('voiceprint.json', null);
}

function saveVoiceprint(vp) {
  writeJson('voiceprint.json', vp);
  return vp;
}

function clearVoiceprint() {
  const target = path.join(getDataDir(), 'voiceprint.json');
  if (fs.existsSync(target)) fs.unlinkSync(target);
  return true;
}

function getFormMemory() {
  return readJson('form-memory.json', {});
}

function saveFormMemory(mem = {}) {
  writeJson('form-memory.json', mem);
  return mem;
}

function normalizeFormHostRoot(rawUrl = '') {
  try {
    const h = new URL(String(rawUrl || '')).hostname.toLowerCase();
    const parts = h.split('.').filter(Boolean);
    return parts.length >= 2 ? parts.slice(-2).join('.') : h;
  } catch {
    return String(rawUrl || '').toLowerCase().trim();
  }
}

function upsertFormMemoryEntry({ hostUrl = '', label = '', answer = '' } = {}) {
  const cleanLabel = String(label || '').toLowerCase().replace(/\s+/g, ' ').replace(/\*+$/, '').trim();
  const cleanAns = String(answer || '').trim();
  if (!cleanLabel || !cleanAns || cleanAns.length > 500) return getFormMemory();
  if (/^(select|choose|--|yes|no)$/i.test(cleanLabel)) return getFormMemory();
  const rawHost = String(hostUrl || '').trim().toLowerCase();
  const rootHost = (!rawHost || rawHost === 'global') ? 'global' : (normalizeFormHostRoot(rawHost) || 'global');
  const mem = getFormMemory();
  mem[`${rootHost}::${cleanLabel}`] = {
    host: rootHost,
    label: cleanLabel,
    answer: cleanAns,
    updatedAt: new Date().toISOString()
  };
  return saveFormMemory(mem);
}

function deleteFormMemoryEntry(key = '') {
  const mem = getFormMemory();
  if (key && Object.prototype.hasOwnProperty.call(mem, key)) {
    delete mem[key];
    return saveFormMemory(mem);
  }
  return mem;
}

module.exports = {
  setDataDir,
  getDataDir,
  getProfile,
  saveProfile,
  getApplications,
  upsertApplication,
  deleteApplication,
  getJobsQueue,
  saveJobsQueue,
  mergeScannedJobs,
  normalizeTrackedUrl,
  getRagIndex,
  saveRagIndex,
  getChatHistory,
  saveChatHistory,
  getPersonalChatHistory,
  savePersonalChatHistory,
  getJobFeedback,
  markJobsSeen,
  recordJobFeedback,
  getVoiceprint,
  saveVoiceprint,
  clearVoiceprint,
  getFormMemory,
  saveFormMemory,
  upsertFormMemoryEntry,
  deleteFormMemoryEntry
};
