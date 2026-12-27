const ollamaClient = require('../ai/ollamaClient');
const prompts = require('../ai/copilotPrompts');

/**
 * Invokes an LLM expecting valid JSON, enforcing jsonMode: true,
 * retrying once strictly on local Ollama format:'json' if parsing fails.
 */
async function invokeJsonWithRetry(messages, opts = {}) {
  const {
    model,
    preferCloud = false,
    geminiKey = '',
    requestId,
    modelTier = 'fast',
    priority = 'interactive',
    numCtx = 3072,
    numPredict = 850,
    timeoutMs = 35000,
    temperature = 0.15,
    retryLocalOnParseFail = true
  } = opts;

  let result = await ollamaClient.routeInference(messages, {
    requestId,
    model,
    modelTier,
    priority,
    preferCloud: Boolean(preferCloud),
    geminiKey,
    jsonMode: true,
    numCtx,
    numPredict,
    timeoutMs,
    temperature
  });

  try {
    const parsed = prompts.parseJsonSafely(result.text);
    return { ok: true, parsed, result, retried: false };
  } catch (firstErr) {
    if (!retryLocalOnParseFail) {
      return { ok: false, error: firstErr, result, retried: false };
    }
    try {
      const retryRes = await ollamaClient.chatStream(messages, {
        model,
        modelTier: 'fast',
        priority,
        jsonMode: true,
        numCtx,
        numPredict,
        timeoutMs: Math.max(40000, timeoutMs),
        temperature: 0.05
      });
      result = retryRes;
      const parsed = prompts.parseJsonSafely(retryRes.text);
      return { ok: true, parsed, result: retryRes, retried: true };
    } catch (retryErr) {
      return { ok: false, error: retryErr, firstError: firstErr, result, retried: true };
    }
  }
}

module.exports = {
  invokeJsonWithRetry
};
