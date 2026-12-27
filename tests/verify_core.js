const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

function checkSyntax(relPath) {
  const full = path.join(ROOT, relPath);
  const src = fs.readFileSync(full, 'utf8');
  new vm.Script(src, { filename: relPath });
}

async function run() {
  // 1. Syntax verify all JS files
  const files = [
    'src/config/env.js',
    'src/storage/store.js',
    'src/ai/ollamaClient.js',
    'src/ai/ragEngine.js',
    'src/ai/copilotPrompts.js',
    'src/ai/evalRunner.js',
    'src/ai/ttsService.js',
    'src/ai/voiceprintEngine.js',
    'src/ai/whisperEngine.js',
    'src/services/jobDigestService.js',
    'src/services/jobSearchAgent.js',
    'src/services/outreachAgent.js',
    'src/services/learningEngine.js',
    'src/services/playwrightFormAgent.js',
    'src/services/resumePdfService.js',
    'src/services/webIntelService.js',
    'src/main/main.js',
    'src/main/jsonGuard.js',
    'src/main/goalPlanner.js',
    'src/main/preload.js',
    'src/renderer/markdownLite.js',
    'src/renderer/autofillEngine.js',
    'src/renderer/portalBridge.js',
    'src/renderer/app.js'
  ];
  files.forEach(checkSyntax);
  console.log(`[PASS] Syntax verified for ${files.length} source files.`);

  // 2. Unit tests (pure logic)
  const { CircuitBreaker } = require('../src/ai/ollamaClient');
  const cb = new CircuitBreaker({ failureThreshold: 2, cooldownMs: 5000 });
  assert.strictEqual(cb.state(), 'CLOSED');
  cb.recordFailure();
  cb.recordFailure();
  assert.strictEqual(cb.state(), 'OPEN');
  assert.strictEqual(cb.canAttempt(), false);
  cb.recordSuccess();
  assert.strictEqual(cb.state(), 'CLOSED');

  const ragEngine = require('../src/ai/ragEngine');
  assert.strictEqual(Number(ragEngine.cosineSimilarity([1, 0], [1, 0]).toFixed(4)), 1);
  assert.strictEqual(Number(ragEngine.cosineSimilarity([1, 0], [0, 1]).toFixed(4)), 0);

  const prompts = require('../src/ai/copilotPrompts');
  const parsed = prompts.parseJsonSafely('```json\n{"score":92,"verdict":"Strong Apply"}\n```');
  assert.strictEqual(parsed.score, 92);

  const digest = require('../src/services/jobDigestService');
  const items = digest.parseAlertText('AI Solutions Engineer - Dubai\nhttps://www.linkedin.com/jobs/view/12345');
  assert.strictEqual(items.length, 1);
  assert.strictEqual(items[0].portal, 'LinkedIn');

  const autofill = require('../src/renderer/autofillEngine');
  const profile = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/profile.example.json'), 'utf8'));
  const st = { usedLinks: new Set() };
  assert.strictEqual(autofill.matchProfileField({ label: 'Link to your LinkedIn profile (optional)', placeholder: 'Link to your LinkedIn profile (optional)', section: 'Show us your work', type: 'text' }, profile, st).value, profile.links.linkedin);
  assert.strictEqual(autofill.matchProfileField({ label: 'Links to your Github, portfolio, etc. (optional)', placeholder: 'Links to your Github, portfolio, etc. (optional)', section: 'Show us your work', type: 'text' }, profile, st).value, profile.links.github);
  assert.strictEqual(autofill.matchProfileField({ label: 'Links to your Github, portfolio, etc. (optional)', placeholder: 'Links to your Github, portfolio, etc. (optional)', section: 'Show us your work', type: 'text' }, profile, st).value, profile.links.portfolio);
  assert.strictEqual(autofill.matchProfileField({ label: 'Title', section: 'Work Experience', type: 'text' }, profile, st).value, profile.experience[0].role);
  assert.strictEqual(autofill.matchProfileField({ label: 'School name', section: 'Education', type: 'text' }, profile, st).value, profile.education[0].school);
  assert.strictEqual(autofill.matchProfileField({ label: 'Faculty', section: 'Education', type: 'text' }, profile, st).value, profile.education[0].faculty);
  assert.strictEqual(autofill.matchProfileField({ label: 'Are you authorized to work in UAE?', tag: 'combobox', type: 'combobox' }, profile, st).value, 'Yes');
  assert.strictEqual(autofill.matchProfileField({ label: 'I have read Privacy Policy', type: 'checkbox' }, profile, st).skip, true);
  assert.strictEqual(autofill.matchProfileField({ label: 'Arabic Given Name(s)', type: 'text' }, profile, st).skip, true, 'Arabic script fields must not autofill Latin names');
  assert.strictEqual(
    autofill.matchProfileField({ label: 'Citizenship *', type: 'text' }, profile, { hostUrl: 'https://ekfc.oraclecloud.com/apply' }, { 'oraclecloud.com::citizenship': { answer: 'India' } }).value,
    'India',
    'Cross-site form memory must recall saved answer for matching host + label'
  );
  const vaultProfile = {
    ...profile,
    phoneCountryCode: '+971',
    phoneLocal: '552062990',
    address: 'Building 12, Al Barsha 1',
    addressLine2: 'Flat 402',
    state: 'Dubai',
    postalCode: '00000',
    nationality: 'India',
    preferences: { ...profile.preferences, currentSalaryMonthly: '9000', drivingLicense: 'No' }
  };
  assert.strictEqual(autofill.matchProfileField({ label: 'Country Phone Code', type: 'text' }, vaultProfile, st).value, '+971');
  assert.strictEqual(autofill.matchProfileField({ label: 'Mobile Number (Local / subscriber)', type: 'text' }, vaultProfile, st).value, '552062990');
  assert.strictEqual(autofill.matchProfileField({ label: 'Street Address', type: 'text' }, vaultProfile, st).value, 'Building 12, Al Barsha 1');
  assert.strictEqual(autofill.matchProfileField({ label: 'Postal Code', type: 'text' }, vaultProfile, st).value, '00000');
  assert.strictEqual(autofill.matchProfileField({ label: 'Nationality', type: 'text' }, vaultProfile, st).value, 'India');
  assert.strictEqual(autofill.matchProfileField({ label: 'Current Salary', type: 'text' }, vaultProfile, st).value, '9000');
  assert.strictEqual(autofill.matchProfileField({ label: 'Do you have a valid UAE Driving License?', tag: 'select', options: [{ text: 'Yes' }, { text: 'No' }] }, vaultProfile, st).value, 'No');
  assert.strictEqual(autofill.matchProfileField({ label: 'University GPA', type: 'text' }, vaultProfile, { hostUrl: 'https://careers.anycompany.com' }, { 'global::university gpa': { answer: '8.4 / 10' } }).value, '8.4 / 10', 'Global Form Memory must reuse saved facts across any site');

  const md = require('../src/renderer/markdownLite');
  const mdHtml = md.render('### Title\n- **Fast** `code`\n```py\nprint("<xss>")\n```');
  assert(mdHtml.includes('<div class="md-h">Title</div>') && mdHtml.includes('<strong>Fast</strong>') && mdHtml.includes('&lt;xss&gt;'));

  const ollama = require('../src/ai/ollamaClient');
  assert.strictEqual(ollama.getTelemetry().breakerState, 'CLOSED');
  assert.strictEqual(typeof ollama.chatWithImage, 'function', 'ollamaClient must export chatWithImage for Vision AI');
  assert.strictEqual(typeof ragEngine.getRagTelemetry().lastMode, 'string');
  const formMsgs = prompts.buildFormAnswersMessages(profile, [], [{ label: 'Describe Kubernetes / ETL experience', tag: 'textarea' }], 'JD');
  assert(formMsgs[0].content.includes('HONEST GAP-BRIDGING'), 'Form answer prompt must include honest gap-bridging instruction');
  const criticPairMsgs = prompts.buildEssaySelfCriticMessages(profile, [{ index: 1, question: 'Why join?', answer: 'I am thrilled to join.' }], 'JD');
  assert.strictEqual(criticPairMsgs.length, 2);
  assert(criticPairMsgs[0].content.includes('VERIFIED FACTS'));

  const outreach = require('../src/services/outreachAgent');
  const cLinks = outreach.buildContactSearchLinks('UptimeAI');
  assert.strictEqual(cLinks.length, 3);
  assert(cLinks[0].url.includes('UptimeAI') && cLinks[0].url.includes('Dubai'));
  assert(!outreach.buildContactSearchLinks('LinkedIn')[0].label.includes('LinkedIn '), 'Generic portal name must not be used as target HR company');
  const extracted = outreach.extractMentionedContacts('Send CV to talent@uptimeai.com or noreply@uptimeai.com or error-lite+e727@duckduckgo.com for review.');
  assert.deepStrictEqual(extracted.emails, ['talent@uptimeai.com']);
  const hrRes = await outreach.findCompanyHrContactEmails('Ziina', 'https://linkedin.com/jobs/view/123', 'Contact talent@ziina.com or hr@ziina.com');
  assert(hrRes.verifiedEmails.includes('hr@ziina.com') && hrRes.hrGoogleSearchUrl.includes('Ziina') && Array.isArray(hrRes.contactLinks) && hrRes.contactLinks.length === 3);

  const resumePdf = require('../src/services/resumePdfService');
  const htmlOut = resumePdf.buildResumeHtml(profile);
  assert(htmlOut.includes('Technical Skills') && htmlOut.includes('AI &amp; Software Projects') && htmlOut.includes('Education'));
  const modernHtml = resumePdf.buildResumeHtml(profile, { template: 'modern' });
  assert(modernHtml.includes('#2563eb') && modernHtml.includes('Technical Skills'));
  const briefHtml = resumePdf.buildSolutionBriefHtml(profile, { title: 'Test Architecture', problemStatement: 'Fast integration' }, { company: 'Ziina', title: 'Platform Engineer' });
  assert(briefHtml.includes('<svg') && briefHtml.includes('Ziina') && briefHtml.includes('12,000+ / mo'));
  assert.strictEqual(prompts.detectOutreachPersona('Chief Technology Officer'), 'cto');
  assert.strictEqual(prompts.detectOutreachPersona('Co-Founder & CEO'), 'founder');
  const briefMsgs = prompts.buildSolutionBriefMessages(profile, [], { company: 'Careem', title: 'AI Engineer', text: 'Build RAG APIs' });
  assert.strictEqual(briefMsgs.length, 2);

  // Upgrade #4 unit check: submittedQA chunking
  const qaDocs = ragEngine.buildProfileDocuments(profile, [
    {
      id: 'testapp1',
      company: 'Cohere',
      submittedQA: [
        { question: 'Authorized to work?', answer: 'Yes' },
        { question: 'Describe your AI guardrails system', answer: 'Built a 3-layer circuit breaker eliminating runaway agent loops across Node.js and FastAPI workflows.' }
      ]
    }
  ]);
  assert(qaDocs.some((d) => d.id === 'qa_testapp1_1' && d.title.includes('Cohere')), 'Substantive submittedQA must index into RAG docs');
  assert(!qaDocs.some((d) => d.id === 'qa_testapp1_0'), 'Trivial Yes/No answers must be skipped from RAG');

  // Upgrade #2 unit check: eligibility & trap screening
  const searchAgentMod = require('../src/services/jobSearchAgent');
  const trapCheck = searchAgentMod.evaluateEligibilityAndTraps({
    title: 'Staff Applied AI Engineer',
    location: 'San Francisco, CA',
    description: 'On-site in San Francisco. Minimum 10+ years of industry experience. US Citizenship required.'
  }, profile);
  assert.strictEqual(trapCheck.eligible, false);
  assert(trapCheck.penalty >= 24 && trapCheck.traps.length >= 2);

  // Target role classification check for previously missed Solution Architecture / Product Builder / AI ML Lead titles
  const targetTitles = [
    { title: 'AI Solution Architecture', company: 'QSIT' },
    { title: 'Senior Solution Architect', company: 'Dicetek LLC' },
    { title: 'Senior AI & Data Product Builder - Dubai', company: 'Aventus' },
    { title: 'AI ML -Lead Engineer I Dubai', company: 'Al-Futtaim' }
  ];
  for (const row of targetTitles) {
    const scoredRow = await searchAgentMod.scoreJobQuick({ ...row, portal: 'LinkedIn', location: 'Dubai, UAE', description: 'Node.js, Python, LLMs, RAG, Enterprise AI architecture in Dubai.' }, profile);
    assert(scoredRow.probabilityScore >= 55, `Expected role "${row.title}" to match strongly, got score=${scoredRow.probabilityScore}`);
  }
  const bulkCheck = await searchAgentMod.scorePortalScannedJobs(
    targetTitles.map((t, i) => ({
      portal: 'LinkedIn',
      title: t.title,
      company: t.company,
      location: 'Dubai, UAE',
      url: `https://linkedin.com/jobs/view/target-${i}`,
      snippet: 'AI solutions, Node.js, Python, LLMs in Dubai.'
    })),
    { locationFilter: 'uae_remote', deepAudit: false }
  );
  assert.strictEqual(bulkCheck.jobs.length, 4, `Expected all 4 target titles to survive filter, got ${bulkCheck.jobs.length}`);

  // Credit-guarded webIntel & Kokoro TTS status unit checks
  const webIntel = require('../src/services/webIntelService');
  const tvUsage = webIntel.getTavilyUsage();
  assert(tvUsage.dailyCap <= 30 && tvUsage.monthlyCap <= 950, 'Tavily caps must guard free tier');
  assert.strictEqual(webIntel.normalizeCompanyKey('Careem Technologies LLC'), 'careem');
  const ttsMod = require('../src/ai/ttsService');
  assert.strictEqual(ttsMod.getTtsStatus().engine, 'kokoro-82m-onnx');
  const pwAgent = require('../src/services/playwrightFormAgent');
  assert.strictEqual(typeof pwAgent.openAndAssistForm, 'function');
  assert.strictEqual(pwAgent.getPlaywrightStatus().pkgAvailable, true, 'playwright-core must resolve cleanly');
  const evalMod = require('../src/ai/evalRunner');
  assert(Array.isArray(evalMod.GOLDEN_RAG_QUERIES) && evalMod.GOLDEN_RAG_QUERIES.length >= 6);
  assert(Array.isArray(evalMod.GOLDEN_CLASSIFIER_CASES) && evalMod.GOLDEN_CLASSIFIER_CASES.length >= 8);
  assert(fs.existsSync(path.join(ROOT, 'dist-renderer/index.html')), 'Built React dist-renderer/index.html must exist');

  // Upgrade #3 unit check: deterministic ATS coverage & bullet permutation
  const ats = prompts.computeAtsCoverage('Looking for Node.js, Python, RAG, Docker, and Kubernetes production skills.', profile);
  assert(ats.matched.includes('Node.js') && ats.matched.includes('RAG') && ats.matched.includes('Docker'));
  assert(ats.missing.includes('Kubernetes'));
  assert.deepStrictEqual(prompts.normalizeBulletOrder([2, 0, 99, 0], 4), [2, 0, 1, 3]);

  // Upgrade #1 unit check: multi-turn history
  const chatMsgs = prompts.buildCopilotChatMessages(profile, [], 'Follow up question', 'Active JD', [
    { role: 'user', content: 'First q' },
    { role: 'assistant', content: 'First a' }
  ]);
  assert.strictEqual(chatMsgs.length, 4);
  assert.strictEqual(chatMsgs[1].content, 'First q');

  // Sniper Portal Scanner + Classified Details unit check
  const portalPicks = await searchAgentMod.scorePortalScannedJobs([
    {
      portal: 'LinkedIn',
      title: 'Staff Principal Architect',
      company: 'MegaCorp',
      location: 'San Francisco, CA',
      url: 'https://linkedin.com/jobs/view/trap1',
      snippet: 'On-site San Francisco. Minimum 12+ years experience. US Citizenship required.'
    },
    {
      portal: 'LinkedIn',
      title: 'Forward Deployed AI Solutions Engineer',
      company: 'DubaiMobility',
      location: 'Dubai, UAE',
      url: 'https://linkedin.com/jobs/view/dubai1',
      freshnessHint: '2 hours ago',
      applicantHint: 'Be an early applicant',
      snippet: 'Build Node.js, Python, RAG workflows and client ERP integrations in Dubai hybrid setup. AED 18k/month.'
    }
  ]);
  assert(portalPicks.jobs.length === 1 && portalPicks.jobs[0].company === 'DubaiMobility');
  const cls = portalPicks.jobs[0].classification;
  assert(cls && cls.tier && cls.workMode && cls.domain && cls.visaResidency && cls.whyYouWin && Array.isArray(cls.warmContacts) && cls.warmContacts.length === 2);
  assert(cls.seniority.includes(profile.preferences.yearsOfExperience), 'Seniority line should dynamically read profile yearsOfExperience');

  const customParsed = searchAgentMod.parseCustomBoards(['greenhouse:careem', 'workable:invygo', 'lever:acme', 'ashby:ziina']);
  assert.strictEqual(customParsed.greenhouse[0].slug, 'careem');
  assert.strictEqual(customParsed.workable[0].slug, 'invygo');
  assert.strictEqual(customParsed.lever[0].slug, 'acme');
  assert.strictEqual(customParsed.ashby[0].slug, 'ziina');

  // Strict UAE/Remote Location + 7d Freshness + Staff/Manager/EU (m/f/d)/Canada Trap unit check
  assert.strictEqual(searchAgentMod.matchesLocationScope({ title: 'Solutions Engineer, Canada', location: 'Canada (Remote)' }, 'uae_remote'), false);
  assert.strictEqual(searchAgentMod.matchesLocationScope({ title: 'Strategic Solutions Engineer, East', location: 'Remote - US' }, 'uae_remote'), false);
  assert.strictEqual(searchAgentMod.matchesLocationScope({ title: 'Senior AI Engineer (m/f/d)', location: 'EMEA' }, 'uae_remote'), false);
  assert.strictEqual(searchAgentMod.matchesLocationScope({ title: 'Systems Engineer, GPU Compute', location: 'EMEA' }, 'uae_remote'), false);
  assert.strictEqual(searchAgentMod.matchesLocationScope({ title: 'Forward Deployed Engineer', location: 'Dubai, UAE' }, 'uae_only'), true);
  assert.strictEqual(searchAgentMod.matchesLocationScope({ title: 'AI Solutions Engineer', location: 'Abu Dhabi' }, 'uae_only'), true);
  assert.strictEqual(searchAgentMod.matchesLocationScope({ title: 'Full Stack Developer', location: 'Sharjah' }, 'uae_only'), true);
  assert.strictEqual(searchAgentMod.matchesLocationScope({ title: 'Software Engineer', location: 'Ras Al Khaimah' }, 'uae_only'), true);
  assert.strictEqual(searchAgentMod.matchesLocationScope({ title: 'Backend Engineer', location: 'Fujairah' }, 'uae_only'), true);
  const uaePortalSearches = searchAgentMod.buildDynamicPortalSearches({ locationFilter: 'uae_remote', freshnessDays: 7 });
  assert(uaePortalSearches.some((p) => p.portal === 'linkedin' && p.url.includes('United%20Arab%20Emirates')), 'LinkedIn must target United Arab Emirates');
  assert(uaePortalSearches.some((p) => p.portal === 'naukrigulf' && p.url.includes('jobs-in-uae')), 'Naukrigulf must target jobs-in-uae');
  assert(uaePortalSearches.some((p) => p.portal === 'indeed' && p.url.includes('l=United%20Arab%20Emirates')), 'Indeed UAE must target United Arab Emirates');
  assert.strictEqual(searchAgentMod.matchesLocationScope({ title: 'AI Solutions Engineer', location: 'Riyadh, Saudi Arabia' }, 'custom', 'Riyadh'), true);
  assert.strictEqual(searchAgentMod.matchesFreshnessWindow({ freshnessHint: '3 days ago' }, 7).ok, true);
  assert.strictEqual(searchAgentMod.matchesFreshnessWindow({ freshnessHint: '2 weeks ago' }, 7).ok, false);
  const staffTrap = searchAgentMod.evaluateEligibilityAndTraps({ title: 'Staff Solutions Architect, AI SME', location: 'Remote', description: 'EMEA' }, profile);
  assert.strictEqual(staffTrap.eligible, false, 'Staff Solutions Architect must be flagged ineligible for 2.5yr profile');
  const mgrTrap = searchAgentMod.evaluateEligibilityAndTraps({ title: 'Manager, Forward Deployed Engineering - UAE', location: 'Abu Dhabi, UAE', description: 'Lead team' }, profile);
  assert.strictEqual(mgrTrap.eligible, false, 'Manager role must be flagged ineligible for 2.5yr profile');
  const langTrap = searchAgentMod.evaluateEligibilityAndTraps({ title: 'GenAI Solution Architect (Chinese Speaker)', location: 'Dubai, UAE', description: 'Mandarin required' }, profile);
  assert.strictEqual(langTrap.eligible, false, 'Chinese Speaker requirement must be flagged ineligible');
  const emiratiTrap = searchAgentMod.evaluateEligibilityAndTraps({ title: 'Software Engineer- Graduate Trainee ( UAE Nationals)', location: 'Dubai, UAE', description: 'Emiratisation' }, profile);
  assert.strictEqual(emiratiTrap.eligible, false, 'UAE Nationals exclusive role must be flagged ineligible');
  assert.strictEqual(searchAgentMod.matchesLocationScope({ title: 'Forward Deployed Engineer - MENA', location: 'Riyadh' }, 'uae_remote'), false, 'Riyadh must stay out of strict UAE + Remote mode');
  assert.strictEqual(searchAgentMod.matchesLocationScope({ title: 'Forward Deployed Engineer - MENA', location: 'Riyadh' }, 'gcc_remote'), true, 'Riyadh must be included in GCC + Remote mode');
  const myAlfredCheck = await searchAgentMod.scorePortalScannedJobs([
    { portal: 'LinkedIn', title: 'AI Transformation Specialist', company: 'FreshDubaiAI Labs', location: 'Dubai, United Arab Emirates', url: 'https://linkedin.com/jobs/view/999', freshnessHint: '25 minutes ago' },
    { portal: 'Bayt', title: 'MERN Stack Developer', company: 'Dubai Digital Co', location: 'Dubai, UAE', url: 'https://bayt.com/en/uae/jobs/12345/', freshnessHint: '2 days ago', snippet: 'Node.js React MongoDB Express' },
    { portal: 'LinkedIn', title: 'Technical Sales Engineer – Construction & Foundation Solutions', company: 'BuildCo', location: 'Dubai, UAE', url: 'https://linkedin.com/jobs/view/888', freshnessHint: '1 day ago' },
    { portal: 'LinkedIn', title: '(Senior) Field Engineer, Industrial Robotics', company: 'ANYbotics', location: 'Dubai, UAE', url: 'https://linkedin.com/jobs/view/889', freshnessHint: '1 day ago' },
    { portal: 'LinkedIn', title: 'Senior Data Scientist', company: 'MAGNOOS', location: 'Dubai, UAE', url: 'https://linkedin.com/jobs/view/890', freshnessHint: '1 day ago' }
  ], { limit: 10, deepAudit: false });
  assert.strictEqual(myAlfredCheck.jobs.length, 2, 'AI Transformation Specialist & MERN Stack Developer in Dubai must both pass while Construction Sales, Robotics & pure Data Scientist are excluded');
  assert(myAlfredCheck.droppedReasons && typeof myAlfredCheck.droppedReasons.nonTechTitle === 'number', 'Portal scoring must return droppedReasons diagnostics');
  const relaxedParsed = prompts.parseJsonSafely('```json\n{"score":88,"suitYou":true,"verdict":"Strong Apply",}\n```');
  assert(relaxedParsed.score === 88, 'parseJsonSafely must handle trailing commas cleanly');
  const learningEngine = require('../src/services/learningEngine');
  const fakeApps = [
    { company: 'Acme', role: 'Forward Deployed AI Engineer', portal: 'Ashby', status: 'Interview', outreachSentAt: '2026-12-20' },
    { company: 'Beta', role: 'AI Solutions Engineer', portal: 'Ashby', status: 'Replied', outreachSentAt: '2026-12-21' },
    { company: 'Gamma', role: 'Full Stack Developer', portal: 'LinkedIn', status: 'Applied' },
    { company: 'Delta', role: 'Backend Developer', portal: 'LinkedIn', status: 'Applied' }
  ];
  const ins = learningEngine.computeOutcomeInsights(fakeApps, []);
  assert.strictEqual(ins.totalApps, 4);
  assert.strictEqual(ins.totalInterviews, 1);
  assert.strictEqual(ins.bestPortal.name, 'Direct ATS');
  const nextMove = learningEngine.computeNextBestMove({ autonomyMode: 'autoprep', appsInput: fakeApps, jobsInput: [] });
  assert.strictEqual(nextMove.actionType, 'open_interviews');
  // Verify already-applied jobs are excluded from Agent Thought Card recommendations & HR lift requires 5+ sample
  assert.strictEqual(ins.outreach.hasReliableLift, false, 'HR Lift must require 5+ contacted samples');
  const dupQueue = [{ id: 'dup1', company: 'Acme', title: 'Forward Deployed AI Engineer', portal: 'Bayt', jdVerdict: 'APPLY', score: 95, status: 'queued', applyUrl: 'https://bayt.com/different-url' }];
  const moveSkipDup = learningEngine.computeNextBestMove({ autonomyMode: 'autoprep', appsInput: fakeApps, jobsInput: dupQueue });
  assert.notStrictEqual(moveSkipDup.actionType, 'apply_top_winner', 'computeNextBestMove must skip already-applied jobs');
  const rubyTrap = searchAgentMod.evaluateEligibilityAndTraps({ title: 'Backend Engineer, Source Code: Repository Services (Ruby)', location: 'Remote', description: 'Ruby Rails' }, profile);
  assert.strictEqual(rubyTrap.eligible, false, 'Ruby primary language role must be flagged ineligible for Node/Python profile');
  const stackOk = searchAgentMod.evaluateEligibilityAndTraps({ title: 'Full-Stack Engineer (Node.js / React)', location: 'Dubai, UAE', description: 'Node React TypeScript' }, profile);
  assert.strictEqual(stackOk.eligible, true, 'Node/React Dubai role must remain eligible');
  const snippetAudit = prompts.buildDeepJdAuditMessages(profile, [{ idx: 0, company: 'BaytCo', title: 'Full-Stack Developer', location: 'Dubai, UAE', workMode: 'On-site', matchedSkills: ['Node.js'], portal: 'Bayt', isPortalCard: true, description: 'Full-Stack Developer BaytCo Dubai' }]);
  assert(snippetAudit[1].content.includes('PORTAL SNIPPET') && snippetAudit[1].content.includes('WorkMode=On-site') && snippetAudit[0].content.includes('NEVER say "Remote"'));
  const canadaTrap = searchAgentMod.evaluateEligibilityAndTraps({ title: 'Solutions Engineer, Canada', location: 'Remote, Canada', description: 'Canada' }, profile);
  assert.strictEqual(canadaTrap.eligible, false, 'Canada-locked remote role must be flagged ineligible');
  const fiveYrTrap = searchAgentMod.evaluateEligibilityAndTraps({ title: 'AI Engineer', location: 'Dubai, UAE', experienceHint: '5 - 8 Years', description: 'Minimum 5+ years experience required' }, profile);
  assert(fiveYrTrap.traps.some((t) => /5\+\s*yrs/i.test(t)), '5+ years requirement must be flagged as a Stretch trap for ~3yr profile');
  const sixYrTrap = searchAgentMod.evaluateEligibilityAndTraps({ title: 'AI Engineer', location: 'Dubai, UAE', experienceHint: '6 - 10 Years', description: 'Minimum 6+ years experience required' }, profile);
  assert.strictEqual(sixYrTrap.eligible, false, '6+ years requirement must be flagged ineligible for ~3yr profile');
  const implCheck = await searchAgentMod.scorePortalScannedJobs([
    { portal: 'LinkedIn', title: 'Implementation Engineer - AI Integration', company: 'DubaiCloud', location: 'Dubai, UAE', url: 'https://linkedin.com/jobs/view/impl1', freshnessHint: '1 day ago', snippet: 'Node.js Python API integration' }
  ], { limit: 10, deepAudit: false });
  assert.strictEqual(implCheck.bestMatches.length, 1, 'Implementation Engineer / AI Integration in Dubai must score as Best Fit');

  // Daily fresh interleaving + unseen priority + per-company diversity unit check
  const pool = searchAgentMod.selectDiverseCandidatePool([
    [
      { id: 'a1', company: 'Cohere', portal: 'Ashby', jobUrl: 'https://cohere.com/1', publishedAt: '2026-12-10T00:00:00Z' },
      { id: 'a2', company: 'UptimeAI', portal: 'Ashby', jobUrl: 'https://uptimeai.com/1', publishedAt: '2026-12-18T00:00:00Z' }
    ],
    [
      { id: 'g1', company: 'Careem', portal: 'Greenhouse', jobUrl: 'https://careem.com/1', publishedAt: '2026-12-18T00:00:00Z' }
    ]
  ], { 'https://cohere.com/1': '2026-12-17T10:00:00Z' }, 10);
  assert.strictEqual(pool[0].seenBefore, false, 'Unseen fresh jobs must rank ahead of yesterday seen jobs');
  assert.strictEqual(pool[pool.length - 1].id, 'a1', 'Previously seen job must sort after unseen jobs');
  const div = searchAgentMod.pickDiverseJobs([
    { id: 'c1', company: 'Cohere', probabilityScore: 98 },
    { id: 'c2', company: 'Cohere', probabilityScore: 97 },
    { id: 'c3', company: 'Cohere', probabilityScore: 96 },
    { id: 'c4', company: 'Cohere', probabilityScore: 95 },
    { id: 'u1', company: 'Careem', probabilityScore: 92 },
    { id: 'u2', company: 'Ziina', probabilityScore: 90 }
  ], 5, 2);
  assert.strictEqual(new Set(div.slice(0, 3).map((d) => d.company)).size, 3, 'First pass must contain 3 distinct companies');
  assert.strictEqual(div.filter((d) => d.company === 'Cohere').length, 2, 'No single company may take more than maxPerCompany=2 slots');

  // Board-Wise & Action Lane + Deep JD Prompt unit checks
  assert.strictEqual(searchAgentMod.classifyBoardGroup({ portal: 'LinkedIn', location: 'Dubai' }), 'LinkedIn');
  assert.strictEqual(searchAgentMod.classifyBoardGroup({ portal: 'Ashby', company: 'Ziina', location: 'Dubai' }), 'Dubai Direct ATS');
  assert.strictEqual(searchAgentMod.classifyBoardGroup({ portal: 'Remotive', location: 'Remote' }), 'Global Remote');
  assert.strictEqual(searchAgentMod.classifyActionLane({ title: 'Forward Deployed Engineer' }, { eligible: true, penalty: 0 }, 86), 'quick_strike');
  assert.strictEqual(prompts.buildDeepJdAuditMessages(profile, [{ idx: 0, company: 'Ziina', title: 'Full-Stack', location: 'Dubai', portal: 'Ashby', description: 'Node.js React' }]).length, 2);
  const baytFilterRes = await searchAgentMod.scorePortalScannedJobs([
    { portal: 'Bayt', title: 'Senior Real Estate Agent (Damac Lagoons | Dubai Hills)', company: 'Legacy Properties', location: 'Dubai, UAE', snippet: 'Real estate sales implementation CRM' },
    { portal: 'Naukrigulf', title: '1LLM, UAE, 3 Years', company: 'Employer', location: 'Dubai, UAE', snippet: 'LLM' },
    { portal: 'Naukrigulf', title: 'Civil Site Engineer', company: 'BuildCo', location: 'Dubai, UAE', snippet: 'Construction site management' },
    { portal: 'Naukrigulf', title: 'Nav & Comm Engineer', company: 'Star Services', location: 'Dubai, UAE', snippet: 'Marine communication systems' },
    { portal: 'Naukrigulf', title: 'Electrical Primary Design Engineer- Substation', company: 'PowerChina', location: 'Dubai, UAE', snippet: 'HV/EHV substation' },
    { portal: 'Naukrigulf', title: 'Loss Prevention Manager', company: 'Emerald', location: 'Dubai, UAE', snippet: 'Shipping safety' },
    { portal: 'Bayt', title: 'Business Development Executive (SaaS)', company: 'SalesCo', location: 'Dubai, UAE', snippet: 'Cold calling B2B sales' },
    { portal: 'Naukrigulf', title: 'Senior Python AI Engineer', company: 'OldExpCo', location: 'Dubai, UAE', experienceHint: '8 - 12 Years', snippet: 'Python LLM' },
    { portal: 'Naukrigulf', title: 'Full-Stack React Node.js Developer', company: 'DubaiFinTech', location: 'Dubai, UAE', experienceHint: '2 - 4 Years', salaryHint: 'AED 20,000/mo', snippet: 'Node.js React TypeScript AI', url: 'https://naukrigulf.com/job-101' }
  ], { limit: 10, deepAudit: false, keywordFilter: 'react' });
  assert.strictEqual(baytFilterRes.jobs.length, 1, 'Only clean Dubai FinTech React/Node role should survive Gulf portal spam & keyword filters');
  assert.strictEqual(baytFilterRes.jobs[0].classification.compensation, 'AED 20,000/mo');
  assert(Array.isArray(baytFilterRes.filteredOut) && baytFilterRes.filteredOut.length >= 6, 'Filtered items must include explicit drop reasons for Phase 1 Debugger');

  const indeedStore = require('../src/storage/store');
  const jkA = indeedStore.normalizeTrackedUrl('https://ae.indeed.com/viewjob?jk=aaa111&from=serp');
  const jkB = indeedStore.normalizeTrackedUrl('https://ae.indeed.com/viewjob?jk=bbb222&from=serp');
  assert.strictEqual(jkA, 'https://ae.indeed.com/viewjob?jk=aaa111');
  assert.notStrictEqual(jkA, jkB, 'Different Indeed jk query IDs must never collapse into one key');

  // Phase 1 Personalized 3-Bucket Classifier (Best Fit / Stretch / Filtered Out) + Persistent Merge
  const storeMod = require('../src/storage/store');
  const tmpQueueDir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'eh-phase1-'));
  const origDir = storeMod.getDataDir();
  fs.writeFileSync(path.join(tmpQueueDir, 'profile.json'), JSON.stringify(profile), 'utf8');
  fs.writeFileSync(path.join(tmpQueueDir, 'feedback.json'), '{}', 'utf8');
  fs.writeFileSync(path.join(tmpQueueDir, 'jobs.json'), '[]', 'utf8');
  fs.writeFileSync(path.join(tmpQueueDir, 'applications.json'), '[]', 'utf8');
  storeMod.setDataDir(tmpQueueDir);
  let phase1Buckets;
  try {
    phase1Buckets = await searchAgentMod.scorePortalScannedJobs([
      { portal: 'LinkedIn', pageNum: 1, title: 'Forward Deployed Engineer', company: 'Areed.ai', location: 'Dubai, UAE', url: 'https://www.linkedin.com/jobs/view/111/', freshnessHint: '2 hours ago', snippet: 'Node.js React TypeScript AI RAG' },
      { portal: 'LinkedIn', pageNum: 1, title: 'Software Development Engineer - AI', company: 'WESTAY', location: 'Dubai, UAE', url: 'https://www.linkedin.com/jobs/view/112/', freshnessHint: '5 days ago', snippet: 'Python Node.js LLM APIs' },
      { portal: 'LinkedIn', pageNum: 1, title: 'Backend & Integration Engineer', company: 'Pinnacle', location: 'Dubai, UAE', url: 'https://www.linkedin.com/jobs/view/113/', freshnessHint: '1 day ago', snippet: 'Node.js REST API PostgreSQL' },
      { portal: 'Naukrigulf', pageNum: 1, title: 'Full Stack Developer', company: 'Khansaheb Civil Engineering LLC', location: 'Dubai, UAE', url: 'https://www.naukrigulf.com/job-ks-jid-4', freshnessHint: '1 day ago', snippet: 'Node.js React full stack' },
      { portal: 'Naukrigulf', pageNum: 1, title: 'IT EXECUTIVE - NODE JS DEVELOPER', company: 'Confidential Company', location: 'Dubai, UAE', url: 'https://www.naukrigulf.com/job-nj-jid-5', freshnessHint: '1 day ago', snippet: 'Node.js Express API' },
      { portal: 'Naukrigulf', pageNum: 1, title: 'Frontend Developer/angular and TypeScript', company: 'Dicetek LLC', location: 'Dubai, UAE', url: 'https://www.naukrigulf.com/job-ang-jid-6', freshnessHint: '1 day ago', snippet: 'Angular TypeScript' },
      { portal: 'LinkedIn', pageNum: 1, title: 'Senior Backend Engineer (Node.js)', company: 'Ziina', location: 'Dubai, UAE', url: 'https://www.linkedin.com/jobs/view/222/', freshnessHint: '1 day ago', snippet: 'Node.js TypeScript PostgreSQL' },
      { portal: 'LinkedIn', pageNum: 1, title: 'Solutions Engineer - Smart Metering', company: 'EDMP', location: 'Dubai, UAE', url: 'https://www.linkedin.com/jobs/view/333/', freshnessHint: '1 hour ago', snippet: 'Smart metering hardware instrumentation' },
      { portal: 'LinkedIn', pageNum: 1, title: 'Technical Consultant - Dynamics NAV LS Retail', company: 'Etoile Group', location: 'Dubai, UAE', url: 'https://www.linkedin.com/jobs/view/334/', freshnessHint: '1 hour ago', snippet: 'Dynamics NAV LS Retail ERP' },
      { portal: 'LinkedIn', pageNum: 1, title: 'Forward Deployed Engineer - Hebrew speaking', company: 'Cloudflare', location: 'Dubai, UAE', url: 'https://www.linkedin.com/jobs/view/335/', freshnessHint: '1 hour ago', snippet: 'Hebrew speaking solutions engineer' },
      { portal: 'Naukrigulf', pageNum: 1, title: 'C++ Software Developer', company: 'Exinity', location: 'Dubai, UAE', url: 'https://www.naukrigulf.com/job-cpp-jid-1', freshnessHint: '2 days ago', snippet: 'C++ trading platform' },
      { portal: 'Naukrigulf', pageNum: 1, title: 'Liferay Full Stack Developer', company: 'Dicetek', location: 'Dubai, UAE', url: 'https://www.naukrigulf.com/job-lr-jid-2', freshnessHint: '2 days ago', snippet: 'Liferay Java portal' },
      { portal: 'Naukrigulf', pageNum: 1, title: 'Full Stack Software Developer', company: 'OldCo', location: 'Dubai, UAE', url: 'https://www.naukrigulf.com/job-old-jid-3', freshnessHint: '30+ days ago', snippet: 'Node.js React 30+ days ago' },
      { portal: 'LinkedIn', pageNum: 1, title: 'Java Spring Backend Developer', company: 'LegacyBank', location: 'Dubai, UAE', url: 'https://www.linkedin.com/jobs/view/444/', freshnessHint: '1 day ago', snippet: 'Java Spring Boot Oracle' },
      { portal: 'LinkedIn', pageNum: 1, title: 'AI Engineer (Arabic Speaker Required)', company: 'GovTech', location: 'Dubai, UAE', url: 'https://www.linkedin.com/jobs/view/555/', freshnessHint: '1 day ago', snippet: 'Arabic speaker required Python' }
    ], { limit: 20, deepAudit: false });
    assert.strictEqual(phase1Buckets.bestMatches.length, 5, 'Expected 5 Tier-1 Best Fit matches (Areed, WESTAY, Pinnacle, Khansaheb, Confidential NodeJS)');
    assert.strictEqual(phase1Buckets.bestMatches[0].company, 'Areed.ai');
    assert.strictEqual(phase1Buckets.stretchMatches.length, 2, 'Expected Senior Node.js Ziina and Angular Dicetek in Stretch bucket');
    assert(phase1Buckets.stretchMatches.some((j) => j.company === 'Ziina') && phase1Buckets.stretchMatches.some((j) => j.company === 'Dicetek LLC'));
    assert.strictEqual(phase1Buckets.filteredOut.length, 8, 'Smart Metering, Dynamics NAV, Hebrew speaking, C++, Liferay, 30+ days ago, Java, and Arabic-required roles must appear in filteredOut');

    const m1 = storeMod.mergeScannedJobs([{ portal: 'LinkedIn', pageNum: 1, title: 'FDE', company: 'Areed', url: 'https://www.linkedin.com/jobs/view/1001/' }]);
    const m2 = storeMod.mergeScannedJobs([{ portal: 'LinkedIn', pageNum: 2, title: 'AI Eng', company: 'HelpAG', url: 'https://www.linkedin.com/jobs/view/1002/' }, { portal: 'LinkedIn', pageNum: 1, title: 'FDE', company: 'Areed', url: 'https://www.linkedin.com/jobs/view/1001/' }]);
    const m3 = storeMod.mergeScannedJobs([
      { portal: 'Naukrigulf', pageNum: 1, title: 'Full-Stack Dev', company: 'Careem', url: 'https://www.naukrigulf.com/job-900' },
      { portal: 'Indeed UAE', pageNum: 1, title: 'AI Engineer', company: 'CoA', url: 'https://ae.indeed.com/viewjob?jk=ind001' },
      { portal: 'Indeed UAE', pageNum: 1, title: 'Backend Eng', company: 'CoB', url: 'https://ae.indeed.com/viewjob?jk=ind002' },
      { portal: 'Ashby', pageNum: 1, title: 'FDE', company: 'Ziina', url: 'https://jobs.ashbyhq.com/ziina/ats001' }
    ]);
    assert.strictEqual(m1.added, 1);
    assert.strictEqual(m2.added, 1);
    assert.strictEqual(m2.updated, 1);
    assert.strictEqual(m3.total, 6, 'Multi-page, Indeed ?jk=, and Direct ATS merge must preserve all 6 distinct scanned jobs');
  } finally {
    storeMod.setDataDir(origDir);
    fs.rmSync(tmpQueueDir, { recursive: true, force: true });
  }
  const baytPortalUrl = searchAgentMod.buildDynamicPortalSearches().find((p) => p.portal === 'bayt')?.url || '';
  assert(baytPortalUrl.includes('/software-developer-jobs/') && !baytPortalUrl.includes('/full-stack-developer-jobs/'), 'Bayt search URL must use verified software-developer-jobs slug');

  // Jarvis v2 prompt builders & controls unit check
  const ctrlMsgs = prompts.buildCopilotChatMessages(profile, [], 'Explain RAG', 'JD', [], { length: 'short', tone: 'warm', criticMode: 'strict' });
  assert(ctrlMsgs[0].content.includes('STRICT CRITIC MODE') && ctrlMsgs[0].content.includes('ultra-short'));
  assert.strictEqual(prompts.buildMistakeGuardMessages(profile, [], { attachedCvName: 'Old.pdf', fields: [{ label: 'Why', value: 'hi' }] }, { title: 'Careem' }).length, 2);
  const emailDraftMsgs = prompts.buildEmailDraftMessages(profile, [], { company: 'Ziina', role: 'FDE' });
  assert.strictEqual(emailDraftMsgs.length, 2);
  assert(emailDraftMsgs[0].content.includes('FIRST-PERSON'));
  assert.strictEqual(prompts.buildCompanyXRayMessages(profile, [], { title: 'Careem', text: 'Mobility' }).length, 2);
  assert.strictEqual(prompts.buildAmbientWhisperMessages(profile, [], { isGmail: true, title: 'Interview' }).length, 2);
  assert.strictEqual(prompts.buildStrictCritiqueMessages(profile, [], 'I work hard', 'HR ask').length, 2);
  assert.strictEqual(prompts.buildVoicePlanMessages('Open LinkedIn and search AI Dubai', 'LinkedIn', 'linkedin').length, 2);

  // Voiceprint Lock biometric DSP unit test (Owner Pass vs Different Voice Block)
  const vp = require('../src/ai/voiceprintEngine');
  const synthTone = (f0, harmonics, lenSec = 1.2) => {
    const N = Math.floor(16000 * lenSec);
    const out = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const t = i / 16000;
      let val = 0;
      harmonics.forEach((amp, k) => { val += amp * Math.sin(2 * Math.PI * f0 * (k + 1) * t); });
      out[i] = val * 0.25;
    }
    return out;
  };
  const ownerProfile = vp.enrollVoiceSamples([
    synthTone(125, [1.0, 0.7, 0.5, 0.35, 0.2]),
    synthTone(127, [0.95, 0.72, 0.48, 0.32, 0.22])
  ]);
  const ownerMatch = vp.verifySpeaker(synthTone(126, [0.98, 0.68, 0.52, 0.34, 0.21]), ownerProfile);
  assert.strictEqual(ownerMatch.authorized, true, 'Enrolled owner voice must pass verification');
  const imposterReject = vp.verifySpeaker(synthTone(235, [0.2, 0.4, 0.9, 1.0, 0.8]), ownerProfile);
  assert.strictEqual(imposterReject.authorized, false, 'Different voice pitch/timbre must be blocked');
  assert(vp.encodeWavPcm16(synthTone(125, [1.0], 0.4)).slice(0, 4).toString() === 'RIFF');

  const confHr = await outreach.findCompanyHrContactEmails('Confidential Company', 'https://www.naukrigulf.com/job-1', 'Full Stack Developer Dubai');
  assert.strictEqual(confHr.isConfidential, true, 'Confidential company listings must report isConfidential=true instead of scraping random recruiters');
  assert.strictEqual(confHr.verifiedEmails.length, 0);
  const emiratesHr = await outreach.findCompanyHrContactEmails('Emirates Group PJSC', 'https://emirates.com/careers', 'Apply or reach talent@emirates.com for Solutions Architect');
  assert.strictEqual(emiratesHr.isConfidential, false);
  assert.strictEqual(emiratesHr.primaryHrEmail, 'talent@emirates.com', 'Direct email mentioned in JD/page must be extracted cleanly');
  assert(emiratesHr.contactLinks.length === 3 && emiratesHr.debugTrace && emiratesHr.debugTrace.companyResolved === 'Emirates');

  const mockQ1 = prompts.buildMockInterviewMessages(profile, [], { targetCompany: 'ClearGrid', targetRole: 'AI Architect', jdText: 'Telemetry and Node.js backend', mode: 'cto' });
  assert.strictEqual(mockQ1.length, 2);
  assert(mockQ1[0].content.includes('ClearGrid') && mockQ1[0].content.includes('question'));
  const mockGrade = prompts.buildMockInterviewMessages(profile, [], { targetCompany: 'ClearGrid', targetRole: 'AI Architect', mode: 'cto', userAnswer: 'I built SQLite WAL sync for 500 vehicles.' });
  assert(mockGrade[0].content.includes('scoreOutOf10') && mockGrade[1].content.includes('500 vehicles'));
  const dmMsgs = prompts.buildLinkedInDmMessages(profile, [], { recipientName: 'Mohamed Rafeek, CHRP', recipientHeadline: 'Technical Recruiter | IT Talent Acquisition | UAE' });
  assert.strictEqual(dmMsgs.length, 2);
  assert(dmMsgs[1].content.includes('Mohamed Rafeek') && dmMsgs[0].content.includes('FIRST-PERSON'));
  assert.strictEqual(prompts.COPILOT_TOOLS.length >= 16, true);
  const eqChat = prompts.buildCopilotChatMessages(profile, [], 'I have self-doubt', 'Active page', [], {}, { queuedCount: 46, bestCount: 10, appliedCount: 106, pendingHrCount: 70, interviewCount: 2, interviewList: 'ClearGrid [Interview]' });
  assert(eqChat[0].content.includes('EMOTIONAL INTELLIGENCE') && eqChat[0].content.includes('Istikhara') && eqChat[0].content.includes('ClearGrid [Interview]'));
  assert.strictEqual(typeof require('../src/ai/ollamaClient').pullModel, 'function');

  const liPostsCheck = await searchAgentMod.scorePortalScannedJobs([
    { portal: 'LinkedIn Post', isHiringPost: true, posterName: 'Sara Ali', posterUrl: 'https://www.linkedin.com/in/sara-ali', mentionedEmails: ['talent@uaetech.ai'], title: 'Tech / AI Hiring Post (Hiring Post)', company: 'Sara Ali', location: 'Abu Dhabi', url: 'https://www.linkedin.com/feed/update/urn:li:activity:123/', freshnessHint: '2h', snippet: 'We are hiring an AI Engineer with Node.js & RAG in Abu Dhabi. Send CV to talent@uaetech.ai' },
    { portal: 'LinkedIn Post', isHiringPost: true, posterName: 'SalesMgr', posterUrl: 'https://www.linkedin.com/in/salesmgr', title: 'Tech / AI Hiring Post (Hiring Post)', company: 'SalesMgr', location: 'Dubai', url: 'https://www.linkedin.com/feed/update/urn:li:activity:124/', freshnessHint: '1h', snippet: 'Hiring Senior Real Estate Broker and Property Sales Agent in Dubai' }
  ], { limit: 10, deepAudit: false });
  assert.strictEqual(liPostsCheck.jobs.length, 1, 'Relevant tech hiring post must pass while non-tech sales post is filtered');
  assert.strictEqual(liPostsCheck.jobs[0].classification.hiringReality, 'Direct Hiring Post ✓');
  assert.strictEqual(liPostsCheck.jobs[0].classification.mentionedEmails[0], 'talent@uaetech.ai');
  console.log('[PASS] Unit tests (CircuitBreaker, RAG + Q&A, Traps, ATS, ChatHistory, Jarvis Prompts, MockInterview, Voiceprint Lock, Sniper Classification, Autofill, Digest, Outreach, ResumeHTML).');

  // 3. Verify HTML asset links exist
  const html = fs.readFileSync(path.join(ROOT, 'src/renderer/index.html'), 'utf8');
  assert(html.includes('href="./styles.css"'));
  assert(html.includes('href="./tailwind.css"'));
  assert(html.includes('id="cmdPaletteBackdrop"'));
  assert(fs.existsSync(path.join(ROOT, 'src/renderer/tailwind.css')));
  assert(html.includes('src="./markdownLite.js"'));
  assert(html.includes('src="./autofillEngine.js"'));
  assert(html.includes('src="./portalBridge.js"'));
  assert(html.includes('src="./app.js"'));
  assert(html.includes('id="splitResizer"') && html.includes('id="generatedPdfSelect"') && html.includes('id="telemetryGrid"') && html.includes('id="atsCoverageCard"') && html.includes('id="scanListBtn"') && html.includes('id="customBoardsInput"') && html.includes('id="step-btn-posts"') && html.includes('id="scanLiPostsTopBtn"'));
  assert(html.includes('id="wv-gmail"') && html.includes('id="jarvisWhisperBar"') && html.includes('id="morningMissionBtn"') && html.includes('id="mistakeGuardBox"') && html.includes('id="aiControlBar"') && html.includes('id="jarvisVoicePill"') && html.includes('id="ambientEyesPill"') && html.includes('id="micCmdBtn"') && html.includes('id="voiceLockPill"') && html.includes('id="radarLocationSelect"') && html.includes('id="radarFreshnessSelect"') && html.includes('id="radarKeywordInput"') && html.includes('id="sweepPortalsToggle"') && html.includes('id="dailyGoalBar"') && html.includes('id="dailyAppliedCount"') && html.includes('id="dailyOutreachCount"') && html.includes('id="guidedStepperBar"') && html.includes('id="step-btn-0"') && html.includes('id="step-btn-3"') && html.includes('id="step-btn-4"') && html.includes('id="activeMissionBanner"') && html.includes('id="contextActionCard"') && html.includes('id="moreToolsPopover"') && html.includes('id="sub-jobs"') && html.includes('id="subpanel-jobs"') && html.includes('id="jobsFeed"') && html.includes('id="page-interview"') && html.includes('id="nav-interview"') && html.includes('id="pastedJdInput"') && html.includes('id="scanPastedJdBtn"') && html.includes('id="pullVisionBtn"') && html.includes('id="pull14bBtn"') && html.includes('id="draftDmAttachTopBtn"') && html.includes('id="quranHopeBar"') && html.includes('id="chatToolsDrawer"') && html.includes('id="chatToolsToggleBtn"'));
  const appJsSrc = fs.readFileSync(path.join(ROOT, 'src/renderer/app.js'), 'utf8');
  assert(!/on(?:click|change)="[^"]*\$\{JSON\.stringify\(/i.test(appJsSrc), 'HTML attributes must use attrJson() instead of raw JSON.stringify');
  assert(fs.existsSync(path.join(ROOT, 'build/icon.png')) && fs.existsSync(path.join(ROOT, 'build/icon.ico')), 'Custom logo PNG and ICO must exist in build/');
  console.log('[PASS] Renderer HTML, script references & custom app icons verified.');

  // 4. Optional live integration check (--live)
  if (process.argv.includes('--live')) {
    const ollamaClient = require('../src/ai/ollamaClient');
    const health = await ollamaClient.checkHealth();
    assert.strictEqual(health.online, true, 'Ollama must be running for --live test');
    const syncRes = await ragEngine.syncRagIndex({ force: true });
    assert(syncRes.embeddedCount > 0, 'Expected nomic-embed-text to embed profile chunks');
    const ret = await ragEngine.retrieve('3-layer circuit breaker and multi-model routing', 3);
    assert.strictEqual(ret.mode, 'vector-cosine');
    assert(ret.results.length > 0 && ret.results[0].score > 0.3);
    console.log(`[PASS] Live Ollama RAG verified: ${syncRes.embeddedCount}/${syncRes.totalChunks} chunks via ${syncRes.embedModel}.`);

    const searchAgent = require('../src/services/jobSearchAgent');
    const disc = await searchAgent.discoverDailyOpportunities('Find today companies to apply in Dubai');
    assert(Array.isArray(disc.jobs) && disc.jobs.length > 0 && disc.jobs.length <= 16, 'Expected Sniper Mode Top <= 16 board-classified picks');
    assert(disc.jobs[0].boardGroup && disc.jobs[0].actionLane && disc.boardCounts && disc.boardCounts.All === disc.jobs.length);
    assert(disc.jobs[0].classification && disc.jobs[0].classification.whyYouWin && disc.jobs[0].classification.warmContacts.length === 2);
    assert(disc.portalSearches.length >= 4);
    console.log(`[PASS] Live Board-Classified Sniper + AI Deep-JD Discovery verified: ${disc.jobs.length} picks (${disc.aiVerifiedCount} AI-audited, rejected ${disc.aiRejectedCount}, boards: ${JSON.stringify(disc.boardCounts)}, top: "${disc.jobs[0].company} - ${disc.jobs[0].title}" Odds ${disc.jobs[0].probabilityScore}%).`);

    const plan = await outreach.buildPostApplyPlan({ company: 'UptimeAI', role: 'Solutions Engineer', followUpAt: '2026-12-20' }, 'Industrial AI reliability team hiring@uptimeai.com');
    assert(plan.connectionNote.length > 20);
    assert(plan.contactLinks.length === 3);
    console.log(`[PASS] Live Post-Apply Outreach Coach verified (${plan.connectionNote.length} chars).`);

    // Upgrade #1 live verification: Ollama native tool calling with qwen2.5:7b
    const toolMsgs = prompts.buildCopilotChatMessages(profile, [], 'Please score the open job tab right now using your tool.', 'UptimeAI Solutions Engineer Dubai');
    const toolRes = await ollamaClient.chatStream(toolMsgs, {
      tools: prompts.COPILOT_TOOLS,
      numCtx: 2048,
      numPredict: 200,
      temperature: 0.1
    });
    assert(Array.isArray(toolRes.toolCalls) && toolRes.toolCalls.length > 0, `Expected native Ollama tool_calls, got text: ${toolRes.text}`);
    console.log(`[PASS] Live Ollama Tool-Calling verified: ${toolRes.toolCalls.map((t) => t.function?.name).join(', ')}.`);

    // Jarvis v2 live checks: Mistake Guard + Strict Critique + Gmail Whisper + Company X-Ray
    const mgMsgs = prompts.buildMistakeGuardMessages(
      profile,
      ret.results,
      { attachedCvName: 'Mohamed_OldOtherCo.pdf', fields: [{ label: 'Why Careem AI?', value: 'Yes I know Python' }] },
      { title: 'Careem - Forward Deployed Engineer (Dubai)', url: 'https://careem.com/apply', text: 'Need production RAG & Dubai on-site presence.' }
    );
    const mgRes = await ollamaClient.chatOnce(mgMsgs, { numCtx: 2048, numPredict: 320, temperature: 0.1 });
    const mgParsed = prompts.parseJsonSafely(mgRes.text);
    assert(mgParsed && ['Caution', 'Stop'].includes(mgParsed.overallRisk) && Array.isArray(mgParsed.alerts) && mgParsed.alerts.length > 0);
    console.log(`[PASS] Live Mistake Guard verified: risk="${mgParsed.overallRisk}" (${mgParsed.alerts.length} alerts caught).`);

    const xrayMsgs = prompts.buildCompanyXRayMessages(profile, ret.results, { title: 'Ziina - AI Solutions Engineer', text: 'Fintech payment platform in Dubai scaling merchant onboarding & fraud checks.' });
    const xrayRes = await ollamaClient.chatOnce(xrayMsgs, { numCtx: 2048, numPredict: 320, temperature: 0.15 });
    const xrayParsed = prompts.parseJsonSafely(xrayRes.text);
    assert(xrayParsed && xrayParsed.killerStory && Array.isArray(xrayParsed.smartQuestions) && xrayParsed.smartQuestions.length >= 2);
    console.log(`[PASS] Live Company X-Ray verified for "${xrayParsed.companyName}".`);

    const gmailWhisperMsgs = prompts.buildAmbientWhisperMessages(profile, ret.results, {
      isGmail: true,
      url: 'https://mail.google.com/mail/u/0/#inbox/abc',
      title: 'Interview Invitation - Ziina Engineering',
      text: 'Subject: Interview Invitation - Ziina\nHi Alex, we would like to schedule a technical call Thursday at 2pm GST. Please confirm your notice period.'
    });
    const gwRes = await ollamaClient.chatOnce(gmailWhisperMsgs, { numCtx: 2048, numPredict: 200, temperature: 0.1 });
    const gwParsed = prompts.parseJsonSafely(gwRes.text);
    assert(gwParsed && gwParsed.kind === 'gmail' && gwParsed.whisper);
    console.log(`[PASS] Live Gmail Ambient Whisper verified: "${gwParsed.whisper.slice(0, 70)}..."`);

    const critMsgs = prompts.buildStrictCritiqueMessages(profile, ret.results, 'I am hardworking and fast learner.', 'Why hire you with 2.5 years experience?');
    const critRes = await ollamaClient.chatOnce(critMsgs, { numCtx: 2048, numPredict: 320, temperature: 0.2 });
    assert(critRes.text.length > 80);
    console.log(`[PASS] Live Strict Critique Mentor verified (${critRes.text.length} chars).`);

    // Offline whisper-cli.exe execution check
    const whisperEng = require('../src/ai/whisperEngine');
    const wStat = whisperEng.getWhisperStatus();
    assert.strictEqual(wStat.ready, true, 'Expected vendor/whisper binary + model');
    const txtOut = await whisperEng.transcribeSamples(new Float32Array(16000));
    assert.strictEqual(typeof txtOut, 'string');
    console.log(`[PASS] Live Offline Whisper binary execution verified (whisper-cli.exe + ${wStat.modelName}).`);

    // Multi-step Live Voice Action Planner check
    const planMsgs = prompts.buildVoicePlanMessages('Open LinkedIn, search AI Solutions Engineer in Dubai, and scan top 3', 'LinkedIn Home', 'linkedin');
    const planRes = await ollamaClient.chatOnce(planMsgs, { numCtx: 2048, numPredict: 260, temperature: 0.05 });
    const voicePlan = prompts.parseJsonSafely(planRes.text);
    assert(voicePlan && voicePlan.understood === true && Array.isArray(voicePlan.steps) && voicePlan.steps.length >= 2);
    assert(voicePlan.steps.some((s) => s.action === 'search_portal') && voicePlan.steps.some((s) => s.action === 'scan_list'));
    console.log(`[PASS] Live Multi-Step Voice Planner verified (${voicePlan.steps.length} steps: ${voicePlan.steps.map((s) => s.action).join(' -> ')}).`);
  }
}

run().catch((err) => {
  console.error('[FAIL]', err);
  process.exit(1);
});
