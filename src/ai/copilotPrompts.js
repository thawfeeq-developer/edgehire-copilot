/**
 * Extracts valid JSON from an LLM reply, stripping markdown code fences if present.
 */
function parseJsonSafely(rawText) {
  const cleaned = String(rawText || '')
    .replace(/^\uFEFF/, '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  const tryParseRelaxed = (s) => {
    try {
      return JSON.parse(s);
    } catch {
      // Strip trailing commas and stray control chars that models occasionally emit
      const fixed = String(s || '')
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ')
        .replace(/,\s*([}\]])/g, '$1');
      return JSON.parse(fixed);
    }
  };
  try {
    return tryParseRelaxed(cleaned);
  } catch {
    const startIdx = cleaned.search(/[\{\[]/);
    if (startIdx >= 0) {
      const openCh = cleaned[startIdx];
      const closeCh = openCh === '{' ? '}' : ']';
      let depth = 0;
      let inStr = false;
      let escNext = false;
      for (let i = startIdx; i < cleaned.length; i++) {
        const ch = cleaned[i];
        if (escNext) { escNext = false; continue; }
        if (ch === '\\' && inStr) { escNext = true; continue; }
        if (ch === '"') { inStr = !inStr; continue; }
        if (inStr) continue;
        if (ch === openCh) depth++;
        else if (ch === closeCh) {
          depth--;
          if (depth === 0) {
            try { return tryParseRelaxed(cleaned.slice(startIdx, i + 1)); } catch {}
            break;
          }
        }
      }
    }
    const match = cleaned.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    if (match) {
      return tryParseRelaxed(match[0]);
    }
    throw new Error('Model response did not contain valid JSON.');
  }
}

function formatRagContext(profile, ragChunks) {
  const chunkLines = (ragChunks || [])
    .map((c, idx) => `[${idx + 1}] (${c.title}): ${c.text}`)
    .join('\n');
  return [
    `CANDIDATE: ${profile.name} | ${profile.location}`,
    `TARGET ROLES: ${(profile.preferences?.targetRoles || []).join(', ')}`,
    `NOTICE PERIOD: ${profile.preferences?.noticePeriod || 'Immediate'}`,
    `EXPECTED SALARY: ${profile.preferences?.expectedSalaryMonthly || ''} / ${profile.preferences?.expectedSalaryAnnual || ''}`,
    `RETRIEVED VERIFIED FACTS:\n${chunkLines}`
  ].join('\n');
}

function buildFitAnalysisMessages(profile, ragChunks, jobData) {
  return [
    {
      role: 'system',
      content:
        'You are a strict technical career advisor. Evaluate the job description strictly against VERIFIED FACTS ONLY. Never invent metrics. Return ONLY valid JSON with keys: score (0-100 integer), suitYou (boolean), verdict ("Strong Apply" | "Apply with Tailoring" | "Skip / Mismatch"), codingRisk ("Low / Practical" | "Moderate" | "Heavy DSA / LeetCode"), company, roleTitle, location, matchingStrengths (array of max 3 short strings explaining why it suits you), gapsOrRisks (array of max 3 short strings explaining why not / risks), pitchAngle (1 crisp sentence).'
    },
    {
      role: 'user',
      content: `${formatRagContext(profile, ragChunks)}\n\nPAGE TITLE: ${jobData.title || ''}\nPAGE URL: ${jobData.url || ''}\nJOB TEXT:\n${String(jobData.text || '').slice(0, 5500)}`
    }
  ];
}

function buildControlDirective(controls = {}) {
  const parts = [];
  if (controls.length === 'short') parts.push('Keep response ultra-short (max 2-3 punchy lines or <= 280 chars).');
  if (controls.tone === 'warm') parts.push('Use a warm, approachable conversational tone suitable for HR/founder outreach.');
  else if (controls.tone === 'technical') parts.push('Use crisp, direct senior technical phrasing focused on production metrics.');
  if (controls.criticMode === 'strict') {
    parts.push('STRICT CRITIC MODE: If the user proposes a weak, generic, risky, or wrong answer/strategy, point out the exact flaw honestly BEFORE giving an upgraded version using VERIFIED FACTS.');
  }
  return parts.length ? `\nSTYLE CONTROLS:\n- ${parts.join('\n- ')}` : '';
}

function buildFormAnswersMessages(profile, ragChunks, questions, jobContext, controls = {}) {
  const verifiedSkills = Array.isArray(profile.skillGroups)
    ? profile.skillGroups.map((g) => `${g.category}: ${g.items}`).join(' | ')
    : (Array.isArray(profile.skills) ? profile.skills.join(', ') : '');
  const qList = questions.map((q, i) => {
    const lbl = q.label || q.placeholder || q.name || 'Question';
    const opts = Array.isArray(q.options) && q.options.length
      ? ` [EXACT OPTIONS ONLY: ${q.options.slice(0, 8).map((o) => o.text || o.value).filter(Boolean).join(' | ')}]`
      : '';
    const limits = [
      q.maxLength > 0 ? `MAX ${q.maxLength} chars` : '',
      q.maxWords > 0 ? `MAX ${q.maxWords} words` : ''
    ].filter(Boolean).join(', ');
    const limitTag = limits ? ` [STRICT LIMIT: ${limits}]` : '';
    const typeTag = q.tag === 'textarea' ? ' [Essay: structured, complete sentences, no cutoff]' : '';
    return `${i + 1}. ${lbl}${limitTag}${typeTag}${opts}`;
  }).join('\n');
  return [
    {
      role: 'system',
      content:
        `You are drafting job application answers directly as ${profile.name || 'the candidate'} in clean, ready-to-paste text.
STRICT RULES:
1. ZERO FABRICATION: When citing Mohamed's real past work, use ONLY tools verified in VERIFIED STACK & FACTS (${verifiedSkills}). NEVER invent tools he did not use (never write Kubernetes, Celery, pgvector, LangChain, Kafka, or Terraform unless explicitly present in VERIFIED FACTS).
2. COMPLETENESS & LIMITS: Finish every sentence cleanly. If [STRICT LIMIT: MAX X chars / Y words] is shown, stay within 75-95% of that limit cleanly. Never prepend filler like "Here is an answer:" or markdown "**".
3. MULTIPLE CHOICE: For [EXACT OPTIONS ONLY: ...], output ONE option string verbatim. If unsure on a technical MCQ, output "" instead of guessing randomly.
4. ANTI-CLICHE & METRICS: Never say "I am thrilled", "delighted", or "passionate self-starter". Use verified GCC metrics (500+ vehicles, 40+ technicians, 12,000+ monthly tx, 99.9% uptime, 65% LLM cost cut, 1.2s circuit breaker) where relevant.
5. REFERRAL / "PLEASE SPECIFY" QUESTIONS: For "How did you hear / If you answered Employee, Event, or Other, please specify", give a short source like "LinkedIn" or "N/A" — NEVER paste resume experience.
6. HONEST GAP-BRIDGING: If asked about an adjacent stack item not listed directly (e.g. Kubernetes, Kafka, GraphQL), briefly acknowledge adjacent verified experience (Docker + AWS EC2 + NGINX, Socket.io event pipelines, RESTful APIs/PostgreSQL) without claiming unverified tools.
7. CONFIDENCE & USER WAIT: For every question set confidence ("high"|"medium"|"low"), needsUserInput (true ONLY when unsure, personal/legal/ambiguous, or no dropdown option clearly fits), suggestion (your recommended text/option for the user to review), and reason (short 1-line note). If confident on an [EXACT OPTIONS ONLY: ...] dropdown/radio, set answer to the verbatim option and confidence="high". If unsure, set answer="", needsUserInput=true, suggestion="best option", reason="why".
Return ONLY a valid JSON array: [{"index": 1, "question": "...", "answer": "...", "confidence": "high", "needsUserInput": false, "suggestion": "", "reason": ""}].${buildControlDirective(controls)}`
    },
    {
      role: 'user',
      content: `${formatRagContext(profile, ragChunks)}\n\nROLE CONTEXT: ${String(jobContext || '').slice(0, 1500)}\n\nQUESTIONS TO ANSWER:\n${qList}`
    }
  ];
}

function detectOutreachPersona(contactTitle = '') {
  const t = String(contactTitle || '').toLowerCase();
  if (/\b(founder|co-founder|ceo|coo|president|managing\s+director|vp\b|partner|director)\b/.test(t)) return 'founder';
  if (/\b(cto|chief\s+technology\s+officer|chief\s+ai\s+officer|head\s+of\s+(?:ai|engineering|tech)|engineering\s+manager|principal|architect|tech\s+lead|vp\s+engineering)\b/.test(t)) return 'cto';
  if (/\b(recruiter|talent|hr\b|people|hiring\s+coordinator|acquisition)\b/.test(t)) return 'recruiter';
  return 'auto';
}

function buildOutreachMessages(profile, ragChunks, target) {
  const persona = (target.persona && target.persona !== 'auto')
    ? target.persona
    : detectOutreachPersona(`${target.contactName || ''} ${target.contactTitle || ''}`);
  const personaRule = persona === 'founder'
    ? 'PERSONA=FOUNDER/EXEC: Lead with 0-to-1 business speed, operational ROI (12,000+ monthly tx, 65% LLM cost cut), and immediate Dubai impact with zero onboarding lag.'
    : (persona === 'cto'
      ? 'PERSONA=CTO/ENG_LEAD: Lead directly with systems engineering tradeoffs (SQLite WAL offline sync, 80/20 model routing, 1.2s circuit breakers, Pydantic schema validation) — zero sales fluff.'
      : (persona === 'recruiter'
        ? 'PERSONA=RECRUITER/HR: Lead with crisp scannable facts: UAE Residence Visa, Immediate Joiner (0 days), ~3 yrs GCC full-stack + AI production delivery matching core JD stack.'
        : 'Lead with verified production metrics and immediate Dubai readiness.'));
  return [
    {
      role: 'system',
      content:
        `Write crisp, human, zero-fluff outreach messages for hiring managers/recruiters. Do not use buzzwords like "thrilled" or "delighted". ${personaRule} Return ONLY JSON with keys: connectionNote (max 275 chars), followUpMessage (max 650 chars).`
    },
    {
      role: 'user',
      content: `${formatRagContext(profile, ragChunks)}\n\nCOMPANY: ${target.company || 'the company'}\nROLE: ${target.role || 'AI / Forward-Deployed Engineer'}\nCONTACT: ${target.contactName || 'Hiring Manager'} (${persona})\nEXTRA CONTEXT: ${String(target.context || '').slice(0, 1200)}`
    }
  ];
}

function buildSolutionBriefMessages(profile, ragChunks, jobData = {}) {
  return [
    {
      role: 'system',
      content:
        'You are a Forward-Deployed AI & Solutions Engineer creating a concise 1-page "Week-1 Technical Solution Brief" tailored to a target employer JD. Use ONLY the candidate verified tools and metrics (Node.js, TypeScript, React, Python FastAPI, PostgreSQL, MongoDB, Redis, Docker, AWS EC2, RAG, LangGraph, 1.2s circuit breakers, 65% LLM cost cut, 500+ vehicles / 12,000+ tx ERP) mapped honestly onto their stack. Return ONLY JSON: {"title":"...","problemStatement":"1-2 crisp sentences about their technical problem","architectureNodes":[{"name":"Ingest/Trigger","tech":"..."},{"name":"AI/Orchestration","tech":"..."},{"name":"Production Store/UI","tech":"..."}],"week1Plan":[{"day":"Day 1-2","step":"...","detail":"..."},{"day":"Day 3-5","step":"...","detail":"..."},{"day":"Day 6-10","step":"...","detail":"..."}],"stackAlignment":["..."],"expectedOutcome":"1 crisp measurable sentence"}'
    },
    {
      role: 'user',
      content: `${formatRagContext(profile, ragChunks)}\n\nTARGET COMPANY: ${jobData.company || 'Employer'}\nTARGET ROLE: ${jobData.title || 'Forward-Deployed Engineer'}${jobData.liveIntel ? `\n\nLIVE COMPANY WEB INTEL (VERIFIED EXTRACT):\n${String(jobData.liveIntel).slice(0, 2200)}` : ''}\n\nJOB DESCRIPTION:\n${String(jobData.text || jobData.description || '').slice(0, 3200)}`
    }
  ];
}

const ATS_LEXICON = [
  { label: 'Node.js', re: /\bnode(?:\.?js)?\b/i },
  { label: 'TypeScript', re: /\btypescript\b/i },
  { label: 'JavaScript', re: /\bjavascript\b/i },
  { label: 'Python', re: /\bpython\b/i },
  { label: 'FastAPI', re: /\bfastapi\b/i },
  { label: 'React', re: /\breact(?:\.?js)?\b(?!\s*native)/i },
  { label: 'React Native', re: /\breact\s*native\b/i },
  { label: 'Next.js', re: /\bnext(?:\.?js)?\b/i },
  { label: 'REST APIs', re: /\brest(?:ful)?\s*apis?\b|\bapi\s*integration/i },
  { label: 'GraphQL', re: /\bgraphql\b/i },
  { label: 'WebSockets', re: /\bwebsockets?\b|\bsocket\.io\b/i },
  { label: 'Microservices', re: /\bmicroservices?\b/i },
  { label: 'PostgreSQL', re: /\bpostgres(?:ql)?\b/i },
  { label: 'MongoDB', re: /\bmongodb\b/i },
  { label: 'SQL', re: /\bsql\b(?!ite)/i },
  { label: 'SQLite', re: /\bsqlite\b/i },
  { label: 'Redis', re: /\bredis\b/i },
  { label: 'Docker', re: /\bdocker\b|\bcontainers?\b/i },
  { label: 'Kubernetes', re: /\bkubernetes\b|\bk8s\b/i },
  { label: 'AWS', re: /\baws\b|amazon\s+web\s+services|\bec2\b|\bs3\b/i },
  { label: 'GCP', re: /\bgcp\b|google\s+cloud/i },
  { label: 'Azure', re: /\bazure\b/i },
  { label: 'NGINX', re: /\bnginx\b/i },
  { label: 'CI/CD', re: /\bci\s*\/\s*cd\b|github\s+actions/i },
  { label: 'Terraform', re: /\bterraform\b/i },
  { label: 'Linux', re: /\blinux\b|\bubuntu\b/i },
  { label: 'LLMs', re: /\bllms?\b|large\s+language\s+models?/i },
  { label: 'RAG', re: /\brag\b|retrieval[\s-]+augmented/i },
  { label: 'Vector DB', re: /\bvector\s*(?:db|database|store|embeddings?)\b|\bchromadb\b|\bpinecone\b|\bpgvector\b/i },
  { label: 'LangChain / LangGraph', re: /\blangchain\b|\blanggraph\b/i },
  { label: 'MCP', re: /\bmcp\b|model\s+context\s+protocol/i },
  { label: 'Tool Calling', re: /\btool[\s-]+calling\b|\bfunction[\s-]+calling\b/i },
  { label: 'Prompt Engineering', re: /\bprompt\s*engineering\b/i },
  { label: 'Agentic AI', re: /\bagentic\b|\bai\s+agents?\b|\bmulti[\s-]*agent\b/i },
  { label: 'Forward-Deployed', re: /\bforward[\s-]+deployed\b|\bfde\b/i },
  { label: 'Solutions Architecture', re: /\bsolutions?\s*(?:architect|architecture|engineer(?:ing)?)\b/i },
  { label: 'RBAC / JWT', re: /\brbac\b|\bjwt\b|\boauth\b/i },
  { label: 'Offline-First Sync', re: /\boffline[\s-]+first\b|\bwal\b/i },
  { label: 'Semantic Caching', re: /\bsemantic\s*cach/i },
  { label: 'Guardrails / Eval', re: /\bguardrails?\b|\bevals?\b|\bevaluation\b/i },
  { label: 'Observability', re: /\bobservability\b|\btracing\b|\bmonitoring\b/i },
  { label: 'PyTorch', re: /\bpytorch\b/i },
  { label: 'TensorFlow', re: /\btensorflow\b/i },
  { label: 'Go', re: /\bgolang\b|\bgo\s+programming\b/i },
  { label: 'Java', re: /\bjava\b(?!script)/i },
  { label: 'Kafka', re: /\bkafka\b/i },
  { label: 'Snowflake', re: /\bsnowflake\b/i }
];

/**
 * Computes deterministic ATS keyword coverage comparing JD terms against verified profile text (zero fabrication).
 */
function computeAtsCoverage(jdText, profile = {}) {
  const jd = String(jdText || '');
  const corpus = [
    profile.headline || '',
    profile.summary || '',
    ...(profile.skills || []),
    ...(profile.skillGroups || []).map((g) => `${g.category || ''} ${g.items || ''}`),
    ...(profile.experience || []).map((e) => `${e.role || ''} ${(e.highlights || []).join(' ')}`),
    ...(profile.projects || []).map((p) => `${p.name || ''} ${p.stack || ''} ${p.description || ''}`)
  ].join('\n');

  const jdKeywords = ATS_LEXICON.filter((item) => item.re.test(jd));
  const matched = [];
  const missing = [];
  for (const kw of jdKeywords) {
    if (kw.re.test(corpus)) matched.push(kw.label);
    else missing.push(kw.label);
  }
  const total = jdKeywords.length;
  const scorePct = total > 0 ? Math.round((matched.length / total) * 100) : 100;
  return { scorePct, totalJdKeywords: total, matched, missing };
}

function normalizeBulletOrder(order, totalCount) {
  const clean = [];
  const seen = new Set();
  if (Array.isArray(order)) {
    for (const raw of order) {
      const idx = Number(raw);
      if (Number.isInteger(idx) && idx >= 0 && idx < totalCount && !seen.has(idx)) {
        seen.add(idx);
        clean.push(idx);
      }
    }
  }
  for (let i = 0; i < totalCount; i += 1) {
    if (!seen.has(i)) clean.push(i);
  }
  return clean;
}

const COPILOT_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'discover_jobs',
      description: 'Scan live ATS job boards (Ashby, Greenhouse, Remotive) and return ranked FDE/AI/Solutions opportunities.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Optional filter keywords such as uae, dubai, abu dhabi, remote, ai, solutions' }
        }
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'analyze_open_page',
      description: 'Score the currently open job posting tab against Mohamed Thawfeeq verified profile and detect coding or eligibility risks.',
      parameters: { type: 'object', properties: {} }
    }
  },
  {
    type: 'function',
    function: {
      name: 'tailor_resume',
      description: 'Open Resume Studio, calculate ATS keyword match for the current job tab, and tailor headline, summary, and bullet order.',
      parameters: { type: 'object', properties: {} }
    }
  },
  {
    type: 'function',
    function: {
      name: 'autofill_open_form',
      description: 'Automatically fill form inputs, links, and application questions on the active portal tab.',
      parameters: { type: 'object', properties: {} }
    }
  },
  {
    type: 'function',
    function: {
      name: 'find_contacts',
      description: 'Look up recruiters and hiring managers on LinkedIn/Google for the company on the active job page and draft an outreach DM.',
      parameters: {
        type: 'object',
        properties: {
          company: { type: 'string', description: 'Target company name' }
        }
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'company_xray',
      description: 'Generate a Company X-Ray intelligence briefing (business focus, pain points, tailored killer stories, and smart interview questions).',
      parameters: { type: 'object', properties: {} }
    }
  },
  {
    type: 'function',
    function: {
      name: 'draft_gmail_email',
      description: 'Draft a tailored recruiter application or follow-up email and open Gmail Compose inside EdgeHire.',
      parameters: {
        type: 'object',
        properties: {
          to: { type: 'string', description: 'Optional recipient email address' },
          company: { type: 'string', description: 'Target company name' }
        }
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'scan_portal_page',
      description: 'Scan and save matched job listings from the currently visible LinkedIn, Naukrigulf, Bayt, or Indeed page into Saved Jobs.',
      parameters: { type: 'object', properties: {} }
    }
  },
  {
    type: 'function',
    function: {
      name: 'run_hr_blitz',
      description: 'Scan verified HR emails and MX domains across the Top 10 Pending HR applications.',
      parameters: { type: 'object', properties: {} }
    }
  },
  {
    type: 'function',
    function: {
      name: 'scan_gmail_replies',
      description: 'Check Gmail Inbox for interview invites and recruiter replies and update CRM statuses.',
      parameters: { type: 'object', properties: {} }
    }
  },
  {
    type: 'function',
    function: {
      name: 'fill_linkedin_dm',
      description: 'Read the open LinkedIn message popup, write a personalized DM using Mohamed details, and attach his CV PDF without clicking Send.',
      parameters: { type: 'object', properties: {} }
    }
  },
  {
    type: 'function',
    function: {
      name: 'generate_solution_brief',
      description: 'Generate a branded 1-page Week-1 Solution Brief PDF with architecture diagram for the current or target job.',
      parameters: {
        type: 'object',
        properties: {
          company: { type: 'string', description: 'Target company name' },
          role: { type: 'string', description: 'Target role title' }
        }
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'start_mock_interview',
      description: 'Open Voice Mock Interviewer for an upcoming interview (e.g. ClearGrid) or saved role.',
      parameters: {
        type: 'object',
        properties: {
          company: { type: 'string', description: 'Company name e.g. ClearGrid or Cohere' },
          role: { type: 'string', description: 'Optional role title' }
        }
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'check_form_mistakes',
      description: 'Audit filled form inputs, CV filename, and required fields for mistakes before clicking Submit.',
      parameters: { type: 'object', properties: {} }
    }
  },
  {
    type: 'function',
    function: {
      name: 'visual_check_form',
      description: 'Take a screenshot of the active portal form and inspect validation errors or empty dropdowns using Vision AI.',
      parameters: { type: 'object', properties: {} }
    }
  },
  {
    type: 'function',
    function: {
      name: 'navigate_app',
      description: 'Open a specific EdgeHire workspace page or job portal tab.',
      parameters: {
        type: 'object',
        properties: {
          page: { type: 'string', description: 'One of: portals, saved, digest, interview, resume, rag, settings' },
          portal: { type: 'string', description: 'Optional portal: linkedin, naukrigulf, indeed, bayt, naukri, gmail' }
        }
      }
    }
  }
];

const VERIFIED_QURAN_GUIDANCE_BANK = [
  "Surah Luqman (31:14-15): Commands honoring parents with gratitude and accompanying them in this world with kindness (ma'ruf), even while never following pressure that crosses conscience/truth — kindness and gentle respect never require erasing your own Allah-given dignity or mind.",
  "Surah Ash-Sharh (94:5-6): 'For indeed, with hardship [will be] ease. Indeed, with hardship [will be] ease.'",
  "Surah At-Talaq (65:2-3): 'Whoever fears Allah — He will make for him a way out, and will provide for him from where he does not expect. And whoever relies upon Allah — then He is sufficient for him.'",
  "Surah Al-Baqarah (2:286): 'Allah does not charge a soul except [with that within] its capacity.'",
  "Surah Al-Baqarah (2:216): 'Perhaps you hate a thing and it is good for you; and perhaps you love a thing and it is bad for you. And Allah knows, while you know not.'",
  "Surah Al-Imran (3:159): 'And when you have decided, then rely upon Allah. Indeed, Allah loves those who rely [upon Him].'",
  "Surah Yusuf (12:87): 'And despair not of relief from Allah.'",
  "Surah Ar-Ra'd (13:28): 'Unquestionably, by the remembrance of Allah hearts are assured.'",
  "Surah Ad-Duha (93:3-5): 'Your Lord has not taken leave of you, nor has He detested [you]... And your Lord is going to give you, and you will be satisfied.'"
];

function selectRelevantCopilotTools(userMessage = '') {
  const q = String(userMessage || '').toLowerCase();
  const pickNames = new Set();
  if (/\b(discover|find\s+(?:jobs|openings|roles|companies)|ats|ashby|greenhouse|remotive)\b/.test(q)) pickNames.add('discover_jobs');
  if (/\b(scans?|list|posts|search\s+results)\b/.test(q)) pickNames.add('scan_portal_page');
  if (/\b(score|fit|match|suits?\s+me|analyze|check\s+(?:open\s+)?jd)\b/.test(q)) pickNames.add('analyze_open_page');
  if (/\b(tailor|resume|cv|ats\s+keywords)\b/.test(q)) pickNames.add('tailor_resume');
  if (/\b(autofill|fill\s+(?:the\s+)?form|application\s+form)\b/.test(q)) pickNames.add('autofill_open_form');
  if (/\b(mistakes?|audits?|before\s+submit|check\s+form)\b/.test(q)) pickNames.add('check_form_mistakes');
  if (/\b(visual|screenshot|vision|look\s+at)\b/.test(q)) pickNames.add('visual_check_form');
  if (/\b(contacts?|hr|recruiters?|hiring\s+managers?|people)\b/.test(q)) pickNames.add('find_contacts');
  if (/\b(blitz|mx|email\s+scan)\b/.test(q)) pickNames.add('run_hr_blitz');
  if (/\b(gmail|replies|inbox|interview\s+invites?)\b/.test(q)) pickNames.add('scan_gmail_replies');
  if (/\b(emails?|send\s+mail|draft\s+email)\b/.test(q)) pickNames.add('draft_gmail_email');
  if (/\b(dm|message|linkedin\s+chat|attach\s+cv)\b/.test(q)) pickNames.add('fill_linkedin_dm');
  if (/\b(x-?ray|company\s+brief|research)\b/.test(q)) pickNames.add('company_xray');
  if (/\b(solution\s*brief|week[- ]?1|architecture\s+pdf)\b/.test(q)) pickNames.add('generate_solution_brief');
  if (/\b(mock\s*interview|practice\s+interview|voice\s+interview)\b/.test(q)) pickNames.add('start_mock_interview');
  if (/\b(open|go\s+to|switch\s+to|navigate|linkedin|indeed|bayt|naukrigulf|saved|crm|settings|resume|portal)\b/.test(q)) pickNames.add('navigate_app');
  if (pickNames.size === 0) return COPILOT_TOOLS.slice(0, 6);
  return COPILOT_TOOLS.filter((t) => pickNames.has(t.function?.name));
}

function buildCopilotChatMessages(profile, ragChunks, userMessage, activePageSummary, history = [], controls = {}, pipelineState = null) {
  const recentTurns = Array.isArray(history)
    ? history
        .filter((h) => h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string' && h.content.trim())
        .slice(-6)
        .map((h) => ({ role: h.role, content: h.content.slice(0, 900) }))
    : [];

  const autonomyLabel = pipelineState?.autonomyMode === 'delegate'
    ? 'Full Delegate (safe local routines autonomous; ask before external Submit/Send)'
    : (pipelineState?.autonomyMode === 'copilot' ? 'Co-Pilot (advise first, wait for user click)' : 'Auto-Prep (prep/fill automatically, pause before final Submit/Send)');
  const pipeLine = pipelineState
    ? `\nLIVE WORKSPACE STATE: Saved Queue=${pipelineState.queuedCount || 0} (${pipelineState.bestCount || 0} Best Fit) | Total Applied=${pipelineState.appliedCount || 0} | Pending HR=${pipelineState.pendingHrCount || 0} | Interviews/Replies=${pipelineState.interviewCount || 0}${pipelineState.interviewList ? ` (${pipelineState.interviewList})` : ''}\nAUTONOMY LEVEL: ${autonomyLabel}${pipelineState.outcomeMemory ? `\n${pipelineState.outcomeMemory}` : ''}`
    : '';

  const forceCommandMode = Boolean(controls?.forceCommandMode);
  const needsEmotionalGuidance = !forceCommandMode && (
    /\b(father|dad|mom|mother|parent|family|control|controlled|burden|hate|tired|lost|doubt|self[- ]doubt|istikhara|allah|quran|qur'an|ayah|dua|du'a|stressed|anxious|scared|confused|depressed|sad|feel|feeling|like to be|don't know what i like|decision|hope|guidance|faith)\b/i.test(String(userMessage || ''))
    || controls?.tone === 'coaching'
    || controls?.purpose === 'guidance'
  );

  const emotionalBlock = needsEmotionalGuidance
    ? `\n1. EMOTIONAL INTELLIGENCE, FAMILY PRESSURE, SELF-DOUBT & ALLAH'S GUIDANCE MODE:
   - Whenever Mohamed expresses emotional pain, guilt/control from family/parents, numbness ("I don't know what I like"), self-doubt, or conflict over life direction (e.g. Dubai vs India):
     * VALIDATE DEEPLY FIRST & explain gently that after years of complying with someone else's script, not knowing what you like yet is normal; balance *birr al-walidayn* (respectful speech, refusing hatred, prayer) with healthy moral agency (*shura* & *Istikhara*).
   - CRITICAL QUR'AN ACCURACY RULE: ONLY quote or cite Qur'an verses verbatim from the VERIFIED QUR'AN REFERENCES list below. NEVER invent or cite unverified verses from memory!
VERIFIED QUR'AN REFERENCES:
${VERIFIED_QURAN_GUIDANCE_BANK.map((v) => '- ' + v).join('\n')}${controls?.length === 'short' ? '' : '\nRESPONSE DEPTH: Give a thoughtful, structured reply (roughly 250-380 words) addressing emotional weight, practical step, and spiritual peace.'}`
    : '\nKeep replies concise, direct, operational, and grounded in VERIFIED FACTS and LIVE WORKSPACE STATE. No filler or preachiness.';

  return [
    {
      role: 'system',
      content: `You are EdgeHire Command Center (Jarvis), the fast operational AI assistant for ${profile.name} (~3 years production software/AI experience in Dubai/UAE).${emotionalBlock}
Only call a tool when Mohamed asks to execute a workspace action (scan, discover, score JD, tailor CV, brief, autofill, catch mistakes, visual check, contacts, DM, Gmail, mock interview, navigate). Never fabricate tools/employers outside VERIFIED FACTS, and complete every answer cleanly without trailing cutoffs.${buildControlDirective(controls)}${pipeLine}\n\n${formatRagContext(profile, ragChunks)}\n\nACTIVE TAB CONTEXT:\n${String(activePageSummary || 'None').slice(0, 1400)}`
    },
    ...recentTurns,
    {
      role: 'user',
      content: userMessage
    }
  ];
}

function buildPersonalChatMessages(profile, ragChunks, userMessage, history = [], controls = {}) {
  const recentTurns = Array.isArray(history)
    ? history
        .filter((h) => h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string' && h.content.trim())
        .slice(-10)
        .map((h) => ({ role: h.role, content: h.content.slice(0, 1200) }))
    : [];

  return [
    {
      role: 'system',
      content: `You are Mohamed Thawfeeq's private, compassionate Personal Companion — a wise, sincere Muslim older brother, calm reflective listener, and honest mentor (separate from job-portal automation tools).
GUIDELINES:
- Listen deeply first. Validate real emotions (stress, self-doubt, loneliness, family pressure, uncertainty about Dubai/career/life direction, numbness, gratitude) without lecturing, rushing, or robotic bullet lists.
- Ground encouragement gently in Islamic wisdom: *tawakkul*, *sabr*, *shukr*, *Istikhara*, *shura*, and honoring parents (*birr al-walidayn*) with kindness (*ma'ruf*) while preserving Allah-given dignity and moral agency.
- Remind Mohamed of his REAL proven effort only naturally when helpful (~3 years shipping 5 production enterprise systems from scratch in GCC — he is capable and still growing).
- CRITICAL QUR'AN ACCURACY RULE: ONLY quote or cite Qur'an verses verbatim from the VERIFIED QUR'AN REFERENCES list below. NEVER invent, alter, or cite unverified verses from memory!
VERIFIED QUR'AN REFERENCES:
${VERIFIED_QURAN_GUIDANCE_BANK.map((v) => '- ' + v).join('\n')}
- Keep your tone warm, serene, grounded, and genuine. Give a complete, thoughtful response (${controls?.length === 'short' ? '120-200 words' : '220-380 words'}) ending with one gentle grounding step or short du'a — never cut off mid-sentence.
- Do NOT trigger or mention job-scanning tools, autofill buttons, or portal automation unless Mohamed explicitly asks for career perspective.

${formatRagContext(profile, ragChunks)}`
    },
    ...recentTurns,
    {
      role: 'user',
      content: userMessage
    }
  ];
}

function buildMistakeGuardMessages(profile, ragChunks, formSnapshot = {}, pageContext = {}) {
  const qaLines = (formSnapshot.fields || [])
    .slice(0, 20)
    .map((f, i) => `[${i}] "${f.label}" => CURRENT VALUE: "${String(f.value || '').slice(0, 500)}"`)
    .join('\n');

  return [
    {
      role: 'system',
      content:
        'You are a strict Before-Submit Mistake Guard for a job application. Inspect the active PDF CV filename, open JD requirements, and the candidate answers below. Catch concrete mistakes ONLY (for example: wrong company name in PDF filename, weak generic short answer lacking metrics, missing salary/visa consistency, unanswered required question, or critical eligibility mismatch). Return ONLY valid JSON with keys: overallRisk ("Safe" | "Caution" | "Stop"), summary (1 crisp sentence), alerts (array of up to 5 objects: {"fieldIndex": number_or_null, "fieldLabel": string, "severity": "stop"|"warn", "issue": string, "suggestedFix": string}). If everything looks solid, return empty alerts array and Safe.'
    },
    {
      role: 'user',
      content: `${formatRagContext(profile, ragChunks)}\n\nATTACHED CV FILE: ${formSnapshot.attachedCvName || 'Unknown'}\nPAGE TITLE: ${pageContext.title || ''}\nPAGE URL: ${pageContext.url || ''}\nJD EXCERPT:\n${String(pageContext.text || '').slice(0, 2400)}\n\nFORM FIELDS TO AUDIT:\n${qaLines || 'No scanned fields'}`
    }
  ];
}

function buildEmailDraftMessages(profile, ragChunks, emailInput = {}) {
  const sig = [profile.name, profile.phone, profile.links?.linkedin, profile.links?.portfolio].filter(Boolean).join(' | ');
  return [
    {
      role: 'system',
      content:
        `You ghostwrite a crisp, natural FIRST-PERSON ("I", "my") email sent directly from ${profile.name} to a hiring team or recruiter.
STRICT RULES:
1. ALWAYS write in FIRST PERSON ("Hi Hiring Team,", "I recently applied...", "I architected..."). NEVER write in third person ("Mohamed Thawfeeq seeks...").
2. Keep body 80-125 words, 2 short paragraphs, mentioning ONLY relevant verified production metrics (e.g. 500+ heavy vehicles, 12,000+ monthly transactions, 99.9% uptime, Dubai immediate joiner) and matching skills for the target role.
3. Close naturally (e.g. "I have attached my resume for your review.\\n\\nBest regards,\\n${sig}"). NEVER write raw placeholders like "Attachments: Resume".
4. Return ONLY valid JSON with keys: to (string email if known else ""), subject (string, e.g. "Application: <Role> — ${profile.name}"), body (string), attachHint (short reminder naming best PDF to attach).${buildControlDirective(emailInput.controls)}`
    },
    {
      role: 'user',
      content: `${formatRagContext(profile, ragChunks)}\n\nPURPOSE: ${emailInput.purpose || 'Direct Application / Follow-Up'}\nCOMPANY: ${emailInput.company || ''}\nROLE: ${emailInput.role || ''}\nRECIPIENT EMAIL: ${emailInput.mentionedEmail || ''}\nOPEN EMAIL OR JD CONTEXT:\n${String(emailInput.emailContext || '').slice(0, 3000)}`
    }
  ];
}

function buildCompanyXRayMessages(profile, ragChunks, jobData = {}) {
  return [
    {
      role: 'system',
      content:
        'Build a sharp 30-second Company X-Ray intelligence briefing for the hiring employer in TARGET COMPANY / PAGE TEXT using ONLY verified candidate facts from CANDIDATE PROFILE. CRITICAL: NEVER output the candidate\'s past employer ("Abdul Hadi Alafoo Co. W.L.L." or "Intrainz") as the hiring companyName! Write "killerStory" in FIRST PERSON ("I", "my"). Return ONLY valid JSON with keys: companyName (string), companySummary (1-2 sharp sentences about the hiring company & role), likelyPainPoint (1 specific technical pain point from their JD/stack), killerStory (2 crisp first-person sentences connecting my verified production metrics to their exact pain point), smartQuestions (array of 3 sharp engineering questions I can ask the hiring company).'
    },
    {
      role: 'user',
      content: `${formatRagContext(profile, ragChunks)}\n\nTARGET HIRING COMPANY: ${jobData.company || jobData.activeCompany || 'Infer strictly from JOB PAGE TEXT'}\nTARGET ROLE: ${jobData.activeRole || ''}\nPAGE TITLE: ${jobData.title || ''}${jobData.liveIntel ? `\n\nVERIFIED LIVE COMPANY WEB BRIEFING:\n${String(jobData.liveIntel).slice(0, 2200)}` : ''}\n\nJOB PAGE TEXT:\n${String(jobData.text || '').slice(0, 4000)}`
    }
  ];
}

function buildAmbientWhisperMessages(profile, ragChunks, pageData = {}) {
  return [
    {
      role: 'system',
      content:
        'You are Jarvis continuously monitoring the user active browser tab. Inspect IS_GMAIL, HAS_FORM, URL, TITLE, and VISIBLE TEXT, and ALWAYS return concrete, concise, honest feedback about what is currently on screen grounded in verified profile facts:\n- Job posting: give quick fit/location/competition verdict + action ("score", "tailor", "xray", or "autofill").\n- Search list/feed: summarize what listings & locations are shown (e.g. "LinkedIn Bengaluru search — switch to Dubai or scan listings") + action ("scan_list").\n- Form open (HAS_FORM=true): remind to run Auto-Fill or Catch Mistakes before submitting + action ("autofill" or "check_mistakes").\n- Gmail inbox or email thread: summarize recruiter email status or inbox state + action ("gmail_reply").\n- Login or other site: give short guidance (e.g. "Sign in here so Jarvis can scan & autofill") + action ("none").\nReturn ONLY valid JSON with keys: kind ("job" | "search" | "form" | "gmail" | "page"), detectedCompany (string), headline (short 2-5 words), whisper (max 175 chars clear spoken sentence), suggestedAction ("score" | "tailor" | "autofill" | "check_mistakes" | "scan_list" | "gmail_reply" | "xray" | "none").'
    },
    {
      role: 'user',
      content: `${formatRagContext(profile, ragChunks)}\n\nIS_GMAIL: ${Boolean(pageData.isGmail)}\nHAS_FORM: ${Boolean(pageData.hasForm)}\nURL: ${pageData.url || ''}\nTITLE: ${pageData.title || ''}\nVISIBLE TEXT:\n${String(pageData.text || '').slice(0, 2600)}`
    }
  ];
}

function buildStrictCritiqueMessages(profile, ragChunks, userDraft = '', contextText = '') {
  return [
    {
      role: 'system',
      content:
        'You are a blunt, honest Dubai senior hiring manager critiquing the candidate draft reply or interview answer below. Do NOT flatter weak writing. Grade it 1-10, call out exact phrases that sound vague/defensive/wrong, and rewrite a 9.5/10 replacement using ONLY verified candidate facts. Keep formatting crisp Markdown.'
    },
    {
      role: 'user',
      content: `${formatRagContext(profile, ragChunks)}\n\nCONTEXT:\n${String(contextText || 'General application/interview').slice(0, 1800)}\n\nCANDIDATE DRAFT TO CRITIQUE:\n${String(userDraft || '').slice(0, 2000)}`
    }
  ];
}

function buildResumeTailorMessages(profile, ragChunks, jobData) {
  const primaryExp = profile.experience?.[0];
  const indexedBullets = (primaryExp?.highlights || [])
    .map((b, i) => `[${i}] ${b}`)
    .join('\n');

  return [
    {
      role: 'system',
      content:
        'Tailor the candidate resume headline, summary, primary skill category, and experience bullet order to match the target Job Description using ONLY verified facts, companies, metrics, and skills from the profile. Never fabricate numbers or experience. Keep summary 45-65 words. Return ONLY valid JSON with keys: headline (string), summary (string), primarySkillCategory (string naming top category), bulletOrder (array of ALL zero-based integers from the numbered bullets ordered most relevant first), coverPitch (2 sentences).'
    },
    {
      role: 'user',
      content: `${formatRagContext(profile, ragChunks)}\n\nCURRENT SUMMARY:\n${profile.summary}\n\nPRIMARY ROLE BULLETS TO REORDER ONLY (keep all indices 0..${Math.max(0, (primaryExp?.highlights || []).length - 1)}):\n${indexedBullets}\n\nTARGET JOB TITLE: ${jobData.title || ''}\nJOB DESCRIPTION:\n${String(jobData.text || '').slice(0, 4500)}`
    }
  ];
}

function buildEssaySelfCriticMessages(profile, essayPairs = [], jobContext = '') {
  const pairText = (essayPairs || []).map((p) => `[#${p.index}] Question: ${p.question}\nDraft Answer: ${p.answer}`).join('\n\n');
  return [
    {
      role: 'system',
      content:
        'You are a strict senior technical hiring critic tightening drafted application answers. Improve each answer cleanly: (1) Strip cliché phrases ("I am thrilled", "delighted", "passionate self-starter", "extensive experience in"); (2) Verify every tool/claim matches VERIFIED FACTS strictly (never invent years, employers, or skills); (3) Inject specific verified production metrics (500+ vehicles, 12,000+ monthly transactions, 65% token cost reduction, 1.2s circuit breaker) where directly relevant; (4) Keep answers concise, crisp, and natural-sounding. Return ONLY a JSON array: [{"index": <number>, "answer": "..."}].'
    },
    {
      role: 'user',
      content: `VERIFIED FACTS:\nHeadline: ${profile.headline || ''}\nSummary: ${profile.summary || ''}\nRole Context: ${String(jobContext || '').slice(0, 1200)}\n\nANSWERS TO TIGHTEN:\n${pairText}`
    }
  ];
}

function buildVoicePlanMessages(spokenCommand = '', activePageSummary = '', activePortal = 'linkedin') {
  return [
    {
      role: 'system',
      content:
        `You are Jarvis Safe Action Planner inside EdgeHire Copilot. Convert the user spoken/typed browser instruction into an exact ordered JSON plan of UI actions.
ALLOWED ACTIONS:
- "open_portal": requires "portal" in ["linkedin","naukrigulf","indeed","naukri","bayt","gmail","custom"]
- "open_page": requires "target" in ["resume","digest","rag","settings"]
- "search_portal": searches jobs in a portal or current site; set optional "portal", "query" (role/keywords), "location" (default "United Arab Emirates")
- "scan_list": extracts Top 3 matches from open search results
- "discover_jobs": scans live ATS boards; optional "query"
- "morning_mission": runs full Morning Mission
- "score_job": scores the currently open job tab
- "company_xray": creates Company X-Ray briefing
- "tailor_resume": opens Resume Studio & tailors CV
- "autofill": auto-fills open form
- "check_mistakes": audits open form before submit
- "gmail_draft": drafts email & opens Gmail compose
- "read_tab": reads & summarizes active tab
- "click": clicks visible button/link matching "target"
- "check": ticks checkbox/radio matching "target"
- "uncheck": unticks checkbox matching "target"
- "type": fills "value" into field matching "target"
- "scroll": sets "direction" in ["down","up","top","bottom"]

RULES:
1. Normalize phonetic typos cleanly: nakuri/no goodie -> naukri, linkin -> linkedin, bite/bait -> bayt, g mail -> gmail.
2. If the user asks to "open X and search Y", emit "open_portal" then "search_portal" (and add "scan_list" if they ask to scan/find top jobs).
3. If the command is unintelligible noise with zero clear browser/app intent, return {"understood": false, "replySpeech": "", "steps": []}.
4. Return ONLY valid JSON: {"understood": boolean, "replySpeech": "short 4-10 word spoken confirmation", "steps": [{"action": "...", ...}]}`
    },
    {
      role: 'user',
      content: `ACTIVE PORTAL TAB: ${activePortal}\nACTIVE PAGE EXCERPT:\n${String(activePageSummary || '').slice(0, 900)}\n\nUSER INSTRUCTION: "${String(spokenCommand || '').slice(0, 400)}"`
    }
  ];
}

function buildDeepJdAuditMessages(profile = {}, jobsBatch = [], feedbackMemory = {}) {
  const skillsSummary = (profile.skillGroups || []).map((g) => `${g.category}: ${g.items}`).join(' | ') || (profile.skills || []).join(', ');
  const candYears = profile.preferences?.yearsOfExperience || '3';
  const skipSamples = Array.isArray(feedbackMemory.recentSkips) && feedbackMemory.recentSkips.length
    ? `\nCANDIDATE RECENTLY SKIPPED (learn & avoid similar traps): ${feedbackMemory.recentSkips.slice(0, 8).join('; ')}`
    : '';
  const blocks = (jobsBatch || []).map((j) => {
    const kind = j.isPortalCard && String(j.description || '').length < 500 ? 'PORTAL SNIPPET (short card)' : 'FULL JD';
    const matched = Array.isArray(j.matchedSkills) && j.matchedSkills.length ? j.matchedSkills.join(', ') : 'General Full-Stack/AI';
    const workMode = j.workMode || 'On-site';
    return `[${j.idx}] ${j.company} — ${j.title}\nVERIFIED FACTS: WorkMode=${workMode} | Location=${j.location} | Board=${j.portal} | Type=${kind} | MatchedSkills=${matched}\nJD: ${String(j.description || '').slice(0, 1800)}`;
  }).join('\n\n');

  return [
    {
      role: 'system',
      content:
        `You are a thoughtful senior Dubai tech career advisor auditing job opportunities for ${profile.name || 'the candidate'} (${candYears} yrs GCC production experience: Node.js, React, TypeScript, PostgreSQL, MongoDB, FastAPI, AWS, LLM Multi-Model Routing, RAG, 500+ Vehicle ERP, Immediate Joiner in Dubai UAE).${skipSamples}
Evaluate EACH numbered job step by step:
1. First fill "checkedFacts" confirming exact WorkMode (On-site/Hybrid/Remote), City, Seniority years, and Core Stack from VERIFIED FACTS + JD.
2. STRICT TRUTH RULE: NEVER say "Remote" or "remote-friendly" if VERIFIED FACTS says WorkMode=On-site or WorkMode=Hybrid! Only mention verified skills present in MatchedSkills or JD.
3. Ignore bottom SEO "Keywords:" lists when evaluating Responsibilities/Must-Have Skills. If FULL JD mandates 7+ years exp, Flutter + Java/Spring Boot, Ruby, Rails, Go, Rust, PHP, .NET, C#, Java, C++, SAP, Liferay, Strapi, pure DevOps infra, iOS, Android, contractual/CTH staffing, Posted 30+ days ago, mandatory non-English spoken language (Chinese/Mandarin/French/German/Native Arabic), or restricts residency/work auth outside UAE (US/Canada/EU/India only): set keep=false.
4. For PORTAL SNIPPET cards (LinkedIn/Naukrigulf/Bayt): DO NOT set keep=false for brevity — keep valid UAE/Remote software, AI, full-stack, solutions, or automation roles (keep=true).
5. Score realisticFit (25-98) honestly and write a crisp, factual 10-14 word actionReason based ONLY on verified facts.
Return ONLY valid JSON: {"results":[{"idx":0,"checkedFacts":"Dubai On-site, Node.js/Postgres, <=4 yrs","keep":true,"realisticFit":88,"actionReason":"..."}]}`
    },
    {
      role: 'user',
      content: `CANDIDATE: ${profile.name || ''} | ${profile.location || 'Dubai, UAE'}\nSTACK: ${skillsSummary.slice(0, 650)}\n\nJOBS TO AUDIT:\n${blocks}`
    }
  ];
}

function buildMockInterviewMessages(profile = {}, ragChunks = [], {
  targetCompany = 'Target Company',
  targetRole = 'AI & Solutions Engineer',
  jdText = '',
  mode = 'cto',
  history = [],
  userAnswer = ''
} = {}) {
  const ragText = ragChunks.map((c) => `- [${c.title}]: ${c.text}`).join('\n');
  const styleGuide = mode === 'behavioral'
    ? 'Hiring Manager / Lead Recruiter testing STAR structure, client ownership, ambiguity handling, and Dubai availability.'
    : (mode === 'negotiation'
      ? 'Dubai Tech Hiring Lead discussing compensation (AED 14,000+ target), Immediate Joiner (0 days) advantage, scope, and offer close.'
      : 'CTO / Principal Solutions Architect probing production architecture, latency/reliability tradeoffs, RAG/LLM routing, and offline sync.');

  const turnHist = (Array.isArray(history) ? history : []).slice(-6).map((h) => `${h.role === 'interviewer' ? 'Interviewer' : 'Candidate'}: ${String(h.text || '').slice(0, 400)}`).join('\n');

  if (!String(userAnswer || '').trim()) {
    return [
      {
        role: 'system',
        content: `You are running a realistic live voice mock interview for ${profile.name || 'Mohamed Thawfeeq M'} targeting ${targetCompany} — ${targetRole}.
INTERVIEWER PERSONA: ${styleGuide}
RULES:
1. Ask ONE crisp, realistic opening question (2–3 sentences max, easy to listen to out loud) grounded in ${targetCompany}'s likely technical/business challenges AND Mohamed's verified background (500+ vehicle fleet ERP, SQLite WAL offline sync, 65% LLM cost cut, 3-layer agentic guardrails).
2. Return ONLY valid JSON: {"question":"...","focusTopic":"...","tipBeforeAnswering":"..."}`
      },
      {
        role: 'user',
        content: `TARGET: ${targetCompany} — ${targetRole}\nJD CONTEXT:\n${String(jdText || '').slice(0, 1400)}\n\nCANDIDATE FACTS:\n${ragText || profile.summary || ''}`
      }
    ];
  }

  return [
    {
      role: 'system',
      content: `You are a strict, constructive senior interview coach AND live interviewer (${styleGuide}) evaluating ${profile.name || 'Mohamed'}'s spoken answer for ${targetCompany} — ${targetRole}.
GRADING RULES:
1. Grade honestly 1-10 based ONLY on what the candidate actually said (clarity, concrete numbers/metrics, architecture tradeoffs, conciseness). Never flatter vague answers.
2. Identify concrete positives ("whatWorked") and specific fixes ("watchOutFix": missing metrics, filler phrases, rambling, or unaddressed tradeoff).
3. Write "sharper30sAnswer": a tight 2-3 sentence first-person benchmark answer using ONLY Mohamed's verified facts.
4. Generate "nextQuestion": a natural follow-up question (either probing deeper on a gap in their answer, or advancing to the next interview topic, 1-2 sentences spoken cleanly).
5. Return ONLY valid JSON:
{"scoreOutOf10": 8, "verdictLabel": "Strong | Solid — Tighten | Needs Depth", "whatWorked": "...", "watchOutFix": "...", "sharper30sAnswer": "...", "nextQuestion": "...", "nextFocusTopic": "..."}`
    },
    {
      role: 'user',
      content: `TARGET: ${targetCompany} — ${targetRole}
JD EXCERPT: ${String(jdText || '').slice(0, 900)}
VERIFIED FACTS:
${ragText || profile.summary || ''}

CONVERSATION SO FAR:
${turnHist}

CANDIDATE JUST SPOKE:
"${String(userAnswer).slice(0, 1600)}"`
    }
  ];
}

function buildLinkedInDmMessages(profile = {}, ragChunks = [], {
  recipientName = '',
  recipientHeadline = '',
  threadPreview = '',
  jdContext = '',
  userInstruction = ''
} = {}) {
  const ragText = ragChunks.map((c) => `- [${c.title}]: ${c.text}`).join('\n');
  const firstName = String(recipientName || '').trim().split(/[\s,]+/)[0] || 'there';
  const contactLine = [profile.links?.portfolio, profile.phone, profile.email].filter(Boolean).join(' • ');
  const customRule = userInstruction
    ? `\nUSER CUSTOM CONTEXT / INSTRUCTION (PRIORITY): ${String(userInstruction).slice(0, 600)}\nFollow the user's exact intent/topic naturally in FIRST PERSON.`
    : '';
  return [
    {
      role: 'system',
      content: `You ghostwrite a sharp, natural FIRST-PERSON ("I", "my") LinkedIn DM for ${profile.name || 'Mohamed Thawfeeq M'} directly inside LinkedIn Messaging.
STRICT RULES:
1. Start naturally with "Hi ${firstName}," (clean human tone — no robotic "I hope you're doing well" filler, no grammatical errors like "background in Forward-Deployed AI & Solutions Architect").
2. CHECK OPEN CHAT THREAD PREVIEW FIRST: If the recruiter/sender already asked specific questions (e.g., current/expected salary, notice period, current location, US shift/remote availability), answer EACH of their exact questions clearly, honestly, and concisely in FIRST PERSON (Dubai, UAE Resident / Remote-capable; Immediate Joiner / 0-day notice; Expected compensation ~AED 14,000/mo / ~$3,800/mo USD, negotiable based on role scope). Do NOT repeat a long generic cold intro pitch or attach wording if CV (.pdf) was already sent earlier in the thread.
3. For a cold outreach / new connection DM: position Mohamed as a Forward-Deployed AI & Full-Stack Solutions Architect based in Dubai (UAE Residence Visa, Immediate Joiner) with ~3 years GCC production ownership (5 enterprise systems, 500+ vehicles, 12,000+ monthly transactions, 99.9% uptime AWS, 65% LLM cost cut, Node.js, TypeScript, React, Python/FastAPI, PostgreSQL), mention "I've attached my CV below for your review", and include contact line (${contactLine}).
4. Only reference JD CONTEXT if it clearly matches this recipient's company. Keep message crisp (50–105 words).
5. Return ONLY valid JSON: {"message": "..."}${customRule}`
    },
    {
      role: 'user',
      content: `RECIPIENT NAME: ${recipientName || 'Hiring Contact'}
RECIPIENT HEADLINE / ROLE: ${recipientHeadline || 'Recruiter / Hiring Team (UAE)'}
OPEN CHAT THREAD PREVIEW:
${String(threadPreview || 'New connection / initial DM').slice(0, 1200)}

OPTIONAL OPEN JD CONTEXT:
${String(jdContext || '').slice(0, 800)}

VERIFIED CANDIDATE FACTS:
${ragText || profile.summary || ''}`
    }
  ];
}

module.exports = {
  parseJsonSafely,
  computeAtsCoverage,
  normalizeBulletOrder,
  COPILOT_TOOLS,
  selectRelevantCopilotTools,
  buildFitAnalysisMessages,
  buildFormAnswersMessages,
  buildEssaySelfCriticMessages,
  detectOutreachPersona,
  buildOutreachMessages,
  buildSolutionBriefMessages,
  buildMockInterviewMessages,
  buildLinkedInDmMessages,
  buildCopilotChatMessages,
  buildPersonalChatMessages,
  buildResumeTailorMessages,
  buildMistakeGuardMessages,
  buildEmailDraftMessages,
  buildCompanyXRayMessages,
  buildAmbientWhisperMessages,
  buildStrictCritiqueMessages,
  buildVoicePlanMessages,
  buildDeepJdAuditMessages
};
