const store = require('../storage/store');

function normalizePortalName(raw = '') {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 'Other';
  if (s.includes('linkedin')) return 'LinkedIn';
  if (s.includes('naukrigulf')) return 'Naukrigulf';
  if (s.includes('naukri')) return 'Naukri';
  if (s.includes('indeed')) return 'Indeed UAE';
  if (s.includes('bayt')) return 'Bayt';
  if (s.includes('ashby') || s.includes('greenhouse') || s.includes('smartrecruiters') || s.includes('workable') || s.includes('lever')) {
    return 'Direct ATS';
  }
  if (s === 'custom' || s.includes('direct')) return 'Direct / Custom';
  return raw.trim().slice(0, 20);
}

function classifyRoleFamily(title = '') {
  const t = String(title || '').toLowerCase();
  if (/forward\s*deployed|solutions?\s*(?:engineer|architect|consultant)|pre-?sales|implementation/.test(t)) {
    return 'FDE / Solutions';
  }
  if (/\bai\b|genai|llm|agentic|machine\s*learning|\bml\b|rag|automation/.test(t)) {
    return 'AI / Agentic';
  }
  if (/full[\s-]*stack|backend|frontend|software\s*(?:engineer|developer)|web\s*developer|node|react|python|typescript/.test(t)) {
    return 'Full-Stack / SWE';
  }
  if (/support|analyst|operations|product/.test(t)) {
    return 'Product / Support';
  }
  return 'Other';
}

function isPositiveStatus(status = '') {
  return /^(replied|interview|offer)$/i.test(String(status || '').trim());
}

function isInterviewStatus(status = '') {
  return /^(interview|offer)$/i.test(String(status || '').trim());
}

function pct(part, whole) {
  if (!whole || whole <= 0) return 0;
  return Math.round((part / whole) * 100);
}

