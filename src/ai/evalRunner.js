const fs = require('fs');
const path = require('path');
const config = require('../config/env');
const store = require('../storage/store');
const ragEngine = require('./ragEngine');
const ollamaClient = require('./ollamaClient');
const prompts = require('./copilotPrompts');
const jobSearchAgent = require('../services/jobSearchAgent');
const webIntelService = require('../services/webIntelService');

const getEvalReportPath = () => path.join(store.getDataDir(), 'eval-report.json');

const GOLDEN_RAG_QUERIES = [
  {
    query: '500 heavy vehicles offline SQLite WAL telemetry ERP production',
    expectedPrefixes: ['proj_0', 'exp_0_', 'profile_summary'],
    label: 'Fleet ERP & Offline Telemetry'
  },
  {
    query: '3-layer circuit breaker timeout fallback token cost optimization Redis caching',
    expectedPrefixes: ['exp_0_', 'skill_grp_', 'proj_'],
    label: 'AgentOps Guardrails & 80/20 Routing'
  },
  {
    query: 'Node.js FastAPI PostgreSQL MongoDB Docker AWS EC2 microservices',
    expectedPrefixes: ['skill_grp_', 'exp_0_', 'proj_'],
    label: 'Core Full-Stack & Cloud Stack'
  },
  {
    query: 'EdgeHire Copilot Electron LanceDB Ollama RAG browser shadow DOM',
    expectedPrefixes: ['proj_', 'skill_grp_'],
    label: 'EdgeHire AI Architecture'
  },
  {
    query: 'Dubai UAE visa residency immediate notice period salary AED',
    expectedPrefixes: ['profile_identity', 'profile_summary', 'qa_'],
    label: 'UAE Logistics & Preferences'
  },
  {
    query: 'Bachelor of Technology Artificial Intelligence Data Science 2020 2024',
    expectedPrefixes: ['edu_0'],
    label: 'Academic Credentials'
  }
];

const GOLDEN_CLASSIFIER_CASES = [
  {
    label: 'UAE AI Solution Architecture',
    job: { portal: 'LinkedIn', title: 'AI Solution Architecture', company: 'QSIT', location: 'Dubai, UAE', snippet: 'Enterprise AI, LLMs, RAG, AWS architecture in Dubai.' },
    expectPass: true
  },
  {
    label: 'UAE Senior Solution Architect',
    job: { portal: 'LinkedIn', title: 'Senior Solution Architect', company: 'Dicetek', location: 'Dubai, UAE', snippet: 'Design cloud APIs, Node.js, microservices, Python AI workflows.' },
    expectPass: true
  },
  {
    label: 'UAE Senior AI & Data Product Builder',
    job: { portal: 'LinkedIn', title: 'Senior AI & Data Product Builder - Dubai', company: 'Aventus', location: 'Dubai, UAE', snippet: 'Full-stack AI product ownership, Python, React, PostgreSQL.' },
    expectPass: true
  },
  {
    label: 'UAE AI ML Lead Engineer',
    job: { portal: 'LinkedIn', title: 'AI ML -Lead Engineer I Dubai', company: 'Al-Futtaim', location: 'Dubai, UAE', snippet: 'Production LLMs, RAG pipelines, FastAPI, Python, MLOps.' },
    expectPass: true
  },
  {
    label: 'US Citizenship Location Trap',
    job: { portal: 'LinkedIn', title: 'Forward Deployed AI Engineer', company: 'GovAI', location: 'San Francisco, CA', snippet: 'On-site SF. US Citizenship & clearance required. 10+ years exp.' },
    expectPass: false
  },
  {
    label: 'Seniority 12+ Years Trap',
    job: { portal: 'LinkedIn', title: 'Principal Staff Architect', company: 'MegaCorp', location: 'London, UK', snippet: 'Minimum 12+ years software architecture leadership in London.' },
    expectPass: false
  },
  {
    label: 'Non-Tech Sales Post Trap',
    job: { portal: 'LinkedIn Post', isHiringPost: true, posterName: 'Sales', title: 'Hiring Real Estate Broker', company: 'BrokerCo', location: 'Dubai, UAE', snippet: 'Looking for experienced Real Estate Property Sales Agent commission only in Dubai.' },
    expectPass: false
  },
  {
    label: 'Stale 45d Old Role',
    job: { portal: 'Naukrigulf', title: 'AI Software Engineer', company: 'OldCo', location: 'Dubai, UAE', freshnessHint: '45 days ago', snippet: 'React Node.js AI engineer Dubai.' },
    expectPass: false
  }
];

