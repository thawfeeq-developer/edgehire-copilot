const { app, BrowserWindow, ipcMain, Menu, shell, session, webContents, clipboard, net, dialog } = require('electron');
const fs = require('fs');
const https = require('https');
const path = require('path');
const store = require('../storage/store');
const ollamaClient = require('../ai/ollamaClient');
const ragEngine = require('../ai/ragEngine');
const prompts = require('../ai/copilotPrompts');
const jobDigestService = require('../services/jobDigestService');
const jobSearchAgent = require('../services/jobSearchAgent');
const outreachAgent = require('../services/outreachAgent');
const learningEngine = require('../services/learningEngine');
const { invokeJsonWithRetry } = require('./jsonGuard');
const goalPlanner = require('./goalPlanner');
const resumePdfService = require('../services/resumePdfService');
const webIntelService = require('../services/webIntelService');
const ttsService = require('../ai/ttsService');
const evalRunner = require('../ai/evalRunner');
const playwrightFormAgent = require('../services/playwrightFormAgent');
const voiceprintEngine = require('../ai/voiceprintEngine');
const whisperEngine = require('../ai/whisperEngine');

const CHROME_VERSION = process.versions.chrome || '136.0.0.0';
const CHROME_UA = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME_VERSION} Safari/537.36`;
app.userAgentFallback = CHROME_UA;

const OAUTH_HOST_REGEX = /(accounts\.google\.|appleid\.apple\.|login\.microsoftonline\.|login\.live\.|github\.com\/login|api\.linkedin\.com\/oauth|linkedin\.com\/(?:uas|checkpoint|oauth)|secure\.indeed\.com\/|naukrigulf\.com\/.*login|bayt\.com\/en\/login)/i;

let mainWindow = null;

const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function configurePortalSession() {
  for (const ses of [session.fromPartition('persist:portals'), session.defaultSession]) {
    if (!ses) continue;
    ses.setUserAgent(CHROME_UA);
    ses.webRequest.onBeforeSendHeaders((details, callback) => {
      const headers = { ...details.requestHeaders, 'User-Agent': CHROME_UA };
      callback({ requestHeaders: headers });
    });
  }
}

// Route job Apply popups directly into the Copilot workspace instead of a naked popup window
app.on('web-contents-created', (_, contents) => {
  if (contents.getType() !== 'webview') return;
  contents.setWindowOpenHandler(({ url }) => {
    if (!url || OAUTH_HOST_REGEX.test(url)) {
      return { action: 'allow' };
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('portal:openTabUrl', url);
    }
    return { action: 'deny' };
  });
});

function createWindow() {
  if (process.platform === 'win32') {
    app.setAppUserModelId('com.mthawfeeq.edgehire-copilot');
  }
  const icoCandidates = [
    path.join(process.resourcesPath || '', 'build', 'icon.ico'),
    path.resolve(__dirname, '../../build/icon.ico')
  ];
  const pngCandidates = [
    path.join(process.resourcesPath || '', 'build', 'icon.png'),
    path.resolve(__dirname, '../../build/icon.png')
  ];
  const windowIcon = process.platform === 'win32'
    ? (icoCandidates.find((p) => fs.existsSync(p)) || pngCandidates.find((p) => fs.existsSync(p)))
    : pngCandidates.find((p) => fs.existsSync(p));

  configurePortalSession();
  mainWindow = new BrowserWindow({
    width: 1460,
    height: 920,
    minWidth: 1120,
    minHeight: 720,
    title: 'EdgeHire Copilot — Local AI Career Workspace',
    icon: windowIcon,
    backgroundColor: '#0b101b',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true
    }
  });

  Menu.setApplicationMenu(null);
  const reactDistEntry = path.join(__dirname, '../../dist-renderer/index.html');
  mainWindow.loadFile(fs.existsSync(reactDistEntry) ? reactDistEntry : path.join(__dirname, '../renderer/index.html'));

  // Open external popup links cleanly inside default OS browser only when requested
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

// ===== IPC HANDLERS =====
ipcMain.handle('ai:health', async () => {
  return ollamaClient.checkHealth();
});

ipcMain.handle('rag:sync', async (_, force = false) => {
  return ragEngine.syncRagIndex({ force: Boolean(force) });
});

ipcMain.handle('rag:status', async () => {
  const index = store.getRagIndex();
  return {
    model: index.model || '',
    updatedAt: index.updatedAt || null,
    totalChunks: (index.chunks || []).length,
    embeddedCount: (index.chunks || []).filter((c) => Array.isArray(c.embedding)).length,
    chunks: (index.chunks || []).map(({ id, title, text, embedding }) => ({
      id,
      title,
      text,
      hasVector: Array.isArray(embedding)
    }))
  };
});

ipcMain.handle('rag:retrieve', async (_, query, topK = 4) => {
  return ragEngine.retrieve(query, topK);
});

ipcMain.handle('ai:analyzeJob', async (_, jobData, options = {}) => {
  ollamaClient.cancelBackgroundInference();
  const profile = store.getProfile();
  const atsCoverage = prompts.computeAtsCoverage(jobData.text || '', profile);
  const rag = await ragEngine.retrieve(`${jobData.title || ''} ${String(jobData.text || '').slice(0, 600)}`, 5);
  const messages = prompts.buildFitAnalysisMessages(profile, rag.results, jobData);
  const buildRetryFallback = (errMsg = '') => ({
    _isFallback: true,
    score: null,
    suitYou: null,
    verdict: 'AI Retry Needed',
    codingRisk: 'Unknown',
    company: jobData.activeCompany || jobData.company || '',
    roleTitle: jobData.activeRole || jobData.title || '',
    location: '',
    matchingStrengths: (atsCoverage?.matched || []).slice(0, 3).map((k) => `Keyword hit: ${k}`),
    gapsOrRisks: [`AI verdict unavailable (${errMsg || 'invalid JSON / timeout'}) — click retry to scan again.`],
    pitchAngle: ''
  });
  try {
    let result = null;
    let parsed = null;
    let lastErr = null;
    try {
      result = await ollamaClient.routeInference(messages, {
        model: options.model,
        preferCloud: Boolean(options.preferCloud),
        geminiKey: options.geminiKey,
        jsonMode: true,
        numCtx: 4096,
        numPredict: 1200,
        timeoutMs: 35000,
        temperature: 0.1
      });
      parsed = prompts.parseJsonSafely(result.text);
    } catch (err1) {
      lastErr = err1;
      // Retry strictly on local Ollama with format:'json' (guaranteed grammar-constrained JSON)
      try {
        result = await ollamaClient.chatStream(messages, {
          model: options.model,
          jsonMode: true,
          numCtx: 4096,
          numPredict: 1200,
          timeoutMs: 45000,
          temperature: 0.05
        });
        parsed = prompts.parseJsonSafely(result.text);
      } catch (err2) {
        lastErr = err2;
        return {
          analysis: buildRetryFallback(lastErr?.message || err1?.message),
          atsCoverage,
          meta: { model: result?.model || 'fallback', provider: result?.provider || 'fallback', isFallback: true, error: lastErr?.message || '', ragMode: rag.mode }
        };
      }
    }
    return {
      analysis: { ...parsed, _isFallback: false },
      atsCoverage,
      meta: { model: result.model, provider: result.provider, isFallback: false, ragMode: rag.mode, stats: result.stats }
    };
  } catch (err) {
    return {
      analysis: buildRetryFallback(err.message),
      atsCoverage,
      meta: { model: 'fallback', provider: 'local-fallback', isFallback: true, error: err.message }
    };
  }
});

ipcMain.handle('ai:mockInterviewStep', async (_, { payload = {}, options = {} }) => {
  const profile = store.getProfile();
  const rag = await ragEngine.retrieve(`${payload.targetCompany || ''} ${payload.targetRole || ''} ${String(payload.jdText || '').slice(0, 500)} ${payload.userAnswer || ''}`, 5);
  const messages = prompts.buildMockInterviewMessages(profile, rag.results, payload);
  const result = await ollamaClient.routeInference(messages, {
    model: options.model,
    preferCloud: Boolean(options.preferCloud),
    geminiKey: options.geminiKey,
    jsonMode: true,
    numCtx: 3072,
    numPredict: 750,
    temperature: 0.2
  });
  const parsed = prompts.parseJsonSafely(result.text);
  return {
    step: parsed,
    meta: { model: result.model, provider: result.provider }
  };
});

ipcMain.handle('ai:pullOllamaModel', async (event, modelName) => {
  return ollamaClient.pullModel(modelName, (prog) => {
    if (!event.sender.isDestroyed()) {
      event.sender.send('ai:pullProgress', prog);
    }
  });
});

ipcMain.handle('ai:draftLinkedInDm', async (_, { target = {}, options = {} }) => {
  const profile = store.getProfile();
  const rag = await ragEngine.retrieve(`${target.recipientName || ''} ${target.recipientHeadline || ''} ${String(target.jdContext || '').slice(0, 400)}`, 5);
  const messages = prompts.buildLinkedInDmMessages(profile, rag.results, target);
  const firstName = String(target.recipientName || '').trim().split(/\s+/)[0] || 'there';
  const fallback = `Hi ${firstName},\n\nThanks for connecting! I'm based in Dubai (UAE Residence Visa, Immediate Joiner with 0 days notice) and have ~3 years of GCC production experience architecting 5 enterprise platforms (500+ vehicles, 12,000+ monthly transactions, 99.9% uptime) and Applied AI / AgentOps systems (Node.js, TypeScript, React, Python/FastAPI, PostgreSQL, RAG).\n\nI've attached my CV below in case you have AI Solutions, Forward-Deployed, or Full-Stack roles in the UAE that could benefit from immediate technical ownership.\n\nBest regards,\n${profile.name || 'Mohamed Thawfeeq M'}\n${profile.links?.portfolio || 'https://mthawfeeq.com'} | ${profile.phone || ''}`;

  const guarded = await invokeJsonWithRetry(messages, {
    model: options.model,
    preferCloud: Boolean(options.preferCloud),
    geminiKey: options.geminiKey,
    numCtx: 3072,
    numPredict: 650,
    temperature: 0.22
  });
  if (!guarded.ok) {
    const plain = String(guarded.result?.text || '').replace(/^```[a-z]*\s*/i, '').replace(/```\s*$/i, '').trim();
    const looksLikeDm = plain.length > 35 && !/^\s*[\{\[]/.test(plain);
    return {
      message: looksLikeDm ? plain : fallback,
      meta: { model: guarded.result?.model, provider: guarded.result?.provider, usedPlainFallback: looksLikeDm }
    };
  }
  return {
    message: (guarded.parsed?.message && String(guarded.parsed.message).trim().length > 35) ? String(guarded.parsed.message).trim() : fallback,
    meta: { model: guarded.result.model, provider: guarded.result.provider }
  };
});

function clampAnswerToLimits(answerText, q = {}) {
  let out = String(answerText || '').replace(/^Here is[^:\n]*:\s*/i, '').trim();
  if (!out) return '';
  if (q.maxWords > 0) {
    const words = out.split(/\s+/);
    if (words.length > q.maxWords) {
      out = words.slice(0, q.maxWords).join(' ').replace(/[,;:\-]+$/, '');
      const lastEnd = Math.max(out.lastIndexOf('. '), out.lastIndexOf('! '), out.lastIndexOf('? '));
      if (lastEnd > out.length * 0.55) out = out.slice(0, lastEnd + 1);
    }
  }
  if (q.maxLength > 0 && out.length > q.maxLength) {
    const slice = out.slice(0, q.maxLength).trim();
    const lastSent = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('! '), slice.lastIndexOf('? '));
    if (lastSent > q.maxLength * 0.55) {
      out = slice.slice(0, lastSent + 1).trim();
    } else {
      const lastSp = slice.lastIndexOf(' ');
      out = (lastSp > q.maxLength * 0.6 ? slice.slice(0, lastSp) : slice).trim();
    }
  }
  return out;
}

function normalizeFormAnswersPayload(parsed, questions, profile, ragChunks = []) {
  const rawArr = Array.isArray(parsed)
    ? parsed
    : (Array.isArray(parsed?.answers) ? parsed.answers : (Array.isArray(parsed?.items) ? parsed.items : []));
  const byIdx = new Map();
  rawArr.forEach((item, i) => {
    const key = Number(item?.index || (i + 1));
    if (item && String(item.answer || '').trim()) byIdx.set(key, String(item.answer).trim());
  });

  return (questions || []).map((q, i) => {
    const qNum = i + 1;
    const lbl = String(q.label || q.placeholder || '');
    const opts = Array.isArray(q.options) ? q.options : [];
    const isChoice = opts.length >= 2 || q.tag === 'select' || q.tag === 'combobox' || q.type === 'radio';
    if (byIdx.has(qNum)) {
      const rawAns = rawArr.find((item, idx) => Number(item?.index || (idx + 1)) === qNum) || {};
      const confidence = ['high', 'medium', 'low'].includes(String(rawAns.confidence || '').toLowerCase())
        ? String(rawAns.confidence).toLowerCase()
        : 'high';
      const needsFlag = Boolean(rawAns.needsUserInput) || (isChoice && confidence !== 'high');
      const cleanedVal = clampAnswerToLimits(byIdx.get(qNum), q);
      const suggestionVal = clampAnswerToLimits(String(rawAns.suggestion || cleanedVal || ''), q);
      const reasonTxt = String(rawAns.reason || '').trim();
      if (needsFlag && isChoice) {
        return {
          index: qNum,
          question: lbl,
          answer: '',
          confidence,
          needsUserInput: true,
          suggestion: suggestionVal,
          reason: reasonTxt || 'Needs your confirmation on this dropdown/choice'
        };
      }
      return {
        index: qNum,
        question: lbl,
        answer: needsFlag ? '' : cleanedVal,
        confidence,
        needsUserInput: needsFlag,
        suggestion: suggestionVal,
        reason: reasonTxt
      };
    }
    const rawMissing = rawArr.find((item, idx) => Number(item?.index || (idx + 1)) === qNum) || null;
    if (rawMissing && (rawMissing.needsUserInput || rawMissing.suggestion)) {
      return {
        index: qNum,
        question: lbl,
        answer: '',
        confidence: String(rawMissing.confidence || 'low').toLowerCase(),
        needsUserInput: true,
        suggestion: clampAnswerToLimits(String(rawMissing.suggestion || ''), q),
        reason: String(rawMissing.reason || 'AI is not fully sure — please select/confirm')
      };
    }
    const isSimpleYesNo = opts.length >= 2 && opts.length <= 3 && opts.every((o) => /^(yes|no|n\/a|prefer not|decline)/i.test(String(o.text || o.value || '').trim()));
    if (isSimpleYesNo && opts.some((o) => /^yes$/i.test(String(o.text || o.value || '').trim()))) {
      const noCond = /\b(sponsor|require\s+visa|conflict|felon|relative|former\s+employee|government|sanction)\b/i.test(lbl);
      return { index: qNum, question: lbl, answer: noCond ? 'No' : 'Yes', confidence: 'high', needsUserInput: false, suggestion: '', reason: '' };
    }
    if (isChoice) {
      return {
        index: qNum,
        question: lbl,
        answer: '',
        confidence: 'low',
        needsUserInput: true,
        suggestion: String(opts[0]?.text || opts[0]?.value || ''),
        reason: 'Please choose the best option for this dropdown/choice'
      };
    }
    return { index: qNum, question: lbl, answer: '', confidence: 'low', needsUserInput: false, suggestion: '', reason: '' };
  }).filter((x) => x.answer || x.needsUserInput);
}

ipcMain.handle('ai:draftFormAnswers', async (_, { questions, jobContext, options = {} }) => {
  ollamaClient.cancelBackgroundInference();
  const profile = store.getProfile();
  const qArr = Array.isArray(questions) ? questions : [];
  const combinedQuery = qArr.map((q) => q.label || q.placeholder || '').join(' ');
  const rag = await ragEngine.retrieve(`${combinedQuery} ${String(jobContext || '').slice(0, 400)}`, 5);

  const isEssayQ = (q) => q.tag === 'textarea' ||
    (q.maxLength && q.maxLength >= 300) ||
    /\b(describe|design|explain|architecture|challenge|outcome|tell us about)\b/i.test(String(q.label || ''));

  const indexed = qArr.map((q, i) => ({ q, origNum: i + 1 }));
  const essayItems = indexed.filter((x) => isEssayQ(x.q));
  const shortItems = indexed.filter((x) => !isEssayQ(x.q));

  const batches = [];
  if (shortItems.length > 0) batches.push({ items: shortItems, isEssay: false });
  for (let i = 0; i < essayItems.length; i += 2) {
    batches.push({ items: essayItems.slice(i, i + 2), isEssay: true });
  }

  const runBatch = async (batch) => {
    const batchQs = batch.items.map((x) => x.q);
    const messages = prompts.buildFormAnswersMessages(profile, rag.results, batchQs, jobContext, options.controls);
    const result = await ollamaClient.routeInference(messages, {
      model: options.model,
      preferCloud: Boolean(options.preferCloud),
      geminiKey: options.geminiKey,
      jsonMode: true,
      numCtx: batch.isEssay ? 4096 : 2560,
      numPredict: batch.isEssay ? 2048 : 1200,
      timeoutMs: batch.isEssay ? 90000 : 45000,
      temperature: 0.15
    });
    const parsed = prompts.parseJsonSafely(result.text);
    const normalized = normalizeFormAnswersPayload(parsed, batchQs, profile, rag.results);
    return {
      answers: normalized.map((item) => {
        const mapped = batch.items[(item.index || 1) - 1];
        return { ...item, index: mapped ? mapped.origNum : item.index };
      }),
      model: result.model,
      provider: result.provider
    };
  };

  try {
    const batchResults = options.preferCloud
      ? await Promise.all(batches.map((b) => runBatch(b)))
      : await (async () => {
          const seq = [];
          for (const b of batches) seq.push(await runBatch(b));
          return seq;
        })();
    const answers = batchResults.flatMap((r) => r.answers).sort((a, b) => a.index - b.index);
    const lastMeta = batchResults[batchResults.length - 1] || {};
    return {
      answers,
      meta: { model: lastMeta.model || options.model, provider: lastMeta.provider || 'local', ragMode: rag.mode, criticApplied: false }
    };
  } catch (err) {
    const fallbackAnswers = normalizeFormAnswersPayload([], qArr, profile, rag.results);
    return { answers: fallbackAnswers, meta: { model: 'rag-fallback', provider: 'local-fallback', error: err.message } };
  }
});

ipcMain.handle('ai:draftOutreach', async (_, { target, options = {} }) => {
  const profile = store.getProfile();
  const rag = await ragEngine.retrieve(`${target.company || ''} ${target.role || ''} ${target.context || ''}`, 5);
  const messages = prompts.buildOutreachMessages(profile, rag.results, target);
  const result = await ollamaClient.routeInference(messages, {
    model: options.model,
    preferCloud: Boolean(options.preferCloud),
    geminiKey: options.geminiKey,
    jsonMode: true,
    numCtx: 2048,
    numPredict: 500,
    temperature: 0.25
  });
  const outreach = prompts.parseJsonSafely(result.text);
  return { outreach, meta: { model: result.model, provider: result.provider } };
});

ipcMain.handle('ai:chatStream', async (event, { requestId, mode = 'command', userMessage, activePageSummary, options = {} }) => {
  ollamaClient.cancelBackgroundInference();
  const isPersonal = mode === 'personal';
  const profile = store.getProfile();
  const history = isPersonal ? store.getPersonalChatHistory() : store.getChatHistory();
  const rag = await ragEngine.retrieve(
    isPersonal ? String(userMessage || '').slice(0, 400) : `${userMessage} ${String(activePageSummary || '').slice(0, 300)}`,
    isPersonal ? 3 : 5
  );

  let messages;
  let useTools = false;
  let chatPreferCloud = Boolean(options.preferCloud);
  let selectedTools;

  if (isPersonal) {
    messages = prompts.buildPersonalChatMessages(profile, rag.results, userMessage, history, options.controls);
    useTools = false;
    chatPreferCloud = Boolean(options.preferCloud);
    selectedTools = undefined;
  } else {
    const apps = store.getApplications();
    const jobs = store.getJobsQueue();
    const queued = jobs.filter((j) => (j.status || 'queued') === 'queued');
    const interviews = apps.filter((a) => ['Interview', 'Replied', 'Offer'].includes(a.status));
    const pendingHr = apps.filter((a) => a.status === 'Applied' && !['contacted', 'not_found', 'complete'].includes(String(a.outreachStatus || '').toLowerCase()) && !a.outreachSentAt);
    const pipelineState = {
      queuedCount: queued.length,
      bestCount: queued.filter((j) => (j.fitTier || 'best') === 'best').length,
      appliedCount: apps.length,
      pendingHrCount: pendingHr.length,
      interviewCount: interviews.length,
      interviewList: interviews.slice(0, 5).map((a) => `${a.company} [${a.status}]`).join(', '),
      autonomyMode: options.autonomyMode || 'autoprep',
      outcomeMemory: learningEngine.formatOutcomeMemoryForPrompt(learningEngine.computeOutcomeInsights(apps, jobs))
    };
    const msgStr = String(userMessage || '');
    const wantsWorkspaceTool = /\b(scan|discover|find\s+(?:jobs|companies|contacts|hr|posts)|autofill|fill\s+(?:the\s+)?(?:form|dm|message|email)|tailor|solution\s*brief|mistake|visual\s*check|x-?ray|blitz|gmail|outreach|contact\s*hr|mock\s*interview|open\s+(?:saved|crm|linkedin|indeed|bayt|naukrigulf|resume|settings|interview|portal)|go\s+to|switch\s+to|apply|check\s+(?:fit|open\s+jd|page|tab|form))\b/i.test(msgStr);
    useTools = Boolean(options.enableTools !== false && wantsWorkspaceTool);
    chatPreferCloud = Boolean(options.preferCloud) && !useTools;
    selectedTools = useTools ? prompts.selectRelevantCopilotTools(msgStr) : undefined;
    messages = prompts.buildCopilotChatMessages(
      profile,
      rag.results,
      userMessage,
      activePageSummary,
      history,
      { ...(options.controls || {}), forceCommandMode: true },
      pipelineState
    );
  }

  let streamedSoFar = '';
  const streamTokenCb = (fullText) => {
    streamedSoFar = fullText || streamedSoFar;
    if (!event.sender.isDestroyed()) {
      event.sender.send('ai:chatChunk', { requestId, mode: isPersonal ? 'personal' : 'command', text: fullText });
    }
  };

  let result;
  let userStopped = false;
  try {
    result = await ollamaClient.routeInference(messages, {
      requestId,
      model: options.model,
      preferCloud: chatPreferCloud,
      geminiKey: options.geminiKey,
      numCtx: useTools ? 4096 : 3072,
      numPredict: isPersonal ? 2200 : 1800,
      timeoutMs: 90000,
      temperature: isPersonal ? 0.48 : 0.25,
      tools: selectedTools,
      onToken: streamTokenCb
    });
  } catch (err) {
    userStopped = Boolean(ollamaClient.isChatRequestCancelled?.(requestId));
    const isAbort = err?.name === 'AbortError' || /aborted|timeout/i.test(String(err?.message || ''));
    if (userStopped) {
      return {
        text: streamedSoFar.trim(),
        partial: true,
        stopReason: 'user_stopped',
        stopMessage: 'You stopped this response mid-way.',
        toolCalls: [],
        mode: isPersonal ? 'personal' : 'command',
        model: options.model || 'stopped',
        provider: 'user',
        ragMode: rag.mode,
        stats: {}
      };
    }
    if (!isAbort) {
      return {
        text: streamedSoFar.trim(),
        partial: Boolean(streamedSoFar.trim()),
        stopReason: 'error',
        stopMessage: `Stopped due to error: ${err?.message || 'Unknown provider error'}`,
        toolCalls: [],
        mode: isPersonal ? 'personal' : 'command',
        model: options.model || 'error',
        provider: 'error',
        ragMode: rag.mode,
        stats: {}
      };
    }
    // Automatic retry once without tool schemas for cold load/timeout
    try {
      result = await ollamaClient.routeInference(messages, {
        requestId,
        model: options.model,
        preferCloud: Boolean(options.preferCloud),
        geminiKey: options.geminiKey,
        numCtx: 3072,
        numPredict: isPersonal ? 2200 : 1800,
        timeoutMs: 95000,
        temperature: isPersonal ? 0.48 : 0.25,
        tools: undefined,
        onToken: streamTokenCb
      });
    } catch (retryErr) {
      const retryMsg = retryErr?.name === 'AbortError'
        ? 'Request timed out after 95s (model was busy or connection stalled).'
        : `Stopped due to error: ${retryErr?.message || 'Connection failed'}`;
      return {
        text: streamedSoFar.trim(),
        partial: Boolean(streamedSoFar.trim()),
        stopReason: retryErr?.name === 'AbortError' ? 'timeout' : 'error',
        stopMessage: retryMsg,
        toolCalls: [],
        mode: isPersonal ? 'personal' : 'command',
        model: options.model || 'timeout',
        provider: 'error',
        ragMode: rag.mode,
        stats: {}
      };
    }
  }

  const rawFinish = String(result.finishReason || '').toUpperCase();
  let stopReason = 'complete';
  let stopMessage = '';
  let partial = false;
  if (rawFinish === 'LENGTH' || rawFinish === 'MAX_TOKENS') {
    partial = true;
    stopReason = 'max_tokens';
    stopMessage = 'Hit output length limit before finishing — click Continue to finish cleanly.';
  } else if (rawFinish === 'SAFETY' || rawFinish === 'RECITATION' || rawFinish === 'BLOCKLIST') {
    partial = true;
    stopReason = 'safety';
    stopMessage = `Response paused by safety/policy filter (${rawFinish}).`;
  } else if (rawFinish && !['STOP', 'END_TURN', 'COMPLETE'].includes(rawFinish)) {
    partial = true;
    stopReason = rawFinish.toLowerCase();
    stopMessage = `Stopped unexpectedly (reason: ${rawFinish}).`;
  } else if (result.text && result.text.length > 180) {
    const tail = result.text.trim();
    const looksCutOff = !/[.!?'"”’)\]`*।؟۔:]$/.test(tail) && !/```$/.test(tail) && !/https?:\/\/\S+$/.test(tail);
    if (looksCutOff) {
      partial = true;
      stopReason = 'truncated';
      stopMessage = 'Reply appears to have stopped mid-sentence — click Continue to finish.';
    }
  }

  const toolCalls = isPersonal ? [] : (Array.isArray(result.toolCalls) ? result.toolCalls : []);
  const toolLabels = {
    discover_jobs: 'Scanned job boards',
    scan_portal_page: 'Scanned active portal page',
    analyze_open_page: 'Checked job fit on active page',
    tailor_resume: 'Tailored resume to active job',
    generate_solution_brief: 'Generated Week-1 Solution Brief PDF',
    autofill_open_form: 'Filled application form fields',
    check_form_mistakes: 'Checked form mistakes',
    visual_check_form: 'Visual AI form inspection',
    find_contacts: 'Searched company HR / Hiring Team',
    run_hr_blitz: 'Ran HR Blitz lookup',
    scan_gmail_replies: 'Scanned Gmail inbox for replies',
    fill_linkedin_dm: 'Filled LinkedIn DM + attached CV',
    company_xray: 'Built Company X-Ray briefing',
    draft_gmail_email: 'Drafted outreach email in Gmail',
    start_mock_interview: 'Opened Voice Mock Interviewer',
    navigate_app: 'Opened workspace section'
  };
  const assistantSummary = result.text || (toolCalls.length ? toolCalls.map((t) => toolLabels[t.function?.name] || 'Completed assistant action').join(', ') : '');
  if (userMessage && assistantSummary) {
    const nextHistory = [
      ...history,
      { role: 'user', content: userMessage, ts: new Date().toISOString() },
      { role: 'assistant', content: assistantSummary, ts: new Date().toISOString(), partial, stopReason, stopMessage }
    ].slice(isPersonal ? -40 : -24);
    if (isPersonal) store.savePersonalChatHistory(nextHistory);
    else store.saveChatHistory(nextHistory);
  }

  return {
    text: result.text,
    partial,
    stopReason,
    stopMessage,
    toolCalls,
    mode: isPersonal ? 'personal' : 'command',
    model: result.model,
    provider: result.provider,
    ragMode: rag.mode,
    stats: result.stats
  };
});

ipcMain.handle('ai:cancelChat', (_, requestId) => {
  return { ok: ollamaClient.cancelChatRequest(requestId) };
});

ipcMain.handle('store:getProfile', () => store.getProfile());
ipcMain.handle('store:saveProfile', (_, profile) => {
  const saved = store.saveProfile(profile);
  ensureTelegramPollerRunning();
  return saved;
});
ipcMain.handle('store:getApplications', () => store.getApplications());
ipcMain.handle('store:upsertApplication', (_, entry) => {
  const saved = store.upsertApplication(entry);
  if (Array.isArray(entry?.submittedQA) && entry.submittedQA.length > 0) {
    ragEngine.syncRagIndex().catch(() => {});
  }
  if (['Interview', 'Replied', 'Offer'].includes(saved?.status) && !saved?.telegramNotifiedAt) {
    flushUnnotifiedTelegramAlerts({ includeJobs: false, includeApps: true }).catch(() => {});
  }
  return saved;
});
ipcMain.handle('store:deleteApplication', (_, id) => store.deleteApplication(id));
ipcMain.handle('store:getJobsQueue', () => store.getJobsQueue());
ipcMain.handle('store:saveJobsQueue', (_, jobs) => store.saveJobsQueue(jobs));
ipcMain.handle('store:mergeScannedJobs', (_, items) => {
  const res = store.mergeScannedJobs(items);
  if (res.added > 0) {
    flushUnnotifiedTelegramAlerts({ includeJobs: true, includeApps: false, limitJobs: 5 }).catch(() => {});
  }
  return res;
});
ipcMain.handle('digest:ingest', async (_, rawText) => jobDigestService.ingestAndScoreDigest(rawText));
ipcMain.handle('ai:discoverJobs', async (_, queryText = '', options = {}) => {
  return jobSearchAgent.discoverDailyOpportunities(queryText, { ...options, markSeen: options.markSeen !== false });
});
ipcMain.handle('ai:scorePortalJobs', async (_, items = [], options = {}) => jobSearchAgent.scorePortalScannedJobs(items, options));
ipcMain.handle('ai:getOutcomeInsights', () => learningEngine.computeOutcomeInsights());
ipcMain.handle('ai:agentThinkNextMove', async (_, payload = {}) => goalPlanner.thinkNextMove(payload));
ipcMain.handle('ai:planGoalStep', async (_, payload = {}) => goalPlanner.planGoalStep(payload));
ipcMain.handle('store:getJobFeedback', () => store.getJobFeedback());
ipcMain.handle('store:recordJobFeedback', (_, payload) => store.recordJobFeedback(payload));
ipcMain.handle('store:getFormMemory', () => store.getFormMemory());
ipcMain.handle('store:upsertFormMemoryEntry', (_, payload) => store.upsertFormMemoryEntry(payload));
ipcMain.handle('store:deleteFormMemoryEntry', (_, key) => store.deleteFormMemoryEntry(key));
ipcMain.handle('ai:postApplyCoach', async (_, { application, jdText, options = {} }) => {
  return outreachAgent.buildPostApplyPlan(application, jdText, options);
});
ipcMain.handle('outreach:findHrEmail', async (_, { company, url, jdText }) => {
  return outreachAgent.findCompanyHrContactEmails(company, url, jdText);
});
ipcMain.handle('store:getChatHistory', () => store.getChatHistory());
ipcMain.handle('store:saveChatHistory', (_, msgs) => store.saveChatHistory(msgs));
ipcMain.handle('store:getPersonalChatHistory', () => store.getPersonalChatHistory());
ipcMain.handle('store:savePersonalChatHistory', (_, msgs) => store.savePersonalChatHistory(msgs));
ipcMain.handle('store:morningBriefing', () => {
  const apps = store.getApplications();
  const jobs = store.getJobsQueue();
  const today = new Date().toISOString().slice(0, 10);
  const dueFollowUps = apps.filter((a) => a.followUpAt && a.followUpAt <= today && a.status === 'Applied');
  return {
    applicationsCount: apps.length,
    dueFollowUps: dueFollowUps.slice(0, 5),
    jobsCount: jobs.length,
    dataDir: store.getDataDir()
  };
});

ipcMain.handle('ai:tailorResume', async (_, { jobData, options = {} }) => {
  ollamaClient.cancelBackgroundInference();
  const profile = store.getProfile();
  const atsCoverage = prompts.computeAtsCoverage(jobData.text || '', profile);
  const rag = await ragEngine.retrieve(`${jobData.title || ''} ${String(jobData.text || '').slice(0, 500)}`, 6);
  const messages = prompts.buildResumeTailorMessages(profile, rag.results, jobData);
  const result = await ollamaClient.routeInference(messages, {
    model: options.model,
    preferCloud: Boolean(options.preferCloud),
    geminiKey: options.geminiKey,
    jsonMode: true,
    numCtx: 3072,
    numPredict: 750,
    temperature: 0.15
  });
  const parsed = prompts.parseJsonSafely(result.text);
  const bulletCount = profile.experience?.[0]?.highlights?.length || 0;
  parsed.bulletOrder = prompts.normalizeBulletOrder(parsed.bulletOrder, bulletCount);
  return {
    tailored: parsed,
    atsCoverage,
    meta: { model: result.model, provider: result.provider }
  };
});

async function renderHtmlToPdfFile(html, outPath, checkAutoFit = true) {
  const dir = path.dirname(outPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const printWin = new BrowserWindow({ show: false, width: 794, height: 1123, webPreferences: { sandbox: true } });
  try {
    await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    if (checkAutoFit) {
      await printWin.webContents.executeJavaScript('window.__resumeAutoFit').catch(() => null);
    }
    const pdfBuf = await printWin.webContents.printToPDF({
      pageSize: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
      generateTaggedPDF: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 }
    });
    fs.writeFileSync(outPath, pdfBuf);
  } finally {
    if (!printWin.isDestroyed()) printWin.destroy();
  }
  return outPath;
}

ipcMain.handle('resume:renderHtml', (_, profileInput, opts = {}) => {
  const profile = profileInput || store.getProfile();
  return resumePdfService.buildResumeHtml(profile, opts || {});
});

async function exportResumePdfInternal({ profileInput, fileName, template = 'consulting', setAsActive = true, persistProfile = true }) {
  const profile = profileInput
    ? (persistProfile ? store.saveProfile(profileInput) : profileInput)
    : store.getProfile();
  const html = resumePdfService.buildResumeHtml(profile, { template });
  const outDir = path.join(store.getDataDir(), 'generated');
  const safeBase = String(fileName || 'Mohamed_Thawfeeq_Resume')
    .replace(/\.pdf$/i, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'Resume';
  const outPath = path.join(outDir, `${safeBase}.pdf`);

  await renderHtmlToPdfFile(html, outPath, true);

  if (setAsActive) {
    profile.resumePath = outPath;
    store.saveProfile(profile);
    ragEngine.syncRagIndex().catch(() => {});
  }

  return { filePath: outPath, fileName: `${safeBase}.pdf`, sizeBytes: fs.statSync(outPath).size, setAsActive };
}

ipcMain.handle('ai:generateSolutionBrief', async (_, { jobData = {}, options = {} }) => {
  const profile = store.getProfile();
  const companyResolved = jobData.company || jobData.activeCompany || '';
  const rag = await ragEngine.retrieve(`${companyResolved} ${jobData.title || jobData.activeRole || ''} ${String(jobData.text || jobData.description || '').slice(0, 500)}`, 5);
  let liveIntel = { ok: false, summary: '', sources: [], source: 'none', fromCache: false };
  try {
    liveIntel = await webIntelService.getCompanyIntel({
      company: companyResolved,
      url: jobData.url || '',
      jdText: jobData.text || jobData.description || '',
      allowTavily: options.useWebIntel !== false,
      purpose: 'solution_brief'
    });
  } catch {}
  let brief = {};
  let meta = {};
  try {
    const messages = prompts.buildSolutionBriefMessages(profile, rag.results, {
      ...jobData,
      liveIntel: liveIntel.summary || ''
    });
    const res = await ollamaClient.routeInference(messages, {
      model: options.model,
      modelTier: 'deep',
      preferCloud: Boolean(options.preferCloud),
      geminiKey: options.geminiKey,
      jsonMode: true,
      numCtx: 4096,
      numPredict: 900,
      temperature: 0.2
    });
    brief = prompts.parseJsonSafely(res.text) || {};
    meta = { model: res.model, provider: res.provider };
  } catch {}
  const html = resumePdfService.buildSolutionBriefHtml(profile, brief, jobData);
  const outDir = path.join(store.getDataDir(), 'generated');
  const coSlug = String(jobData.company || 'Company').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || 'Company';
  const outPath = path.join(outDir, `Brief_Mohamed_Thawfeeq_${coSlug}.pdf`);
  await renderHtmlToPdfFile(html, outPath, false);
  return {
    filePath: outPath,
    fileName: path.basename(outPath),
    brief,
    meta,
    liveIntelMeta: { source: liveIntel.source, fromCache: liveIntel.fromCache, sources: liveIntel.sources, usage: liveIntel.usage }
  };
});

function postJsonIpv4(urlStr, payload, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(payload);
    const req = https.request(urlStr, {
      method: 'POST',
      family: 4,
      timeout: timeoutMs,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body)
      }
    }, (res) => {
      let raw = '';
      res.on('data', (chunk) => { raw += chunk; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode || 0, json: JSON.parse(raw || '{}') });
        } catch {
          resolve({ status: res.statusCode || 0, json: {} });
        }
      });
    });
    req.on('timeout', () => {
      req.destroy(new Error(`Request timeout (${timeoutMs}ms)`));
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function sendTelegramApi(token, method, payload = {}, timeoutMs = 10000) {
  const safeToken = String(token || '').trim().replace(/[^a-zA-Z0-9:_-]/g, '');
  const safeMethod = String(method || '').trim().replace(/[^a-zA-Z0-9_]/g, '');
  if (!safeToken || !safeMethod) return { ok: false, error: 'Invalid Telegram token or method' };
  const url = `https://api.telegram.org/bot${safeToken}/${safeMethod}`;
  try {
    const { status, json } = await postJsonIpv4(url, payload, timeoutMs);
    return { ok: Boolean(status >= 200 && status < 300 && json.ok), result: json.result, error: json.description || (status >= 200 && status < 300 ? '' : `HTTP ${status}`) };
  } catch (ipv4Err) {
    try {
      const res = await net.fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const json = await res.json().catch(() => ({}));
      return { ok: Boolean(res.ok && json.ok), result: json.result, error: json.description || (res.ok ? '' : `HTTP ${res.status}`) };
    } catch (netErr) {
      return { ok: false, error: ipv4Err?.message || netErr?.message || 'Network request failed' };
    }
  }
}

