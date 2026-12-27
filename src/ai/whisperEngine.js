const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const voiceprintEngine = require('./voiceprintEngine');

const WHISPER_COMMAND_PROMPT =
  'Open Naukri. Open Naukrigulf. Open LinkedIn. Open Indeed UAE. Open Bayt. Open Gmail. Open Apply. ' +
  'Open Resume Studio. Open Queue CRM. Morning Mission. Find Today Jobs. Scan List Top 3. ' +
  'Autofill Page. Check Mistakes. Company X-Ray. Tailor Resume. Read Tab. ' +
  'Scroll Down. Scroll Up. Click Easy Apply. Click Next. Click Continue. Click Submit. Confirm Submit. Check Privacy Policy.';

function resolveWhisperPaths() {
  const candidates = [
    path.resolve(__dirname, '../../vendor/whisper'),
    path.join(process.resourcesPath || '', 'vendor', 'whisper')
  ];
  for (const base of candidates) {
    const bin1 = path.join(base, 'Release', 'whisper-cli.exe');
    const bin2 = path.join(base, 'whisper-cli.exe');
    const binPath = fs.existsSync(bin1) ? bin1 : (fs.existsSync(bin2) ? bin2 : '');
    const baseModel = path.join(base, 'ggml-base.en.bin');
    const tinyModel = path.join(base, 'ggml-tiny.en.bin');
    const modelPath = fs.existsSync(baseModel) ? baseModel : (fs.existsSync(tinyModel) ? tinyModel : '');
    if (binPath && modelPath) {
      return { ready: true, binPath, modelPath, modelName: path.basename(modelPath) };
    }
  }
  return { ready: false, binPath: '', modelPath: '', modelName: '' };
}

function getWhisperStatus() {
  return resolveWhisperPaths();
}

/**
 * Transcribes mono 16kHz Float32/Int16 audio samples offline using bundled whisper-cli.exe.
 */
async function transcribeSamples(rawSamples) {
  const paths = resolveWhisperPaths();
  if (!paths.ready) {
    throw new Error('Offline Whisper binary/model not found in vendor/whisper.');
  }

  const wavBuffer = voiceprintEngine.encodeWavPcm16(rawSamples, voiceprintEngine.SAMPLE_RATE);
  const tmpWav = path.join(os.tmpdir(), `eh_voice_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.wav`);
  fs.writeFileSync(tmpWav, wavBuffer);

  try {
    const stdout = await new Promise((resolve, reject) => {
      execFile(
        paths.binPath,
        [
          '-m', paths.modelPath,
          '-f', tmpWav,
          '-t', '6',
          '-nt',
          '-np',
          '-sns',
          '-l', 'en',
          '--prompt', WHISPER_COMMAND_PROMPT
        ],
        { cwd: path.dirname(paths.binPath), timeout: 18000, windowsHide: true },
        (err, out, errOut) => {
          if (err) return reject(new Error(errOut || err.message));
          resolve(out || '');
        }
      );
    });

    return String(stdout)
      .replace(/\[[^\]]+\]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  } finally {
    try { if (fs.existsSync(tmpWav)) fs.unlinkSync(tmpWav); } catch {}
  }
}

module.exports = {
  getWhisperStatus,
  transcribeSamples
};
