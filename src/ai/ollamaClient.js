const config = require('../config/env');

/**
 * 3-Layer Circuit Breaker guarding local & cloud inference calls:
 * 1) Consecutive failure cap -> opens circuit temporarily
 * 2) Cooldown window -> probes recovery automatically
 * 3) Per-call AbortController timeout budget
 */
class CircuitBreaker {
  constructor({ failureThreshold = 3, cooldownMs = 20000 } = {}) {
    this.failureThreshold = failureThreshold;
    this.cooldownMs = cooldownMs;
    this.failures = 0;
    this.openedAt = 0;
  }

  canAttempt() {
    if (this.failures < this.failureThreshold) return true;
    return Date.now() - this.openedAt >= this.cooldownMs;
  }

  recordSuccess() {
    this.failures = 0;
    this.openedAt = 0;
  }

  recordFailure() {
    this.failures += 1;
    if (this.failures >= this.failureThreshold) {
      this.openedAt = Date.now();
    }
  }

  state() {
    if (this.failures < this.failureThreshold) return 'CLOSED';
    return this.canAttempt() ? 'HALF_OPEN' : 'OPEN';
  }
}

const localBreaker = new CircuitBreaker({ failureThreshold: 3, cooldownMs: 15000 });
const activeBackgroundControllers = new Set();
const activeChatControllers = new Map();

function cancelBackgroundInference() {
  for (const ctrl of activeBackgroundControllers) {
    try { ctrl.abort(); } catch {}
  }
  activeBackgroundControllers.clear();
}

function cancelChatRequest(requestId) {
  if (!requestId) return false;
  const entry = activeChatControllers.get(requestId);
  if (!entry) return false;
  entry.userCancelled = true;
  try { entry.controller.abort(); } catch {}
  return true;
}

function isChatRequestCancelled(requestId) {
  return Boolean(requestId && activeChatControllers.get(requestId)?.userCancelled);
}

const runtimeTelemetry = {
  totalLocalCalls: 0,
  totalCloudCalls: 0,
  totalCloudFallbacks: 0,
  totalVisionCalls: 0,
  lastTokPerSec: null,
  lastLoadMs: null,
  lastTotalMs: null,
  lastProvider: 'none',
  lastModel: null,
  lastModelTier: 'fast'
};
let cachedTagsSnapshot = { fetchedAt: 0, chatModels: [], embedModels: [] };

function getTelemetry() {
  return {
    ...runtimeTelemetry,
    breakerState: localBreaker.state()
  };
}

async function fetchWithTimeout(url, options = {}, timeoutMs = config.AI_TIMEOUT_MS, externalSignal = null) {
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * Inspects local Ollama daemon models and classifies chat vs embedding capabilities.
 */
async function checkHealth(baseUrl = config.OLLAMA_BASE_URL) {
  try {
    const res = await fetchWithTimeout(`${baseUrl}/api/tags`, {}, 3000);
    if (!res.ok) {
      return { online: false, chatModels: [], embedModels: [], error: `HTTP ${res.status}` };
    }
    const data = await res.json();
    const models = data.models || [];
    const embedModels = models
      .filter((m) =>
        m.name.includes('embed') ||
        m.name.includes('bge-m3') ||
        (Array.isArray(m.capabilities) && m.capabilities.includes('embedding') && !m.capabilities.includes('completion'))
      )
      .map((m) => m.name);
    const chatModels = models
      .map((m) => m.name)
      .filter((name) => !embedModels.includes(name) && !name.includes('embed'));

    cachedTagsSnapshot = { fetchedAt: Date.now(), chatModels, embedModels };

    const activeChatModel = chatModels.includes(config.OLLAMA_CHAT_MODEL)
      ? config.OLLAMA_CHAT_MODEL
      : (chatModels.find((n) => n.startsWith('qwen2.5') && !/vl/i.test(n)) || chatModels[0] || null);
    const deepModel = chatModels.find((n) => n === config.OLLAMA_DEEP_MODEL || n.startsWith(config.OLLAMA_DEEP_MODEL))
      || chatModels.find((n) => /(?:14b|32b|70b)/i.test(n) && !/vl/i.test(n))
      || null;
    const visionModel = chatModels.find((n) => n === config.OLLAMA_VISION_MODEL || /(?:qwen.*vl|vision|llava|minicpm-v|pixtral|gemma3)/i.test(n)) || null;
    const activeEmbedModel = embedModels.find((n) => n.startsWith(config.OLLAMA_EMBED_MODEL))
      || embedModels.find((n) => n.startsWith('bge-m3'))
      || embedModels[0]
      || null;

    if (activeChatModel) localBreaker.recordSuccess();
    return {
      online: Boolean(activeChatModel),
      chatModels,
      embedModels,
      activeChatModel,
      deepModel,
      hasDeep: Boolean(deepModel),
      visionModel,
      hasVision: Boolean(visionModel),
      activeEmbedModel,
      breakerState: localBreaker.state()
    };
  } catch (err) {
    return {
      online: false,
      chatModels: [],
      embedModels: [],
      activeChatModel: null,
      activeEmbedModel: null,
      breakerState: localBreaker.state(),
      error: err.message
    };
  }
}

/**
 * Generates normalized embedding vectors via Ollama /api/embed (nomic-embed-text).
 */
async function embedText(text, model = config.OLLAMA_EMBED_MODEL) {
  const input = String(text || '').trim();
  if (!input) throw new Error('Cannot embed empty text.');
  const res = await fetchWithTimeout(
    `${config.OLLAMA_BASE_URL}/api/embed`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, input, keep_alive: '60m' })
    },
    10000
  );
  if (!res.ok) {
    throw new Error(`Ollama embed HTTP ${res.status}`);
  }
  const json = await res.json();
  const vector = json.embeddings?.[0];
  if (!Array.isArray(vector) || vector.length === 0) {
    throw new Error('Ollama returned empty embedding vector.');
  }
  return vector;
}

