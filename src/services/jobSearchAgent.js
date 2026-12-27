const store = require('../storage/store');
const ragEngine = require('../ai/ragEngine');
const prompts = require('../ai/copilotPrompts');
const ollamaClient = require('../ai/ollamaClient');
const outreachAgent = require('./outreachAgent');
const learningEngine = require('./learningEngine');

const CURATED_ASHBY_BOARDS = [
  { slug: 'ziina', company: 'Ziina' },
  { slug: 'cognition', company: 'Cognition' },
  { slug: 'openai', company: 'OpenAI' },
  { slug: 'cohere', company: 'Cohere' },
  { slug: 'langchain', company: 'LangChain' },
  { slug: 'uptimeai', company: 'UptimeAI' },
  { slug: 'mercor', company: 'Mercor' },
  { slug: 'writer', company: 'Writer' },
  { slug: 'elevenlabs', company: 'ElevenLabs' },
  { slug: 'replit', company: 'Replit' }
];

const CURATED_GREENHOUSE_BOARDS = [
  { slug: 'careem', company: 'Careem' },
  { slug: 'tamara', company: 'Tamara' },
  { slug: 'okx', company: 'OKX' },
  { slug: 'binance', company: 'Binance' },
  { slug: 'deliveroo', company: 'Deliveroo' },
  { slug: 'turing', company: 'Turing' },
  { slug: 'gitlab', company: 'GitLab' },
  { slug: 'elastic', company: 'Elastic' },
  { slug: 'databricks', company: 'Databricks' }
];

const CURATED_WORKABLE_BOARDS = [
  { slug: 'invygo', company: 'Invygo' }
];

const CURATED_SMARTRECRUITERS_BOARDS = [
  { slug: 'EtihadAirways5', company: 'Etihad Airways' }
];

const ROLE_MATCH_RE = /(forward\s*deployed|solutions?\s*(?:engineer|architect|architecture|consultant)|ai\s*(?:engineer|agent|transformation|automation|deployment|strategist|specialist|developer|solutions?)|artificial\s*intelligence|\bai\s*\/?\s*ml(?:\s*[-–]?\s*lead)?\s*(?:engineer|developer|architect)?\b|product\s*(?:engineer|builder)|-\s*ai\b|applied\s*ai|genai|machine\s*learning|\bml\s+engineer|implementation|deployment|integration\s*(?:engineer|developer|specialist)|technical\s*(?:consultant|lead)|agentic|full[\s-]*stack|\bmern\b|\bmean\b|llm|rag|software\s*(?:development\s*)?(?:engineer|developer)|application\s*developer|backend.*(?:engineer|developer)|frontend.*(?:engineer|developer)|(?:web|it)\s*(?:engineer|developer)|platform\s*engineer|automation\s*engineer|cloud\s*engineer|python\s*(?:engineer|developer)|node[\s.]?js|react|typescript|javascript|next[\s.]?js|fastapi|strapi)/i;
const UAE_LOC_RE = /\b(dubai|uae|abu\s*dhabi|sharjah|ajman|ras\s*al\s*khaimah|\brak\b|fujairah|umm\s*al\s*quwain|al\s*ain|united\s*arab\s*emirates|emirates)\b/i;
const GEO_MATCH_RE = /(dubai|uae|abu\s*dhabi|sharjah|ajman|ras\s*al\s*khaimah|fujairah|umm\s*al\s*quwain|al\s*ain|united\s*arab\s*emirates|middle\s*east|gcc|mena|riyadh|saudi|manama|bahrain|doha|qatar|kuwait|oman|emea|remote|anywhere|global|worldwide)/i;
const US_LOC_TOKEN_RE = /(?:^|[\s,(\-/])(?:U\.?S\.?A?|US)(?:$|[\s,)\-/])/;
const RESTRICTED_NON_UAE_GEO_RE = /\b(canada|toronto|vancouver|montreal|ottawa|calgary|united\s+states|usa|americas|north\s+america|latin\s+america|latam|california|san\s+francisco|palo\s+alto|mountain\s+view|menlo\s+park|los\s+angeles|new\s+york|nyc|brooklyn|seattle|bellevue|austin|dallas|houston|boston|cambridge|chicago|texas|pennsylvania|philadelphia|pittsburgh|virginia|florida|miami|georgia|atlanta|colorado|denver|massachusetts|washington|oregon|portland|north\s+carolina|raleigh|michigan|detroit|ohio|arizona|phoenix|minnesota|utah|new\s+jersey|connecticut|maryland|wisconsin|tennessee|indiana|missouri|nevada|las\s+vegas|east\s+coast|west\s+coast|brazil|mexico|argentina|colombia|chile|uk\s+only|united\s+kingdom|england|scotland|london|manchester|ireland|dublin|eu\s+only|europe\s+only|germany|berlin|munich|france|paris|spain|madrid|barcelona|italy|milan|rome|netherlands|amsterdam|belgium|switzerland|zurich|austria|vienna|poland|warsaw|krakow|czech|prague|romania|bucharest|portugal|lisbon|sweden|stockholm|norway|denmark|finland|israel|tel\s+aviv|south\s+korea|korea|seoul|japan|tokyo|china|beijing|shanghai|taiwan|hong\s+kong|singapore|india|bengaluru|bangalore|mumbai|hyderabad|delhi|pune|chennai|vadodara|noida|gurgaon|gurugram|kolkata|ahmedabad|kochi|jaipur|chandigarh|coimbatore|indore|philippines|manila|vietnam|thailand|malaysia|indonesia|australia|sydney|melbourne|new\s+zealand|apac|anz)\b/i;
const EXCLUDE_ROLE_RE = /(real\s*estate|property\s*(?:consultant|agent|advisor|developer)|business\s*develop|broker|realtor|leasing\s*(?:agent|consultant)|account\s*executive|sales\s*(?:agent|director|executive|manager|representative)|telecaller|telesales|government\s*affairs|legal|counsel|payroll|recruiter|hr\s|finance\s*manager|graphic\s*designer|ui\/ux\s*designer|video\s*editor|digital\s*marketing|social\s*media|seo\s*specialist|staff\s*accountant|accountant|auditor|teacher|nurse|driver|chef|marketing\s*manager|policy|civil\s*engineer|mechanical\s*engineer|electrical\s*engineer|hvac|mep\s*engineer|site\s*engineer|planning\s*engineer|quantity\s*surveyor|loss\s*prevention|hse\s|safety\s*engineer|substation|primary\s*design|nav\s*&?\s*comm|marine\s*engineer|instrumentation|piping|call\s*center|customer\s*service|data\s*entry|helpdesk|desktop\s*support|it\s*support\s*technician|cctv|network\s*engineer|qa\s*manual|manual\s*tester|smart\s*meter|metering|embedded|firmware|fpga|\bplc\b|scada|\bsap\b|abap|\bodoo\b|microsoft\s*dynamics|dynamics\s*(?:365|nav|ax|gp|crm)|ls\s*retail|business\s*central|oracle\s*(?:ebs|fusion)|salesforce|hardware\s*engineer|\bdevops\s*(?:&|\/|\s)*(?:cloud\s*)?engineer\b|\bsite\s*reliability\b|\bsre\b|\bstrapi\s*(?:developer|engineer)\b|industrial\s*robotics|robotics\s+field|field\s+engineer.*robotics|collective\s+communication|construction\s*&\s*foundation|foundation\s*solutions|technical\s*sales\s*engineer.*(?:construction|civil|mep|hvac|building|oil|gas|marine|chemical|heavy\s*equipment)|\bdata\s+scientist\b(?!.*\b(?:llm|genai|agent|nlp|ai\s*engineer)\b))/i;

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
  if (!cleanCo || !cleanRole || cleanCo.length < 2 || cleanRole.length < 4) return '';
  return `${cleanCo}::${cleanRole}`;
}

function parseJobAgeDays(publishedAt = '', hint = '') {
  const rawHint = String(hint || '').toLowerCase();
  if (rawHint) {
    if (/\b(just\s*now|today|minute|hour|mins?|hrs?|<\s*24h)\b/.test(rawHint)) return 0;
    if (/\b(yesterday|1\s*day|1d)\b/.test(rawHint)) return 1;
    const dMatch = rawHint.match(/(\d+)\+?\s*(?:days?|d)\b/);
    if (dMatch) return parseInt(dMatch[1], 10);
    const wMatch = rawHint.match(/(\d+)\s*(?:weeks?|w)\b/);
    if (wMatch) return parseInt(wMatch[1], 10) * 7;
    if (/\b(month|30\+|30d\+)\b/.test(rawHint)) return 31;
  }
  if (!publishedAt) return null;
  const ts = Date.parse(publishedAt);
  if (Number.isNaN(ts)) return null;
  return Math.max(0, Math.floor((Date.now() - ts) / 86400000));
}

function matchesLocationScope(job = {}, locationFilter = 'uae_remote', customLocation = '') {
  const loc = String(job.location || '');
  const title = String(job.title || '');
  const company = String(job.company || '');
  const combined = `${title} ${loc} ${company}`;
  const mode = String(locationFilter || 'uae_remote').toLowerCase();

  if (mode === 'custom' && String(customLocation || '').trim()) {
    const tokens = String(customLocation).toLowerCase().split(/[\s,;]+/).filter((t) => t.length >= 2);
    return tokens.some((t) => combined.toLowerCase().includes(t));
  }

  const isUae = UAE_LOC_RE.test(combined) ||
    /^(careem|ziina|invygo|etihad\s*airways|core42|g42)$/i.test(company.trim());
  const isOtherGccCity = /\b(riyadh|saudi|jeddah|dammam|manama|bahrain|doha|qatar|kuwait|oman|muscat)\b/i.test(combined) && !isUae;
  const isGcc = isUae || isOtherGccCity || /\b(middle\s*east|gcc|mena)\b/i.test(combined);
  // Outside UAE/GCC, role MUST explicitly say Remote/Anywhere/Worldwide (not generic 'EMEA' on-site or European m/f/d postings)
  const isRemoteText = /\b(remote|anywhere|worldwide|work\s*from\s*home)\b/i.test(`${title} ${loc}`) && !/\(\s*[mwfd]\s*\/\s*[mwfd]\s*(?:\/\s*[mwfd])?\s*\)/i.test(title);
  const hasRestrictedCountry = (US_LOC_TOKEN_RE.test(loc) || US_LOC_TOKEN_RE.test(title) || RESTRICTED_NON_UAE_GEO_RE.test(`${title} ${loc}`) || /\(\s*[mwfd]\s*\/\s*[mwfd]\s*(?:\/\s*[mwfd])?\s*\)/i.test(title)) && !isUae;

  if (mode === 'uae_only') return isUae;
  if (mode === 'remote_only') return isRemoteText && !hasRestrictedCountry;
  if (mode === 'gcc_remote') return isGcc || (isRemoteText && !hasRestrictedCountry);
  // Default: 'uae_remote' (Strictly UAE/Dubai + unrestricted Remote/Worldwide; excludes Riyadh/Doha unless GCC mode chosen)
  return isUae || (!hasRestrictedCountry && !isOtherGccCity && (/\bmiddle\s*east\b/i.test(combined) || isRemoteText));
}