function normalizeExactRoleSig(company = '', title = '') {
  const cleanCo = String(company || '')
    .toLowerCase()
    .replace(/\b(llc|inc|ltd|limited|corp|corporation|group|dmcc|fzco|fze|w\.?l\.?l\.?|pjsc|technologies|technology|solutions|services|co|pvt)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const cleanRole = String(title || '')
    .toLowerCase()
    .replace(/\([^)]{1,24}\)/g, ' ')
    .replace(/\s*[-–|•]\s*(?:dubai|uae|abu\s*dhabi|sharjah|ajman|remote|hybrid|on-?site).*$/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  if (cleanCo.length < 2 || cleanRole.length < 4) return '';
  return `${cleanCo}::${cleanRole}`;
}

function normalizeJobKeyLocal(rawUrl = '') {
  try {
    const u = new URL(String(rawUrl || '').trim());
    const kept = [];
    ['jk', 'vjk', 'currentjobid', 'gh_jid', 'jobid'].forEach((k) => {
      for (const [pk, pv] of u.searchParams.entries()) {
        if (pk.toLowerCase() === k && pv) kept.push(`${k}=${pv}`);
      }
    });
    const base = `${u.origin}${u.pathname}`.replace(/\/application\/?$/, '').replace(/\/+$/, '').toLowerCase();
    return kept.length ? `${base}?${kept.sort().join('&').toLowerCase()}` : base;
  } catch {
    return '';
  }
}

function buildAppliedFilterSets(apps = []) {
  const urls = new Set();
  const sigs = new Set();
  for (const a of apps) {
    const uk = normalizeJobKeyLocal(a.url || '');
    if (uk) urls.add(uk);
    const sg = normalizeExactRoleSig(a.company, a.role || a.title);
    if (sg) sigs.add(sg);
  }
  return { urls, sigs };
}

function isAlreadyInApplied(job = {}, appliedSets = { urls: new Set(), sigs: new Set() }) {
  const u = job.applyUrl || job.jobUrl || job.url || '';
  const uk = normalizeJobKeyLocal(u);
  if (uk && appliedSets.urls.has(uk)) return true;
  const sg = normalizeExactRoleSig(job.company, job.title || job.role);
  return Boolean(sg && appliedSets.sigs.has(sg));
}

/**
 * Computes closed-loop outcome insights from actual historical applications in store.
 * Returns normalized portal rates, role-family rates, HR outreach lift, and safe score boosts.
 */
function computeOutcomeInsights(appsInput = null, jobsInput = null) {
  const apps = Array.isArray(appsInput) ? appsInput : (store.getApplications() || []);
  const jobs = Array.isArray(jobsInput) ? jobsInput : (store.getJobsQueue() || []);

  const totalApps = apps.length;
  const totalPositive = apps.filter((a) => isPositiveStatus(a.status)).length;
  const totalInterviews = apps.filter((a) => isInterviewStatus(a.status)).length;
  const baselineRate = pct(totalPositive, totalApps);

  const portalMap = new Map();
  const roleMap = new Map();
  const outreachStats = {
    withHr: { total: 0, positive: 0, interviews: 0 },
    withoutHr: { total: 0, positive: 0, interviews: 0 }
  };

  for (const a of apps) {
    const pos = isPositiveStatus(a.status);
    const iv = isInterviewStatus(a.status);
    const pName = normalizePortalName(a.portal || a.source || '');
    const pRow = portalMap.get(pName) || { name: pName, total: 0, positive: 0, interviews: 0 };
    pRow.total += 1;
    if (pos) pRow.positive += 1;
    if (iv) pRow.interviews += 1;
    portalMap.set(pName, pRow);

    const rName = classifyRoleFamily(a.role || a.title || '');
    const rRow = roleMap.get(rName) || { name: rName, total: 0, positive: 0, interviews: 0 };
    rRow.total += 1;
    if (pos) rRow.positive += 1;
    if (iv) rRow.interviews += 1;
    roleMap.set(rName, rRow);

    const didOutreach = Boolean(a.outreachSentAt) || /^(contacted|complete)$/i.test(String(a.outreachStatus || ''));
    const bucket = didOutreach ? outreachStats.withHr : outreachStats.withoutHr;
    bucket.total += 1;
    if (pos) bucket.positive += 1;
    if (iv) bucket.interviews += 1;
  }

  const finalizeRows = (map) => [...map.values()]
    .map((r) => {
      const ratePct = pct(r.positive, r.total);
      // Capped boost (-4 to +8) only applied with meaningful sample size (>= 4 apps)
      let scoreBoost = 0;
      if (r.total >= 4 && totalApps >= 10) {
        const diff = ratePct - baselineRate;
        scoreBoost = Math.max(-4, Math.min(8, Math.round(diff / 6)));
        if (r.interviews > 0) scoreBoost = Math.min(8, scoreBoost + 2);
      }
      return { ...r, responseRatePct: ratePct, scoreBoost };
    })
    .sort((a, b) => (b.interviews - a.interviews) || (b.responseRatePct - a.responseRatePct) || (b.total - a.total));

  const byPortal = finalizeRows(portalMap);
  const byRole = finalizeRows(roleMap);

  const hrRate = pct(outreachStats.withHr.positive, outreachStats.withHr.total);
  const noHrRate = pct(outreachStats.withoutHr.positive, outreachStats.withoutHr.total);
  const hasReliableHrLift = outreachStats.withHr.total >= 5 && outreachStats.withoutHr.total >= 5;
  const hrLiftPct = hasReliableHrLift ? (hrRate - noHrRate) : null;

  const bestPortal = byPortal.find((p) => p.total >= 3) || byPortal[0] || null;
  const bestRole = byRole.find((r) => r.total >= 3) || byRole[0] || null;

  const takeaways = [];
  if (totalApps === 0) {
    takeaways.push('Apply & track your first roles so EdgeHire can learn your winning channels.');
  } else {
    if (bestPortal) {
      takeaways.push(`${bestPortal.name} is your top reply channel (${bestPortal.responseRatePct}% across ${bestPortal.total} apps${bestPortal.interviews ? `, ${bestPortal.interviews} interview(s)` : ''}).`);
    }
    if (bestRole) {
      takeaways.push(`${bestRole.name} roles convert best (${bestRole.responseRatePct}% positive rate, ${bestRole.total} apps).`);
    }
    if (hasReliableHrLift) {
      if (hrLiftPct >= 5) {
        takeaways.push(`Direct HR outreach boosts your replies by +${hrLiftPct}% (${hrRate}% vs ${noHrRate}%).`);
      } else {
        takeaways.push(`HR outreach rate: ${hrRate}% (${outreachStats.withHr.total} contacted) vs ${noHrRate}% cold.`);
      }
    } else if (outreachStats.withoutHr.total >= 5) {
      takeaways.push(`${outreachStats.withoutHr.total} applied roles have no HR message logged (need 5+ contacted to compute HR lift reliably).`);
    }
  }

  const appliedSets = buildAppliedFilterSets(apps);
  const activeQueue = jobs.filter((j) =>
    !['applied', 'contacted', 'not_found', 'skipped'].includes(j.status) &&
    !isAlreadyInApplied(j, appliedSets)
  );
  const pendingHrCount = apps.filter((a) =>
    a.status === 'Applied' &&
    !['contacted', 'not_found', 'complete'].includes(String(a.outreachStatus || '').toLowerCase()) &&
    !a.outreachSentAt
  ).length;
  const applyWinners = activeQueue.filter((j) => j.jdVerdict === 'APPLY');
  const retryCount = activeQueue.filter((j) => j.jdVerdict === 'RETRY').length;
  const unscannedCount = activeQueue.filter((j) => !j.jdScannedAt && j.jdVerdict !== 'RETRY').length;

  return {
    totalApps,
    totalPositive,
    totalInterviews,
    baselineRatePct: baselineRate,
    byPortal,
    byRole,
    outreach: {
      withHr: { ...outreachStats.withHr, responseRatePct: hrRate },
      withoutHr: { ...outreachStats.withoutHr, responseRatePct: noHrRate },
      liftPct: hrLiftPct,
      hasReliableLift: hasReliableHrLift
    },
    bestPortal,
    bestRole,
    takeaways: takeaways.slice(0, 3),
    pipeline: {
      activeQueueCount: activeQueue.length,
      applyWinnersCount: applyWinners.length,
      unscannedCount,
      retryCount,
      pendingHrCount
    },
    computedAt: new Date().toISOString()
  };
}

function getPortalOutcomeBoost(portal = '', title = '', cachedInsights = null) {
  try {
    const ins = cachedInsights || computeOutcomeInsights();
    const pName = normalizePortalName(portal);
    const rName = classifyRoleFamily(title);
    const pBoost = ins.byPortal.find((p) => p.name === pName)?.scoreBoost || 0;
    const rBoost = ins.byRole.find((r) => r.name === rName)?.scoreBoost || 0;
    return Math.max(-5, Math.min(9, pBoost + Math.round(rBoost / 2)));
  } catch {
    return 0;
  }
}

function formatOutcomeMemoryForPrompt(insights = null) {
  const ins = insights || computeOutcomeInsights();
  if (!ins.totalApps) return '';
  return [
    `OUTCOME MEMORY (Real data from ${ins.totalApps} applications):`,
    `- Overall positive/reply rate: ${ins.baselineRatePct}% (${ins.totalPositive} replies, ${ins.totalInterviews} interview(s))`,
    ...ins.takeaways.map((t) => `- ${t}`)
  ].join('\n');
}

/**
 * Generates EdgeHire's own proactive "Next Best Move" thought & 1-click action plan.
 */
function computeNextBestMove({ autonomyMode = 'autoprep', appsInput = null, jobsInput = null } = {}) {
  const apps = Array.isArray(appsInput) ? appsInput : (store.getApplications() || []);
  const jobs = Array.isArray(jobsInput) ? jobsInput : (store.getJobsQueue() || []);
  const ins = computeOutcomeInsights(apps, jobs);
  const today = new Date().toISOString().slice(0, 10);

  const interviews = apps.filter((a) => isInterviewStatus(a.status));
  const dueFollowUps = apps.filter((a) => a.followUpAt && a.followUpAt <= today && a.status === 'Applied');
  const appliedSets = buildAppliedFilterSets(apps);
  const activeQueue = jobs.filter((j) =>
    !['applied', 'contacted', 'not_found', 'skipped'].includes(j.status) &&
    !isAlreadyInApplied(j, appliedSets)
  );
  const applyWinners = activeQueue
    .filter((j) => j.jdVerdict === 'APPLY')
    .sort((a, b) => Number(b.score || b.probabilityScore || 0) - Number(a.score || a.probabilityScore || 0));
  const unscanned = activeQueue.filter((j) => !j.jdScannedAt && j.jdVerdict !== 'RETRY');
  const retries = activeQueue.filter((j) => j.jdVerdict === 'RETRY');

  const modeNote = autonomyMode === 'delegate'
    ? 'Full Delegate active'
    : (autonomyMode === 'autoprep' ? 'Auto-Prep active' : 'Co-Pilot mode');

  if (applyWinners.length > 0) {
    const top = applyWinners[0];
    const score = top.score || top.probabilityScore || 80;
    const chHint = ins.bestPortal ? ` (${ins.bestPortal.name} replies best at ${ins.bestPortal.responseRatePct}%)` : '';
    return {
      priority: 'high',
      badge: 'TOP APPLY READY',
      headline: `Apply to ${top.company} — ${top.title} (${score}%)`,
      thought: `My thought: You have ${applyWinners.length} verified Top Chance role(s) waiting${chHint}. Applying while fresh beats bulk scanning — I can open and autofill ${top.company} right now.`,
      actionType: 'apply_top_winner',
      actionLabel: `Open & Prep ${String(top.company || 'Winner').slice(0, 16)} →`,
      actionPayload: { jobId: top.id, url: top.applyUrl || top.jobUrl || top.url || '' },
      modeNote,
      insights: ins,
      generatedAt: new Date().toISOString()
    };
  }

  if (interviews.length > 0 && dueFollowUps.length === 0 && unscanned.length === 0 && retries.length === 0) {
    const iv = interviews[0];
    return {
      priority: 'high',
      badge: 'INTERVIEW PREP',
      headline: `Prep for ${iv.company} (${iv.status})`,
      thought: `My thought: You already have ${interviews.length} active interview/offer track(s). Practicing 10 minutes on ${iv.company}'s exact stack raises your conversion odds far more than sending 20 cold CVs.`,
      actionType: 'open_interviews',
      actionLabel: 'Launch Mock Interview →',
      actionPayload: { company: iv.company, role: iv.role },
      modeNote,
      insights: ins,
      generatedAt: new Date().toISOString()
    };
  }

  if (unscanned.length > 0 || retries.length > 0) {
    const cnt = unscanned.length + retries.length;
    return {
      priority: 'medium',
      badge: 'AUDIT QUEUE',
      headline: `Filter ${cnt} saved job(s) with Sniper Batch Scan`,
      thought: `My thought: Before spending energy applying, let me audit the ${cnt} unscanned/retry item(s), strip any already-applied duplicates, and surface only genuine APPLY matches.`,
      actionType: 'run_sniper_batch',
      actionLabel: `Run Sniper Scan (${cnt}) →`,
      actionPayload: {},
      modeNote,
      insights: ins,
      generatedAt: new Date().toISOString()
    };
  }

  if (dueFollowUps.length > 0 || ins.pipeline.pendingHrCount >= 5) {
    const targetCnt = dueFollowUps.length || Math.min(10, ins.pipeline.pendingHrCount);
    const liftHint = ins.outreach.liftPct > 0 ? ` Direct HR outreach lifts your replies by +${ins.outreach.liftPct}%.` : '';
    return {
      priority: 'medium',
      badge: 'FOLLOW-UP WINDOW',
      headline: `Ping HR on ${targetCnt} pending application(s)`,
      thought: `My thought: Your queue is clear, and ${ins.pipeline.pendingHrCount} applied roles haven't had HR outreach logged yet.${liftHint} Running HR Blitz finds verified contacts quickly.`,
      actionType: 'start_hr_blitz',
      actionLabel: 'Run HR Blitz →',
      actionPayload: {},
      modeNote,
      insights: ins,
      generatedAt: new Date().toISOString()
    };
  }

  const bestName = ins.bestPortal?.name || 'LinkedIn';
  return {
    priority: 'normal',
    badge: 'READY TO HUNT',
    headline: `Fresh scan on ${bestName} + Direct ATS`,
    thought: `My thought: Your saved queue is completely clean. Based on your ${ins.totalApps} tracked applications (${ins.baselineRatePct}% reply rate), start with ${bestName} and Direct ATS for today's strongest odds.`,
    actionType: 'scan_linkedin',
    actionLabel: 'Scan LinkedIn Now →',
    actionPayload: {},
    modeNote,
    insights: ins,
    generatedAt: new Date().toISOString()
  };
}

module.exports = {
  normalizePortalName,
  classifyRoleFamily,
  computeOutcomeInsights,
  getPortalOutcomeBoost,
  formatOutcomeMemoryForPrompt,
  computeNextBestMove
};
