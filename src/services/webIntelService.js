const fs = require('fs');
const path = require('path');
const config = require('../config/env');
const store = require('../storage/store');

const getCacheFile = () => path.join(store.getDataDir(), 'company-intel-cache.json');
const getUsageFile = () => path.join(store.getDataDir(), 'tavily-usage.json');
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

const JOB_BOARD_HOST_RE = /(linkedin\.com|indeed\.|bayt\.com|naukrigulf\.com|naukri\.com|gulftalent\.com|glassdoor\.|monster\.|foundit\.|greenhouse\.io|lever\.co|ashbyhq\.com|workday\.com|myworkdayjobs\.com|smartrecruiters\.com|bamboohr\.com|workable\.com|icims\.com|taleo\.net|lnkd\.in)/i;
const GENERIC_PORTAL_COMPANY_RE = /^(?:jobs?|search|home|feed|inbox|mail|gmail|linkedin|indeed|bayt|naukrigulf|naukri|gulftalent|glassdoor|workday|greenhouse|lever|ashby|unknown|company|employer|confidential|undisclosed|stealth|target role|untitled)$/i;
const BOT_BLOCK_RE = /(just a moment\.\.\.|performing security verification|enable javascript and cookies|cf-browser-verification|403 forbidden|access denied|checking your browser|are you a robot|captcha)/i;
const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;

function ensureDataDir() {
  const dir = store.getDataDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function readJsonSafe(filePath, fallback) {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  } catch {}
  return fallback;
}

function writeJsonSafe(filePath, value) {
  ensureDataDir();
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2), 'utf8');
}

function normalizeCompanyKey(company = '', domain = '') {
  const cleanCompany = String(company || '')
    .toLowerCase()
    .replace(/\b(llc|l\.l\.c|ltd|limited|inc|corp|pjsc|fze|fzc|fzco|w\.l\.l|co\.?|group|technologies|solutions)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const cleanDomain = String(domain || '').toLowerCase().replace(/^www\./, '').trim();
  return cleanDomain || cleanCompany || 'unknown';
}

function extractCompanyWebsiteFromText(text = '', url = '') {
  try {
    if (url && /^https?:\/\//i.test(url)) {
      const u = new URL(url);
      if (!JOB_BOARD_HOST_RE.test(u.hostname)) {
        return `${u.protocol}//${u.hostname}`;
      }
    }
  } catch {}
  const urlMatches = String(text || '').match(/https?:\/\/(?:www\.)?[a-z0-9.-]+\.[a-z]{2,}/gi) || [];
  for (const candidate of urlMatches) {
    try {
      const u = new URL(candidate);
      if (!JOB_BOARD_HOST_RE.test(u.hostname) && !/(w3\.org|schema\.org|github\.com|google\.com|youtube\.com)/i.test(u.hostname)) {
        return `${u.protocol}//${u.hostname}`;
      }
    } catch {}
  }
  return '';
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function monthKey() {
  return new Date().toISOString().slice(0, 7);
}

function getTavilyUsage() {
  const day = todayKey();
  const month = monthKey();
  const stored = readJsonSafe(getUsageFile(), {});
  const usage = {
    dayKey: stored.dayKey === day ? day : day,
    dailyUsed: stored.dayKey === day ? Number(stored.dailyUsed || 0) : 0,
    monthKey: stored.monthKey === month ? month : month,
    monthlyUsed: stored.monthKey === month ? Number(stored.monthlyUsed || 0) : 0,
    dailyCap: config.TAVILY_DAILY_CAP,
    monthlyCap: config.TAVILY_MONTHLY_CAP,
    totalSavedByCache: Number(stored.totalSavedByCache || 0),
    configured: Boolean(config.TAVILY_API_KEY),
    lastQueryAt: stored.lastQueryAt || null,
    lastPurpose: stored.lastPurpose || null
  };
  return usage;
}

function saveTavilyUsage(next) {
  writeJsonSafe(getUsageFile(), next);
}

function canSpendTavilyCredit() {
  if (!config.TAVILY_API_KEY) {
    return { allowed: false, reason: 'TAVILY_API_KEY is not configured in .env' };
  }
  const usage = getTavilyUsage();
  if (usage.dailyUsed >= usage.dailyCap) {
    return { allowed: false, reason: `Daily Tavily free-tier guardrail reached (${usage.dailyUsed}/${usage.dailyCap})` };
  }
  if (usage.monthlyUsed >= usage.monthlyCap) {
    return { allowed: false, reason: `Monthly Tavily free-tier guardrail reached (${usage.monthlyUsed}/${usage.monthlyCap})` };
  }
  return { allowed: true, usage };
}

function recordTavilyCredit(purpose = 'general', savedByCache = false) {
  const usage = getTavilyUsage();
  if (savedByCache) {
    usage.totalSavedByCache += 1;
  } else {
    usage.dailyUsed += 1;
    usage.monthlyUsed += 1;
    usage.lastQueryAt = new Date().toISOString();
    usage.lastPurpose = purpose;
  }
  saveTavilyUsage(usage);
  return usage;
}

async function fetchJinaReader(targetUrl, timeoutMs = 11000) {
  const cleanUrl = String(targetUrl || '').trim();
  if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
    return { ok: false, text: '', error: 'Invalid URL for Jina Reader' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`https://r.jina.ai/${cleanUrl}`, {
      method: 'GET',
      headers: {
        Accept: 'text/plain, text/markdown',
        'X-Return-Format': 'markdown'
      },
      signal: controller.signal
    });
    if (!res.ok) {
      return { ok: false, text: '', error: `Jina HTTP ${res.status}` };
    }
    const raw = await res.text();
    const cleaned = String(raw || '')
      .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, 5000);
    if (BOT_BLOCK_RE.test(cleaned)) {
      return { ok: false, text: '', error: 'Target site returned anti-bot/Cloudflare challenge' };
    }
    return { ok: cleaned.length > 120, text: cleaned, url: cleanUrl };
  } catch (err) {
    return { ok: false, text: '', error: err.message };
  } finally {
    clearTimeout(timer);
  }
}