function getTelegramCreds() {
  const p = store.getProfile();
  const tg = p?.integrations?.telegram || {};
  const token = String(tg.botToken || '').trim();
  const chatId = String(tg.chatId || '').trim();
  return { token, chatId };
}

async function sendTelegramChunked(token, chatId, text) {
  const clean = String(text || '').trim();
  if (!token || !chatId || !clean) return { ok: false, error: 'Missing Telegram credentials or text' };
  const parts = [];
  for (let i = 0; i < clean.length; i += 3800) {
    parts.push(clean.slice(i, i + 3800));
  }
  let lastRes = { ok: true };
  for (const part of parts) {
    lastRes = await sendTelegramApi(token, 'sendMessage', {
      chat_id: chatId,
      text: part,
      disable_web_page_preview: true
    }, 10000);
    if (!lastRes.ok) break;
  }
  return lastRes;
}

async function flushUnnotifiedTelegramAlerts({ includeJobs = true, includeApps = true, limitJobs = 5 } = {}) {
  const { token, chatId } = getTelegramCreds();
  if (!token || !chatId) return { ok: false, notifiedJobs: 0, notifiedApps: 0, error: 'Telegram not configured' };

  let notifiedJobs = 0;
  let notifiedApps = 0;
  const nowIso = new Date().toISOString();

  if (includeApps) {
    const apps = store.getApplications();
    const rank = { Offer: 0, Interview: 1, Replied: 2 };
    const unnotifiedApps = apps
      .filter((a) => ['Interview', 'Replied', 'Offer'].includes(a.status) && !a.telegramNotifiedAt)
      .sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9));
    if (unnotifiedApps.length > 0) {
      const lines = unnotifiedApps.slice(0, 15).map((a, idx) => `${idx + 1}. [${a.status}] ${a.company} — ${a.role}`);
      if (unnotifiedApps.length > 15) lines.push(`…+${unnotifiedApps.length - 15} more in Applied & HR CRM`);
      const sendRes = await sendTelegramChunked(token, chatId, `EdgeHire Interview / Reply Updates (${unnotifiedApps.length}):\n${lines.join('\n')}`);
      if (sendRes.ok) {
        for (const a of unnotifiedApps) {
          store.upsertApplication({ ...a, telegramNotifiedAt: nowIso });
        }
        notifiedApps = unnotifiedApps.length;
      } else {
        console.warn('[Telegram] flush apps error:', sendRes.error);
      }
    }
  }

  if (includeJobs) {
    const jobs = store.getJobsQueue();
    const eligible = jobs.filter((j) =>
      (j.status || 'queued') === 'queued' &&
      !j.telegramNotifiedAt &&
      (Number(j.probabilityScore || j.score || 0) >= 82 || j.fitTier === 'best')
    );
    if (eligible.length > 0) {
      const sorted = [...eligible].sort((a, b) => Number(b.probabilityScore || b.score || 0) - Number(a.probabilityScore || a.score || 0));
      const topSlice = sorted.slice(0, limitJobs);
      const lines = topSlice.map((j, idx) => {
        const sc = Math.round(Number(j.probabilityScore || j.score || 0));
        const link = j.applyUrl || j.jobUrl || j.url || '';
        return `${idx + 1}. [${sc}%] ${j.company || j.portal} — ${j.title}\n   ${j.portal || 'Portal'} • ${j.location || 'Dubai, UAE'}${link ? `\n   ${link}` : ''}`;
      });
      if (eligible.length > limitJobs) {
        lines.push(`…+${eligible.length - limitJobs} more high-fit matches waiting in Saved Jobs (send /top to view).`);
      }
      const sendRes = await sendTelegramChunked(token, chatId, `EdgeHire Hot Matches Scanned (${eligible.length}):\n${lines.join('\n')}`);
      if (sendRes.ok) {
        const markIds = new Set(eligible.map((x) => x.id));
        const updatedQueue = jobs.map((j) => (markIds.has(j.id) ? { ...j, telegramNotifiedAt: nowIso } : j));
        store.saveJobsQueue(updatedQueue);
        notifiedJobs = eligible.length;
      }
    }
  }

  return { ok: true, notifiedJobs, notifiedApps };
}