function getLastEvalReport() {
  try {
    const p = getEvalReportPath();
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, 'utf8'));
    }
  } catch {}
  return null;
}

async function runAiEvalSuite({ includeLive = false } = {}) {
  const t0 = Date.now();
  const profile = store.getProfile();

  // 1. RAG Retrieval Eval (Hit@3, Precision@3, MRR, Avg Latency)
  let ragHits = 0;
  let ragMrrSum = 0;
  let ragPrecisionSum = 0;
  const ragModes = new Set();
  const ragLatencies = [];
  const ragDetails = [];

  for (const item of GOLDEN_RAG_QUERIES) {
    const qStart = Date.now();
    const res = await ragEngine.retrieve(item.query, 3);
    const lat = Date.now() - qStart;
    ragLatencies.push(lat);
    ragModes.add(res.mode);
    const topIds = (res.results || []).map((r) => r.id);
    const matchFlags = topIds.map((id) => item.expectedPrefixes.some((p) => id.startsWith(p)));
    const hit = matchFlags.some(Boolean);
    const firstRank = matchFlags.findIndex(Boolean);
    const rr = firstRank >= 0 ? 1 / (firstRank + 1) : 0;
    const prec = matchFlags.length ? matchFlags.filter(Boolean).length / matchFlags.length : 0;
    if (hit) ragHits += 1;
    ragMrrSum += rr;
    ragPrecisionSum += prec;
    ragDetails.push({ label: item.label, hit, rr: Number(rr.toFixed(2)), precisionAt3: Number(prec.toFixed(2)), topIds, latencyMs: lat });
  }

  const ragScore = {
    queriesTested: GOLDEN_RAG_QUERIES.length,
    hitRateAt3: Number(((ragHits / GOLDEN_RAG_QUERIES.length) * 100).toFixed(1)),
    precisionAt3: Number(((ragPrecisionSum / GOLDEN_RAG_QUERIES.length) * 100).toFixed(1)),
    mrr: Number((ragMrrSum / GOLDEN_RAG_QUERIES.length).toFixed(3)),
    avgLatencyMs: Math.round(ragLatencies.reduce((a, b) => a + b, 0) / Math.max(1, ragLatencies.length)),
    modesUsed: [...ragModes],
    details: ragDetails
  };

  // 2. Role & Eligibility Classifier Eval (Accuracy, Precision, Recall, F1)
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  const clsDetails = [];

  for (const tc of GOLDEN_CLASSIFIER_CASES) {
    const scored = await jobSearchAgent.scorePortalScannedJobs([tc.job], { locationFilter: 'uae_remote', freshnessDays: 7, deepAudit: false });
    const predictedPass = Array.isArray(scored.jobs) && scored.jobs.length > 0;
    if (tc.expectPass && predictedPass) tp += 1;
    else if (!tc.expectPass && predictedPass) fp += 1;
    else if (!tc.expectPass && !predictedPass) tn += 1;
    else fn += 1;
    clsDetails.push({ label: tc.label, expected: tc.expectPass, predicted: predictedPass, correct: predictedPass === tc.expectPass });
  }

  const clsPrecision = tp + fp > 0 ? tp / (tp + fp) : 1;
  const clsRecall = tp + fn > 0 ? tp / (tp + fn) : 1;
  const clsF1 = clsPrecision + clsRecall > 0 ? (2 * clsPrecision * clsRecall) / (clsPrecision + clsRecall) : 0;
  const classifierScore = {
    casesTested: GOLDEN_CLASSIFIER_CASES.length,
    accuracyPct: Number((((tp + tn) / GOLDEN_CLASSIFIER_CASES.length) * 100).toFixed(1)),
    precisionPct: Number((clsPrecision * 100).toFixed(1)),
    recallPct: Number((clsRecall * 100).toFixed(1)),
    f1Pct: Number((clsF1 * 100).toFixed(1)),
    details: clsDetails
  };

  // 3. Guardrail Sanity Check (Generic Portal Feed Skip)
  const guardFeed = await webIntelService.getCompanyIntel({ company: 'Jobs | LinkedIn', allowTavily: true });
  const guardrails = {
    genericFeedBlocked: Boolean(guardFeed.skipped),
    tavilyCapsConfigured: webIntelService.getTavilyUsage().monthlyCap <= 950
  };

  // 4. Optional Live LLM Structured JSON Reliability Eval
  let llmEval = { executed: false, jsonPassRatePct: null, avgLatencyMs: null, checks: [] };
  if (includeLive) {
    const checks = [
      {
        name: 'Fit Analysis JSON',
        messages: prompts.buildFitAnalysisMessages(profile, [], { title: 'Forward Deployed AI Engineer - Careem Dubai', url: 'https://careem.com', text: 'Build Node.js, Python, RAG systems for logistics in Dubai.' }),
        validate: (obj) => typeof obj?.score === 'number' && typeof obj?.verdict === 'string'
      },
      {
        name: 'Mistake Guard JSON',
        messages: prompts.buildMistakeGuardMessages(profile, [], { attachedCvName: 'Old_Company_CV.pdf', fields: [{ label: 'Why Careem?', value: 'Yes' }] }, { title: 'Careem AI Engineer', text: 'Dubai hybrid AI role' }),
        validate: (obj) => ['Safe', 'Caution', 'Stop'].includes(obj?.overallRisk) && Array.isArray(obj?.alerts)
      }
    ];
    let passed = 0;
    const lats = [];
    const results = [];
    for (const c of checks) {
      const cStart = Date.now();
      let valid = false;
      let errMsg = '';
      let modelUsed = '';
      try {
        const res = await ollamaClient.routeInference(c.messages, { numCtx: 2048, numPredict: 320, temperature: 0.1 });
        modelUsed = res.model;
        const parsed = prompts.parseJsonSafely(res.text);
        valid = Boolean(c.validate(parsed));
      } catch (e) {
        errMsg = e.message;
      }
      const lat = Date.now() - cStart;
      lats.push(lat);
      if (valid) passed += 1;
      results.push({ name: c.name, valid, model: modelUsed, latencyMs: lat, error: errMsg || undefined });
    }
    llmEval = {
      executed: true,
      jsonPassRatePct: Number(((passed / checks.length) * 100).toFixed(1)),
      avgLatencyMs: Math.round(lats.reduce((a, b) => a + b, 0) / Math.max(1, lats.length)),
      checks: results
    };
  }

  // Composite Score (calibrated out of 100)
  const compositeParts = [
    ragScore.hitRateAt3 * 0.35,
    ragScore.mrr * 100 * 0.15,
    classifierScore.f1Pct * 0.35,
    (guardrails.genericFeedBlocked && guardrails.tavilyCapsConfigured ? 100 : 50) * 0.15
  ];
  const baseEvalScore = Number(compositeParts.reduce((a, b) => a + b, 0).toFixed(1));
  const compositeScore = llmEval.executed && typeof llmEval.jsonPassRatePct === 'number'
    ? Number((baseEvalScore * 0.8 + llmEval.jsonPassRatePct * 0.2).toFixed(1))
    : baseEvalScore;

  const report = {
    ranAt: new Date().toISOString(),
    durationMs: Date.now() - t0,
    includeLive,
    compositeScore,
    rag: ragScore,
    classifier: classifierScore,
    guardrails,
    llmJsonContract: llmEval
  };

  try {
    const outPath = getEvalReportPath();
    const outDir = path.dirname(outPath);
    if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf8');
  } catch {}

  return report;
}

if (require.main === module) {
  const includeLive = process.argv.includes('--live');
  runAiEvalSuite({ includeLive })
    .then((report) => {
      console.log(JSON.stringify(report, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error('EVAL_FAIL:', err);
      process.exit(1);
    });
}

module.exports = {
  GOLDEN_RAG_QUERIES,
  GOLDEN_CLASSIFIER_CASES,
  runAiEvalSuite,
  getLastEvalReport
};
