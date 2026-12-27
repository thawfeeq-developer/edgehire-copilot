/**
 * Pure-JS 16kHz PCM Speaker Voiceprint Engine (VAD + Mel Filterbank MFCC + Autocorrelation F0 Pitch)
 * and 16-bit WAV encoder for offline Whisper speech recognition.
 */

const SAMPLE_RATE = 16000;
const FRAME_SIZE = 512;
const HOP_SIZE = 160;
const NUM_MEL_FILTERS = 26;
const NUM_MFCC = 16;

function hzToMel(hz) {
  return 2595 * Math.log10(1 + hz / 700);
}

function melToHz(mel) {
  return 700 * (Math.pow(10, mel / 2595) - 1);
}

function buildHannWindow(size) {
  const win = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    win[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (size - 1)));
  }
  return win;
}

function buildMelBank(numFilters, fftSize, sampleRate) {
  const lowMel = hzToMel(80);
  const highMel = hzToMel(7600);
  const melPoints = [];
  for (let i = 0; i < numFilters + 2; i++) {
    melPoints.push(lowMel + ((highMel - lowMel) * i) / (numFilters + 1));
  }
  const bins = melPoints.map((m) => Math.floor(((fftSize + 1) * melToHz(m)) / sampleRate));
  const halfBins = fftSize / 2 + 1;
  const bank = [];
  for (let f = 1; f <= numFilters; f++) {
    const row = new Float32Array(halfBins);
    const left = bins[f - 1];
    const center = bins[f];
    const right = bins[f + 1];
    for (let k = left; k < center; k++) {
      if (center > left) row[k] = (k - left) / (center - left);
    }
    for (let k = center; k <= right; k++) {
      if (right > center) row[k] = (right - k) / (right - center);
    }
    bank.push(row);
  }
  return bank;
}

const HANN_WIN = buildHannWindow(FRAME_SIZE);
const MEL_BANK = buildMelBank(NUM_MEL_FILTERS, FRAME_SIZE, SAMPLE_RATE);

function fftMagnitudeSq(frame) {
  const N = frame.length;
  const re = new Float32Array(N);
  const im = new Float32Array(N);
  for (let i = 0; i < N; i++) re[i] = frame[i];

  let j = 0;
  for (let i = 1; i < N; i++) {
    let bit = N >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr;
      const ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }

  for (let len = 2; len <= N; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    for (let i = 0; i < N; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let k = 0; k < len / 2; k++) {
        const uRe = re[i + k];
        const uIm = im[i + k];
        const vRe = re[i + k + len / 2] * wRe - im[i + k + len / 2] * wIm;
        const vIm = re[i + k + len / 2] * wIm + im[i + k + len / 2] * wRe;
        re[i + k] = uRe + vRe;
        im[i + k] = uIm + vIm;
        re[i + k + len / 2] = uRe - vRe;
        im[i + k + len / 2] = uIm - vIm;
        const nextRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nextRe;
      }
    }
  }

  const mag = new Float32Array(N / 2 + 1);
  for (let k = 0; k <= N / 2; k++) {
    mag[k] = re[k] * re[k] + im[k] * im[k];
  }
  return mag;
}

function estimatePitchHz(frame, sampleRate = SAMPLE_RATE) {
  const minLag = Math.floor(sampleRate / 340); // ~47 samples (340 Hz max fundamental)
  const maxLag = Math.floor(sampleRate / 70);  // ~228 samples (70 Hz min fundamental)
  let energy0 = 0;
  for (let i = 0; i < frame.length; i++) energy0 += frame[i] * frame[i];
  if (energy0 < 1e-4) return null;

  let bestLag = -1;
  let bestCorr = 0;
  for (let lag = minLag; lag <= maxLag && lag < frame.length; lag++) {
    let corr = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < frame.length - lag; i++) {
      corr += frame[i] * frame[i + lag];
      normA += frame[i] * frame[i];
      normB += frame[i + lag] * frame[i + lag];
    }
    const denom = Math.sqrt(normA * normB) + 1e-9;
    const normCorr = corr / denom;
    if (normCorr > bestCorr) {
      bestCorr = normCorr;
      bestLag = lag;
    }
  }
  if (bestLag <= 0 || bestCorr < 0.42) return null;
  return sampleRate / bestLag;
}