function matchesFreshnessWindow(job = {}, freshnessDays = 7) {
  const limit = Number(freshnessDays || 0);
  const ageDays = parseJobAgeDays(job.publishedAt, job.freshnessHint);
  if (limit <= 0) return { ok: true, ageDays, datedFresh: ageDays !== null && ageDays <= 14 };
  if (ageDays !== null) {
    return { ok: ageDays <= limit, ageDays, datedFresh: ageDays <= limit };
  }
  // Undated ATS listing: allowed as secondary fill, ranked below verified <= limit dated jobs
  return { ok: true, ageDays: null, datedFresh: false };
}

function parseCustomBoards(raw = []) {
  const arr = Array.isArray(raw) ? raw : String(raw || '').split(/[\n,;]+/);
  const extra = { ashby: [], greenhouse: [], workable: [], lever: [] };
  for (const item of arr) {
    const clean = String(item || '').trim();
    if (!clean || !clean.includes(':')) continue;
    const [provRaw, slugRaw] = clean.split(':');
    const prov = provRaw.trim().toLowerCase();
    const slug = slugRaw.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (!slug) continue;
    const company = slug.charAt(0).toUpperCase() + slug.slice(1);
    if (prov === 'ashby') extra.ashby.push({ slug, company });
    else if (prov === 'greenhouse' || prov === 'gh') extra.greenhouse.push({ slug, company });
    else if (prov === 'workable') extra.workable.push({ slug, company });
    else if (prov === 'lever') extra.lever.push({ slug, company });
  }
  return extra;
}

async function fetchJsonSafe(url, timeoutMs = 10000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { 'Accept': 'application/json' } });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function stripHtml(raw = '') {
  return String(raw)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchAshbyJobs(extraBoards = []) {
  const seen = new Set();
  const list = [...CURATED_ASHBY_BOARDS, ...extraBoards].filter((b) => !seen.has(b.slug) && seen.add(b.slug));
  const tasks = list.map(async ({ slug, company }) => {
    const data = await fetchJsonSafe(`https://api.ashbyhq.com/posting-api/job-board/${slug}`);
    if (!data || !Array.isArray(data.jobs)) return [];
    return data.jobs
      .filter((j) => {
        const title = j.title || '';
        return ROLE_MATCH_RE.test(title) && !EXCLUDE_ROLE_RE.test(title);
      })
      .map((j) => ({
        id: `ashby_${slug}_${j.id || Buffer.from(j.jobUrl || j.title).toString('hex').slice(0, 10)}`,
        company,
        title: (j.title || '').trim(),
        location: (j.location || (slug === 'ziina' ? 'Dubai, UAE' : 'Middle East / Remote')).trim(),
        portal: 'Ashby',
        jobUrl: j.jobUrl,
        applyUrl: j.applyUrl || (j.jobUrl ? `${j.jobUrl}/application` : ''),
        publishedAt: j.publishedDate || j.createdAt || '',
        description: String(j.descriptionPlain || j.department || '').slice(0, 2600)
      }));
  });
  return (await Promise.all(tasks)).flat();
}

async function fetchGreenhouseJobs(extraBoards = []) {
  const seen = new Set();
  const list = [...CURATED_GREENHOUSE_BOARDS, ...extraBoards].filter((b) => !seen.has(b.slug) && seen.add(b.slug));
  const tasks = list.map(async ({ slug, company }) => {
    const data = await fetchJsonSafe(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs`);
    if (!data || !Array.isArray(data.jobs)) return [];
    return data.jobs
      .filter((j) => {
        const title = j.title || '';
        return ROLE_MATCH_RE.test(title) && !EXCLUDE_ROLE_RE.test(title);
      })
      .map((j) => ({
        id: `gh_${slug}_${j.id}`,
        boardSlug: slug,
        ghJobId: j.id,
        company,
        title: (j.title || '').trim(),
        location: (j.location?.name || (/^(careem|tamara)$/i.test(slug) ? 'Dubai / Riyadh' : 'Dubai / Remote')).trim(),
        portal: 'Greenhouse',
        jobUrl: j.absolute_url,
        applyUrl: j.absolute_url,
        publishedAt: j.updated_at || '',
        description: `${company} ${j.title || ''} ${j.location?.name || ''}`
      }));
  });
  return (await Promise.all(tasks)).flat();
}

async function fetchWorkableJobs(extraBoards = []) {
  const seen = new Set();
  const list = [...CURATED_WORKABLE_BOARDS, ...extraBoards].filter((b) => !seen.has(b.slug) && seen.add(b.slug));
  const tasks = list.map(async ({ slug, company }) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
      const res = await fetch(`https://apply.workable.com/api/v3/accounts/${slug}/jobs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: '{}',
        signal: ctrl.signal
      });
      if (!res.ok) return [];
      const data = await res.json();
      if (!Array.isArray(data.results)) return [];
      return data.results
        .filter((j) => {
          const title = j.title || '';
          return ROLE_MATCH_RE.test(title) && !EXCLUDE_ROLE_RE.test(title);
        })
        .map((j) => {
          const loc = [j.location?.city, j.location?.country].filter(Boolean).join(', ') || (j.remote ? 'Remote' : 'Dubai, UAE');
          const url = j.shortcode ? `https://apply.workable.com/${slug}/j/${j.shortcode}/` : `https://apply.workable.com/${slug}/`;
          return {
            id: `workable_${slug}_${j.id || j.shortcode}`,
            company,
            title: (j.title || '').trim(),
            location: loc,
            portal: 'Workable',
            jobUrl: url,
            applyUrl: url,
            publishedAt: j.published || '',
            description: `${company} ${j.title || ''} ${j.department || ''} ${loc}`
          };
        });
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  });
  return (await Promise.all(tasks)).flat();
}

async function fetchLeverJobs(extraBoards = []) {
  const seen = new Set();
  const list = (extraBoards || []).filter((b) => !seen.has(b.slug) && seen.add(b.slug));
  if (!list.length) return [];
  const tasks = list.map(async ({ slug, company }) => {
    const data = await fetchJsonSafe(`https://api.lever.co/v0/postings/${slug}?mode=json`);
    if (!Array.isArray(data)) return [];
    return data
      .filter((j) => {
        const title = j.text || '';
        return ROLE_MATCH_RE.test(title) && !EXCLUDE_ROLE_RE.test(title);
      })
      .map((j) => ({
        id: `lever_${slug}_${j.id}`,
        company,
        title: (j.text || '').trim(),
        location: (j.categories?.location || 'Remote').trim(),
        portal: 'Lever',
        jobUrl: j.hostedUrl,
        applyUrl: j.applyUrl || j.hostedUrl,
        publishedAt: j.createdAt ? new Date(j.createdAt).toISOString() : '',
        description: stripHtml(j.descriptionPlain || j.description || '').slice(0, 2600)
      }));
  });
  return (await Promise.all(tasks)).flat();
}

async function fetchSmartRecruitersJobs(extraBoards = []) {
  const seen = new Set();
  const list = [...CURATED_SMARTRECRUITERS_BOARDS, ...extraBoards].filter((b) => !seen.has(b.slug) && seen.add(b.slug));
  if (!list.length) return [];
  const tasks = list.map(async ({ slug, company }) => {
    const data = await fetchJsonSafe(`https://api.smartrecruiters.com/v1/companies/${slug}/postings`);
    if (!data || !Array.isArray(data.content)) return [];
    return data.content
      .filter((j) => {
        const title = j.name || '';
        return ROLE_MATCH_RE.test(title) && !EXCLUDE_ROLE_RE.test(title);
      })
      .map((j) => {
        const locParts = [j.location?.city, j.location?.country].filter(Boolean);
        const loc = locParts.length ? locParts.join(', ') : (j.location?.remote ? 'Remote' : 'UAE');
        const applyUrl = j.id ? `https://jobs.smartrecruiters.com/${slug}/${j.id}` : `https://careers.smartrecruiters.com/${slug}`;
        return {
          id: `sr_${slug}_${j.id}`,
          company: j.company?.name || company,
          title: (j.name || '').trim(),
          location: loc,
          portal: 'SmartRecruiters',
          jobUrl: applyUrl,
          applyUrl,
          publishedAt: j.releasedDate || '',
          description: `${company} ${j.name || ''} ${j.department?.label || ''} ${loc}`
        };
      });
  });
  return (await Promise.all(tasks)).flat();
}

async function enrichGreenhouseDescriptions(jobs = []) {
  const ghToEnrich = jobs.filter((j) => j.portal === 'Greenhouse' && j.boardSlug && j.ghJobId).slice(0, 8);
  await Promise.all(
    ghToEnrich.map(async (job) => {
      const detail = await fetchJsonSafe(
        `https://boards-api.greenhouse.io/v1/boards/${job.boardSlug}/jobs/${job.ghJobId}`,
        6000
      );
      if (detail?.content) {
        job.description = stripHtml(detail.content).slice(0, 2600);
      }
    })
  );
  return jobs;
}

async function fetchRemotiveJobs() {
  const data = await fetchJsonSafe('https://remotive.com/api/remote-jobs?category=software-dev&limit=45', 8000);
  if (!data || !Array.isArray(data.jobs)) return [];
  return data.jobs
    .filter((j) => ROLE_MATCH_RE.test(j.title || '') && !EXCLUDE_ROLE_RE.test(j.title || ''))
    .slice(0, 12)
    .map((j) => ({
      id: `remotive_${j.id}`,
      company: j.company_name || 'Remote Company',
      title: (j.title || '').trim(),
      location: j.candidate_required_location || 'Remote',
      portal: 'Remotive',
      jobUrl: j.url,
      applyUrl: j.url,
      publishedAt: j.publication_date || '',
      description: stripHtml(j.description || '').slice(0, 2600)
    }));
}