async function searchTavilyGuarded(query, options = {}) {
  const guard = canSpendTavilyCredit();
  if (!guard.allowed) {
    return { ok: false, skipped: true, reason: guard.reason, usage: getTavilyUsage(), results: [], answer: '' };
  }

  const purpose = options.purpose || 'xray';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs || 12000);
  try {
    const payload = {
      api_key: config.TAVILY_API_KEY,
      query: String(query || '').trim().slice(0, 320),
      search_depth: 'basic', // Strictly 1 credit per essential query
      max_results: Math.min(5, Math.max(1, Number(options.maxResults) || 4)),
      include_answer: options.includeAnswer !== false,
      include_raw_content: false
    };
    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return { ok: false, error: `Tavily HTTP ${res.status}: ${errText.slice(0, 140)}`, usage: getTavilyUsage(), results: [] };
    }
    const data = await res.json();
    const usage = recordTavilyCredit(purpose, false);
    const results = Array.isArray(data.results)
      ? data.results.map((r) => ({
          title: String(r.title || '').trim(),
          url: String(r.url || '').trim(),
          content: String(r.content || '').replace(/\s+/g, ' ').trim().slice(0, 500)
        }))
      : [];
    return {
      ok: true,
      purpose,
      answer: String(data.answer || '').trim(),
      results,
      usage
    };
  } catch (err) {
    return { ok: false, error: err.message, usage: getTavilyUsage(), results: [] };
  } finally {
    clearTimeout(timer);
  }
}

function getCachedIntel(cacheKey) {
  const cache = readJsonSafe(getCacheFile(), {});
  const entry = cache[cacheKey];
  if (!entry || !entry.cachedAt) return null;
  if (Date.now() - Number(entry.cachedAt) > SEVEN_DAYS_MS) return null;
  return entry;
}