const pendingGmailScanResolvers = new Map();
ipcMain.on('telegram:gmailScanResult', (_, payload) => {
  const reqId = String(payload?.reqId || '');
  const resolver = pendingGmailScanResolvers.get(reqId);
  if (resolver) {
    pendingGmailScanResolvers.delete(reqId);
    resolver(payload);
  }
});

function requestRendererGmailScan(timeoutMs = 15000) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return Promise.resolve({ ok: false, reason: 'EdgeHire window is not open' });
  }
  const reqId = `tg_gm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingGmailScanResolvers.delete(reqId);
      resolve({ ok: false, reason: 'Timed out waiting for Gmail tab' });
    }, timeoutMs);
    pendingGmailScanResolvers.set(reqId, (data) => {
      clearTimeout(timer);
      resolve({ ok: true, ...data });
    });
    mainWindow.webContents.send('telegram:runGmailScan', reqId);
  });
}

function getAppOutreachCode(app = {}) {
  const os = String(app.outreachStatus || '').toLowerCase();
  if (os === 'not_found') return 'not_found';
  if (os === 'contacted' || os === 'complete' || Boolean(app.outreachSentAt) || ['Replied', 'Interview', 'Offer'].includes(app.status)) return 'contacted';
  return 'pending';
}

function buildTelegramPipelineSummary() {
  const apps = store.getApplications();
  const jobs = store.getJobsQueue();
  const queued = jobs.filter((j) => (j.status || 'queued') === 'queued');
  const today = new Date().toISOString().slice(0, 10);
  let pendingHr = 0;
  let contacted = 0;
  let notFound = 0;
  let interviews = 0;
  let dueFollowUps = 0;
  let appliedToday = 0;
  for (const a of apps) {
    const code = getAppOutreachCode(a);
    if (code === 'pending') pendingHr++;
    else if (code === 'contacted') contacted++;
    else if (code === 'not_found') notFound++;
    if (['Replied', 'Interview', 'Offer'].includes(a.status)) interviews++;
    if (a.status === 'Applied' && code === 'contacted' && a.followUpAt && a.followUpAt <= today) dueFollowUps++;
    if (String(a.createdAt || '').startsWith(today)) appliedToday++;
  }
  const bestQueued = queued.filter((j) => (j.fitTier || 'best') === 'best').length;
  const unnotifiedJobs = queued.filter((j) => !j.telegramNotifiedAt && (Number(j.probabilityScore || j.score || 0) >= 82 || j.fitTier === 'best')).length;
  return [
    'EdgeHire Copilot — Live Pipeline',
    `Saved Queue: ${queued.length} (${bestQueued} Best Fit${unnotifiedJobs ? `, ${unnotifiedJobs} un-notified` : ''})`,
    `Total Applied: ${apps.length} (Today: ${appliedToday}/5)`,
    `Pending HR: ${pendingHr} | HR Contacted: ${contacted} | Not Found: ${notFound}`,
    `Replies / Interviews: ${interviews} | Follow-ups Due: ${dueFollowUps}`
  ].join('\n');
}

async function handleTelegramBotText(rawText, { token, chatId }) {
  const text = String(rawText || '').trim();
  if (!text) return '';
  const low = text.toLowerCase();
  const cmd = low.split(/\s+/)[0].replace(/@\w+$/, '');
  const arg = text.slice(text.indexOf(' ') >= 0 ? text.indexOf(' ') + 1 : text.length).trim();

  if (cmd === '/start' || cmd === '/help' || low === 'help' || low === 'commands') {
    return [
      'EdgeHire Copilot (@EdgeHire_Alert_Bot)',
      '',
      'Commands:',
      '/status — Live CRM, Pending HR & Saved Queue counts',
      '/top — Top 5 highest-odds Dubai/Remote jobs to apply',
      '/due — Pending HR outreach & Day-3 follow-ups due',
      '/find <keyword> — Search jobs & applications (e.g. /find ai)',
      '/scan — Scan Direct ATS boards + Gmail & notify new hits',
      '/gmail — Check Gmail Inbox now for interview/reply updates',
      '/alerts — Send any un-notified scanned jobs & replies now',
      '/ping — Check Ollama GPU & bot connection',
      '',
      'Or type any question and local EdgeHire AI will answer!'
    ].join('\n');
  }

  if (cmd === '/status' || low === 'status' || low === 'stats') {
    return buildTelegramPipelineSummary();
  }

  if (cmd === '/ping' || low === 'ping') {
    const h = await ollamaClient.healthCheck().catch(() => ({ online: false }));
    return `Pong! EdgeHire Copilot is live.\nOllama: ${h.online ? `ONLINE (${h.activeChatModel})` : 'Offline'}\nQueue: ${store.getJobsQueue().filter((j) => (j.status || 'queued') === 'queued').length} queued | Apps: ${store.getApplications().length}`;
  }

  if (cmd === '/top' || low === 'top') {
    const queued = store.getJobsQueue()
      .filter((j) => (j.status || 'queued') === 'queued')
      .sort((a, b) => Number(b.probabilityScore || b.score || 0) - Number(a.probabilityScore || a.score || 0))
      .slice(0, 5);
    if (!queued.length) return 'Saved Jobs queue is empty right now. Run /scan or scan LinkedIn/Indeed in Work Desk.';
    const lines = queued.map((j, i) => {
      const sc = Math.round(Number(j.probabilityScore || j.score || 0));
      const link = j.applyUrl || j.jobUrl || j.url || '';
      return `${i + 1}. [${sc}%] ${j.company || j.portal} — ${j.title}\n   ${j.portal || 'Portal'} • ${j.location || 'Dubai, UAE'}${link ? `\n   ${link}` : ''}`;
    });
    return `Top ${queued.length} Queued Jobs:\n${lines.join('\n')}`;
  }

  if (cmd === '/due' || low === 'due') {
    const apps = store.getApplications();
    const today = new Date().toISOString().slice(0, 10);
    const dueFollow = apps.filter((a) => a.status === 'Applied' && getAppOutreachCode(a) === 'contacted' && a.followUpAt && a.followUpAt <= today);
    const pendingHr = apps.filter((a) => a.status === 'Applied' && getAppOutreachCode(a) === 'pending' && !/^(employer|company|confidential)$/i.test(String(a.company || '').trim()));
    const parts = [];
    if (dueFollow.length) {
      parts.push(`Follow-Ups Due (${dueFollow.length}):`);
      dueFollow.slice(0, 5).forEach((a, i) => {
        parts.push(`${i + 1}. ${a.company} — ${a.role}${a.outreach?.primaryHrEmail ? ` (${a.outreach.primaryHrEmail})` : ''}`);
      });
    }
    if (pendingHr.length) {
      parts.push(`Pending HR Outreach (${pendingHr.length} total, showing top 5):`);
      pendingHr.slice(0, 5).forEach((a, i) => {
        parts.push(`${i + 1}. ${a.company} — ${a.role}${a.outreach?.primaryHrEmail ? ` | HR: ${a.outreach.primaryHrEmail}` : ''}`);
      });
    }
    return parts.length ? parts.join('\n') : 'All HR outreach & follow-ups are up to date!';
  }

  if (cmd === '/find' || cmd === '/search') {
    const q = arg.toLowerCase();
    if (!q) return 'Usage: /find <company, title, or skill> (example: /find ai)';
    const matchedJobs = store.getJobsQueue()
      .filter((j) => `${j.title || ''} ${j.company || ''} ${j.location || ''} ${j.portal || ''}`.toLowerCase().includes(q))
      .slice(0, 5);
    const matchedApps = store.getApplications()
      .filter((a) => `${a.company || ''} ${a.role || ''} ${a.status || ''}`.toLowerCase().includes(q))
      .slice(0, 5);
    const out = [];
    if (matchedJobs.length) {
      out.push(`Saved Jobs matching "${arg}" (${matchedJobs.length}):`);
      matchedJobs.forEach((j, i) => {
        const sc = Math.round(Number(j.probabilityScore || j.score || 0));
        out.push(`${i + 1}. [${sc}%] ${j.company || j.portal} — ${j.title}${j.applyUrl || j.url ? `\n   ${j.applyUrl || j.url}` : ''}`);
      });
    }
    if (matchedApps.length) {
      out.push(`Applications matching "${arg}" (${matchedApps.length}):`);
      matchedApps.forEach((a, i) => {
        out.push(`${i + 1}. [${a.status}] ${a.company} — ${a.role}`);
      });
    }
    return out.length ? out.join('\n') : `No saved jobs or applications matched "${arg}".`;
  }

  if (cmd === '/alerts' || low === 'alerts') {
    const flushed = await flushUnnotifiedTelegramAlerts({ includeJobs: true, includeApps: true, limitJobs: 6 });
    if (flushed.notifiedJobs === 0 && flushed.notifiedApps === 0) {
      return 'All high-fit scanned jobs and interview updates have already been sent! Send /top for current top roles or /scan to fetch fresh ones.';
    }
    return '';
  }

  if (cmd === '/gmail' || low === 'gmail') {
    const gm = await requestRendererGmailScan(16000);
    if (!gm.ok) return `Gmail check skipped: ${gm.reason || 'Open Gmail tab in Work Desk first.'}`;
    if (gm.updated > 0) {
      return `Gmail Inbox checked (${gm.scanned || 0} rows) — updated ${gm.updated}:\n${(gm.matchedCompanies || []).join('\n')}`;
    }
    return `Gmail Inbox checked (${gm.scanned || 0} rows) — no new interview or reply threads found.`;
  }

  if (cmd === '/scan' || low === 'scan') {
    await sendTelegramChunked(token, chatId, 'Scanning Direct Dubai & Remote ATS boards + checking Gmail inbox…');
    let atsAdded = 0;
    let atsFound = 0;
    try {
      const p = store.getProfile();
      const disc = await jobSearchAgent.discoverDailyOpportunities('Find weekly UAE companies to apply', {
        sniperOnly: true,
        markSeen: false,
        limit: 18,
        locationFilter: p?.preferences?.searchLocation || 'uae_remote',
        freshnessDays: p?.preferences?.searchFreshnessDays ?? 7
      });
      atsFound = (disc.jobs || []).length;
      if (atsFound > 0) {
        const mergeRes = store.mergeScannedJobs((disc.jobs || []).map((j) => ({ ...j, pageNum: 1 })));
        atsAdded = mergeRes.added || 0;
      }
    } catch {}
    const gm = await requestRendererGmailScan(12000).catch(() => ({ ok: false }));
    const flushed = await flushUnnotifiedTelegramAlerts({ includeJobs: true, includeApps: true, limitJobs: 5 });
    const summaryParts = [
      `Scan complete! Direct ATS checked: ${atsFound} matches (+${atsAdded} new saved).`,
      gm.ok ? `Gmail checked (${gm.scanned || 0} rows, ${gm.updated || 0} updated).` : 'Gmail: open Gmail tab once to enable inbox scan.',
      (flushed.notifiedJobs || flushed.notifiedApps) ? 'New alerts delivered above.' : 'No brand-new un-notified alerts since last check. Send /top to view top queued roles.'
    ];
    return summaryParts.join('\n');
  }

  // Fallback: concise local AI assistant reply using live pipeline summary
  try {
    const context = buildTelegramPipelineSummary();
    const res = await ollamaClient.routeInference([
      { role: 'system', content: 'You are EdgeHire Copilot responding briefly to Mohamed inside Telegram. Answer in 2-5 concise lines using the live pipeline facts below. Mention useful slash commands like /status, /top, /due, /scan, /gmail, /alerts when relevant.\n\n' + context },
      { role: 'user', content: text }
    ], { numCtx: 2048, numPredict: 240, temperature: 0.2 });
    if (res?.text?.trim()) return res.text.trim();
  } catch {}
  return `Got your message! Try /status, /top, /due, /scan, /gmail, or /help.`;
}

let telegramPollTimer = null;
let telegramPollOffset = 0;
let telegramLastCmdToken = '';
let telegramPollInFlight = false;

async function pollTelegramCommandsOnce() {
  if (telegramPollInFlight) return;
  const { token, chatId } = getTelegramCreds();
  if (!token || !chatId) return;
  telegramPollInFlight = true;
  try {
    if (telegramLastCmdToken !== token) {
      telegramLastCmdToken = token;
      await sendTelegramApi(token, 'setMyCommands', {
        commands: [
          { command: 'status', description: 'Live CRM, Pending HR & Saved Queue counts' },
          { command: 'top', description: 'Top 5 highest-odds Dubai/Remote jobs' },
          { command: 'due', description: 'Pending HR outreach & Day-3 follow-ups' },
          { command: 'find', description: 'Search saved jobs & applications' },
          { command: 'scan', description: 'Scan ATS boards + Gmail & send new alerts' },
          { command: 'gmail', description: 'Scan Gmail inbox for interview replies' },
          { command: 'alerts', description: 'Send any un-notified scanned jobs now' },
          { command: 'ping', description: 'Check Ollama AI & EdgeHire status' },
          { command: 'help', description: 'Show all bot commands' }
        ]
      }, 6000).catch(() => {});
    }
    const upd = await sendTelegramApi(token, 'getUpdates', {
      offset: telegramPollOffset,
      timeout: 5,
      allowed_updates: ['message']
    }, 9000);
    if (!upd.ok || !Array.isArray(upd.result) || upd.result.length === 0) return;

    for (const item of upd.result) {
      telegramPollOffset = Math.max(telegramPollOffset, Number(item.update_id || 0) + 1);
      const msg = item.message;
      const incomingChat = String(msg?.chat?.id || '');
      const msgText = String(msg?.text || '').trim();
      if (!msgText || incomingChat !== chatId) continue;
      // Skip initial auto /start chatter only if older than 2 minutes? No, always reply cleanly when received live!
      const replyText = await handleTelegramBotText(msgText, { token, chatId });
      if (replyText) {
        await sendTelegramChunked(token, chatId, replyText);
      }
    }
  } catch {
  } finally {
    telegramPollInFlight = false;
  }
}

function ensureTelegramPollerRunning() {
  const { token, chatId } = getTelegramCreds();
  if (!token || !chatId) {
    if (telegramPollTimer) { clearInterval(telegramPollTimer); telegramPollTimer = null; }
    return;
  }
  if (!telegramPollTimer) {
    pollTelegramCommandsOnce();
    telegramPollTimer = setInterval(() => { pollTelegramCommandsOnce(); }, 3500);
  }
}

ipcMain.handle('telegram:flushAlerts', async () => {
  return flushUnnotifiedTelegramAlerts({ includeJobs: true, includeApps: true, limitJobs: 5 });
});

ipcMain.handle('telegram:sendAlert', async (_, { token, chatId, text }) => {
  const cleanToken = String(token || '').trim();
  const cleanChat = String(chatId || '').trim();
  const cleanText = String(text || '').trim();
  if (!cleanToken || !cleanChat || !cleanText) {
    return { ok: false, error: 'Telegram Bot Token and Chat ID are required.' };
  }
  const sendRes = await sendTelegramChunked(cleanToken, cleanChat, cleanText);
  if (sendRes.ok) {
    ensureTelegramPollerRunning();
  }
  return sendRes;
});

ipcMain.handle('resume:exportPdf', async (_, payload) => exportResumePdfInternal(payload));

ipcMain.handle('ai:checkFormMistakes', async (_, { formSnapshot, pageContext, options = {} }) => {
  ollamaClient.cancelBackgroundInference();
  const fields = Array.isArray(formSnapshot?.fields) ? formSnapshot.fields : [];
  const cvName = String(formSnapshot?.attachedCvName || '');
  if (fields.length === 0) {
    return {
      audit: {
        overallRisk: 'Caution',
        summary: 'No visible fields scanned yet — scroll onto the form or re-run Autofill.',
        alerts: []
      },
      meta: { model: 'guard-local', provider: 'local' }
    };
  }
  const profile = store.getProfile();
  const rag = await ragEngine.retrieve(`${pageContext?.title || ''} ${String(pageContext?.text || '').slice(0, 400)}`, 5);
  const messages = prompts.buildMistakeGuardMessages(profile, rag.results, formSnapshot, pageContext);
  try {
    const result = await ollamaClient.routeInference(messages, {
      model: options.model,
      preferCloud: Boolean(options.preferCloud),
      geminiKey: options.geminiKey,
      jsonMode: true,
      numCtx: 3072,
      numPredict: 650,
      temperature: 0.1
    });
    return { audit: prompts.parseJsonSafely(result.text), meta: { model: result.model, provider: result.provider } };
  } catch (err) {
    const emptyReq = fields.filter((f) => /\*/.test(String(f.label || '')) && !String(f.value || '').trim());
    const alerts = emptyReq.slice(0, 3).map((f) => ({
      fieldIndex: f.index,
      fieldLabel: f.label,
      issue: 'Required field appears empty — check before submitting.'
    }));
    return {
      audit: {
        overallRisk: alerts.length > 0 ? 'Caution' : 'Safe',
        summary: alerts.length > 0
          ? `Quick check found ${alerts.length} unfilled field(s) (AI timed out; CV: ${cvName}).`
          : `Local check passed ${fields.length} field(s) with CV ${cvName}.`,
        alerts
      },
      meta: { model: 'guard-fallback', provider: 'local-fallback', error: err.message }
    };
  }
});

ipcMain.handle('ai:draftGmailEmail', async (_, { emailInput = {}, options = {} }) => {
  const profile = store.getProfile();
  const rag = await ragEngine.retrieve(`${emailInput.company || ''} ${emailInput.role || ''} ${emailInput.purpose || ''}`, 5);
  const messages = prompts.buildEmailDraftMessages(profile, rag.results, { ...emailInput, controls: options.controls });
  const result = await ollamaClient.routeInference(messages, {
    model: options.model,
    preferCloud: Boolean(options.preferCloud),
    geminiKey: options.geminiKey,
    jsonMode: true,
    numCtx: 2560,
    numPredict: 850,
    temperature: 0.25
  });
  let draft;
  try {
    draft = prompts.parseJsonSafely(result.text);
  } catch {
    draft = {
      to: emailInput.mentionedEmail || '',
      subject: `Regarding ${emailInput.role || 'AI & Solutions Engineering'} — ${profile.name || 'Mohamed Thawfeeq M'}`,
      body: String(result.text || '').trim() || `Hi Hiring Team,\n\nI'm reaching out regarding ${emailInput.purpose || 'your open role'}.\n\nBest regards,\n${profile.name || 'Mohamed Thawfeeq M'}\n${profile.phone || ''} | ${profile.email || ''}`,
      attachHint: profile.resumePath ? profile.resumePath.split(/[\\/]/).pop() : ''
    };
  }
  return { draft, meta: { model: result.model, provider: result.provider } };
});

