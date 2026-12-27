const dns = require('dns').promises;
const store = require('../storage/store');
const ragEngine = require('../ai/ragEngine');
const ollamaClient = require('../ai/ollamaClient');
const prompts = require('../ai/copilotPrompts');
const webIntelService = require('./webIntelService');

function normalizeTargetCompanyForPeople(companyName = '') {
  let clean = String(companyName || '')
    .replace(/\(\s*job\s*\)/gi, '')
    .replace(/\s*-\s*sole\s+proprietorship.*/i, '')
    .replace(/\b(llc|l\.l\.c\.?|w\.l\.l\.?|inc\.?|ltd\.?|fze|fzco|pjsc|corp\.?|co\.?|group)\b/gi, '')
    .replace(/[^\w\s&.-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean || /^(linkedin|indeed|bayt|naukrigulf|naukri|gmail|employer|company|target role|confidential|confidential company|anonymous)$/i.test(clean)) {
    return '';
  }
  return clean;
}

/**
 * Generates targeted LinkedIn & web search URLs to locate UAE/Dubai decision-makers at the target company.
 */
function buildContactSearchLinks(companyName = '') {
  const clean = normalizeTargetCompanyForPeople(companyName);
  if (!clean) {
    return [
      {
        label: 'Search Dubai AI / Software Recruiters (LinkedIn)',
        portal: 'linkedin',
        url: 'https://www.linkedin.com/search/results/people/?keywords=' + encodeURIComponent('"Technical Recruiter" OR "Talent Acquisition" ("AI" OR "Software") Dubai')
      }
    ];
  }
  const encCo = encodeURIComponent(clean);
  const encRecruiter = encodeURIComponent(`"${clean}" ("Technical Recruiter" OR "Talent Acquisition" OR "HR") ("Dubai" OR "UAE")`);
  const encManager = encodeURIComponent(`"${clean}" ("Engineering Manager" OR "Head of Engineering" OR "Solutions Architect" OR "Head of AI") ("Dubai" OR "UAE")`);
  return [
    {
      label: `HR / Recruiters @ ${clean}`,
      portal: 'linkedin',
      url: `https://www.linkedin.com/search/results/people/?keywords=${encRecruiter}`
    },
    {
      label: `Hiring / Eng Lead @ ${clean}`,
      portal: 'linkedin',
      url: `https://www.linkedin.com/search/results/people/?keywords=${encManager}`
    },
    {
      label: `${clean} Company Page`,
      portal: 'linkedin',
      url: `https://www.linkedin.com/search/results/companies/?keywords=${encCo}`
    }
  ];
}

const IGNORE_EMAIL_RE = /(noreply|no-reply|donotreply|error-lite|mailer-daemon|postmaster|webmaster|example\.com|sentry\.io|wixpress|cloudflare|w3\.org|schema\.org|privacy@|legal@|abuse@|support@|@duckduckgo\.|@google\.|@bing\.|@yahoo\.|@yandex\.|@github\.|@linkedin\.|@indeed\.|@bayt\.|@naukrigulf\.|@ashbyhq\.|@greenhouse\.)/i;

function filterValidEmails(rawMatches = []) {
  const unique = [...new Set((rawMatches || []).map((e) => String(e || '').trim().toLowerCase()))];
  return unique.filter((e) =>
    /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,10}$/i.test(e) &&
    !IGNORE_EMAIL_RE.test(e) &&
    !/\.(png|jpg|jpeg|gif|svg|webp|css|js)$/i.test(e)
  );
}

/**
 * Extracts any public emails or recruiter mentions present in JD text.
 */
function extractMentionedContacts(jdText = '') {
  const matches = String(jdText).match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,10}/g) || [];
  return { emails: filterValidEmails(matches).slice(0, 4) };
}

/**
 * Searches public JD text and lightweight web results for company HR / Talent Acquisition emails.
 * Strictly returns only actually observed emails (never fabricates unverified guesses as verified).
 */