async function fetchHimalayasJobs() {
  const data = await fetchJsonSafe('https://himalayas.app/jobs/api?limit=35', 8000);
  if (!data || !Array.isArray(data.jobs)) return [];
  return data.jobs
    .filter((j) => {
      const title = j.title || '';
      return ROLE_MATCH_RE.test(title) && !EXCLUDE_ROLE_RE.test(title);
    })
    .slice(0, 15)
    .map((j, idx) => {
      const locs = Array.isArray(j.locationRestrictions) && j.locationRestrictions.length
        ? j.locationRestrictions.join(', ')
        : 'Remote (Global / EMEA)';
      const url = j.applicationLink || j.guid || '';
      const pubIso = typeof j.pubDate === 'number' ? new Date(j.pubDate * 1000).toISOString() : '';
      return {
        id: `himalayas_${j.companySlug || idx}_${Buffer.from(url || j.title).toString('hex').slice(0, 8)}`,
        company: j.companyName || 'Remote Tech',
        title: (j.title || '').trim(),
        location: locs,
        portal: 'Himalayas',
        jobUrl: url,
        applyUrl: url,
        publishedAt: pubIso,
        description: stripHtml(j.description || j.excerpt || '').slice(0, 2600)
      };
    });
}

async function fetchArbeitnowJobs() {
  const data = await fetchJsonSafe('https://www.arbeitnow.com/api/job-board-api', 8000);
  if (!data || !Array.isArray(data.data)) return [];
  return data.data
    .filter((j) => {
      const title = j.title || '';
      const hasGermanGenderTag = /\(\s*[mwfd]\s*\/\s*[mwfd]\s*(?:\/\s*[mwfd])?\s*\)/i.test(title);
      return ROLE_MATCH_RE.test(title) && !EXCLUDE_ROLE_RE.test(title) && !hasGermanGenderTag && (Boolean(j.remote) || /\b(dubai|uae|abu\s*dhabi)\b/i.test(j.location || ''));
    })
    .slice(0, 15)
    .map((j) => ({
      id: `arbeitnow_${j.slug}`,
      company: j.company_name || 'Tech Employer',
      title: (j.title || '').trim(),
      location: j.remote ? `Remote (${j.location || 'Worldwide'})` : (j.location || 'On-site'),
      portal: 'Arbeitnow',
      jobUrl: j.url,
      applyUrl: j.url,
      publishedAt: typeof j.created_at === 'number' ? new Date(j.created_at * 1000).toISOString() : '',
      description: stripHtml(j.description || '').slice(0, 2600)
    }));
}

function formatFreshness(publishedAt, hint = '') {
  if (hint && hint.trim()) return hint.trim();
  if (!publishedAt) return 'Active Listing';
  const ts = Date.parse(publishedAt);
  if (Number.isNaN(ts)) return 'Active Listing';
  const days = Math.max(0, Math.floor((Date.now() - ts) / 86400000));
  if (days === 0) return 'Posted Today';
  if (days === 1) return '1d ago';
  if (days <= 7) return `${days}d ago`;
  if (days <= 30) return `${Math.ceil(days / 7)}w ago`;
  return '30d+ ago';
}

