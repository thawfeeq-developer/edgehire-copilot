const fs = require('fs');
const path = require('path');

/**
 * Loads key=value pairs from a .env file into process.env if not already defined.
 * @param {string} envPath
 */
function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    if (key && val) {
      process.env[key] = val;
    }
  }
}

const ROOT_DIR = path.resolve(__dirname, '../..');
loadEnvFile(path.join(ROOT_DIR, '.env'));
if (process.resourcesPath) {
  loadEnvFile(path.join(process.resourcesPath, '.env'));
}

module.exports = {
  ROOT_DIR,
  DATA_DIR: path.join(ROOT_DIR, 'data'),
  OLLAMA_BASE_URL: (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/+$/, ''),
  OLLAMA_CHAT_MODEL: process.env.OLLAMA_CHAT_MODEL || 'qwen2.5:7b',
  OLLAMA_DEEP_MODEL: process.env.OLLAMA_DEEP_MODEL || 'qwen2.5:14b',
  OLLAMA_VISION_MODEL: process.env.OLLAMA_VISION_MODEL || 'qwen2.5vl:7b',
  OLLAMA_EMBED_MODEL: process.env.OLLAMA_EMBED_MODEL || 'nomic-embed-text',
  AI_TIMEOUT_MS: Number(process.env.AI_TIMEOUT_MS) || 25000,
  AI_MAX_RETRIES: Number(process.env.AI_MAX_RETRIES) || 2,
  TAVILY_API_KEY: (process.env.TAVILY_API_KEY || '').trim(),
  TAVILY_DAILY_CAP: Math.max(1, Number(process.env.TAVILY_DAILY_CAP) || 30),
  TAVILY_MONTHLY_CAP: Math.max(1, Number(process.env.TAVILY_MONTHLY_CAP) || 950),
  GEMINI_API_KEY: (process.env.GEMINI_API_KEY || '').trim()
};