async function findCompanyHrContactEmails(companyName = '', jobUrl = '', jdText = '') {
  const cleanCompany = String(companyName || '').replace(/[^\w\s&.-]/g, '').trim();
  const normalizedCo = normalizeTargetCompanyForPeople(cleanCompany);
  const isConfidential = !normalizedCo || /confidential|anonymous|^client\s+of\b|^employer$/i.test(cleanCompany);
  const jdEmails = extractMentionedContacts(jdText).emails;
  const webEmails = [];
  const webUrlsChecked = [];
  let mxVerifiedDomain = '';
  let suggestedPatterns = [];

  if (!isConfidential && jdEmails.length === 0) {
    const fetchTextSafe = async (u, ms = 4500) => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), ms);
      try {
        const res = await fetch(u, {
          signal: ctrl.signal,
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36' }
        });
        return res.ok ? await res.text() : '';
      } catch {
        return '';
      } finally {
        clearTimeout(timer);
      }
    };

    const resolveMxSafe = async (domain) => {
      try {
        const recs = await Promise.race([
          dns.resolveMx(domain),
          new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 1800))
        ]);
        return Array.isArray(recs) && recs.length > 0;
      } catch {
        return false;
      }
    };

    try {
      const urls = [];
      let directHost = '';
      if (jobUrl && /^https?:\/\//i.test(jobUrl) && !/(linkedin|naukrigulf|bayt|indeed|ashbyhq|greenhouse|workable|lever|smartrecruiters|myworkdayjobs|oraclecloud|whitecarrot)\./i.test(jobUrl)) {
        const parsed = new URL(jobUrl);
        directHost = parsed.hostname.replace(/^www\./i, '');
        const origin = parsed.origin;
        urls.push(origin, `${origin}/careers`, `${origin}/contact`, `${origin}/about`);
      }

      const coSlug = normalizedCo.toLowerCase().replace(/[^a-z0-9]/g, '');
      const candidateDomains = directHost ? [directHost] : (coSlug.length >= 3 ? [`${coSlug}.com`, `${coSlug}.ae`, `${coSlug}.ai`, `${coSlug}.io`] : []);
      if (candidateDomains.length > 0) {
        const mxChecks = await Promise.all(candidateDomains.map(async (d) => ({ d, ok: await resolveMxSafe(d) })));
        const validDom = mxChecks.find((c) => c.ok)?.d || '';
        if (validDom) {
          mxVerifiedDomain = validDom;
          suggestedPatterns = [`careers@${validDom}`, `talent@${validDom}`, `hr@${validDom}`];
          if (!directHost) {
            urls.push(`https://${validDom}/contact`, `https://${validDom}/careers`);
          }
        }
      }

      const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(`"${normalizedCo}" ("hr@" OR "talent@" OR "careers@" OR "jobs@" OR recruiting email) Dubai`)}`;
      urls.push(ddgUrl);

      const companyTokens = normalizedCo
        .toLowerCase()
        .split(/[\s&.,-]+/)
        .filter((t) => t.length >= 3 && !/^(inc|llc|ltd|co|corp|group|technologies|tech|solutions|middle|east|uae|dubai)$/i.test(t));
      const fetchUrls = [...new Set(urls)].slice(0, 4);
      webUrlsChecked.push(...fetchUrls);
      const pages = await Promise.all(fetchUrls.map((u) => fetchTextSafe(u, 4500)));
      pages.forEach((html, idx) => {
        if (!html) return;
        const isDdg = fetchUrls[idx] && fetchUrls[idx].includes('duckduckgo.com');
        const cleanedHtml = html
          .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
          .replace(/<script[\s\S]*?<\/script>/gi, ' ')
          .replace(/<style[\s\S]*?<\/style>/gi, ' ');
        const found = filterValidEmails(cleanedHtml.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,10}/g) || []);
        for (const email of found) {
          if (!isDdg || !companyTokens.length || companyTokens.some((tok) => email.includes(tok))) {
            webEmails.push(email);
          }
        }
      });
    } catch {}
  }

  const allFound = [...new Set([...jdEmails, ...webEmails])];
  let tavilyUsedForEmail = false;
  if (allFound.length === 0 && !isConfidential && normalizedCo) {
    try {
      const tv = await webIntelService.findCompanyEmailViaTavilyFallback({
        company: normalizedCo,
        domain: mxVerifiedDomain
      });
      if (Array.isArray(tv.emails) && tv.emails.length > 0) {
        allFound.push(...tv.emails);
        tavilyUsedForEmail = tv.source === 'tavily-fallback';
      }
    } catch {}
  }

  const dedupedFound = [...new Set(allFound)];
  dedupedFound.sort((a, b) => {
    const scoreEmail = (e) => /^(hr|talent|careers|recruiting|recruitment|jobs|hiring|people)@/i.test(e) ? 2 : 0;
    return scoreEmail(b) - scoreEmail(a);
  });

  const verifiedEmails = dedupedFound.slice(0, 4);
  const hrGoogleSearchUrl = isConfidential
    ? ''
    : `https://www.google.com/search?q=${encodeURIComponent(`"${normalizedCo}" ("hr@" OR "talent@" OR "careers@") email Dubai`)}`;
  let emailSourceNote = `Not found automatically for "${normalizedCo}" — try the manual LinkedIn / Google links below`;
  if (isConfidential) {
    emailSourceNote = 'Company name is hidden ("Confidential / Agency") — check your application confirmation email or try manual search below';
  } else if (jdEmails.length) {
    emailSourceNote = 'Found free directly in job posting / JD';
  } else if (tavilyUsedForEmail && verifiedEmails.length) {
    emailSourceNote = 'Found via guarded Tavily HR email rescue (cached 7 days)';
  } else if (verifiedEmails.length) {
    emailSourceNote = 'Found & verified via company careers / web search';
  } else if (mxVerifiedDomain) {
    emailSourceNote = `Active MX mail server verified for ${mxVerifiedDomain} — suggested patterns ready (confirm before sending)`;
  }

  const contactLinks = buildContactSearchLinks(cleanCompany || companyName);
  return {
    isConfidential,
    companyResolved: normalizedCo || cleanCompany,
    verifiedEmails,
    mxVerifiedDomain,
    suggestedPatterns,
    primaryHrEmail: verifiedEmails[0] || '',
    hrGoogleSearchUrl,
    emailSourceNote,
    contactLinks,
    linkedinHrUrl: contactLinks[0]?.url || '',
    debugTrace: {
      isConfidential,
      companyInput: companyName,
      companyResolved: normalizedCo,
      mxVerifiedDomain,
      jdEmailsFound: jdEmails.length,
      webUrlsChecked,
      verifiedCount: verifiedEmails.length
    }
  };
}