function setCachedIntel(cacheKey, entry) {
  const cache = readJsonSafe(getCacheFile(), {});
  cache[cacheKey] = {
    ...entry,
    cachedAt: Date.now()
  };
  // Prune cache if oversized (> 250 entries)
  const keys = Object.keys(cache);
  if (keys.length > 250) {
    keys
      .sort((a, b) => (cache[a]?.cachedAt || 0) - (cache[b]?.cachedAt || 0))
      .slice(0, keys.length - 250)
      .forEach((k) => { delete cache[k]; });
  }
  writeJsonSafe(getCacheFile(), cache);
}

async function getCompanyIntel({ company = '', url = '', jdText = '', domain = '', allowTavily = false, purpose = 'xray' } = {}) {
  const cleanCompany = String(company || '')
    .replace(/\b(linkedin|indeed|bayt|naukrigulf|glassdoor|jobs)\b/gi, ' ')
    .replace(/[|•·–—-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const isConfidential = !cleanCompany || cleanCompany.length < 2 || GENERIC_PORTAL_COMPANY_RE.test(cleanCompany) || /confidential|undisclosed|stealth/i.test(cleanCompany);
  const siteUrl = extractCompanyWebsiteFromText(`${jdText || ''} ${url || ''}`, url);
  const resolvedDomain = domain || (siteUrl ? (() => { try { return new URL(siteUrl).hostname.replace(/^www\./, ''); } catch { return ''; } })() : '');
  const cacheKey = normalizeCompanyKey(cleanCompany, resolvedDomain);

  if (isConfidential) {
    return { ok: false, skipped: true, reason: 'Open a specific job or company page (not a generic portal feed)', summary: '', sources: [], usage: getTavilyUsage() };
  }

  const cached = getCachedIntel(cacheKey);
  if (cached && cached.summary) {
    const usage = cached.usedTavily ? recordTavilyCredit(purpose, true) : getTavilyUsage();
    return {
      ok: true,
      fromCache: true,
      source: cached.source,
      summary: cached.summary,
      sources: cached.sources || [],
      usage
    };
  }

  // Step 1: Free direct read via r.jina.ai if company website or non-board job URL exists
  let jinaSnippet = '';
  const jinaSources = [];
  if (siteUrl) {
    const jinaRes = await fetchJinaReader(siteUrl, 10000);
    if (jinaRes.ok) {
      jinaSnippet = jinaRes.text.slice(0, 2600);
      jinaSources.push({ title: `${cleanCompany} official site (Jina Reader)`, url: siteUrl });
    }
  }

  if (jinaSnippet.length >= 600) {
    const entry = {
      company: cleanCompany,
      domain: resolvedDomain,
      source: 'jina-free',
      usedTavily: false,
      summary: jinaSnippet,
      sources: jinaSources
    };
    setCachedIntel(cacheKey, entry);
    return { ...entry, ok: true, fromCache: false, usage: getTavilyUsage() };
  }

  // Step 2: Guarded Tavily basic search ONLY when explicitly requested for high-ROI tasks (X-Ray / Brief)
  if (!allowTavily) {
    return {
      ok: Boolean(jinaSnippet),
      fromCache: false,
      source: jinaSnippet ? 'jina-partial' : 'none',
      summary: jinaSnippet,
      sources: jinaSources,
      usage: getTavilyUsage()
    };
  }

  const query = resolvedDomain
    ? `"${cleanCompany}" OR site:${resolvedDomain} engineering AI product cloud architecture UAE`
    : `"${cleanCompany}" UAE Dubai technology stack engineering AI product`;
  const tavily = await searchTavilyGuarded(query, { purpose, maxResults: 4, includeAnswer: true });

  if (!tavily.ok && !jinaSnippet) {
    return {
      ok: false,
      skipped: tavily.skipped,
      reason: tavily.reason || tavily.error,
      summary: '',
      sources: [],
      usage: tavily.usage || getTavilyUsage()
    };
  }

  const parts = [];
  if (tavily.answer) parts.push(`Web Executive Summary for ${cleanCompany}: ${tavily.answer}`);
  for (const r of tavily.results || []) {
    parts.push(`- ${r.title} (${r.url}): ${r.content}`);
  }
  if (jinaSnippet) {
    parts.push(`Official Site Extract (${siteUrl}): ${jinaSnippet.slice(0, 1200)}`);
  }

  const combined = parts.join('\n').trim().slice(0, 3600);
  const sources = [...jinaSources, ...(tavily.results || []).map((r) => ({ title: r.title, url: r.url }))];
  const entry = {
    company: cleanCompany,
    domain: resolvedDomain,
    source: tavily.ok ? (jinaSnippet ? 'jina+tavily' : 'tavily-basic') : 'jina-partial',
    usedTavily: Boolean(tavily.ok),
    summary: combined,
    sources
  };
  if (combined) {
    setCachedIntel(cacheKey, entry);
  }
  return { ...entry, ok: Boolean(combined), fromCache: false, usage: tavily.usage || getTavilyUsage() };
}

async function findCompanyEmailViaTavilyFallback({ company = '', domain = '' } = {}) {
  const cleanCompany = String(company || '').trim();
  const cleanDomain = String(domain || '').trim().toLowerCase().replace(/^www\./, '');
  if (!cleanCompany || /confidential|undisclosed/i.test(cleanCompany)) {
    return { emails: [], primaryHrEmail: '', source: 'skipped', usage: getTavilyUsage() };
  }

  const cacheKey = `email::${normalizeCompanyKey(cleanCompany, cleanDomain)}`;
  const cached = getCachedIntel(cacheKey);
  if (cached && Array.isArray(cached.emails)) {
    const usage = recordTavilyCredit('hr_email_cache', true);
    return { emails: cached.emails, primaryHrEmail: cached.emails[0] || '', source: 'tavily-cache', usage };
  }

  const query = cleanDomain
    ? `"@${cleanDomain}" careers OR jobs OR recruiter OR talent OR hr email`
    : `"${cleanCompany}" careers OR "talent acquisition" OR hr "@" email`;
  const tavily = await searchTavilyGuarded(query, { purpose: 'hr_email_fallback', maxResults: 4, includeAnswer: true });
  if (!tavily.ok) {
    return { emails: [], primaryHrEmail: '', source: tavily.reason || tavily.error || 'skipped', usage: tavily.usage };
  }

  const blob = [tavily.answer || '', ...(tavily.results || []).map((r) => `${r.title} ${r.url} ${r.content}`)].join(' ');
  const rawEmails = blob.match(EMAIL_RE) || [];
  const filtered = [...new Set(
    rawEmails
      .map((e) => e.toLowerCase())
      .filter((e) => !/(noreply|no-reply|donotreply|example\.com|sentry|wixpress|schema\.org|@linkedin\.com|@indeed\.com)/i.test(e))
  )].sort((a, b) => {
    const rank = (email) => {
      let s = 0;
      if (cleanDomain && email.endsWith(`@${cleanDomain}`)) s += 10;
      if (/(careers|jobs|talent|recruit|hr|hiring|people)/i.test(email)) s += 5;
      return s;
    };
    return rank(b) - rank(a);
  });

  setCachedIntel(cacheKey, { company: cleanCompany, domain: cleanDomain, emails: filtered.slice(0, 5), summary: 'hr-email' });
  return {
    emails: filtered.slice(0, 5),
    primaryHrEmail: filtered[0] || '',
    source: 'tavily-fallback',
    usage: tavily.usage
  };
}

module.exports = {
  fetchJinaReader,
  searchTavilyGuarded,
  getCompanyIntel,
  findCompanyEmailViaTavilyFallback,
  getTavilyUsage,
  canSpendTavilyCredit,
  extractCompanyWebsiteFromText,
  normalizeCompanyKey
};