ipcMain.handle('ai:companyXRay', async (_, { jobData, options = {} }) => {
  const profile = store.getProfile();
  const titleHint = String(jobData?.title || '')
    .replace(/\s*\|\s*(?:LinkedIn|Indeed|Bayt|Naukrigulf).*$/i, '')
    .replace(/^\(\d+\)\s*/, '')
    .trim();
  const companyCandidate = jobData?.company || jobData?.activeCompany || jobData?.detectedCompany || (/\bat\s+([A-Za-z0-9 &.-]{2,40})/i.test(titleHint) ? RegExp.$1.trim() : '');
  const rag = await ragEngine.retrieve(`${companyCandidate} ${jobData?.activeRole || titleHint} ${String(jobData?.text || '').slice(0, 450)}`, 6);
  let liveIntel = { ok: false, summary: '', sources: [], source: 'none', fromCache: false };
  try {
    liveIntel = await webIntelService.getCompanyIntel({
      company: companyCandidate,
      url: jobData?.url || '',
      jdText: jobData?.text || '',
      allowTavily: options.useWebIntel !== false,
      purpose: 'company_xray'
    });
  } catch {}
  const messages = prompts.buildCompanyXRayMessages(profile, rag.results, {
    ...(jobData || {}),
    company: companyCandidate,
    liveIntel: liveIntel.summary || ''
  });
  const result = await ollamaClient.routeInference(messages, {
    model: options.model,
    modelTier: 'deep',
    preferCloud: Boolean(options.preferCloud),
    geminiKey: options.geminiKey,
    jsonMode: true,
    numCtx: 4096,
    numPredict: 700,
    temperature: 0.2
  });
  return {
    xray: prompts.parseJsonSafely(result.text),
    meta: { model: result.model, provider: result.provider },
    liveIntelMeta: {
      source: liveIntel.source,
      fromCache: liveIntel.fromCache,
      sources: liveIntel.sources || [],
      usage: liveIntel.usage || webIntelService.getTavilyUsage()
    }
  };
});

