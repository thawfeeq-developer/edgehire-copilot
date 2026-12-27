const crypto = require('crypto');
const path = require('path');
const store = require('../storage/store');
const ollamaClient = require('./ollamaClient');
const config = require('../config/env');

let lancedbLib = null;
function getLanceDb() {
  if (lancedbLib !== null) return lancedbLib;
  try {
    lancedbLib = require('@lancedb/lancedb');
  } catch {
    lancedbLib = false;
  }
  return lancedbLib;
}

const LANCEDB_TABLE = 'profile_chunks';
const getLanceDbDir = () => path.join(store.getDataDir(), 'lancedb');

function hashText(text) {
  return crypto.createHash('sha1').update(text).digest('hex').slice(0, 12);
}

/**
 * Computes cosine similarity between two equal-length float vectors.
 */
function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom ? dot / denom : 0;
}

/**
 * Deterministic keyword-overlap fallback score when vector embeddings are unavailable.
 */
function keywordScore(query, docText) {
  const qTerms = new Set(String(query || '').toLowerCase().split(/[^a-z0-9+.#]+/).filter((w) => w.length > 2));
  if (qTerms.size === 0) return 0;
  const dLower = String(docText || '').toLowerCase();
  let hits = 0;
  for (const term of qTerms) {
    if (dLower.includes(term)) hits += 1;
  }
  return hits / qTerms.size;
}

/**
 * Builds structured semantic chunks from the local candidate profile and past substantive submitted Q&As.
 */
function buildProfileDocuments(profile, applications = []) {
  const docs = [];
  docs.push({
    id: 'profile_identity',
    title: 'Candidate Identity & Availability',
    text: `${profile.name} | ${profile.headline} | Location: ${profile.location} | Notice: ${profile.preferences?.noticePeriod || 'Immediate'} | Expected Monthly Salary: ${profile.preferences?.expectedSalaryMonthly || ''} | Expected Annual Salary: ${profile.preferences?.expectedSalaryAnnual || ''} | English: ${profile.preferences?.englishLevel || ''} | Email: ${profile.email} | Phone: ${profile.phone}`
  });

  if (profile.summary) {
    docs.push({
      id: 'profile_summary',
      title: 'Executive Summary',
      text: profile.summary
    });
  }

  if (profile.links) {
    docs.push({
      id: 'profile_links',
      title: 'Verified Portfolio & Certification Links',
      text: Object.entries(profile.links).map(([k, v]) => `${k}: ${v}`).join(' | ')
    });
  }

  if (Array.isArray(profile.skillGroups) && profile.skillGroups.length) {
    profile.skillGroups.forEach((grp, idx) => {
      docs.push({
        id: `skill_grp_${idx}`,
        title: `Skills — ${grp.category}`,
        text: `${grp.category}: ${grp.items}`
      });
    });
  } else if (Array.isArray(profile.skills) && profile.skills.length) {
    docs.push({
      id: 'profile_skills',
      title: 'Core Technical Stack',
      text: `Verified Production Stack: ${profile.skills.join(', ')}`
    });
  }

  (profile.experience || []).forEach((exp, expIdx) => {
    (exp.highlights || []).forEach((bullet, bIdx) => {
      docs.push({
        id: `exp_${expIdx}_${bIdx}`,
        title: `${exp.role} @ ${exp.company} (${exp.period})`,
        text: bullet
      });
    });
  });

  (profile.projects || []).forEach((proj, idx) => {
    docs.push({
      id: `proj_${idx}`,
      title: `Project: ${proj.name} (${proj.stack || ''})`,
      text: proj.description || ''
    });
  });

  (profile.education || []).forEach((edu, idx) => {
    docs.push({
      id: `edu_${idx}`,
      title: `Education: ${edu.degree} — ${edu.faculty}`,
      text: `${edu.degree} in ${edu.faculty} from ${edu.school} (${edu.period})`
    });
  });

  const seenQa = new Set();
  (applications || []).forEach((app, aIdx) => {
    const qas = Array.isArray(app.submittedQA) ? app.submittedQA : [];
    qas.forEach((qa, qIdx) => {
      const q = String(qa?.question || '').trim();
      const ans = String(qa?.answer || '').trim();
      if (q.length < 6 || ans.length < 25) return;
      if (/^(yes|no|n\/a|na|true|false)$/i.test(ans)) return;
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ans) || /^[\d+\s()-]{6,20}$/.test(ans)) return;
      const dedupeKey = `${q.toLowerCase()}::${ans.toLowerCase()}`;
      if (seenQa.has(dedupeKey)) return;
      seenQa.add(dedupeKey);
      const safeAppId = String(app.id || `app${aIdx}`).replace(/[^a-zA-Z0-9_-]+/g, '_');
      docs.push({
        id: `qa_${safeAppId}_${qIdx}`,
        title: `Submitted Answer (${app.company || 'Application'}): ${q.slice(0, 90)}`,
        text: `Question: ${q}\nVerified Answer: ${ans}`
      });
    });
  });

  return docs;
}

async function resolvePreferredEmbedModel() {
  try {
    const health = await ollamaClient.checkHealth();
    if (health.activeEmbedModel) return health.activeEmbedModel;
  } catch {}
  return config.OLLAMA_EMBED_MODEL;
}

async function syncLanceDbTable(chunks = []) {
  const valid = chunks.filter((c) => Array.isArray(c.embedding) && c.embedding.length > 0);
  if (!valid.length) return false;
  const lancedb = getLanceDb();
  if (!lancedb || typeof lancedb.connect !== 'function') return false;
  try {
    const db = await lancedb.connect(getLanceDbDir());
    const rows = valid.map((c) => ({
      id: String(c.id),
      title: String(c.title || ''),
      text: String(c.text || ''),
      hash: String(c.hash || ''),
      vector: Array.from(c.embedding, Number)
    }));
    await db.createTable(LANCEDB_TABLE, rows, { mode: 'overwrite' });
    lastRagTelemetry.lanceDbActive = true;
    return true;
  } catch {
    lastRagTelemetry.lanceDbActive = false;
    return false;
  }
}

/**
 * Rebuilds or incrementally updates the on-disk local RAG vector index (bge-m3 + LanceDB mirror).
 */
async function syncRagIndex({ force = false } = {}) {
  const profile = store.getProfile();
  const applications = store.getApplications();
  const docs = buildProfileDocuments(profile, applications);
  const existing = store.getRagIndex();
  const prevByHash = new Map((existing.chunks || []).map((c) => [c.hash, c]));
  const embedModel = await resolvePreferredEmbedModel();

  const nextChunks = [];
  let embeddedNow = 0;
  let embedError = null;

  for (const doc of docs) {
    const hash = hashText(`${doc.id}:${doc.title}:${doc.text}`);
    const cached = !force ? prevByHash.get(hash) : null;
    if (cached && Array.isArray(cached.embedding) && cached.embedding.length > 0 && existing.model === embedModel) {
      nextChunks.push(cached);
      continue;
    }

    let embedding = null;
    if (!embedError) {
      try {
        embedding = await ollamaClient.embedText(`${doc.title}\n${doc.text}`, embedModel);
        embeddedNow += 1;
      } catch (err) {
        embedError = err.message;
      }
    }

    nextChunks.push({ id: doc.id, title: doc.title, text: doc.text, hash, embedding });
  }

  const saved = store.saveRagIndex({
    model: embedModel,
    updatedAt: new Date().toISOString(),
    chunks: nextChunks
  });
  const lanceSynced = await syncLanceDbTable(saved.chunks);

  return {
    totalChunks: saved.chunks.length,
    embeddedCount: saved.chunks.filter((c) => Array.isArray(c.embedding)).length,
    newlyEmbedded: embeddedNow,
    embedModel,
    lanceSynced,
    embedError
  };
}

let lastRagTelemetry = { lastMode: 'idle', lastLatencyMs: null, lastMatches: 0, embedModel: config.OLLAMA_EMBED_MODEL, lanceDbActive: false };

function getRagTelemetry() {
  return { ...lastRagTelemetry };
}

/**
 * Retrieves the top-K most relevant profile chunks via LanceDB/cosine vector + keyword hybrid rerank.
 */
async function retrieve(query, topK = 5) {
  const t0 = Date.now();
  let index = store.getRagIndex();
  if (!index.chunks || index.chunks.length === 0) {
    await syncRagIndex();
    index = store.getRagIndex();
  }

  const embedModel = index.model || await resolvePreferredEmbedModel();
  let queryVec = null;
  try {
    queryVec = await ollamaClient.embedText(query, embedModel);
  } catch {
    queryVec = null;
  }

  let candidateRows = null;
  let usedLanceDb = false;
  if (queryVec) {
    const lancedb = getLanceDb();
    if (lancedb && typeof lancedb.connect === 'function') {
      try {
        const db = await lancedb.connect(getLanceDbDir());
        const tableNames = await db.tableNames();
        if (tableNames.includes(LANCEDB_TABLE)) {
          const tbl = await db.openTable(LANCEDB_TABLE);
          const annRows = await tbl.vectorSearch(queryVec).distanceType('cosine').limit(Math.max(12, topK * 3)).toArray();
          if (Array.isArray(annRows) && annRows.length > 0) {
            usedLanceDb = true;
            candidateRows = annRows.map((row) => {
              const dist = typeof row._distance === 'number' ? row._distance : 0.5;
              const vecSim = Math.max(0, Math.min(1, 1 - dist));
              const kwSim = keywordScore(query, `${row.title} ${row.text}`);
              const baseScore = vecSim * 0.72 + kwSim * 0.28;
              return { id: row.id, title: row.title, text: row.text, vecSim, kwSim, score: Number(baseScore.toFixed(4)) };
            });
          }
        }
      } catch {
        usedLanceDb = false;
      }
    }
  }

  const scored = candidateRows || (index.chunks || []).map((chunk) => {
    const vecSim = queryVec && Array.isArray(chunk.embedding) ? cosineSimilarity(queryVec, chunk.embedding) : 0;
    const kwSim = keywordScore(query, `${chunk.title} ${chunk.text}`);
    const baseScore = queryVec && chunk.embedding ? vecSim * 0.72 + kwSim * 0.28 : kwSim;
    return { id: chunk.id, title: chunk.title, text: chunk.text, vecSim, kwSim, score: Number(baseScore.toFixed(4)) };
  });

  scored.sort((a, b) => b.score - a.score);
  const rerankPool = scored.slice(0, Math.max(12, topK * 3)).map((c) => {
    let rerankBoost = 0;
    const qLow = String(query || '').toLowerCase();
    const isTechnicalQ = /\b(api|etl|sql|postgres|mongo|redis|docker|rag|llm|agent|python|node|react|architecture|pipeline|project|aws)\b/i.test(qLow);
    if (isTechnicalQ && /^(proj_|exp_\d|skill_grp_)/.test(c.id)) rerankBoost += 0.08;
    if (/\b(why|join|notice|visa|dubai|relocate|salary|authorized|rate)\b/i.test(qLow) && /^(qa_|profile_identity)/.test(c.id)) rerankBoost += 0.1;
    if (c.kwSim >= 0.35) rerankBoost += 0.06;
    const finalScore = Number(Math.min(1.5, c.score + rerankBoost).toFixed(4));
    return { id: c.id, title: c.title, text: c.text, score: finalScore };
  });
  rerankPool.sort((a, b) => b.score - a.score);

  const mode = usedLanceDb
    ? 'lancedb-hybrid-rerank'
    : (queryVec ? 'vector-hybrid-rerank' : 'lexical-fallback');
  const results = rerankPool.slice(0, topK);
  lastRagTelemetry = {
    lastMode: mode,
    lastLatencyMs: Date.now() - t0,
    lastMatches: results.length,
    embedModel,
    lanceDbActive: usedLanceDb
  };
  return { mode, results };
}

module.exports = {
  cosineSimilarity,
  buildProfileDocuments,
  syncRagIndex,
  retrieve,
  getRagTelemetry
};