/**
 * Autonomous Post-Apply Coach: runs immediately after an application is saved.
 * Produces recruiter search links, public HR email discovery, tailored LinkedIn DM, email pitch, and progress tips.
 */
async function buildPostApplyPlan(application, jdText = '', options = {}) {
  const profile = store.getProfile();
  const company = application.company || 'the team';
  const role = application.role || 'Forward-Deployed / AI Solutions Engineer';
  const posterContacts = (Array.isArray(application.hiringTeam) ? application.hiringTeam : [])
    .filter((h) => h && h.name && h.profileUrl)
    .map((h) => ({
      label: `💬 Message ${h.name} (Job Poster)`,
      portal: 'linkedin',
      url: h.profileUrl
    }));
  const contactLinks = [...posterContacts, ...buildContactSearchLinks(company)];
  const hrLookup = await findCompanyHrContactEmails(company, application.url || '', jdText);

  const posterRole = (Array.isArray(application.hiringTeam) && application.hiringTeam[0]?.role) || 'Hiring Manager';
  const personaDetected = options.persona || prompts.detectOutreachPersona(posterRole);
  let connectionNote = `Hi, just applied for ${role} at ${company}. I'm based in Dubai (immediate joiner) with ~3 yrs GCC ownership building 5 production platforms & 80/20 AI routing (99.9% uptime). Would love to connect!`;
  let followUpMessage = `Hi,\n\nI just submitted my application for ${role} at ${company}. Over the past ~3 years in Bahrain (GCC), I architected 5 interconnected production platforms serving 500+ heavy vehicles and 12,000+ monthly transactions at 99.9% uptime, plus 80/20 AI routing with 3-layer circuit breakers.\n\nPortfolio & Architecture PDF: ${profile.links?.portfolio || ''}\nHappy to walk through our production setup on a quick call.\n\nBest,\n${profile.name}`;
  let coachTip = `Send the LinkedIn Connect Note to 2 people (1 Technical Recruiter + 1 Hiring Manager) right now and share ${profile.links?.portfolio || 'your portfolio'}. Follow-up reminder is scheduled for ${application.followUpAt}.`;

  try {
    const rag = await ragEngine.retrieve(`${company} ${role} ${String(jdText).slice(0, 400)}`, 4);
    const messages = prompts.buildOutreachMessages(profile, rag.results, {
      company,
      role,
      persona: personaDetected,
      contactName: posterRole,
      context: String(jdText).slice(0, 900)
    });
    const res = await ollamaClient.routeInference(messages, {
      model: options.model,
      preferCloud: Boolean(options.preferCloud),
      geminiKey: options.geminiKey,
      numCtx: 2048,
      numPredict: 400,
      temperature: 0.25
    });
    const parsed = prompts.parseJsonSafely(res.text);
    if (parsed.connectionNote) connectionNote = String(parsed.connectionNote).slice(0, 290);
    if (parsed.followUpMessage) followUpMessage = String(parsed.followUpMessage);
  } catch {
    // Deterministic grounded fallback already prepared above
  }

  const outreachBundle = {
    isConfidential: hrLookup.isConfidential,
    contactLinks,
    mentionedEmails: hrLookup.verifiedEmails,
    verifiedEmails: hrLookup.verifiedEmails,
    primaryHrEmail: hrLookup.primaryHrEmail,
    hrGoogleSearchUrl: hrLookup.hrGoogleSearchUrl,
    emailSourceNote: hrLookup.emailSourceNote,
    connectionNote,
    followUpMessage,
    coachTip,
    debugTrace: hrLookup.debugTrace,
    generatedAt: new Date().toISOString()
  };

  if (application.id) {
    store.upsertApplication({ id: application.id, outreach: outreachBundle });
  }

  return outreachBundle;
}

module.exports = {
  buildContactSearchLinks,
  extractMentionedContacts,
  findCompanyHrContactEmails,
  buildPostApplyPlan
};