async function resolveModelForTier({ model = null, modelTier = 'fast' } = {}) {
  if (model && (modelTier === 'fast' || model !== config.OLLAMA_CHAT_MODEL)) return model;
  if (modelTier === 'deep' || modelTier === 'vision') {
    if (Date.now() - cachedTagsSnapshot.fetchedAt > 60000 || !cachedTagsSnapshot.chatModels.length) {
      await checkHealth().catch(() => null);
    }
    const list = cachedTagsSnapshot.chatModels || [];
    if (modelTier === 'deep') {
      const deep = list.find((n) => n === config.OLLAMA_DEEP_MODEL || n.startsWith(config.OLLAMA_DEEP_MODEL))
        || list.find((n) => /(?:14b|32b)/i.test(n) && !/vl/i.test(n));
      if (deep) return deep;
    }
    if (modelTier === 'vision') {
      const vis = list.find((n) => n === config.OLLAMA_VISION_MODEL || /(?:vl|vision|llava)/i.test(n));
      if (vis) return vis;
    }
  }
  return config.OLLAMA_CHAT_MODEL;
}

/**
 * Streams chat tokens from local Ollama /api/chat guarded by the 3-layer circuit breaker.
 */
async function chatStream(messages, { model = null, modelTier = 'fast', priority = 'interactive', numCtx = 3072, numPredict = 850, temperature = 0.2, tools, jsonMode = false, timeoutMs = Math.max(90000, config.AI_TIMEOUT_MS), externalSignal = null, onToken } = {}) {
  if (!localBreaker.canAttempt()) {
    throw new Error('Local Ollama circuit breaker is OPEN (cooling down after repeated errors).');
  }

  const bgCtrl = priority === 'background' ? new AbortController() : null;
  if (bgCtrl) activeBackgroundControllers.add(bgCtrl);
  const sigToUse = externalSignal || (bgCtrl ? bgCtrl.signal : null);

  const resolvedModel = await resolveModelForTier({ model, modelTier });
  const keepAlive = /(?:14b|32b|vl)/i.test(resolvedModel) ? '10m' : '60m';
  const reqPayload = {
    model: resolvedModel,
    stream: true,
    keep_alive: keepAlive,
    options: { temperature, num_ctx: numCtx, num_predict: numPredict },
    messages
  };
  if (jsonMode && !(Array.isArray(tools) && tools.length > 0)) {
    reqPayload.format = 'json';
  }
  if (Array.isArray(tools) && tools.length > 0) {
    reqPayload.tools = tools;
  }
  const body = JSON.stringify(reqPayload);

  const tStart = Date.now();
  try {
    const res = await fetchWithTimeout(`${config.OLLAMA_BASE_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body
    }, timeoutMs, sigToUse);
    if (!res.ok || !res.body) {
      localBreaker.recordFailure();
      throw new Error(`Ollama chat HTTP ${res.status}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let fullText = '';
    const toolCalls = [];
    let evalStats = {};
    let finishReason = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        const clean = line.trim();
        if (!clean) continue;
        try {
          const parsed = JSON.parse(clean);
          const delta = parsed.message?.content || '';
          if (delta) {
            fullText += delta;
            if (onToken) onToken(fullText, delta);
          }
          if (Array.isArray(parsed.message?.tool_calls)) {
            for (const tc of parsed.message.tool_calls) {
              if (tc?.function?.name) toolCalls.push(tc);
            }
          }
          if (parsed.done) {
            finishReason = parsed.done_reason || 'stop';
            evalStats = {
              evalCount: parsed.eval_count || 0,
              evalDurationMs: Math.round((parsed.eval_duration || 0) / 1e6),
              loadDurationMs: Math.round((parsed.load_duration || 0) / 1e6)
            };
          }
        } catch {
          // Ignore partial NDJSON lines
        }
      }
    }

    localBreaker.recordSuccess();
    const tokPerSec = evalStats.evalCount && evalStats.evalDurationMs
      ? Number((evalStats.evalCount / (evalStats.evalDurationMs / 1000)).toFixed(1))
      : null;
    runtimeTelemetry.totalLocalCalls += 1;
    runtimeTelemetry.lastTokPerSec = tokPerSec;
    runtimeTelemetry.lastLoadMs = evalStats.loadDurationMs ?? null;
    runtimeTelemetry.lastTotalMs = Date.now() - tStart;
    runtimeTelemetry.lastProvider = 'ollama-local';
    runtimeTelemetry.lastModel = resolvedModel;
    runtimeTelemetry.lastModelTier = modelTier;
    return { text: fullText.trim(), toolCalls, model: resolvedModel, provider: 'ollama-local', finishReason, stats: { ...evalStats, tokPerSec } };
  } catch (err) {
    if (err?.name !== 'AbortError') {
      localBreaker.recordFailure();
    }
    throw err;
  } finally {
    if (bgCtrl) activeBackgroundControllers.delete(bgCtrl);
  }
}