ipcMain.handle('ai:ambientWhisper', async (_, { pageData, options = {} }) => {
  const profile = store.getProfile();
  const rag = await ragEngine.retrieve(`${pageData?.title || ''} ${String(pageData?.text || '').slice(0, 300)}`, 2);
  const messages = prompts.buildAmbientWhisperMessages(profile, rag.results, pageData);
  const result = await ollamaClient.routeInference(messages, {
    model: options.model,
    preferCloud: Boolean(options.preferCloud),
    geminiKey: options.geminiKey,
    jsonMode: true,
    priority: 'background',
    numCtx: 2048,
    numPredict: 240,
    temperature: 0.1
  });
  return { whisper: prompts.parseJsonSafely(result.text), meta: { model: result.model } };
});

ipcMain.handle('ai:strictCritique', async (_, { userDraft, contextText, options = {} }) => {
  const profile = store.getProfile();
  const rag = await ragEngine.retrieve(`${userDraft || ''} ${String(contextText || '').slice(0, 300)}`, 5);
  const messages = prompts.buildStrictCritiqueMessages(profile, rag.results, userDraft, contextText);
  const result = await ollamaClient.routeInference(messages, {
    model: options.model,
    modelTier: 'deep',
    preferCloud: Boolean(options.preferCloud),
    geminiKey: options.geminiKey,
    jsonMode: true,
    numCtx: 4096,
    numPredict: 700,
    temperature: 0.2
  });
  return { text: result.text, model: result.model, provider: result.provider };
});

