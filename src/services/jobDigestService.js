const store = require('../storage/store');
const ragEngine = require('../ai/ragEngine');
const ollamaClient = require('../ai/ollamaClient');
const prompts = require('../ai/copilotPrompts');

/**
 * Extracts structured candidate job items from pasted LinkedIn/Indeed/Naukrigulf alert text or URLs.
 */
function parseAlertText(rawText) {
  const lines = String(rawText || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const urlRegex = /(https?:\/\/[^\s<>)]+)/gi;
  const items = [];
  let bufferTitle = '';

  for (const line of lines) {
    const urls = line.match(urlRegex);
    if (urls && urls.length > 0) {
      for (const u of urls) {
        const cleanTitle = line.replace(u, '').replace(/^[-*•\d.)\s]+/, '').trim() || bufferTitle || 'Job Opportunity';
        items.push({
          id: `job_${Date.now()}_${items.length}`,
          title: cleanTitle.slice(0, 120),
          url: u,
          rawSnippet: bufferTitle || cleanTitle,
          portal: inferPortal(u),
          score: null,
          verdict: 'Unscored',
          createdAt: new Date().toISOString()
        });
      }
      bufferTitle = '';
    } else if (line.length > 5) {
      bufferTitle = line;
    }
  }

  if (items.length === 0 && rawText.trim().length > 20) {
    items.push({
      id: `job_${Date.now()}_0`,
      title: lines[0].slice(0, 120),
      url: '',
      rawSnippet: rawText.trim().slice(0, 2000),
      portal: 'Pasted Alert',
      score: null,
      verdict: 'Unscored',
      createdAt: new Date().toISOString()
    });
  }

  return items;
}

function inferPortal(url) {
  const u = String(url || '').toLowerCase();
  if (u.includes('linkedin.com')) return 'LinkedIn';
  if (u.includes('naukrigulf.com')) return 'Naukrigulf';
  if (u.includes('naukri.com')) return 'Naukri';
  if (u.includes('indeed.com')) return 'Indeed UAE';
  if (u.includes('bayt.com')) return 'Bayt';
  return 'Company Site';
}

/**
 * Merges new parsed jobs into the persistent queue, deduplicating by URL/title, and scores unscored entries.
 */
async function ingestAndScoreDigest(rawText) {
  const parsed = parseAlertText(rawText);
  const existing = store.getJobsQueue();
  const seenUrls = new Set(existing.map((j) => j.url).filter(Boolean));
  const added = [];

  for (const item of parsed) {
    if (item.url && seenUrls.has(item.url)) continue;
    if (item.url) seenUrls.add(item.url);
    added.push(item);
  }

  const profile = store.getProfile();
  for (const item of added.slice(0, 8)) {
    try {
      const rag = await ragEngine.retrieve(`${item.title} ${item.rawSnippet}`, 4);
      const msgs = prompts.buildFitAnalysisMessages(profile, rag.results, {
        title: item.title,
        url: item.url,
        text: item.rawSnippet
      });
      const res = await ollamaClient.routeInference(msgs, { numCtx: 2048, numPredict: 300, temperature: 0.1 });
      const data = prompts.parseJsonSafely(res.text);
      item.score = typeof data.score === 'number' ? data.score : 70;
      item.verdict = data.verdict || 'Review';
      item.company = data.company || '';
      item.pitchAngle = data.pitchAngle || '';
    } catch {
      item.score = item.score ?? 50;
      item.verdict = 'Needs Review (Offline)';
    }
  }

  const merged = [...added, ...existing].slice(0, 100);
  store.saveJobsQueue(merged);
  return { addedCount: added.length, queue: merged };
}

module.exports = {
  parseAlertText,
  inferPortal,
  ingestAndScoreDigest
};