function toFloat32Samples(input) {
  if (input instanceof Float32Array) return input;
  if (ArrayBuffer.isView(input)) {
    // Handles Int16Array or Uint8Array raw PCM int16 bytes
    if (input instanceof Int16Array) {
      const out = new Float32Array(input.length);
      for (let i = 0; i < input.length; i++) out[i] = input[i] / 32768;
      return out;
    }
  }
  if (Array.isArray(input)) return Float32Array.from(input);
  throw new Error('Expected Float32Array or Int16Array audio samples.');
}

/**
 * Extracts normalized speaker MFCC signature + pitch stats across VAD-active speech frames.
 */
function extractVoiceSignature(rawSamples, sampleRate = SAMPLE_RATE) {
  const samples = toFloat32Samples(rawSamples);
  if (samples.length < FRAME_SIZE * 3) {
    throw new Error('Audio clip too short. Speak clearly for at least 1 second.');
  }

  // RMS-based gain normalization so single mic clicks never crush speech level
  let peak = 0;
  let totalSq = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]);
    if (a > peak) peak = a;
    totalSq += samples[i] * samples[i];
  }
  const clipRms = Math.sqrt(totalSq / samples.length);
  if (peak < 0.003 || clipRms < 0.0006) {
    throw new Error('Silence detected — microphone did not pick up speech.');
  }
  const scale = Math.min(12.0, 0.08 / (clipRms || 0.01));

  const mfccSum = new Float64Array(NUM_MFCC);
  const pitches = [];
  let activeFrames = 0;
  const frameBuf = new Float32Array(FRAME_SIZE);

  for (let offset = 0; offset + FRAME_SIZE <= samples.length; offset += HOP_SIZE) {
    let rms = 0;
    for (let i = 0; i < FRAME_SIZE; i++) {
      const s = samples[offset + i] * scale;
      rms += s * s;
      frameBuf[i] = s * HANN_WIN[i];
    }
    rms = Math.sqrt(rms / FRAME_SIZE);
    if (rms < 0.018) continue; // VAD gate: skip non-speech silence frames

    activeFrames += 1;
    const rawSlice = samples.subarray(offset, offset + FRAME_SIZE);
    const pHz = estimatePitchHz(rawSlice, sampleRate);
    if (pHz) pitches.push(pHz);

    const spec = fftMagnitudeSq(frameBuf);
    const melEnergies = new Float64Array(NUM_MEL_FILTERS);
    for (let m = 0; m < NUM_MEL_FILTERS; m++) {
      let e = 0;
      const filt = MEL_BANK[m];
      for (let k = 0; k < filt.length; k++) e += spec[k] * filt[k];
      melEnergies[m] = Math.log(e + 1e-6);
    }

    // DCT-II keeping coefficients 1..NUM_MFCC (skip c0 volume coefficient so loudness doesn't bias voiceprint!)
    for (let c = 1; c <= NUM_MFCC; c++) {
      let val = 0;
      for (let m = 0; m < NUM_MEL_FILTERS; m++) {
        val += melEnergies[m] * Math.cos((Math.PI * c * (m + 0.5)) / NUM_MEL_FILTERS);
      }
      mfccSum[c - 1] += val;
    }
  }

  if (activeFrames < 5) {
    throw new Error('Speech duration too short — hold and speak clearly.');
  }

  const meanVec = Array.from(mfccSum, (v) => v / activeFrames);
  let norm = 0;
  for (const v of meanVec) norm += v * v;
  norm = Math.sqrt(norm) || 1;
  const normalizedVec = meanVec.map((v) => Number((v / norm).toFixed(6)));

  pitches.sort((a, b) => a - b);
  const medianPitchHz = pitches.length ? Number(pitches[Math.floor(pitches.length / 2)].toFixed(1)) : null;

  return {
    vector: normalizedVec,
    meanPitchHz: medianPitchHz,
    activeFrames
  };
}