ipcMain.handle('ai:runMorningMission', async (_, options = {}) => {
  const profile = store.getProfile();
  const apps = store.getApplications();
  const today = new Date().toISOString().slice(0, 10);
  const dueFollowUps = apps.filter((a) => a.status === 'Applied' && a.followUpAt && a.followUpAt <= today);

  const disc = await jobSearchAgent.discoverDailyOpportunities('Find weekly UAE companies to apply', {
    sniperOnly: true,
    markSeen: true,
    limit: 12,
    locationFilter: options.locationFilter,
    customLocation: options.customLocation,
    freshnessDays: options.freshnessDays,
    portalItems: Array.isArray(options.portalItems) ? options.portalItems : [],
    model: options.model,
    preferCloud: options.preferCloud,
    geminiKey: options.geminiKey
  });
  const top3 = (disc.jobs || []).slice(0, 3);
  const moreOptions = (disc.jobs || []).slice(3, 12);
  const missionPicks = [];
  const usedPdfNames = new Set();

  for (let i = 0; i < top3.length; i++) {
    const job = top3[i];
    let tailoredProfile = JSON.parse(JSON.stringify(profile));
    const safeCo = String(job.company || 'Target').replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 20);
    let pdfName = `Mohamed_Thawfeeq_${safeCo}`;
    if (usedPdfNames.has(pdfName)) pdfName = `${pdfName}_${i + 1}`;
    usedPdfNames.add(pdfName);
    try {
      const rag = await ragEngine.retrieve(`${job.title} ${String(job.description || '').slice(0, 400)}`, 5);
      const msgs = prompts.buildResumeTailorMessages(profile, rag.results, { title: `${job.company} ${job.title}`, text: job.description || '' });
      const res = await ollamaClient.routeInference(msgs, {
        model: options.model,
        preferCloud: Boolean(options.preferCloud),
        geminiKey: options.geminiKey,
        numCtx: 3072,
        numPredict: 480,
        temperature: 0.15
      });
      const t = prompts.parseJsonSafely(res.text);
      if (t.headline) tailoredProfile.headline = t.headline;
      if (t.summary) tailoredProfile.summary = t.summary;
      const order = prompts.normalizeBulletOrder(t.bulletOrder, tailoredProfile.experience?.[0]?.highlights?.length || 0);
      if (tailoredProfile.experience?.[0]?.highlights?.length) {
        const orig = tailoredProfile.experience[0].highlights;
        tailoredProfile.experience[0].highlights = order.map((idx) => orig[idx]);
      }
    } catch {}

    let exported = null;
    try {
      exported = await exportResumePdfInternal({ profileInput: tailoredProfile, fileName: pdfName, setAsActive: false, persistProfile: false });
    } catch {}

    missionPicks.push({
      ...job,
      preparedPdfName: exported?.fileName || `${pdfName}.pdf`,
      preparedPdfPath: exported?.filePath || ''
    });
  }

  return {
    picks: missionPicks,
    moreOptions,
    boardCounts: disc.boardCounts || {},
    actionLaneCounts: disc.actionLaneCounts || {},
    aiVerifiedCount: disc.aiVerifiedCount || 0,
    aiRejectedCount: disc.aiRejectedCount || 0,
    freshCount: disc.freshCount ?? missionPicks.length,
    previouslyShownCount: disc.previouslyShownCount ?? 0,
    portalSearches: disc.portalSearches || [],
    dueFollowUps: dueFollowUps.slice(0, 6),
    hiddenLowOddsCount: disc.hiddenLowOddsCount,
    scannedBoardsCount: disc.scannedBoardsCount
  };
});