function classifyJobDetails(job, profile, eligibility, atsCoverage, probabilityScore, competitionTag) {
  const title = String(job.title || '');
  const loc = String(job.location || '');
  const desc = String(job.description || '');
  const full = `${title}\n${loc}\n${desc}`;

  const workMode = /\bhybrid\b/i.test(full) ? 'Hybrid'
    : (/\b(remote|anywhere)\b/i.test(`${loc} ${title}`) && !/\bon-?site\b/i.test(loc) ? 'Remote' : 'On-site');

  const domain = /\b(fleet|logistics|erp|supply\s*chain|field\s*service|operations|mobility|ride)\b/i.test(full) ? 'Fleet / Logistics / ERP'
    : (/\b(forward\s*deployed|solutions\s*architect|solutions\s*engineer|implementation|customer\s*facing)\b/i.test(full) ? 'Forward-Deployed / Solutions'
      : (/\b(rag|agentic|llm|genai|ai\s*platform)\b/i.test(full) ? 'Applied AI / Agentic Systems' : 'Enterprise SaaS & Full-Stack'));

  let maxYrs = 0;
  for (const m of `${full}\n${job.experienceHint || ''}`.matchAll(/(?:minimum(?:\s+of)?|at\s+least)?\s*(\d{1,2})\s*\+?\s*(?:[-–to]+\s*\d{1,2}\s*)?(?:years?|yrs?)(?:\s+(?:of\s+)?(?:experience|relevant|software|industry|exp))?/gi)) {
    const y = parseInt(m[1], 10);
    if (Number.isFinite(y) && y < 30 && y > maxYrs) maxYrs = y;
  }
  const candidateYears = profile.preferences?.yearsOfExperience || '3';
  const seniority = job.experienceHint
    ? `${job.experienceHint} (Profile: ${candidateYears} yrs)`
    : (maxYrs > 0 ? `Asks ${maxYrs}+ yrs (Profile: ${candidateYears} yrs)` : `No rigid years gate (Profile: ${candidateYears} yrs)`);

  const isUae = /\b(dubai|uae|abu\s*dhabi|united\s*arab\s*emirates)\b/i.test(`${loc} ${title}`) || /^(careem|ziina|invygo)$/i.test(job.company || '');
  const candidateBaseCity = String(profile.location || 'Target Region').split(/[,(]/)[0].trim();
  const candidateInUae = /\b(dubai|uae|abu\s*dhabi)\b/i.test(profile.location || '');
  const noticePeriod = profile.preferences?.noticePeriod || 'Immediate';
  const visaResidency = eligibility.traps.includes('US Citizenship / Clearance') ? 'Restricted Work Auth'
    : (isUae && candidateInUae ? 'UAE Resident Edge' : (/remote/i.test(workMode) ? 'Remote Compatible' : 'Verify Sponsorship'));

  const interviewStyle = /\b(forward\s*deployed|solutions\s*engineer|implementation|technical\s*consultant|solutions\s*architect)\b/i.test(title)
    ? 'Practical Case + Client Architecture'
    : (/\b(openai|anthropic|databricks|cognition)\b/i.test(job.company || '') || /\b(algorithms|leetcode|distributed\s*consensus)\b/i.test(full)
      ? 'Heavy Coding / Algo Likely'
      : 'Applied Full-Stack + System Build');

  const compMatch = full.match(/((?:AED|USD|\$|EUR)\s?\d{2,3}(?:,\d{3}|\s?[kK])(?:\s*[-–to]+\s*(?:AED|USD|\$|EUR)?\s?\d{2,3}(?:,\d{3}|\s?[kK]))?(?:\s*(?:\/|\bper\b)\s*(?:yr|year|month|mo))?)/i);
  const compensation = job.salaryHint || (compMatch ? compMatch[1].trim() : 'Not disclosed in JD');

  const freshness = formatFreshness(job.publishedAt, job.freshnessHint);
  const highlights = (profile.experience || []).flatMap((e) => e.highlights || []);
  const usedHighlights = new Set();
  const findProofLine = (regex, fallback) => {
    const hit = highlights.find((h) => !usedHighlights.has(h) && regex.test(h));
    if (!hit) return fallback;
    usedHighlights.add(hit);
    const colonIdx = hit.indexOf(':');
    const clean = colonIdx > 0 && colonIdx < 45 ? hit.slice(colonIdx + 1).trim() : hit;
    if (clean.length <= 92) return clean;
    const cut = clean.slice(0, 92).replace(/\s+\S*$/, '').trim();
    return `${cut || clean.slice(0, 88)}…`;
  };

  const winReasons = [];
  const pushWin = (txt) => {
    if (txt && !winReasons.includes(txt)) winReasons.push(txt);
  };
  if (isUae && candidateInUae) {
    pushWin(`On-ground in ${candidateBaseCity} (${noticePeriod} notice)`);
  }
  if (/\b(erp|fleet|logistics|operations|integration|api|mobility)\b/i.test(full)) {
    pushWin(findProofLine(/erp|fleet|vehicle|platform|integration/i, 'Production multi-platform integration experience'));
  }
  if (/\b(rag|llm|agent|ai|router|cache)\b/i.test(full)) {
    pushWin(findProofLine(/routing|guardrail|rag|cache|circuit/i, 'Applied LLM routing, RAG & agent guardrails proof'));
  }
  if (!winReasons.length) {
    pushWin(profile.headline || findProofLine(/.+/, 'Verified full-stack & solutions engineering background'));
  }

  const missingList = (atsCoverage?.missing || []).slice(0, 4);
  const watchOut = eligibility.traps.length
    ? `Traps: ${eligibility.traps.join(', ')}`
    : (missingList.length ? `Missing JD keywords: ${missingList.join(', ')}` : 'Clean fit — no obvious blockers');

  const mentioned = outreachAgent.extractMentionedContacts(desc);
  const allMentionedEmails = [...new Set([...(Array.isArray(job.mentionedEmails) ? job.mentionedEmails : []), ...(mentioned.emails || [])])];
  const companyClean = String(job.company || '').trim();
  const warmContacts = job.isHiringPost && job.posterUrl
    ? [
        { label: `Poster: ${job.posterName || companyClean}`, url: job.posterUrl },
        { label: `Post Link`, url: job.jobUrl || job.applyUrl || job.posterUrl }
      ]
    : [
        {
          label: `Recruiters @ ${companyClean}`,
          url: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${companyClean} technical recruiter OR talent acquisition`)}`
        },
        {
          label: `Eng/Solutions Lead @ ${companyClean}`,
          url: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${companyClean} engineering manager OR solutions lead UAE`)}`
        }
      ];

  const tier = !eligibility.eligible ? 'Low Eligibility'
    : (probabilityScore >= 78 ? 'Sniper Pick' : (probabilityScore >= 65 ? 'High Odds' : 'Review'));

  const isGhostCaution = !job.isHiringPost && Boolean(
    /\b(confidential\s+company|client\s+of|on\s+behalf\s+of\s+(?:our\s+)?client|contractual\s+basis|\bcth\b|multiple\s+openings|reposted|30\+\s+days\s+ago)\b/i.test(`${job.company || ''}\n${full}\n${job.freshnessHint || ''}`)
  );
  const hiringReality = job.isHiringPost
    ? 'Direct Hiring Post ✓'
    : (isGhostCaution ? 'Staffing / Repost Caution' : 'Direct & Active');

  return {
    tier,
    hiringReality,
    workMode,
    domain,
    seniority,
    visaResidency,
    interviewStyle,
    freshness,
    competition: job.applicantHint || competitionTag,
    compensation,
    whyYouWin: winReasons.slice(0, 2).join(' + '),
    watchOut,
    matchedSkills: (atsCoverage?.matched || []).slice(0, 7),
    missingSkills: missingList,
    atsScorePct: atsCoverage?.scorePct ?? null,
    warmContacts,
    mentionedEmails: allMentionedEmails
  };
}

function evaluateEligibilityAndTraps(job = {}, profile = {}, options = {}) {
  const title = String(job.title || '');
  const loc = String(job.location || '');
  const desc = String(job.description || '');
  const full = `${title}\n${loc}\n${desc}`;
  const traps = [];
  let penalty = 0;

  if (/\b(principal|distinguished|staff\b|director|vp\b|vice\s*president|head\s+of|manager\b)\b/i.test(title)) {
    traps.push('Management / Staff / Principal level');
    penalty += 22;
  } else if (/\b(senior|sr\.?)\b/i.test(title)) {
    traps.push('Senior title (~3yr profile)');
    penalty += 12;
  }

  let maxMinYears = 0;
  const yearMatches = `${full}\n${job.experienceHint || ''}`.matchAll(/(?:minimum(?:\s+of)?|at\s+least)?\s*(\d{1,2})\s*\+?\s*(?:[-–to]+\s*\d{1,2}\s*)?(?:years?|yrs?)\b(?:\s+(?:of\s+)?(?:experience|relevant|industry|professional|hands-on|software|exp))?/gi);
  for (const m of yearMatches) {
    const yrs = parseInt(m[1], 10);
    if (Number.isFinite(yrs) && yrs < 30 && yrs > maxMinYears) maxMinYears = yrs;
  }
  if (maxMinYears >= 8) {
    traps.push(`Requires ${maxMinYears}+ yrs exp`);
    penalty += 26;
  } else if (maxMinYears >= 6) {
    traps.push(`Requires ${maxMinYears}+ yrs exp (Profile: ~3 yrs)`);
    penalty += 18;
  } else if (maxMinYears >= 5) {
    traps.push(`Asks ${maxMinYears}+ yrs exp (Stretch vs ~3 yrs)`);
    penalty += 10;
  }

  if (/\b(ph\.?d\.?\s*(?:required|only)|doctorate\s+required)\b/i.test(full)) {
    traps.push('PhD required');
    penalty += 16;
  }

  const wrongTitleStack = /(?:^|[\s(/,\-])(?:ruby(?:\s+on\s+rails)?|rails|golang|go\s+(?:engineer|developer)|rust|c\+\+|c#|\.net|java(?!\s*script)|php|laravel|symfony|sap|abap|salesforce|apex|liferay|aem|sharepoint|ios|swift|kotlin|android|flutter|shopify|drupal|wordpress|elixir|scala)(?=$|[\s)/,\-:])/i;
  const targetTitleStack = /(?:^|[\s(/,\-])(?:node\.?js|react(?:\s*native)?|typescript|python|genai|llm|rag|agentic|forward\s*deployed|applied\s*ai)(?=$|[\s)/,\-:])/i;
  if (wrongTitleStack.test(title) && !targetTitleStack.test(title)) {
    traps.push('Different primary language');
    penalty += 22;
  }

  const bodyNoSeo = desc.replace(/\bKeywords\s*[:\n][\s\S]{0,600}$/i, '');
  if (/\bposted\s+30\+\s+days\s+ago\b/i.test(`${full}\n${job.freshnessHint || ''}`)) {
    traps.push('Stale listing (30+ days ago)');
    penalty += 24;
  }
  if (/\b(contractual\s+basis|\bcth\b|contract[- ]to[- ]hire)\b/i.test(bodyNoSeo)) {
    traps.push('Contractual / CTH staffing role');
    penalty += 10;
  }
  if (desc.length >= 110) {
    const bodyWithoutMeta = bodyNoSeo.slice(Math.min(bodyNoSeo.length, 40));
    const heavyMismatchBody = /\b(spring\s*boot|flutter|liferay|\.net|laravel|magento|ruby\s+on\s+rails)\b/i.test(bodyNoSeo);
    const hasCoreNodeReact = /\b(node\.?js|react(?:\.?js)?|next\.?js|typescript)\b/i.test(bodyWithoutMeta);
    if (heavyMismatchBody && !hasCoreNodeReact) {
      traps.push('Mandatory stack mismatch in JD (Java/Flutter/.NET/PHP)');
      penalty += 22;
    }
  }
  const salMatch = `${full}\n${job.salaryHint || ''}`.match(/\bAED\s*([\d,]{4,7})(?:\s*[-–to]+\s*(?:AED\s*)?([\d,]{4,7}))?(?:\s*\/?\s*(?:mo|month))?/i);
  if (salMatch) {
    const lo = parseInt(salMatch[1].replace(/,/g, ''), 10);
    const hi = salMatch[2] ? parseInt(salMatch[2].replace(/,/g, ''), 10) : lo;
    if (hi >= 2000 && hi < 11000 && !/year|annual|yr/i.test(salMatch[0])) {
      traps.push(`Low Salary (Max AED ${hi.toLocaleString()}/mo)`);
      penalty += 18;
    }
  }

  if (/\b(chinese|mandarin|cantonese|japanese|korean|russian|french|german|spanish|turkish|tagalog|arabic|hebrew|polish|dutch|portuguese|italian|hindi|urdu)\s*[-]?\s*(?:speaker|speaking|required|mandatory|fluent)\b/i.test(full) ||
      /\b(?:native|fluent)\s+(?:arabic|chinese|mandarin|hebrew|russian|german|french)\s+(?:required|mandatory|only)\b/i.test(full)) {
    traps.push('Mandatory foreign spoken language');
    penalty += 26;
  }

  if (/\b(us\s+citizen(?:ship)?|u\.s\.\s+citizen(?:ship)?|security\s+clearance|ts\/sci|itar|export\s+control|must\s+be\s+authorized\s+to\s+work\s+in\s+the\s+united\s+states)\b/i.test(full) &&
      !UAE_LOC_RE.test(loc) && !/\bmiddle\s*east\b/i.test(loc)) {
    traps.push('US Citizenship / Clearance');
    penalty += 26;
  }

  if (/\(\s*uae\s*nationals?\s*\)|\b(?:for\s+)?uae\s+nationals?\s+(?:only|preferred)\b|\bemiratis?\s+only\b|\bemiratisation\b/i.test(full)) {
    traps.push('UAE Nationals / Emiratisation role');
    penalty += 26;
  }

  const candidateLoc = String(profile.location || '').toLowerCase();
  const targetMode = String(options.locationFilter || profile.preferences?.searchLocation || 'uae_remote').toLowerCase();
  const inUae = (candidateLoc.includes('dubai') || candidateLoc.includes('uae')) && targetMode !== 'custom';
  if (inUae && (US_LOC_TOKEN_RE.test(loc) || US_LOC_TOKEN_RE.test(title) || RESTRICTED_NON_UAE_GEO_RE.test(`${title} ${loc}`)) && !UAE_LOC_RE.test(loc) && !/\bmiddle\s*east\b/i.test(loc)) {
    traps.push('Country-Locked Non-UAE');
    penalty += 26;
  } else if (inUae &&
      /\b(on-?site|in-?office)\b/i.test(full) &&
      (US_LOC_TOKEN_RE.test(loc) || RESTRICTED_NON_UAE_GEO_RE.test(`${loc} ${desc.slice(0, 600)}`)) &&
      !UAE_LOC_RE.test(loc) && !/\bremote\b/i.test(loc)) {
    traps.push('Non-UAE On-site');
    penalty += 22;
  }

  const eligible = penalty < 18;
  return {
    traps,
    penalty,
    eligible,
    eligibilityNote: traps.length ? traps.join(' • ') : 'Eligible'
  };
}

async function scoreJobQuick(job, profile, feedback = null, interviewCompanies = new Set(), options = {}) {
  const fullText = `${job.title} ${job.company} ${job.location} ${job.description}`;
  const text = fullText.toLowerCase();
  let fitScore = 58;
  let prob = 52;

  if (/forward\s*deployed|solutions?\s*(?:engineer|architect|architecture|consultant)|implementation|technical\s*consultant|ai\s*integration/i.test(job.title)) {
    fitScore += 18;
    prob += 18;
  } else if (/applied\s*ai|ai\s*engineer|agent|\bai\s*\/?\s*ml(?:\s*[-–]?\s*lead)?|product\s*builder/i.test(job.title)) {
    fitScore += 14;
    prob += 12;
  } else if (/full[\s-]*stack|software\s*engineer/i.test(job.title)) {
    fitScore += 8;
    prob += 5;
  }

  const isUae = UAE_LOC_RE.test(`${job.location} ${job.title}`) || /\bmiddle\s*east\b/i.test(`${job.location} ${job.title}`) || /careem|etihad|ziina|invygo/i.test(job.company || '');
  if (isUae) {
    fitScore += 14;
    prob += 18;
  } else if (/remote|emea|global/i.test(job.location || '')) {
    fitScore += 6;
    prob += 4;
  }

  if (/\b(fleet|logistics|erp|operations|mobility|enterprise|saas|integration)\b/i.test(fullText)) {
    prob += 8;
  }

  // Closed-loop Outcome Brain boost from actual historical replies & interviews (-5..+9)
  const outcomeBoost = learningEngine.getPortalOutcomeBoost(job.portal || job.boardGroup || '', job.title || '', options.outcomeInsights || null);
  if (outcomeBoost) {
    prob += outcomeBoost;
  }

  const atsCoverage = prompts.computeAtsCoverage(job.description || job.title || '', profile);
  const skillHits = atsCoverage.matched.length;
  fitScore += Math.min(12, skillHits * 2);
  prob += Math.min(10, skillHits * 2);

  let ragScore = 0;
  try {
    const rag = await ragEngine.retrieve(`${job.title} ${String(job.description || '').slice(0, 300)}`, 2);
    if (rag.results.length) {
      ragScore = rag.results[0].score || 0;
      if (ragScore > 0.5) {
        fitScore += 4;
        prob += 4;
      }
    }
  } catch {}

  let competitionTag = isUae ? 'Low-Medium (UAE Resident Edge)' : 'Standard';
  if (!isUae && /\b(openai|anthropic|scale ai|databricks|perplexity|cognition|ramp|writer|harvey|sierra|decagon|baseten|langchain|replit|elevenlabs)\b/i.test(job.company || '')) {
    prob -= 18;
    competitionTag = 'Very High (Global Hype Lab)';
  }
  const ageDays = parseJobAgeDays(job.publishedAt, job.freshnessHint);
  if (/\b(reposted)\b/i.test(`${job.freshnessHint || ''} ${fullText}`)) {
    prob -= 6;
  } else if (ageDays !== null && ageDays <= 2) {
    prob += 8;
  } else if (ageDays !== null && ageDays <= 7) {
    prob += 5;
  }

  const compKey = String(job.company || '').trim().toLowerCase();
  if (feedback?.skippedCompanies?.[compKey]) {
    prob -= Math.min(16, feedback.skippedCompanies[compKey] * 8);
  }
  if (interviewCompanies.has(compKey)) {
    prob += 8;
  }

  const eligibility = evaluateEligibilityAndTraps(job, profile, options);
  fitScore -= Math.round(eligibility.penalty * 0.7);
  prob -= eligibility.penalty;

  const finalFit = Math.min(98, Math.max(20, Math.round(fitScore)));
  const finalProb = Math.min(98, Math.max(15, Math.round(prob)));
  const classification = classifyJobDetails(job, profile, eligibility, atsCoverage, finalProb, competitionTag);

  let verdict = finalProb >= 78 ? 'Sniper Pick' : (finalProb >= 66 ? 'High Odds' : 'Review');
  if (!eligibility.eligible) verdict = 'Low Eligibility';
  else if (eligibility.penalty >= 10 && verdict === 'Sniper Pick') verdict = 'Caution Fit';

  const boardGroup = classifyBoardGroup(job);
  const actionLane = classifyActionLane(job, eligibility, finalProb);

  return {
    ...job,
    boardGroup,
    actionLane,
    score: finalProb,
    probabilityScore: finalProb,
    fitScore: finalFit,
    verdict,
    eligible: eligibility.eligible,
    traps: eligibility.traps,
    eligibilityNote: eligibility.eligibilityNote,
    classification
  };
}

function classifyBoardGroup(job = {}) {
  const portal = String(job.portal || '').toLowerCase();
  const locTitle = `${job.location || ''} ${job.title || ''} ${job.company || ''}`;
  if (portal.includes('linkedin')) return 'LinkedIn';
  if (portal.includes('naukrigulf')) return 'Naukrigulf';
  if (portal.includes('bayt')) return 'Bayt';
  if (portal.includes('indeed')) return 'Indeed UAE';
  if (/naukri/.test(portal)) return 'Naukrigulf';
  const isUaeOrGcc = /\b(dubai|uae|abu\s*dhabi|sharjah|middle\s*east|gcc|mena|riyadh|doha|manama)\b/i.test(locTitle) ||
    /^(careem|ziina|invygo|tamara|okx|binance|deliveroo|uptimeai)$/i.test(String(job.company || '').trim());
  if (['ashby', 'greenhouse', 'workable', 'lever', 'smartrecruiters'].includes(portal) && isUaeOrGcc) {
    return 'Dubai Direct ATS';
  }
  return 'Global Remote';
}

function classifyActionLane(job = {}, eligibility = {}, probabilityScore = 0) {
  if (!eligibility.eligible || eligibility.penalty >= 12 || probabilityScore < 65) {
    return 'review';
  }
  const full = `${job.title || ''} ${job.description || ''} ${job.applicantHint || ''}`;
  const easyOrDirect = /\b(easy\s*apply|be\s+an\s+early\s+applicant)\b/i.test(full) ||
    /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/i.test(full) ||
    !/\b(senior|sr\.?)\b/i.test(job.title || '');
  if (probabilityScore >= 76 && easyOrDirect) {
    return 'quick_strike';
  }
  return 'referral_dm';
}

async function fetchJobPostingText(url) {
  if (!url || !/^https?:\/\//i.test(url) || /linkedin\.com\/jobs/i.test(url)) return '';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4200);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36' }
    });
    if (!res.ok) return '';
    const html = await res.text();
    if (/sign in|join linkedin|verify you are human|just a moment/i.test(html.slice(0, 1200))) return '';
    const txt = stripHtml(html).slice(0, 2600);
    return txt.length > 260 ? txt : '';
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches full public JDs where snippets are short and runs batched qwen2.5:7b verification
 * across up to 12 finalists so hidden years/stack/country mismatches are filtered out before display.
 */
async function runDeepJdAudit(candidates = [], profile = {}, options = {}) {
  if (options.deepAudit === false || options.sniperOnly === false || !candidates.length) {
    return { audited: candidates, aiVerifiedCount: 0, aiRejectedCount: 0 };
  }
  const finalists = candidates.slice(0, 14);
  const rest = candidates.slice(14);

  await Promise.all(
    finalists.map(async (job) => {
      if (String(job.description || '').length < 380) {
        const fetched = await fetchJobPostingText(job.jobUrl || job.applyUrl);
        if (fetched) job.description = fetched;
      }
    })
  );

  let aiVerifiedCount = 0;
  let aiRejectedCount = 0;
  const auditByIndex = new Map();

  // Deep batches of 2 with 4096 context gives qwen2.5:7b proper per-job thinking room without mixing jobs
  for (let start = 0; start < finalists.length; start += 2) {
    const chunk = finalists.slice(start, start + 2).map((j, offset) => ({
      idx: start + offset,
      company: j.company,
      title: j.title,
      location: j.location,
      workMode: j.classification?.workMode || 'On-site',
      matchedSkills: j.classification?.matchedSkills || [],
      portal: j.boardGroup || j.portal,
      isPortalCard: Boolean(j.isPortalCard),
      description: j.description
    }));
    const fb = store.getJobFeedback();
    const recentSkips = [
      ...(Array.isArray(fb?.skipLog) ? fb.skipLog.slice(-6).map((s) => `${s.company || ''}: ${s.title || ''} (${s.reason || 'Skipped'})`) : []),
      ...Object.keys(fb?.skippedCompanies || {}).slice(0, 4).map((c) => `Skipped company: ${c}`)
    ];
    try {
      const msgs = prompts.buildDeepJdAuditMessages(profile, chunk, { recentSkips });
      const res = await ollamaClient.routeInference(msgs, {
        model: options.model,
        preferCloud: Boolean(options.preferCloud),
        geminiKey: options.geminiKey,
        numCtx: 4096,
        numPredict: 520,
        temperature: 0.1
      });
      const parsed = prompts.parseJsonSafely(res.text);
      const arr = Array.isArray(parsed?.results) ? parsed.results : [];
      for (const item of arr) {
        if (typeof item?.idx === 'number') {
          auditByIndex.set(item.idx, item);
        }
      }
    } catch {
      // Never abort remaining batches when one chunk times out or fails JSON parse
      continue;
    }
  }

  const kept = [];
  finalists.forEach((job, idx) => {
    const audit = auditByIndex.get(idx);
    if (!audit) {
      kept.push(job);
      return;
    }
    aiVerifiedCount += 1;
    const aiFit = Number(audit.realisticFit);
    const blended = Number.isFinite(aiFit)
      ? Math.min(98, Math.max(20, Math.round(job.probabilityScore * 0.4 + aiFit * 0.6)))
      : job.probabilityScore;

    // Never hard-delete short Bayt/Naukrigulf/LinkedIn portal snippets simply for missing JD paragraphs
    const hasFullDescription = String(job.description || '').length >= 500 && !job.isPortalCard;
    if (audit.keep === false && hasFullDescription) {
      aiRejectedCount += 1;
      return;
    }

    const updated = {
      ...job,
      probabilityScore: audit.keep === false ? Math.min(blended, 64) : blended,
      score: audit.keep === false ? Math.min(blended, 64) : blended,
      aiVerified: true,
      aiReason: String(audit.actionReason || '').trim()
    };
    updated.actionLane = classifyActionLane(updated, { eligible: updated.eligible, penalty: updated.eligible ? 0 : 18 }, updated.probabilityScore);
    if (updated.aiReason && updated.classification) {
      updated.classification = {
        ...updated.classification,
        whyYouWin: updated.aiReason
      };
    }
    kept.push(updated);
  });

  // Safety fallback: never wipe out all candidates if AI was overly strict
  const finalFinalists = kept.length >= 4 ? kept : finalists;
  return {
    audited: [...finalFinalists, ...rest],
    aiVerifiedCount,
    aiRejectedCount
  };
}

function normalizeJobKey(url = '') {
  return store.normalizeTrackedUrl(url);
}

function getPublishedTs(job = {}) {
  const ts = Date.parse(job.publishedAt || '');
  return Number.isNaN(ts) ? 0 : ts;
}

/**
 * Interleaves candidates round-robin across portals while placing unseen & newest postings first
 * so one ATS provider cannot crowd out fresher listings from other boards.
 */
function selectDiverseCandidatePool(groups = [], seenMap = {}, limit = 36) {
  const sortedGroups = groups.map((g) => [...g].sort((a, b) => {
    const aSeen = Boolean(seenMap[normalizeJobKey(a.jobUrl || a.applyUrl)] || seenMap[normalizeJobKey(a.applyUrl)]);
    const bSeen = Boolean(seenMap[normalizeJobKey(b.jobUrl || b.applyUrl)] || seenMap[normalizeJobKey(b.applyUrl)]);
    if (aSeen !== bSeen) return Number(aSeen) - Number(bSeen);
    return getPublishedTs(b) - getPublishedTs(a);
  }));

  const unseen = [];
  const seen = [];
  const pickedIds = new Set();
  const maxLen = Math.max(0, ...sortedGroups.map((g) => g.length));

  for (let i = 0; i < maxLen; i++) {
    for (const grp of sortedGroups) {
      const item = grp[i];
      if (!item) continue;
      const key = normalizeJobKey(item.jobUrl || item.applyUrl) || item.id;
      if (pickedIds.has(key)) continue;
      pickedIds.add(key);
      const wasSeen = Boolean(seenMap[normalizeJobKey(item.jobUrl || item.applyUrl)] || seenMap[normalizeJobKey(item.applyUrl)]);
      const tagged = { ...item, seenBefore: wasSeen, isNewToday: !wasSeen };
      if (wasSeen) seen.push(tagged);
      else unseen.push(tagged);
    }
  }

  return [...unseen, ...seen].slice(0, limit);
}

/**
 * Selects top jobs preferring distinct companies first (max 1 per company in first pass)
 * and capping repeats at maxPerCompany so one company never hogs 3+ slots unnecessarily.
 */
function pickDiverseJobs(scored = [], limit = 16, maxPerCompany = 2) {
  const firstPass = [];
  const secondPass = [];
  const companyCounts = {};
  for (const job of scored) {
    const coKey = String(job.company || '').trim().toLowerCase() || job.id;
    const count = companyCounts[coKey] || 0;
    if (count === 0) {
      companyCounts[coKey] = 1;
      firstPass.push(job);
    } else if (count < maxPerCompany) {
      companyCounts[coKey] = count + 1;
      secondPass.push(job);
    }
  }
  return [...firstPass, ...secondPass].slice(0, limit);
}

function buildDynamicPortalSearches({ locationFilter = 'uae_remote', customLocation = '', freshnessDays = 7, keywordFilter = '' } = {}) {
  const days = Number(freshnessDays || 7);
  const liTpr = days === 1 ? 'r86400' : (days <= 3 ? 'r259200' : (days <= 7 ? 'r604800' : (days <= 14 ? 'r1209600' : '')));
  const indeedAge = days > 0 ? `&fromage=${days}` : '';
  const baytDays = days > 0 && days <= 14 ? `?filters%5Bjb_last_updated%5D=${days}` : '';

  const mode = String(locationFilter || 'uae_remote').toLowerCase();
  let locLabel = 'United Arab Emirates';
  let slugLoc = 'uae';
  let liGeoExtra = '';
  if (mode === 'custom' && customLocation.trim()) {
    locLabel = customLocation.trim();
    slugLoc = locLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'uae';
  } else if (mode === 'remote_only') {
    locLabel = 'EMEA';
    slugLoc = 'uae';
    liGeoExtra = '&f_WT=2';
  } else {
    locLabel = 'United Arab Emirates';
    slugLoc = 'uae';
  }

  const freshTag = days > 0 ? `${days}d` : 'All';
  const kwRaw = String(keywordFilter || '').trim();
  const kwSlug = kwRaw ? kwRaw.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') : '';
  const kwLi = encodeURIComponent(kwRaw || 'AI Engineer OR Forward Deployed OR Solutions Engineer OR Full Stack');
  const kwIndeed = encodeURIComponent(kwRaw || '"AI Engineer" OR "Forward Deployed" OR "Solutions Engineer" OR "Full Stack"');
  const ngSlug = kwSlug ? `${kwSlug}-jobs-in-${slugLoc}` : `ai-engineer-jobs-in-${slugLoc}`;
  const baytSlug = 'software-developer-jobs';

  return [
    {
      label: `LinkedIn (${locLabel.split(',')[0]} • ${freshTag})`,
      portal: 'linkedin',
      url: `https://www.linkedin.com/jobs/search/?keywords=${kwLi}&location=${encodeURIComponent(locLabel)}${liTpr ? `&f_TPR=${liTpr}` : ''}${liGeoExtra}`
    },
    {
      label: `Naukrigulf (${slugLoc} • ${kwRaw || 'Full-Stack / Dev'})`,
      portal: 'naukrigulf',
      url: `https://www.naukrigulf.com/${ngSlug}`
    },
    {
      label: `Bayt (${locLabel.split(',')[0]} • ${freshTag})`,
      portal: 'bayt',
      url: `https://www.bayt.com/en/uae/jobs/${baytSlug}/${baytDays}`
    },
    {
      label: `Indeed UAE (${locLabel.split(',')[0]} • ${freshTag})`,
      portal: 'indeed',
      url: `https://ae.indeed.com/jobs?q=${kwIndeed}&l=${encodeURIComponent(locLabel.split(',')[0])}${indeedAge}`
    }
  ];
}

function normalizePortalItems(rawItems = []) {
  return (rawItems || [])
    .filter((item) => item && item.title && !EXCLUDE_ROLE_RE.test(item.title))
    .filter((item) => !/^(jobs?\s+in\b|all\s+jobs|browse\s+jobs|more\s+jobs|view\s+all)/i.test(item.title.trim()))
    .filter((item) => !/^\d+\s*[A-Za-z]{2,6},/.test(item.title.trim()) && !/^\d+\s*(?:years?|yrs?)/i.test(item.title.trim()))
    .filter((item) => ROLE_MATCH_RE.test(item.isHiringPost ? `${item.title} ${item.snippet || ''} ${item.description || ''}` : item.title))
    .slice(0, 65)
    .map((item, idx) => {
      const cleanCo = (item.company || 'Employer').trim();
      const cleanTi = String(item.title || '').replace(/\s*\(\s*job\s*\)/gi, '').replace(/\s{2,}/g, ' ').trim();
      let cleanLoc = String(item.location || 'UAE').replace(/^\d+\s*[-–to]+\s*\d+\s*Years\s*/i, '').replace(/\s*\(Verified job\)\s*/gi, '').trim();
      if (!cleanLoc || cleanLoc.toLowerCase() === cleanCo.toLowerCase() || (cleanTi.length >= 10 && cleanLoc.toLowerCase().includes(cleanTi.toLowerCase().slice(0, 14)))) {
        cleanLoc = /dubai/i.test(`${cleanTi} ${item.snippet || ''}`) ? 'Dubai, UAE' : (/abu\s*dhabi/i.test(`${cleanTi} ${item.snippet || ''}`) ? 'Abu Dhabi, UAE' : 'UAE');
      }
      return {
      id: `portal_${Date.now()}_${idx}`,
      company: cleanCo,
      title: cleanTi,
      location: cleanLoc || 'UAE',
      portal: item.portal || 'Portal',
      isPortalCard: true,
      isHiringPost: Boolean(item.isHiringPost),
      posterName: item.posterName || '',
      posterUrl: item.posterUrl || '',
      mentionedEmails: Array.isArray(item.mentionedEmails) ? item.mentionedEmails : [],
      jobUrl: item.url || '',
      applyUrl: item.url || '',
      publishedAt: item.publishedAt || '',
      freshnessHint: item.freshnessHint || '',
      experienceHint: item.experienceHint || '',
      salaryHint: item.salaryHint || '',
      applicantHint: item.applicantHint || '',
      description: `${item.title || ''} ${item.company || ''} ${item.location || ''} ${item.experienceHint || ''} ${item.salaryHint || ''} ${item.description || item.snippet || ''}`.slice(0, 3500)
    };
    });
}

async function discoverDailyOpportunities(queryText = '', options = {}) {
  const profile = store.getProfile();
  const applied = store.getApplications();
  const feedback = store.getJobFeedback();
  const sniperOnly = options.sniperOnly !== false && !/\b(all|everything|unfiltered)\b/i.test(String(queryText || ''));

  const locationFilter = options.locationFilter || profile.preferences?.searchLocation || 'uae_remote';
  const customLocation = options.customLocation ?? profile.preferences?.searchCustomLocation ?? '';
  const freshnessDays = options.freshnessDays !== undefined
    ? Number(options.freshnessDays)
    : Number(profile.preferences?.searchFreshnessDays ?? 7);

  const appliedUrls = new Set(applied.map((a) => normalizeJobKey(a.url)).filter(Boolean));
  const appliedRoleSigs = new Set(applied.map((a) => normalizeExactRoleSig(a.company, a.role || a.title)).filter(Boolean));
  const skippedUrls = new Set((feedback.skippedUrls || []).map((u) => normalizeJobKey(u)).filter(Boolean));
  const seenMap = feedback.seenUrls || {};
  const interviewCompanies = new Set(
    applied.filter((a) => /interview/i.test(a.status || '')).map((a) => String(a.company || '').trim().toLowerCase())
  );

  const custom = parseCustomBoards(profile.customBoards);
  const [ashbyJobs, ghJobs, workableJobs, leverJobs, srJobs, remotiveJobs, himalayasJobs, arbeitnowJobs] = await Promise.all([
    fetchAshbyJobs(custom.ashby),
    fetchGreenhouseJobs(custom.greenhouse),
    fetchWorkableJobs(custom.workable),
    fetchLeverJobs(custom.lever),
    fetchSmartRecruitersJobs(),
    fetchRemotiveJobs(),
    fetchHimalayasJobs(),
    fetchArbeitnowJobs()
  ]);

  const portalJobs = normalizePortalItems(options.portalItems || []);
  const liPortalJobs = portalJobs.filter((j) => /linkedin/i.test(j.portal || ''));
  const ngPortalJobs = portalJobs.filter((j) => /naukri/i.test(j.portal || ''));
  const baytPortalJobs = portalJobs.filter((j) => /bayt/i.test(j.portal || ''));
  const otherPortalJobs = portalJobs.filter((j) => !/linkedin|naukri|bayt/i.test(j.portal || ''));
  const seenDedupe = new Set();

  const keepEligibleScope = (list) => list.filter((job) => {
    const base = normalizeJobKey(job.jobUrl || job.applyUrl || '');
    const appBase = normalizeJobKey(job.applyUrl || '');
    const exactSig = normalizeExactRoleSig(job.company, job.title);
    if (appliedUrls.has(base) || appliedUrls.has(appBase) || (exactSig && appliedRoleSigs.has(exactSig)) || skippedUrls.has(base) || skippedUrls.has(appBase)) {
      return false;
    }
    if (!matchesLocationScope(job, locationFilter, customLocation)) return false;
    const fRes = matchesFreshnessWindow(job, freshnessDays);
    if (!fRes.ok) return false;
    job.ageDays = fRes.ageDays;
    job.datedFresh = fRes.datedFresh;

    const sigKey = `${String(job.company || '').toLowerCase().trim()}::${String(job.title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()}`;
    const urlSig = base || sigKey;
    if (seenDedupe.has(urlSig) || seenDedupe.has(sigKey)) return false;
    seenDedupe.add(urlSig);
    seenDedupe.add(sigKey);
    return true;
  });

  // Put each live signed-in portal as its own shortlist bucket alongside ATS groups
  const groups = [liPortalJobs, ngPortalJobs, baytPortalJobs, otherPortalJobs, srJobs, ashbyJobs, ghJobs, workableJobs, leverJobs, remotiveJobs, himalayasJobs, arbeitnowJobs]
    .map(keepEligibleScope)
    .filter((g) => g.length > 0);
  const all = groups.flat();

  const qClean = String(queryText || '').trim().toLowerCase();
  const filterTokens = qClean
    .replace(/\b(find|today|todays|today's|fresh|new|batch|more|weekly|week|dubai|uae|remote|companies|jobs|roles|to|apply|me|show|for|in|and|or|open|sniper|best|daily|sweep)\b/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2);

  let poolGroups = groups;
  if (filterTokens.length > 0 && filterTokens.some((t) => !['fde', 'solutions', 'last', 'days'].includes(t))) {
    const filteredGroups = groups.map((grp) =>
      grp.filter((j) => filterTokens.some((t) => `${j.company} ${j.title} ${j.location} ${j.description}`.toLowerCase().includes(t)))
    );
    if (filteredGroups.some((g) => g.length > 0)) poolGroups = filteredGroups;
  }

  const shortlisted = selectDiverseCandidatePool(poolGroups, seenMap, 44);
  await enrichGreenhouseDescriptions(shortlisted);
  const scored = await Promise.all(
    shortlisted.map((j) => scoreJobQuick(j, profile, feedback, interviewCompanies, { locationFilter, customLocation, freshnessDays }))
  );

  // Priority order: Eligible -> Brand New Unseen First -> Verified Dated <= Freshness Window -> UAE/Dubai Priority + Probability Score
  scored.sort((a, b) => {
    if (Boolean(a.eligible) !== Boolean(b.eligible)) return Number(b.eligible) - Number(a.eligible);
    if (Boolean(a.isNewToday) !== Boolean(b.isNewToday)) return Number(b.isNewToday) - Number(a.isNewToday);
    const aUae = UAE_LOC_RE.test(`${a.location} ${a.title}`) || /\bmiddle\s*east\b/i.test(`${a.location} ${a.title}`) ? 6 : 0;
    const bUae = UAE_LOC_RE.test(`${b.location} ${b.title}`) || /\bmiddle\s*east\b/i.test(`${b.location} ${b.title}`) ? 6 : 0;
    const aRecent = a.ageDays !== null && a.ageDays <= 3 ? 5 : 0;
    const bRecent = b.ageDays !== null && b.ageDays <= 3 ? 5 : 0;
    return (b.probabilityScore + bUae + bRecent) - (a.probabilityScore + aUae + aRecent);
  });

  const highOddsPool = sniperOnly
    ? scored.filter((j) => j.eligible && j.probabilityScore >= 60)
    : scored;
  const basePool = highOddsPool.length ? highOddsPool : scored.filter((j) => j.eligible);

  // Stage 2: Deep Full-JD AI Audit on top finalists (filters hidden years/stack/geo mismatches)
  const { audited, aiVerifiedCount, aiRejectedCount } = await runDeepJdAudit(basePool, profile, options);
  audited.sort((a, b) => {
    if (Boolean(a.isNewToday) !== Boolean(b.isNewToday)) return Number(b.isNewToday) - Number(a.isNewToday);
    const aUae = UAE_LOC_RE.test(`${a.location} ${a.title}`) || /\bmiddle\s*east\b/i.test(`${a.location} ${a.title}`) ? 6 : 0;
    const bUae = UAE_LOC_RE.test(`${b.location} ${b.title}`) || /\bmiddle\s*east\b/i.test(`${b.location} ${b.title}`) ? 6 : 0;
    return (b.probabilityScore + bUae) - (a.probabilityScore + aUae);
  });

  const maxShow = options.limit || (sniperOnly ? 16 : 25);
  const topJobs = pickDiverseJobs(audited, maxShow, sniperOnly ? 2 : 4);
  const hiddenLowOddsCount = Math.max(0, all.length - topJobs.length);
  const freshCount = topJobs.filter((j) => j.isNewToday).length;
  const previouslyShownCount = topJobs.length - freshCount;

  const boardCounts = { All: topJobs.length };
  const actionLaneCounts = { quick_strike: 0, referral_dm: 0, review: 0 };
  for (const j of topJobs) {
    const bg = j.boardGroup || classifyBoardGroup(j);
    j.boardGroup = bg;
    boardCounts[bg] = (boardCounts[bg] || 0) + 1;
    const lane = j.actionLane || 'review';
    actionLaneCounts[lane] = (actionLaneCounts[lane] || 0) + 1;
  }

  if (options.markSeen && topJobs.length > 0) {
    store.markJobsSeen(topJobs.flatMap((j) => [j.applyUrl, j.jobUrl]).filter(Boolean));
  }

  if (topJobs.length > 0 && !options.skipPersist) {
    store.mergeScannedJobs(topJobs.map((j) => ({
      id: j.id,
      title: j.title,
      company: j.company,
      location: j.location || '',
      url: j.applyUrl || j.jobUrl,
      jobUrl: j.jobUrl || j.applyUrl || '',
      applyUrl: j.applyUrl || j.jobUrl || '',
      portal: j.portal,
      boardGroup: j.boardGroup,
      actionLane: j.actionLane,
      score: j.probabilityScore,
      probabilityScore: j.probabilityScore,
      fitScore: j.fitScore,
      fitTier: classifyPersonalFilterBucket(j),
      verdict: j.verdict,
      eligible: j.eligible,
      aiVerified: Boolean(j.aiVerified),
      seenBefore: Boolean(j.seenBefore),
      isNewToday: Boolean(j.isNewToday),
      publishedAt: j.publishedAt || '',
      description: String(j.description || '').slice(0, 2600),
      eligibilityNote: j.eligibilityNote,
      classification: j.classification,
      pitchAngle: `${j.classification.domain} • ${j.classification.workMode} • ${j.classification.freshness}`,
      createdAt: new Date().toISOString()
    })));
  }

  const portalSearches = buildDynamicPortalSearches({ locationFilter, customLocation, freshnessDays });

  return {
    jobs: topJobs,
    portalSearches,
    boardCounts,
    actionLaneCounts,
    aiVerifiedCount,
    aiRejectedCount,
    portalIncludedCount: portalJobs.length,
    locationFilter,
    customLocation,
    freshnessDays,
    sniperOnly,
    freshCount,
    previouslyShownCount,
    hiddenLowOddsCount,
    skippedAppliedCount: applied.length,
    scannedBoardsCount: CURATED_ASHBY_BOARDS.length + CURATED_GREENHOUSE_BOARDS.length + CURATED_WORKABLE_BOARDS.length + CURATED_SMARTRECRUITERS_BOARDS.length + custom.ashby.length + custom.greenhouse.length + custom.workable.length + custom.lever.length + 3
  };
}

/**
 * Categorizes an audited/scored job into one of three personal fit buckets for Mohamed's ~3yr Dubai profile:
 * - 'best': Eligible, 0-5 yr / no seniority gate, target stack & role (>= 68% odds)
 * - 'stretch': Eligible, but Senior/Lead title or 5+ yrs stretch or lower odds (< 68%)
 * - 'filtered': Ineligible (Staff/Principal/Manager, 6+ yrs gate, wrong stack, Emiratisation/language gate, wrong country)
 */
function classifyPersonalFilterBucket(scoredJob = {}) {
  if (!scoredJob || scoredJob.eligible === false) return 'filtered';
  const title = String(scoredJob.title || '');
  const traps = Array.isArray(scoredJob.traps) ? scoredJob.traps : [];
  if (/\b(senior|sr\.?|lead)\b/i.test(title) || traps.some((t) => /Senior title|5\+ yrs/i.test(t)) || (/\bangular\b/i.test(title) && !/\b(react|node[\s.]?js|next[\s.]?js|ai\b)\b/i.test(title)) || Number(scoredJob.probabilityScore || 0) < 68) {
    return 'stretch';
  }
  return 'best';
}

/**
 * Scores visible job cards scraped straight from a single signed-in portal tab (LinkedIn / Naukrigulf / Bayt / Indeed UAE),
 * returning ranked bestMatches, stretchMatches, filteredOut (with exact reasons), and AI verification diagnostics.
 */
const AGENCY_RE = /\b(confidential\s+company|dicetek|talentmate|caliberly|hays|michael\s+page|robert\s+walters|robert\s+half|adecco|manpower|randstad|charterhouse|staffing|recruitment|recruiting|headhunt|talent\s+acquisition\s+agency|on\s+behalf\s+of\s+our\s+client|leading\s+client|client\s+of\s+ours)\b/i;

function detectSourceType(company = '', title = '', desc = '') {
  const hay = `${company} ${title} ${String(desc || '').slice(0, 400)}`;
  return AGENCY_RE.test(hay) ? 'Agency' : 'Direct';
}

function isSniper90Job(j = {}) {
  if (!j || j.eligible === false) return false;
  const score = Number(j.probabilityScore || j.score || 0);
  const traps = Array.isArray(j.traps) ? j.traps : [];
  const age = Number(j.ageDays ?? -1);
  const freshHint = String(j.freshnessHint || '').toLowerCase();
  const isStale = /30\+\s*days|month\s+ago|months\s+ago/.test(freshHint) || age >= 28;
  const isFresh = !isStale && (age === -1 || age <= 7);
  const hasHardTrap = traps.some((t) => /citizenship|emiratisation|arabic|phd|clearance|different primary|6\+|8\+|10\+|stale/i.test(t));
  return score >= 88 && isFresh && !hasHardTrap;
}

function evaluateRejectionConfidence(raw = {}, reason = '', meta = {}) {
  const r = String(reason || '').toLowerCase();
  const title = String(raw.title || '');
  const loc = String(raw.location || '').toLowerCase();
  const note = String(raw.eligibilityNote || raw.description || '').toLowerCase();
  const freshStr = `${r} ${String(raw.freshnessHint || '').toLowerCase()}`;
  if (/30\+\s*days|\b[1-9]\+?\s*months?\s+ago\b/.test(freshStr) || Number(meta.ageDays || raw.ageDays || 0) >= 28) {
    return { confidence: 98, autoReject: true };
  }
  if (/already applied|previously skipped/.test(r)) return { confidence: 100, autoReject: true };
  if (/non-software|excluded domain/.test(r)) return { confidence: 98, autoReject: true };
  if (/(real\s+estate\s+broker|property\s+sales|sales\s+agent|sales\s+executive|telesales|telecaller|cashier|waiter|driver|nurse|pharmacist|accountant|receptionist)/.test(`${title} ${note} ${String(raw.snippet || '')}`.toLowerCase())) {
    return { confidence: 96, autoReject: true };
  }
  if (/(hebrew|french|german|japanese|mandarin)\s*(?:speaking|speaker|required|fluent)|arabic\s*(?:speaker|required|proficiency|mandatory|fluent|speaking|preferred)|citizenship|emirati\s+only|uae\s+national\s+only|security\s+clearance/.test(note + ' ' + r + ' ' + title.toLowerCase())) {
    return { confidence: 96, autoReject: true };
  }
  if (/(dynamics\s*nav|ls\s*retail|liferay|sap\s+(?:abap|basis|fico)|oracle\s+ebs|smart\s+meter|(?:\s|^)c\+\+(?:\s|$|[,;)])|\bjava\s+(?:spring|boot|developer|engineer|microservices|backend)|legacy\s+erp|non-target\s+stack|stack\s+mismatch)/.test(title.toLowerCase() + ' ' + note + ' ' + r)) {
    return { confidence: 94, autoReject: true };
  }
  if (/older than/.test(r) && (Number(meta.ageDays || 0) >= Math.max(28, Number(meta.freshnessDays || 7) * 3) || /30\+\s*days|month|months/.test(freshStr))) {
    return { confidence: 95, autoReject: true };
  }
  if (/\b(director|vp\b|vice\s+president|chief\b|head\s+of|principal\s+architect)\b/i.test(title) || /\b(10\+|12\+|15\+)\s*(?:years|yrs)/i.test(note + ' ' + r)) {
    return { confidence: 93, autoReject: true };
  }
  if (/outside .* location scope/.test(r) && loc && loc !== 'unknown' && !/(uae|dubai|abu dhabi|sharjah|ajman|remote|anywhere|global|emea|middle east|hybrid)/i.test(loc)) {
    return { confidence: 94, autoReject: true };
  }
  if (/outside target roles/.test(r)) {
    const looksTech = /\b(engineer|developer|architect|software|ai|ml|data|cloud|platform|backend|frontend|full[- ]?stack|tech|solutions|devops|python|node|react|api)\b/i.test(title);
    return looksTech ? { confidence: 55, autoReject: false } : { confidence: 92, autoReject: true };
  }
  if (/missing keyword filter/.test(r)) return { confidence: 60, autoReject: false };
  if (/older than/.test(r)) return { confidence: 72, autoReject: false };
  if (/outside .* location scope/.test(r)) return { confidence: 58, autoReject: false };
  // Borderline seniority / stack gate without full JD confirmation -> keep for JD inspection
  return { confidence: 68, autoReject: false };
}

async function scorePortalScannedJobs(rawItems = [], options = {}) {
  const profile = store.getProfile();
  const applied = store.getApplications();
  const feedback = store.getJobFeedback();
  const sniperOnly = options.sniperOnly !== false;
  const locationFilter = options.locationFilter || profile.preferences?.searchLocation || 'uae_remote';
  const customLocation = options.customLocation ?? profile.preferences?.searchCustomLocation ?? '';
  const freshnessDays = options.freshnessDays !== undefined
    ? Number(options.freshnessDays)
    : Number(profile.preferences?.searchFreshnessDays ?? 7);

  const appliedUrls = new Set(applied.map((a) => normalizeJobKey(a.url)).filter(Boolean));
  const appliedRoleSigs = new Set(applied.map((a) => normalizeExactRoleSig(a.company, a.role || a.title)).filter(Boolean));
  const skippedUrls = new Set((feedback.skippedUrls || []).map((u) => normalizeJobKey(u)).filter(Boolean));
  const seenMap = feedback.seenUrls || {};
  const interviewCompanies = new Set(
    applied.filter((a) => /interview/i.test(a.status || '')).map((a) => String(a.company || '').trim().toLowerCase())
  );

  const droppedReasons = { nonTechTitle: 0, alreadyAppliedOrSkipped: 0, wrongLocation: 0, staleDate: 0, keywordMismatch: 0, seniorityOrStackGate: 0, needsJdReview: 0 };
  const filteredOut = [];
  const reviewItems = [];
  const handleCandidateRejection = (raw, reason, meta = {}) => {
    if (!raw || !raw.title) return;
    const { confidence, autoReject } = evaluateRejectionConfidence(raw, reason, { ...meta, freshnessDays });
    if (autoReject || !(raw.url || raw.jobUrl || raw.applyUrl)) {
      filteredOut.push({
        title: String(raw.title || '').slice(0, 120),
        company: String(raw.company || 'Employer').slice(0, 60),
        location: String(raw.location || '').slice(0, 60),
        portal: raw.portal || options.portal || 'Portal',
        pageNum: raw.pageNum || options.pageNum || 1,
        url: raw.url || raw.jobUrl || raw.applyUrl || '',
        freshnessHint: raw.freshnessHint || '',
        rejectConfidence: confidence,
        reason: `${reason} (${confidence}% sure)`
      });
    } else {
      droppedReasons.needsJdReview += 1;
      reviewItems.push({
        ...raw,
        fitTier: 'review_jd',
        rejectConfidence: confidence,
        reviewReason: reason,
        probabilityScore: Number(raw.probabilityScore || 58),
        score: Number(raw.score || 58),
        applyUrl: raw.applyUrl || raw.jobUrl || raw.url || '',
        jobUrl: raw.jobUrl || raw.applyUrl || raw.url || '',
        classification: {
          ...(raw.classification || {}),
          tier: 'Needs JD Review',
          whyYouWin: `Only ${confidence}% sure to skip — open & scan full JD to decide.`,
          watchOut: reason
        }
      });
    }
  };
  const pushFiltered = (raw, reason, meta = {}) => handleCandidateRejection(raw, reason, meta);

  const preCheckedItems = [];
  for (const raw of (rawItems || []).slice(0, 65)) {
    if (!raw || !raw.title) continue;
    const t = raw.title.trim();
    if (/^(jobs?\s+in\b|all\s+jobs|browse\s+jobs|more\s+jobs|view\s+all)/i.test(t) || /^\d+\s*[A-Za-z]{2,6},/.test(t) || /^\d+\s*(?:years?|yrs?)/i.test(t)) {
      droppedReasons.nonTechTitle += 1;
      continue;
    }
    if (EXCLUDE_ROLE_RE.test(raw.title)) {
      droppedReasons.nonTechTitle += 1;
      pushFiltered(raw, 'Non-software / excluded domain');
      continue;
    }
    if (!ROLE_MATCH_RE.test(raw.isHiringPost ? `${raw.title} ${raw.snippet || ''} ${raw.description || ''}` : raw.title)) {
      droppedReasons.nonTechTitle += 1;
      pushFiltered(raw, 'Outside target roles (AI / FDE / Solutions / Full-Stack)');
      continue;
    }
    preCheckedItems.push(raw);
  }
  const techFiltered = normalizePortalItems(preCheckedItems);

  const kwTokens = String(options.keywordFilter || '')
    .toLowerCase()
    .split(/[\s,;]+/)
    .filter((t) => t.length >= 2);

  const eligibleItems = [];
  for (const item of techFiltered) {
    const k = normalizeJobKey(item.jobUrl || item.applyUrl || '');
    const exactSig = normalizeExactRoleSig(item.company, item.title);
    const isExactApplied = (k && appliedUrls.has(k)) || (exactSig && appliedRoleSigs.has(exactSig));
    const isExactSkipped = k && skippedUrls.has(k);
    if (isExactApplied || isExactSkipped) {
      droppedReasons.alreadyAppliedOrSkipped += 1;
      pushFiltered(item, isExactApplied ? 'Already applied' : 'Previously skipped');
      continue;
    }
    if (!matchesLocationScope(item, locationFilter, customLocation)) {
      droppedReasons.wrongLocation += 1;
      pushFiltered(item, `Outside ${locationFilter} location scope (${item.location || 'unknown'})`);
      continue;
    }
    const fRes = matchesFreshnessWindow(item, freshnessDays);
    if (!fRes.ok) {
      droppedReasons.staleDate += 1;
      pushFiltered(item, `Older than ${freshnessDays}d window (${item.freshnessHint || 'stale'})`, { ageDays: fRes.ageDays });
      continue;
    }
    if (kwTokens.length > 0) {
      const hay = `${item.title} ${item.company} ${item.description}`.toLowerCase();
      if (!kwTokens.some((t) => hay.includes(t))) {
        droppedReasons.keywordMismatch += 1;
        pushFiltered(item, `Missing keyword filter (${options.keywordFilter})`);
        continue;
      }
    }
    const wasSeen = Boolean(seenMap[k]);
    eligibleItems.push({ ...item, ageDays: fRes.ageDays, datedFresh: fRes.datedFresh, seenBefore: wasSeen, isNewToday: !wasSeen });
  }

  const scored = await Promise.all(
    eligibleItems.map((j) => scoreJobQuick(j, profile, feedback, interviewCompanies, { locationFilter, customLocation, freshnessDays }))
  );

  const passedCandidates = [];
  for (const sJob of scored) {
    const bucket = classifyPersonalFilterBucket(sJob);
    if (bucket === 'filtered' && sniperOnly) {
      droppedReasons.seniorityOrStackGate += 1;
      pushFiltered(sJob, sJob.eligibilityNote || 'Blocked by profile trap/stack gate');
      continue;
    }
    passedCandidates.push({ ...sJob, fitTier: bucket });
  }

  passedCandidates.sort((a, b) => {
    const tierOrder = { best: 0, stretch: 1, filtered: 2 };
    if (tierOrder[a.fitTier] !== tierOrder[b.fitTier]) return tierOrder[a.fitTier] - tierOrder[b.fitTier];
    if (Boolean(a.isNewToday) !== Boolean(b.isNewToday)) return Number(b.isNewToday) - Number(a.isNewToday);
    return b.probabilityScore - a.probabilityScore;
  });

  const { audited, aiVerifiedCount, aiRejectedCount } = await runDeepJdAudit(passedCandidates, profile, {
    ...options,
    deepAudit: sniperOnly && options.deepAudit !== false
  });
  const finalAudited = audited.map((j) => {
    const srcType = detectSourceType(j.company, j.title, j.description || j.snippet);
    const sniper90 = isSniper90Job(j);
    return {
      ...j,
      fitTier: classifyPersonalFilterBucket(j),
      sourceType: srcType,
      isSniper90: sniper90
    };
  });
  finalAudited.sort((a, b) => {
    if (Boolean(a.isSniper90) !== Boolean(b.isSniper90)) return Number(b.isSniper90) - Number(a.isSniper90);
    const tierOrder = { best: 0, stretch: 1, filtered: 2 };
    if (tierOrder[a.fitTier] !== tierOrder[b.fitTier]) return tierOrder[a.fitTier] - tierOrder[b.fitTier];
    if (a.sourceType !== b.sourceType) return a.sourceType === 'Direct' ? -1 : 1;
    return Number(b.isNewToday) - Number(a.isNewToday) || b.probabilityScore - a.probabilityScore;
  });

  const maxLimit = options.limit || (sniperOnly ? 20 : 35);
  const topJobs = finalAudited.slice(0, maxLimit);
  const bestMatches = topJobs.filter((j) => j.fitTier === 'best');
  const sniperMatches = topJobs.filter((j) => j.isSniper90);
  const stretchMatches = topJobs.filter((j) => j.fitTier === 'stretch');
  const reviewMatches = reviewItems.map((r) => ({ ...r, sourceType: detectSourceType(r.company, r.title, r.description || r.snippet), isSniper90: false })).slice(0, 20);
  const allSavedJobs = [...topJobs, ...reviewMatches];

  if (options.markSeen && allSavedJobs.length > 0) {
    store.markJobsSeen(allSavedJobs.flatMap((j) => [j.applyUrl, j.jobUrl]).filter(Boolean));
  }

  return {
    jobs: allSavedJobs,
    sniperMatches,
    bestMatches,
    stretchMatches,
    reviewMatches,
    filteredOut: filteredOut.slice(0, 45),
    scannedCount: (rawItems || []).length,
    aiVerifiedCount,
    aiRejectedCount,
    droppedReasons,
    hiddenLowOddsCount: filteredOut.length
  };
}

module.exports = {
  CURATED_ASHBY_BOARDS,
  CURATED_GREENHOUSE_BOARDS,
  CURATED_WORKABLE_BOARDS,
  parseCustomBoards,
  stripHtml,
  evaluateEligibilityAndTraps,
  classifyJobDetails,
  classifyBoardGroup,
  classifyActionLane,
  matchesLocationScope,
  matchesFreshnessWindow,
  buildDynamicPortalSearches,
  selectDiverseCandidatePool,
  pickDiverseJobs,
  scoreJobQuick,
  evaluateEligibilityAndTraps,
  classifyPersonalFilterBucket,
  discoverDailyOpportunities,
  scorePortalScannedJobs
};