function cosineSim(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const d = Math.sqrt(na) * Math.sqrt(nb);
  return d === 0 ? 0 : dot / d;
}

/**
 * Combines 2+ calibration samples into a single master speaker profile.
 */
function enrollVoiceSamples(sampleArrays = []) {
  if (!Array.isArray(sampleArrays) || sampleArrays.length < 2) {
    throw new Error('Provide at least 2 calibration speech samples to lock your voice.');
  }
  const sigs = sampleArrays.map((arr, idx) => {
    try {
      return extractVoiceSignature(arr);
    } catch (err) {
      throw new Error(`Sample ${idx + 1}: ${err.message}`);
    }
  });
  const dims = sigs[0].vector.length;
  const avg = new Array(dims).fill(0);
  for (const s of sigs) {
    for (let i = 0; i < dims; i++) avg[i] += s.vector[i] / sigs.length;
  }
  let norm = 0;
  for (const v of avg) norm += v * v;
  norm = Math.sqrt(norm) || 1;
  const masterVec = avg.map((v) => Number((v / norm).toFixed(6)));

  const pitchVals = sigs.map((s) => s.meanPitchHz).filter((p) => typeof p === 'number');
  const masterPitch = pitchVals.length
    ? Number((pitchVals.reduce((x, y) => x + y, 0) / pitchVals.length).toFixed(1))
    : null;

  return {
    vector: masterVec,
    meanPitchHz: masterPitch,
    samplesCount: sigs.length,
    enrolledAt: new Date().toISOString()
  };
}

/**
 * Verifies live speaker audio against the enrolled owner voiceprint.
 */
function verifySpeaker(rawSamples, enrolledProfile) {
  if (!enrolledProfile || !Array.isArray(enrolledProfile.vector)) {
    return { authorized: false, similarity: 0, reason: 'No voiceprint enrolled yet.' };
  }
  const sig = extractVoiceSignature(rawSamples);
  const sim = Number(cosineSim(sig.vector, enrolledProfile.vector).toFixed(3));
  let pitchOk = true;
  let pitchDiffPct = 0;

  if (sig.meanPitchHz && enrolledProfile.meanPitchHz) {
    pitchDiffPct = Math.abs(sig.meanPitchHz - enrolledProfile.meanPitchHz) / enrolledProfile.meanPitchHz;
    if (pitchDiffPct > 0.34) pitchOk = false;
  }

  const authorized = sim >= 0.84 && pitchOk;
  let reason = 'Authorized';
  if (!authorized) {
    reason = !pitchOk
      ? `Voice pitch mismatch (${sig.meanPitchHz}Hz vs enrolled ${enrolledProfile.meanPitchHz}Hz)`
      : `Unrecognized speaker (similarity ${(sim * 100).toFixed(0)}%)`;
  }

  return {
    authorized,
    similarity: sim,
    similarityPct: Math.round(Math.max(0, sim) * 100),
    pitchHz: sig.meanPitchHz,
    pitchOk,
    reason
  };
}

/**
 * Encodes Float32 (-1..1) mono 16kHz samples into a standard 44-byte RIFF PCM WAV Buffer.
 */
function encodeWavPcm16(rawSamples, sampleRate = SAMPLE_RATE) {
  const samples = toFloat32Samples(rawSamples);
  const dataBytes = samples.length * 2;
  const buf = Buffer.alloc(44 + dataBytes);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // Mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  return buf;
}

module.exports = {
  SAMPLE_RATE,
  extractVoiceSignature,
  enrollVoiceSamples,
  verifySpeaker,
  encodeWavPcm16
};