ipcMain.handle('resume:showFile', (_, filePath) => {
  if (filePath && fs.existsSync(filePath)) {
    shell.showItemInFolder(filePath);
    return true;
  }
  return false;
});

ipcMain.handle('resume:openPdf', async (_, filePath) => {
  if (filePath && fs.existsSync(filePath)) {
    const err = await shell.openPath(filePath);
    return !err;
  }
  return false;
});

ipcMain.handle('resume:listGenerated', () => {
  const profile = store.getProfile();
  const genDir = path.join(store.getDataDir(), 'generated');
  const files = fs.existsSync(genDir)
    ? fs.readdirSync(genDir)
        .filter((f) => f.toLowerCase().endsWith('.pdf'))
        .map((f) => {
          const full = path.join(genDir, f);
          const stat = fs.statSync(full);
          return { name: f, path: full, sizeBytes: stat.size, updatedAt: stat.mtime.toISOString() };
        })
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    : [];
  return { activePath: profile.resumePath || '', files };
});

ipcMain.handle('resume:setActivePdf', (_, filePath) => {
  if (!filePath || !fs.existsSync(filePath)) throw new Error('Selected PDF not found.');
  const profile = store.getProfile();
  profile.resumePath = filePath;
  store.saveProfile(profile);
  return { activePath: filePath };
});

ipcMain.handle('resume:downloadCommon', async (_, opts = {}) => {
  const masterProfile = store.getProfile();
  const template = opts?.template || 'consulting';
  const generated = await exportResumePdfInternal({
    profileInput: masterProfile,
    fileName: 'Mohamed_Thawfeeq_Resume',
    template,
    setAsActive: Boolean(opts?.setAsActive),
    persistProfile: false
  });

  if (opts?.silentPath) {
    fs.mkdirSync(path.dirname(opts.silentPath), { recursive: true });
    fs.copyFileSync(generated.filePath, opts.silentPath);
    return { saved: true, canceled: false, filePath: opts.silentPath, generatedPath: generated.filePath, sizeBytes: generated.sizeBytes };
  }

  const defaultDest = path.join(app.getPath('downloads'), 'Mohamed_Thawfeeq_Resume.pdf');
  const saveRes = await dialog.showSaveDialog(mainWindow, {
    title: 'Download Common Resume PDF (Share Ready)',
    defaultPath: defaultDest,
    filters: [{ name: 'PDF Document', extensions: ['pdf'] }]
  });

  if (saveRes.canceled || !saveRes.filePath) {
    return { saved: false, canceled: true, generatedPath: generated.filePath, sizeBytes: generated.sizeBytes };
  }

  fs.mkdirSync(path.dirname(saveRes.filePath), { recursive: true });
  fs.copyFileSync(generated.filePath, saveRes.filePath);
  shell.showItemInFolder(saveRes.filePath);
  if (opts?.openAfterSave) {
    await shell.openPath(saveRes.filePath);
  }
  return { saved: true, canceled: false, filePath: saveRes.filePath, generatedPath: generated.filePath, sizeBytes: generated.sizeBytes };
});

ipcMain.handle('ai:telemetry', () => {
  return {
    inference: ollamaClient.getTelemetry(),
    rag: ragEngine.getRagTelemetry(),
    tavily: webIntelService.getTavilyUsage(),
    playwright: playwrightFormAgent.getPlaywrightStatus(),
    evalSummary: evalRunner.getLastEvalReport()
  };
});
ipcMain.handle('webIntel:usage', () => webIntelService.getTavilyUsage());
ipcMain.handle('ai:runEval', async (_, opts = {}) => {
  return evalRunner.runAiEvalSuite({ includeLive: Boolean(opts?.includeLive) });
});
ipcMain.handle('ai:getLastEval', () => evalRunner.getLastEvalReport());
ipcMain.handle('portal:playwrightStatus', () => playwrightFormAgent.getPlaywrightStatus());
ipcMain.handle('portal:playwrightAssist', async (_, { url, answers = [] } = {}) => {
  const profile = store.getProfile();
  return playwrightFormAgent.openAndAssistForm({
    url,
    profile,
    answers,
    resumePath: profile.resumePath || ''
  });
});

ipcMain.handle('portal:evalFrames', async (_, { webContentsId, code }) => {
  const wc = webContents.fromId(Number(webContentsId));
  if (!wc || wc.isDestroyed()) throw new Error('Active portal webview is not ready.');
  const mainFrame = wc.mainFrame;
  const frames = (mainFrame && Array.isArray(mainFrame.framesInSubtree) && mainFrame.framesInSubtree.length)
    ? mainFrame.framesInSubtree
    : (mainFrame ? [mainFrame] : []);
  const out = [];
  for (const frame of frames) {
    try {
      const fUrl = frame.url || '';
      if (/^(about:blank|chrome-error:)/i.test(fUrl)) continue;
      const result = await frame.executeJavaScript(code, true);
      out.push({ frameId: frame.routingId, frameUrl: fUrl, isMain: frame === mainFrame, result });
    } catch {}
  }
  return out;
});

ipcMain.handle('portal:visualInspectForm', async (_, { webContentsId, questionHint = '', options = {} }) => {
  const wc = webContents.fromId(Number(webContentsId));
  if (!wc || wc.isDestroyed()) throw new Error('Active portal webview is not ready.');
  const img = await wc.capturePage();
  const jpegBuf = img.toJPEG(82);
  const imageBase64 = jpegBuf.toString('base64');
  const prompt = `Look closely at this job application webpage screenshot. Identify:
1. Any visible red validation errors ("is required", "invalid date", "must have a value") and what field caused them.
2. Any empty required fields, unselected dropdowns, radio pills, or file dropzones ("Drop file here", "Upload resume") that still need user action.
3. Whether a CAPTCHA or login blocker is on screen.
${questionHint ? `Extra focus: ${questionHint}` : ''}
Reply concisely in bullet points with exact fixes.`;
  const res = await ollamaClient.chatWithImage({
    prompt,
    imageBase64,
    preferCloud: Boolean(options.preferCloud),
    geminiKey: options.geminiKey
  });
  return { ok: true, notes: res.text, model: res.model, provider: res.provider };
});

