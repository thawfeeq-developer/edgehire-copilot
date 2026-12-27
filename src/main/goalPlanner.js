const store = require('../storage/store');
const learningEngine = require('../services/learningEngine');
const { invokeJsonWithRetry } = require('./jsonGuard');

const GOAL_ALLOWED_ACTIONS = [
  'scan_portal_page',
  'discover_jobs',
  'run_sniper_batch',
  'apply_bundle_next',
  'analyze_open_page',
  'tailor_resume',
  'generate_solution_brief',
  'autofill_open_form',
  'check_form_mistakes',
  'find_contacts',
  'run_hr_blitz',
  'scan_gmail_replies',
  'fill_linkedin_dm',
  'navigate_app',
  'finish'
];

function sanitizeGoalStep(parsed = {}) {
  const safeAction = GOAL_ALLOWED_ACTIONS.includes(parsed.action) ? parsed.action : 'finish';
  return {
    thought: String(parsed.thought || 'Evaluating next best step.').trim(),
    action: safeAction,
    args: (parsed.args && typeof parsed.args === 'object' && !Array.isArray(parsed.args)) ? parsed.args : {},
    done: Boolean(parsed.done) || safeAction === 'finish',
    finalSummary: String(parsed.finalSummary || '').trim()
  };
}

async function thinkNextMove({ autonomyMode = 'autoprep', useAi = false, options = {} } = {}) {
  const plan = learningEngine.computeNextBestMove({ autonomyMode });
  if (!useAi) return plan;
  const profile = store.getProfile();
  const msgs = [
    {
      role: 'system',
      content: `You are EdgeHire's autonomous career strategist for ${profile.name} (~3 years Dubai AI/Full-Stack). Using ONLY the verified live pipeline data below, write a sharp, honest 1-2 sentence opinion ("thought") explaining why the recommended next action matters right now. Return ONLY valid JSON: {"thought":"...","headline":"short max 8 words"}.`
    },
    {
      role: 'user',
      content: `AUTONOMY MODE: ${autonomyMode}\nRECOMMENDED ACTION: ${plan.actionLabel} — ${plan.headline}\n${learningEngine.formatOutcomeMemoryForPrompt(plan.insights)}\nQUEUE: ${plan.insights.pipeline.activeQueueCount} saved (${plan.insights.pipeline.applyWinnersCount} APPLY, ${plan.insights.pipeline.unscannedCount} unscanned, ${plan.insights.pipeline.retryCount} retry, ${plan.insights.pipeline.pendingHrCount} pending HR).`
    }
  ];
  const res = await invokeJsonWithRetry(msgs, {
    model: options.model,
    preferCloud: Boolean(options.preferCloud),
    geminiKey: options.geminiKey,
    priority: 'background',
    numCtx: 1536,
    numPredict: 180,
    timeoutMs: 12000,
    temperature: 0.25,
    retryLocalOnParseFail: false
  });
  if (res.ok && res.parsed?.thought && String(res.parsed.thought).trim().length > 15) {
    plan.thought = String(res.parsed.thought).trim();
    plan.aiRefined = true;
    if (res.parsed?.headline && String(res.parsed.headline).trim().length > 4) {
      plan.headline = String(res.parsed.headline).trim().slice(0, 72);
    }
  }
  return plan;
}

async function planGoalStep({ goal = '', stepsHistory = [], activePageSummary = '', autonomyMode = 'autoprep', requestId = '', options = {} } = {}) {
  const ins = learningEngine.computeOutcomeInsights();
  const nextMove = learningEngine.computeNextBestMove({ autonomyMode });
  const histLines = (stepsHistory || [])
    .map((s, i) => `Step ${i + 1}: action=${s.action} | thought="${s.thought}" | observation="${String(s.observation || '').slice(0, 220)}"`)
    .join('\n');

  const msgs = [
    {
      role: 'system',
      content: `You are EdgeHire's autonomous ReAct Goal Planner for Mohamed Thawfeeq M (~3 yrs Dubai AI/Full-Stack).
Plan ONE concrete next step at a time to achieve the USER GOAL cleanly without repeating completed actions.
ALLOWED ACTIONS (pick ONLY one exact string):
- "scan_portal_page": scan & save jobs on the active portal tab
- "discover_jobs": fetch fresh 24h-7d Direct ATS roles (Ashby/Greenhouse/SmartRecruiters)
- "run_sniper_batch": open & audit unscanned/retry saved jobs, removing non-fits & already-applied duplicates
- "apply_bundle_next": run 1-Click Full Apply Bundle on the top unapplied APPLY winner (Open -> Fit -> Tailor CV -> Brief if 85%+ -> Autofill -> Draft HR outreach; pauses BEFORE Submit)
- "analyze_open_page": score the JD currently open on screen
- "tailor_resume": tailor single-page PDF CV to open job
- "generate_solution_brief": generate Week-1 Solution Brief PDF for open job
- "autofill_open_form": smart-autofill visible application form
- "check_form_mistakes": audit filled form fields before submit
- "find_contacts": search LinkedIn hiring team for open company
- "run_hr_blitz": scan HR emails for top 10 pending applications
- "scan_gmail_replies": check Gmail inbox for replies & update CRM
- "fill_linkedin_dm": draft LinkedIn DM + attach CV on open messaging tab (does NOT click Send)
- "navigate_app": switch page/portal (args: {"page":"portals|saved|digest|interview|resume|settings","portal":"linkedin|naukrigulf|bayt|indeed|gmail"})
- "finish": goal complete or needs human Submit/Send approval

CRITICAL SAFETY RULE: NEVER claim to have clicked Submit or Send externally — always finish before final human Submit/Send.
Return ONLY valid JSON: {"thought":"1 concise honest sentence explaining why this step","action":"<allowed_action>","args":{},"done":false,"finalSummary":""}.`
    },
    {
      role: 'user',
      content: `USER GOAL: ${String(goal || '').slice(0, 600)}
AUTONOMY MODE: ${autonomyMode}
LIVE PIPELINE: Saved=${ins.pipeline.activeQueueCount} (APPLY=${ins.pipeline.applyWinnersCount}, Unscanned=${ins.pipeline.unscannedCount}, Retry=${ins.pipeline.retryCount}) | Pending HR=${ins.pipeline.pendingHrCount} | Interviews=${ins.totalInterviews} | Reply Rate=${ins.baselineRatePct}%
BRAIN SUGGESTION: ${nextMove.headline}
ACTIVE TAB: ${String(activePageSummary || 'None').slice(0, 600)}
STEPS TAKEN SO FAR:
${histLines || '(none yet)'}`
    }
  ];

  const guarded = await invokeJsonWithRetry(msgs, {
    requestId: requestId || undefined,
    model: options.model,
    preferCloud: Boolean(options.preferCloud),
    geminiKey: options.geminiKey,
    numCtx: 3072,
    numPredict: 360,
    timeoutMs: 35000,
    temperature: 0.15
  });

  if (!guarded.ok) {
    return {
      thought: 'Could not parse planner step cleanly — summarizing current state safely.',
      action: 'finish',
      args: {},
      done: true,
      finalSummary: 'Stopped planner because the step JSON was invalid. Try again or run a single action directly.',
      model: guarded.result?.model || 'fallback',
      provider: guarded.result?.provider || 'fallback'
    };
  }
  return {
    ...sanitizeGoalStep(guarded.parsed),
    model: guarded.result?.model,
    provider: guarded.result?.provider
  };
}

module.exports = {
  GOAL_ALLOWED_ACTIONS,
  sanitizeGoalStep,
  thinkNextMove,
  planGoalStep
};
