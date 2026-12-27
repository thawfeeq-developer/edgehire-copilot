const { pcmFloatToWavBuffer } = require('./voiceprintEngine');

let ttsInstance = null;
let ttsLoadingPromise = null;
let lastTtsError = null;
let lastLoadMs = null;

function encodeRawAudioToWavBase64(rawAudio) {
  if (!rawAudio) throw new Error('Empty Kokoro RawAudio');
  if (typeof rawAudio.toWav === 'function') {
    const wav = rawAudio.toWav();
    const buf = Buffer.isBuffer(wav) ? wav : Buffer.from(wav);
    return `data:audio/wav;base64,${buf.toString('base64')}`;
  }
  const pcm = rawAudio.audio || rawAudio.data;
  const sr = Number(rawAudio.sampling_rate || rawAudio.sampleRate || 24000);
  if (!pcm || !pcm.length) throw new Error('Missing PCM audio samples');
  const buf = pcmFloatToWavBuffer(Float32Array.from(pcm), sr);
  return `data:audio/wav;base64,${buf.toString('base64')}`;
}

async function ensureKokoroLoaded() {
  if (ttsInstance) return ttsInstance;
  if (ttsLoadingPromise) return ttsLoadingPromise;

  const t0 = Date.now();
  ttsLoadingPromise = (async () => {
    try {
      const mod = require('kokoro-js');
      const KokoroTTS = mod.KokoroTTS || mod.default?.KokoroTTS;
      if (!KokoroTTS) throw new Error('KokoroTTS class unavailable');
      ttsInstance = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
        dtype: 'q8',
        device: 'cpu'
      });
      lastLoadMs = Date.now() - t0;
      lastTtsError = null;
      return ttsInstance;
    } catch (err) {
      lastTtsError = err.message;
      ttsLoadingPromise = null;
      throw err;
    }
  })();

  return ttsLoadingPromise;
}

function getTtsStatus() {
  return {
    engine: 'kokoro-82m-onnx',
    ready: Boolean(ttsInstance),
    loading: Boolean(ttsLoadingPromise && !ttsInstance),
    lastLoadMs,
    lastError: lastTtsError
  };
}

async function synthesizeSpeech(text, { voice = 'af_heart', speed = 1.03, waitIfLoadingMs = 6500 } = {}) {
  const cleanText = String(text || '')
    .replace(/[*#`_~>]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 480);
  if (!cleanText) return { ok: false, fallback: 'empty' };

  if (!ttsInstance) {
    // Kick off non-blocking load; allow a short wait in case model is already cached locally
    try {
      await Promise.race([
        ensureKokoroLoaded(),
        new Promise((_, rej) => setTimeout(() => rej(new Error('KOKORO_WARMING_UP')), waitIfLoadingMs))
      ]);
    } catch (err) {
      return {
        ok: false,
        loading: err.message === 'KOKORO_WARMING_UP',
        fallback: 'speechSynthesis',
        reason: err.message
      };
    }
  }

  const audio = await ttsInstance.generate(cleanText, { voice, speed });
  const wavDataUrl = encodeRawAudioToWavBase64(audio);
  return {
    ok: true,
    engine: 'kokoro-82m-onnx',
    voice,
    wavDataUrl
  };
}

module.exports = {
  ensureKokoroLoaded,
  getTtsStatus,
  synthesizeSpeech
};