ipcMain.handle('portal:attachResume', async (_, { webContentsId, filePath }) => {
  const profile = store.getProfile();
  const targetPath = filePath || profile.resumePath;
  if (!targetPath || !fs.existsSync(targetPath)) {
    throw new Error('Resume PDF path not found. Set resumePath in RAG Profile tab.');
  }
  const wc = webContents.fromId(Number(webContentsId));
  if (!wc || wc.isDestroyed()) {
    throw new Error('Active portal webview is not ready.');
  }
  const dbg = wc.debugger;
  dbg.attach('1.3');
  try {
    const { root } = await dbg.sendCommand('DOM.getDocument', { depth: -1, pierce: true });
    const nodeSet = new Set();
    try {
      const qRes = await dbg.sendCommand('DOM.querySelectorAll', {
        nodeId: root.nodeId,
        selector: 'input[type="file"]'
      });
      (qRes?.nodeIds || []).forEach((id) => nodeSet.add(id));
    } catch {}
    try {
      const srch = await dbg.sendCommand('DOM.performSearch', {
        query: 'input[type="file"]',
        includeUserAgentShadowDOM: true
      });
      if (srch?.searchId && srch.resultCount > 0) {
        const res = await dbg.sendCommand('DOM.getSearchResults', {
          searchId: srch.searchId,
          fromIndex: 0,
          toIndex: Math.min(10, srch.resultCount)
        });
        (res?.nodeIds || []).forEach((id) => nodeSet.add(id));
        await dbg.sendCommand('DOM.discardSearchResults', { searchId: srch.searchId }).catch(() => {});
      }
    } catch {}

    const allIds = [...nodeSet];
    if (allIds.length === 0) {
      return { attached: false, message: 'No file upload input found on this page.' };
    }

    const candidates = [];
    for (const id of allIds) {
      try {
        const attrRes = await dbg.sendCommand('DOM.getAttributes', { nodeId: id });
        const attrs = {};
        const arr = attrRes?.attributes || [];
        for (let i = 0; i < arr.length - 1; i += 2) {
          attrs[String(arr[i]).toLowerCase()] = String(arr[i + 1] || '');
        }
        const accept = String(attrs.accept || '').toLowerCase();
        const meta = `${attrs.id || ''} ${attrs.name || ''} ${attrs.class || ''} ${attrs['aria-label'] || ''} ${attrs['data-test'] || ''} ${attrs['data-automation-id'] || ''}`.toLowerCase();
        const isImageOnly = (/(?:image\/|\.(?:png|jpe?g|bmp|webp|gif|tiff?))\b/i.test(accept) && !/\.(?:pdf|doc|docx|rtf)\b/i.test(accept)) ||
          /\b(avatar|profile[-_]?photo|picture|portrait)\b/i.test(meta);
        if (isImageOnly) continue;
        let rank = 10;
        if (/file-upload-input-ref/i.test(meta)) rank += 35;
        if (/msg-form|attachment-file-input|msg-overlay/i.test(meta)) rank += 45;
        if (/\.(?:pdf|doc|docx)\b/i.test(accept)) rank += 30;
        if (/\b(resume|cv|document|attachment)\b/i.test(meta)) rank += 25;
        if (/cover[-_ ]?letter/i.test(meta)) rank -= 12;
        if (/cookie|feedback|support/i.test(meta)) rank -= 20;
        candidates.push({ id, rank, accept, meta });
      } catch {
        candidates.push({ id, rank: 1, accept: '', meta: '' });
      }
    }

    if (candidates.length === 0) {
      return { attached: false, message: 'Skipped image-only photo uploader (no resume file input found).' };
    }
    candidates.sort((a, b) => b.rank - a.rank);

    const fileSizeBytes = fs.statSync(targetPath).size;
    await dbg.sendCommand('DOM.setFileInputFiles', {
      nodeId: candidates[0].id,
      files: [targetPath]
    });

    const fnShort = path.basename(targetPath).toLowerCase();
    const checkUploadUi = async () => wc.executeJavaScript(`(() => {
      const txt = (document.body?.innerText || '').toLowerCase();
      const errEl = document.querySelector('[data-automation-id="errorMessage"], [data-automation-id="fieldErrorMessage"], [role="alert"]');
      const errText = errEl ? (errEl.innerText || '').trim().slice(0, 140) : '';
      const hasUploaded = Boolean(
        txt.includes(${JSON.stringify(fnShort)}) ||
        document.querySelector('[data-automation-id="file-upload-successful"], [data-automation-id*="file-upload-item"], [data-automation-id*="delete-file"], .jobs-document-upload-redesign-card')
      );
      const isUploading = Boolean(document.querySelector('[aria-busy="true"], [data-automation-id*="loading"], [class*="uploading"]'));
      const inp = [...document.querySelectorAll('input[type="file"]')].find((i) => i.files && i.files.length > 0);
      return { hasUploaded, isUploading, hasFiles: Boolean(inp), errText };
    })()`).catch(() => ({ hasUploaded: false, isUploading: false, hasFiles: false, errText: '' }));

    // Give Chromium's native DOM.setFileInputFiles change event time first so React/Workday doesn't double-upload
    await new Promise((r) => setTimeout(r, 750));
    let uiState = await checkUploadUi();

    if (!uiState.hasUploaded && !uiState.isUploading) {
      try {
        const resolved = await dbg.sendCommand('DOM.resolveNode', { nodeId: candidates[0].id });
        if (resolved?.object?.objectId) {
          await dbg.sendCommand('Runtime.callFunctionOn', {
            objectId: resolved.object.objectId,
            functionDeclaration: `function() {
              try { if (this._valueTracker && typeof this._valueTracker.setValue === 'function') this._valueTracker.setValue(''); } catch {}
              this.dispatchEvent(new Event('input', { bubbles: true }));
              this.dispatchEvent(new Event('change', { bubbles: true }));
            }`
          });
          await new Promise((r) => setTimeout(r, 900));
          uiState = await checkUploadUi();
        }
      } catch {}
    }

    // Last-resort dropzone fallback ONLY if both native & synthetic change did not initiate upload
    if (!uiState.hasUploaded && !uiState.isUploading) {
      try {
        const resolved = await dbg.sendCommand('DOM.resolveNode', { nodeId: candidates[0].id });
        if (resolved?.object?.objectId) {
          await dbg.sendCommand('Runtime.callFunctionOn', {
            objectId: resolved.object.objectId,
            functionDeclaration: `function() {
              try {
                if (this.files && this.files.length > 0 && typeof DataTransfer !== 'undefined') {
                  const dt = new DataTransfer();
                  dt.items.add(this.files[0]);
                  const dz = this.closest('[data-automation-id="file-upload-drop-zone"], [class*="dropzone"], [class*="drop-zone"]')
                    || document.querySelector('[data-automation-id="file-upload-drop-zone"], [class*="dropzone"]');
                  if (dz) {
                    for (const evtName of ['dragenter', 'dragover', 'drop']) {
                      dz.dispatchEvent(new DragEvent(evtName, { bubbles: true, cancelable: true, dataTransfer: dt }));
                    }
                  }
                }
              } catch {}
            }`
          });
          await new Promise((r) => setTimeout(r, 900));
          uiState = await checkUploadUi();
        }
      } catch {}
    }

    if (uiState.isUploading && !uiState.hasUploaded) {
      await new Promise((r) => setTimeout(r, 1200));
      uiState = await checkUploadUi();
    }

    const verifiedUi = Boolean(uiState.hasUploaded || uiState.isUploading || uiState.hasFiles);
    return {
      attached: true,
      verifiedUi,
      fileName: path.basename(targetPath),
      fileSizeKB: Math.round(fileSizeBytes / 1024),
      portalError: uiState.errText || '',
      count: candidates.length,
      selectedMeta: candidates[0].meta.trim().slice(0, 120)
    };
  } finally {
    try { dbg.detach(); } catch {}
  }
});

ipcMain.handle('voice:status', () => {
  const w = whisperEngine.getWhisperStatus();
  const vp = store.getVoiceprint();
  return {
    whisperReady: w.ready,
    modelName: w.modelName,
    tts: ttsService.getTtsStatus(),
    enrolled: Boolean(vp && Array.isArray(vp.vector)),
    meanPitchHz: vp?.meanPitchHz || null,
    enrolledAt: vp?.enrolledAt || null,
    samplesCount: vp?.samplesCount || 0
  };
});
ipcMain.handle('tts:preload', () => {
  ttsService.ensureKokoroLoaded().catch(() => {});
  return ttsService.getTtsStatus();
});
ipcMain.handle('tts:speak', async (_, { text, voice = 'af_heart', speed = 1.03 } = {}) => {
  return ttsService.synthesizeSpeech(text, { voice, speed });
});

ipcMain.handle('voice:validateSample', (_, { samples }) => {
  const sig = voiceprintEngine.extractVoiceSignature(Float32Array.from(samples || []));
  return { ok: true, activeFrames: sig.activeFrames, meanPitchHz: sig.meanPitchHz };
});

ipcMain.handle('voice:enroll', (_, { samplesList }) => {
  const floatClips = (samplesList || []).map((arr) => Float32Array.from(arr));
  const vp = voiceprintEngine.enrollVoiceSamples(floatClips);
  store.saveVoiceprint(vp);
  return { ok: true, meanPitchHz: vp.meanPitchHz, samplesCount: vp.samplesCount, enrolledAt: vp.enrolledAt };
});

ipcMain.handle('voice:clear', () => {
  store.clearVoiceprint();
  return { ok: true };
});

ipcMain.handle('voice:processAudio', async (_, { samples, allowUnlocked = false }) => {
  const pcm = Float32Array.from(samples || []);
  const vp = store.getVoiceprint();
  let auth = { authorized: true, similarityPct: null, reason: 'Unlocked' };

  if (vp && Array.isArray(vp.vector)) {
    auth = voiceprintEngine.verifySpeaker(pcm, vp);
    if (!auth.authorized) {
      return {
        authorized: false,
        locked: true,
        similarityPct: auth.similarityPct,
        reason: auth.reason,
        transcript: ''
      };
    }
  } else if (!allowUnlocked) {
    return {
      authorized: false,
      locked: false,
      needsEnrollment: true,
      similarityPct: 0,
      reason: 'Voiceprint not enrolled yet.',
      transcript: ''
    };
  }

  const transcript = await whisperEngine.transcribeSamples(pcm);
  return {
    authorized: true,
    locked: Boolean(vp),
    similarityPct: auth.similarityPct,
    transcript
  };
});

ipcMain.handle('voice:planActions', async (_, { command, activePageSummary = '', activePortal = 'linkedin', options = {} }) => {
  const messages = prompts.buildVoicePlanMessages(command, activePageSummary, activePortal);
  const result = await ollamaClient.routeInference(messages, {
    model: options.model,
    preferCloud: Boolean(options.preferCloud),
    geminiKey: options.geminiKey,
    numCtx: 2048,
    numPredict: 320,
    temperature: 0.05
  });
  try {
    const plan = prompts.parseJsonSafely(result.text);
    return {
      understood: Boolean(plan?.understood && Array.isArray(plan.steps) && plan.steps.length > 0),
      replySpeech: String(plan?.replySpeech || ''),
      steps: Array.isArray(plan?.steps) ? plan.steps.slice(0, 6) : []
    };
  } catch {
    return { understood: false, replySpeech: '', steps: [] };
  }
});

ipcMain.handle('portal:openExternal', (_, url) => {
  const clean = String(url || '').trim();
  if (/^https?:\/\//i.test(clean)) {
    shell.openExternal(clean);
    return true;
  }
  return false;
});

ipcMain.handle('clipboard:write', (_, text) => {
  try {
    clipboard.writeText(String(text || ''));
    return true;
  } catch {
    return false;
  }
});

ipcMain.handle('debug:saveDomDiagnostic', (_, jsonText) => {
  const str = String(jsonText || '');
  try { clipboard.writeText(str); } catch {}
  try {
    const filePath = path.join(store.getDataDir(), 'last-dom-debug.json');
    fs.writeFileSync(filePath, str, 'utf8');
    return { ok: true, filePath };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('debug:savePhaseReport', (_, { phase, data }) => {
  try {
    const cleanPhase = String(phase || 'general').replace(/[^a-z0-9_-]/gi, '').slice(0, 32) || 'general';
    const filePath = path.join(store.getDataDir(), `last-debug-${cleanPhase}.json`);
    fs.writeFileSync(filePath, JSON.stringify(data || {}, null, 2), 'utf8');
    return { ok: true, filePath };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

app.whenReady().then(() => {
  if (!gotSingleLock) return;
  if (app.isPackaged) {
    store.setDataDir(path.join(app.getPath('userData'), 'edgehire-data'));
  }
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback) => {
    if (permission === 'media' && wc === mainWindow?.webContents) {
      return callback(true);
    }
    callback(false);
  });
  createWindow();
  // Warm up local RAG index & pre-load chat model into VRAM silently on boot
  ragEngine.syncRagIndex().catch(() => {});
  ollamaClient.warmupChatModel().catch(() => {});
  // Start 2-way Telegram command listener & flush any un-notified scanned items once ready
  setTimeout(() => {
    ensureTelegramPollerRunning();
    flushUnnotifiedTelegramAlerts({ includeJobs: true, includeApps: true, limitJobs: 5 }).catch(() => {});
  }, 2200);
});

app.on('before-quit', () => {
  if (telegramPollTimer) { clearInterval(telegramPollTimer); telegramPollTimer = null; }
  try {
    session.fromPartition('persist:portals')?.cookies?.flushStore?.().catch(() => {});
  } catch {}
});

app.on('window-all-closed', () => {
  try {
    session.fromPartition('persist:portals')?.cookies?.flushStore?.().catch(() => {});
  } catch {}
  if (process.platform !== 'darwin') app.quit();
});