/**
 * Pre-loads the local chat model into GPU VRAM silently so first chat turns reply immediately.
 */
async function warmupChatModel(model = config.OLLAMA_CHAT_MODEL) {
  try {
    const res = await fetchWithTimeout(`${config.OLLAMA_BASE_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages: [], keep_alive: '60m' })
    }, 60000);
    return res.ok;
  } catch {
    return false;
  }
}

async function chatOnce(messages, opts = {}) {
  return chatStream(messages, opts);
}

/**
 * Optional Gemini Cloud backup when GEMINI_API_KEY is supplied and local inference is unavailable.
 */
async function callGeminiBackup(messages, apiKey = '', opts = {}) {
  const resolvedKey = (apiKey || config.GEMINI_API_KEY || '').trim();
  if (!resolvedKey) throw new Error('Gemini API key not configured.');
  const prompt = messages.map((m) => `${m.role.toUpperCase()}: ${m.content}`).join('\n\n');
  const models = ['gemini-flash-latest', 'gemini-3-flash-preview', 'gemini-2.5-flash'];
  const maxOutputTokens = Math.max(2048, Math.min(8192, Number(opts.numPredict) || 2048));
  const temperature = typeof opts.temperature === 'number' ? opts.temperature : 0.2;
  const timeoutMs = Math.max(15000, Number(opts.timeoutMs) || config.AI_TIMEOUT_MS);
  const useStream = typeof opts.onToken === 'function';
  const genConfig = { temperature, maxOutputTokens };
  if (opts.jsonMode) {
    genConfig.responseMimeType = 'application/json';
  }
  const getGenConfigForModel = (modelName) => {
    if (opts.jsonMode && /gemini-(?:flash-latest|2\.5-flash)/i.test(modelName)) {
      return { ...genConfig, thinkingConfig: { thinkingBudget: 0 } };
    }
    return genConfig;
  };
  let lastErr = null;
  const tStart = Date.now();
  for (const m of models) {
    const modelGenConfig = getGenConfigForModel(m);
    if (useStream) {
      const sseUrl = `https://generativelanguage.googleapis.com/v1beta/models/${m}:streamGenerateContent?alt=sse`;
      const res = await fetchWithTimeout(sseUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': resolvedKey },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: modelGenConfig
        })
      }, timeoutMs, opts.externalSignal || null);
      if (res.ok && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buf = '';
        let fullText = '';
        let finishReason = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const lines = buf.split('\n');
          buf = lines.pop() || '';
          for (const line of lines) {
            const clean = line.trim();
            if (!clean.startsWith('data:')) continue;
            const jsonStr = clean.slice(5).trim();
            if (!jsonStr || jsonStr === '[DONE]') continue;
            try {
              const obj = JSON.parse(jsonStr);
              const cand = obj.candidates?.[0];
              if (cand?.finishReason) finishReason = cand.finishReason;
              const parts = cand?.content?.parts || [];
              const delta = parts.map((p) => p?.text || '').join('');
              if (delta) {
                fullText += delta;
                opts.onToken(fullText, delta);
              }
            } catch {}
          }
        }
        if (fullText.trim()) {
          runtimeTelemetry.totalCloudCalls += 1;
          runtimeTelemetry.lastTotalMs = Date.now() - tStart;
          runtimeTelemetry.lastProvider = 'gemini-backup';
          runtimeTelemetry.lastModel = m;
          runtimeTelemetry.lastModelTier = 'cloud';
          return { text: fullText.trim(), toolCalls: [], model: m, provider: 'gemini-backup', finishReason: finishReason || 'STOP', stats: {} };
        }
      } else {
        lastErr = new Error(`Gemini stream HTTP ${res.status} (${m})`);
        continue;
      }
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`;
    const res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': resolvedKey },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: modelGenConfig
      })
    }, timeoutMs, opts.externalSignal || null);
    if (!res.ok) {
      lastErr = new Error(`Gemini backup HTTP ${res.status} (${m})`);
      continue;
    }
    const data = await res.json();
    const cand = data.candidates?.[0];
    const finishReason = cand?.finishReason || 'STOP';
    const text = cand?.content?.parts?.[0]?.text || '';
    if (!text) {
      lastErr = new Error(`Empty Gemini response (${m}, reason: ${finishReason}).`);
      continue;
    }
    if (useStream) opts.onToken(text.trim(), text.trim());
    runtimeTelemetry.totalCloudCalls += 1;
    runtimeTelemetry.lastTotalMs = Date.now() - tStart;
    runtimeTelemetry.lastProvider = 'gemini-backup';
    runtimeTelemetry.lastModel = m;
    runtimeTelemetry.lastModelTier = 'cloud';
    return { text: text.trim(), toolCalls: [], model: m, provider: 'gemini-backup', finishReason, stats: {} };
  }
  throw lastErr || new Error('Gemini backup failed.');
}

/**
 * 80/20 Local-First Router: attempts local GPU Ollama first, falling back to optional cloud if configured.
 */
async function routeInference(messages, opts = {}) {
  const preferCloud = Boolean(opts.preferCloud);
  const geminiKey = (opts.geminiKey || config.GEMINI_API_KEY || '').trim();
  const reqId = opts.requestId || '';
  const chatEntry = reqId ? { controller: new AbortController(), userCancelled: false } : null;
  if (chatEntry) activeChatControllers.set(reqId, chatEntry);
  const forwardedOpts = chatEntry ? { ...opts, externalSignal: chatEntry.controller.signal } : opts;
  try {
    if (preferCloud && geminiKey) {
      try {
        return await callGeminiBackup(messages, geminiKey, forwardedOpts);
      } catch (cloudErr) {
        if (chatEntry?.userCancelled) throw cloudErr;
        return await chatStream(messages, forwardedOpts);
      }
    }
    try {
      return await chatStream(messages, forwardedOpts);
    } catch (localErr) {
      if (chatEntry?.userCancelled) throw localErr;
      if (localErr?.name === 'AbortError' && opts.priority === 'background') {
        throw localErr;
      }
      if (geminiKey) {
        runtimeTelemetry.totalCloudFallbacks += 1;
        runtimeTelemetry.lastProvider = 'gemini-backup';
        return await callGeminiBackup(messages, geminiKey, forwardedOpts);
      }
      throw localErr;
    }
  } finally {
    if (chatEntry) activeChatControllers.delete(reqId);
  }
}

/**
 * Multimodal image analysis: uses local Ollama Vision model (e.g. qwen2.5vl) first or Gemini multimodal fallback.
 */
async function chatWithImage({ prompt, imageBase64, model = null, preferCloud = false, geminiKey = '' } = {}) {
  const resolvedKey = (geminiKey || config.GEMINI_API_KEY || '').trim();
  const b64 = String(imageBase64 || '').replace(/^data:image\/[a-z]+;base64,/i, '');
  if (!b64) throw new Error('Missing image payload for visual inspection.');

  const runGeminiVision = async () => {
    if (!resolvedKey) throw new Error('No Gemini key configured.');
    let lastErr = null;
    for (const m of ['gemini-flash-latest', 'gemini-3-flash-preview', 'gemini-2.5-flash']) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`;
      const res = await fetchWithTimeout(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': resolvedKey },
        body: JSON.stringify({
          contents: [{
            role: 'user',
            parts: [
              { text: prompt },
              { inline_data: { mime_type: 'image/jpeg', data: b64 } }
            ]
          }],
          generationConfig: { temperature: 0.15, maxOutputTokens: 700 }
        })
      }, 18000);
      if (!res.ok) {
        lastErr = new Error(`Gemini Vision HTTP ${res.status} (${m})`);
        continue;
      }
      const data = await res.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (!text) {
        lastErr = new Error(`Empty Gemini Vision output (${m}).`);
        continue;
      }
      return { text: text.trim(), model: m, provider: 'gemini-vision' };
    }
    throw lastErr || new Error('Gemini Vision failed.');
  };

  if (preferCloud && resolvedKey) {
    return runGeminiVision();
  }

  let visionModel = model;
  if (!visionModel) {
    const h = await checkHealth();
    visionModel = h.visionModel || null;
  }

  if (visionModel) {
    const res = await fetchWithTimeout(`${config.OLLAMA_BASE_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: visionModel,
        stream: false,
        options: { temperature: 0.15, num_ctx: 4096, num_predict: 650 },
        messages: [{ role: 'user', content: prompt, images: [b64] }]
      })
    }, 22000);
    if (!res.ok) {
      if (resolvedKey) return runGeminiVision();
      throw new Error(`Ollama Vision HTTP ${res.status}`);
    }
    const data = await res.json();
    const text = data.message?.content || '';
    return { text: text.trim(), model: visionModel, provider: 'ollama-vision' };
  }

  if (resolvedKey) return runGeminiVision();
  throw new Error('No Vision model installed — run "ollama pull qwen2.5vl:7b" or add a Gemini key in Settings.');
}

async function pullModel(modelName, onProgress = () => {}) {
  const cleanName = String(modelName || '').trim();
  if (!cleanName) throw new Error('Model name required.');
  const res = await fetch(`${config.OLLAMA_BASE_URL}/api/pull`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: cleanName, stream: true })
  });
  if (!res.ok) throw new Error(`Ollama pull HTTP ${res.status}`);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  let lastPct = -1;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop() || '';
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const obj = JSON.parse(line);
        if (obj.error) throw new Error(obj.error);
        const pct = obj.total > 0 ? Math.min(100, Math.round((obj.completed / obj.total) * 100)) : null;
        if (pct !== lastPct || obj.status === 'success') {
          lastPct = pct;
          onProgress({ model: cleanName, status: obj.status || 'downloading', pct });
        }
      } catch (e) {
        if (e.message && !e.message.includes('JSON')) throw e;
      }
    }
  }
  return { ok: true, model: cleanName };
}

module.exports = {
  CircuitBreaker,
  cancelBackgroundInference,
  cancelChatRequest,
  isChatRequestCancelled,
  checkHealth,
  embedText,
  chatStream,
  chatOnce,
  warmupChatModel,
  routeInference,
  callGeminiBackup,
  chatWithImage,
  pullModel,
  getTelemetry
};
