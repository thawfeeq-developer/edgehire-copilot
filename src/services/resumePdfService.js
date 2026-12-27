function escHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cleanUrlLabel(url) {
  return String(url || '').replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '');
}

/**
 * Generates an ATS-compliant single-column HTML document suitable for both live preview and Electron printToPDF.
 * Supports templates: 'consulting' (default), 'modern', 'compact'.
 */
function buildResumeHtml(profile = {}, opts = {}) {
  const tpl = ['consulting', 'modern', 'compact'].includes(opts?.template) ? opts.template : 'consulting';
  const links = profile.links || {};
  const row1 = [
    profile.location,
    profile.phone,
    profile.email,
    links.linkedin ? `<a href="${escHtml(links.linkedin)}">${escHtml(cleanUrlLabel(links.linkedin))}</a>` : ''
  ].filter(Boolean).map((x) => (x.startsWith('<a ') ? x : escHtml(x))).join(' &nbsp;|&nbsp; ');

  const row2 = [
    links.github ? `<a href="${escHtml(links.github)}">${escHtml(cleanUrlLabel(links.github))}</a>` : '',
    links.portfolio ? `<a href="${escHtml(links.portfolio)}">${escHtml(cleanUrlLabel(links.portfolio))}</a>` : '',
    links.efset ? `<a href="${escHtml(links.efset)}">EF SET C2 English</a>` : ''
  ].filter(Boolean).join(' &nbsp;|&nbsp; ');

  const formatBulletHtml = (raw) => {
    const txt = String(raw || '').trim();
    const match = txt.match(/^([^:]{3,58}:)\s+(.+)$/);
    if (match) {
      return `<strong>${escHtml(match[1])}</strong> ${escHtml(match[2])}`;
    }
    return escHtml(txt);
  };

  const skillsHtml = Array.isArray(profile.skillGroups) && profile.skillGroups.length
    ? profile.skillGroups.map((g) => `<div class="skill-line"><strong>${escHtml(g.category)}:</strong> ${escHtml(g.items)}</div>`).join('')
    : `<div class="skill-line"><strong>Technical Skills:</strong> ${escHtml((profile.skills || []).join(', '))}</div>`;

  const expHtml = (profile.experience || []).map((exp) => `
    <div class="entry">
      <div class="entry-head">
        <strong>${escHtml(exp.company)} — ${escHtml(exp.role)}</strong>
        <span class="meta">${escHtml(exp.period)}${exp.location ? ' | ' + escHtml(exp.location) : ''}</span>
      </div>
      <ul>
        ${(exp.highlights || []).map((b) => `<li>${formatBulletHtml(b)}</li>`).join('')}
      </ul>
    </div>
  `).join('');

  const projHtml = (profile.projects || []).map((p) => {
    const rawStack = String(p.stack || '');
    const stackParts = rawStack.split('|').map((s) => s.trim()).filter(Boolean);
    const techOnly = stackParts[0] || '';
    const linkPart = stackParts[1] || '';
    return `
    <div class="entry compact">
      <div class="entry-head">
        <span><strong>${escHtml(p.name)}</strong>${techOnly ? ` &middot; <span class="stack">${escHtml(techOnly)}</span>` : ''}</span>
        ${linkPart ? `<span class="meta">${escHtml(linkPart)}</span>` : ''}
      </div>
      <div class="proj-desc">${escHtml(p.description)}</div>
    </div>`;
  }).join('');

  const eduHtml = (profile.education || []).map((ed) => `
    <div class="entry compact">
      <div class="entry-head">
        <strong>${escHtml(ed.degree)} – ${escHtml(ed.faculty)}</strong>
        <span class="meta">${escHtml(ed.period)}</span>
      </div>
      <div class="edu-school">${escHtml(ed.school)}</div>
    </div>
  `).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${escHtml(profile.name || 'Resume')} — Resume</title>
<style>
  @page { size: A4; margin: 8mm 10.5mm; }
  :root {
    --body-fs: 8.65pt;
    --lh: 1.28;
    --name-fs: 15.8pt;
    --sec-mt: 7px;
    --sec-title-mb: 3.5px;
    --li-mb: 1.6px;
    --entry-mb: 4.8px;
    --accent-bar: ${tpl === 'modern' ? '#2563eb' : (tpl === 'compact' ? '#0f172a' : '#334155')};
    --name-color: ${tpl === 'modern' ? '#1e3a8a' : '#0f172a'};
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: ${tpl === 'consulting' ? "'Georgia', 'Segoe UI', serif" : "'Segoe UI', Calibri, Arial, sans-serif"};
    color: #0f172a;
    background: #ffffff;
    font-size: var(--body-fs);
    line-height: var(--lh);
    -webkit-font-smoothing: antialiased;
    text-rendering: optimizeLegibility;
    font-variant-numeric: tabular-nums;
  }
  ${tpl === 'consulting' ? '.summary, .skill-line, li, .proj-desc, .edu-school, .entry-head, .contact, .headline-sub { font-family: "Segoe UI", Calibri, Arial, sans-serif; }' : ''}
  @media screen {
    body { padding: 8mm 10.5mm; max-width: 210mm; margin: 0 auto; }
  }
  a { color: #1d4ed8; text-decoration: none; }
  .name { font-size: var(--name-fs); font-weight: 700; letter-spacing: -0.02em; color: var(--name-color); }
  .headline-sub { font-size: calc(var(--body-fs) + 0.35pt); font-weight: 600; color: ${tpl === 'modern' ? '#1d4ed8' : '#1e293b'}; margin-top: 1.5px; }
  .contact { font-size: calc(var(--body-fs) - 0.2pt); color: #334155; margin-top: 2px; }
  .section { margin-top: var(--sec-mt); }
  .sec-title {
    font-size: calc(var(--body-fs) + 0.2pt); font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em;
    border-bottom: ${tpl === 'modern' ? '1.6px solid var(--accent-bar)' : '1.25px solid #cbd5e1'}; padding-bottom: 2px; margin-bottom: var(--sec-title-mb); color: var(--name-color);
  }
  .summary { font-size: var(--body-fs); color: #1e293b; text-align: left; }
  .skill-line { margin-bottom: var(--li-mb); font-size: calc(var(--body-fs) - 0.1pt); color: #1e293b; }
  .skill-line strong { color: #0f172a; }
  .entry { margin-bottom: var(--entry-mb); break-inside: avoid; page-break-inside: avoid; }
  .entry.compact { margin-bottom: calc(var(--entry-mb) * 0.78); }
  .entry-head { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; font-size: calc(var(--body-fs) + 0.15pt); color: #0f172a; }
  .meta { font-size: calc(var(--body-fs) - 0.25pt); color: #475569; white-space: nowrap; font-weight: 600; }
  ul { margin: 2px 0 0 14px; }
  li { margin-bottom: var(--li-mb); font-size: calc(var(--body-fs) - 0.1pt); color: #1e293b; }
  li strong { color: #0f172a; }
  .stack { font-weight: 600; color: #334155; font-size: calc(var(--body-fs) - 0.25pt); }
  .proj-desc, .edu-school { font-size: calc(var(--body-fs) - 0.1pt); color: #1e293b; margin-top: 1px; }
</style>
</head>
<body>
  <div id="resumeRoot">
    <div class="name">${escHtml(profile.name)}</div>
    ${profile.headline ? `<div class="headline-sub">${escHtml(profile.headline)}</div>` : ''}
    <div class="contact">${row1}</div>
    ${row2 ? `<div class="contact">${row2}</div>` : ''}

    <div class="section">
      <div class="sec-title">Professional Summary</div>
      <div class="summary">${escHtml(profile.summary)}</div>
    </div>

    <div class="section">
      <div class="sec-title">Technical Skills</div>
      ${skillsHtml}
    </div>

    <div class="section">
      <div class="sec-title">Professional Experience</div>
      ${expHtml}
    </div>

    ${projHtml ? `<div class="section"><div class="sec-title">AI &amp; Software Projects</div>${projHtml}</div>` : ''}
    ${eduHtml ? `<div class="section"><div class="sec-title">Education</div>${eduHtml}</div>` : ''}
  </div>
<script>
  (function autoFitPage() {
    var root = document.getElementById('resumeRoot');
    if (!root) return;
    // A4 height (297mm) - 15mm top/bottom margins = 282mm = ~1065px at 96 DPI
    var TARGET_HEIGHT = 1044;
    var r = document.documentElement.style;
    var lerp = function(a, b, t) { return a + (b - a) * t; };

    function applyScale(t) {
      r.setProperty('--body-fs', lerp(7.7, 9.4, t).toFixed(2) + 'pt');
      r.setProperty('--lh', lerp(1.18, 1.36, t).toFixed(3));
      r.setProperty('--name-fs', lerp(14.2, 16.6, t).toFixed(2) + 'pt');
      r.setProperty('--sec-mt', lerp(4.0, 11.5, t).toFixed(1) + 'px');
      r.setProperty('--sec-title-mb', lerp(2.0, 5.0, t).toFixed(1) + 'px');
      r.setProperty('--li-mb', lerp(0.9, 3.2, t).toFixed(2) + 'px');
      r.setProperty('--entry-mb', lerp(2.5, 7.5, t).toFixed(1) + 'px');
    }

    // Check compact bound first: if even t=0 overflows 1 page, cleanly render balanced 2-page layout
    applyScale(0);
    if (root.scrollHeight > TARGET_HEIGHT) {
      applyScale(0.75);
      window.__resumeAutoFit = { pages: 2, heightPx: root.scrollHeight };
      window.__resumeAutoFitDone = true;
      return;
    }

    var lo = 0, hi = 1, best = 0;
    for (var i = 0; i < 16; i++) {
      var mid = (lo + hi) / 2;
      applyScale(mid);
      if (root.scrollHeight <= TARGET_HEIGHT) {
        best = mid;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    applyScale(best);
    if ('${tpl}' === 'compact') {
      r.setProperty('--sec-mt', '4.2px');
      r.setProperty('--li-mb', '1.0px');
    }
    window.__resumeAutoFit = { pages: 1, scale: Number(best.toFixed(3)), heightPx: root.scrollHeight, template: '${tpl}' };
    window.__resumeAutoFitDone = true;
  })();
</script>
</body>
</html>`;
}

/**
 * Generates a crisp 1-page Week-1 Solution Brief PDF HTML with inline 3-node SVG architecture diagram.
 */
function buildSolutionBriefHtml(profile = {}, brief = {}, job = {}) {
  const company = escHtml(job.company || 'Target Employer');
  const role = escHtml(job.title || 'Forward-Deployed AI & Solutions Engineer');
  const nodes = Array.isArray(brief.architectureNodes) && brief.architectureNodes.length === 3
    ? brief.architectureNodes
    : [
        { name: 'Ingest & Auth', tech: 'Node.js / FastAPI + Webhook' },
        { name: 'AI Orchestrator', tech: '80/20 Routing + Guardrails' },
        { name: 'Production Store', tech: 'PostgreSQL / Redis + UI' }
      ];
  const plan = Array.isArray(brief.week1Plan) && brief.week1Plan.length
    ? brief.week1Plan
    : [
        { day: 'Day 1–2', step: 'Discovery & Integration Map', detail: 'Audit existing APIs, DB schemas, latency bottlenecks, and security guardrails.' },
        { day: 'Day 3–5', step: 'Core Working Vertical', detail: 'Ship end-to-end API + schema validation + automated fallback circuit breakers.' },
        { day: 'Day 6–10', step: 'Observability & Rollout', detail: 'Deploy latency/cost telemetry and live customer handoff.' }
      ];
  const chips = (Array.isArray(brief.stackAlignment) ? brief.stackAlignment : (profile.skills || []).slice(0, 6))
    .slice(0, 7)
    .map((s) => `<span class="chip">${escHtml(s)}</span>`)
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style>
  @page { size: A4; margin: 12mm 14mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Segoe UI', Inter, Arial, sans-serif; color: #0f172a; background: #fff; font-size: 9.5pt; line-height: 1.45; }
  .top { border-bottom: 2px solid #2563eb; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; }
  .kicker { font-size: 8pt; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #2563eb; }
  h1 { font-size: 16pt; color: #0b1120; margin-top: 2px; letter-spacing: -0.02em; }
  .author { text-align: right; font-size: 8.5pt; color: #475569; }
  .box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 11px 13px; margin-bottom: 12px; }
  .sec-title { font-size: 9pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #1e3a8a; margin-bottom: 6px; }
  .plan-row { display: grid; grid-template-columns: 74px 1fr; gap: 10px; padding: 7px 0; border-bottom: 1px solid #e2e8f0; }
  .plan-row:last-child { border-bottom: none; }
  .day { font-weight: 700; color: #2563eb; font-size: 9pt; }
  .chip { display: inline-block; background: #eff6ff; border: 1px solid #bfdbfe; color: #1d4ed8; font-size: 8pt; font-weight: 600; padding: 2px 8px; border-radius: 99px; margin: 2px 4px 2px 0; }
  .proof-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 8px; }
  .proof-card { background: #0f172a; color: #f8fafc; border-radius: 7px; padding: 9px 11px; }
  .proof-val { font-size: 12pt; font-weight: 700; color: #60a5fa; }
  .proof-lbl { font-size: 7.8pt; color: #cbd5e1; margin-top: 2px; }
</style>
</head>
<body>
  <div class="top">
    <div>
      <div class="kicker">Week-1 Technical Solution Brief &middot; ${company}</div>
      <h1>${escHtml(brief.title || `First 10 Days Architecture Plan — ${job.title || 'Engineering'}`)}</h1>
    </div>
    <div class="author">
      <strong>${escHtml(profile.name || 'Mohamed Thawfeeq M')}</strong><br>
      ${escHtml(profile.location || 'Dubai, UAE')} &bull; ${escHtml(profile.email || '')}<br>
      ${escHtml(cleanUrlLabel(profile.links?.portfolio || 'mthawfeeq.com'))}
    </div>
  </div>

  <div class="box">
    <div class="sec-title">1. Problem Alignment (${role} at ${company})</div>
    <div>${escHtml(brief.problemStatement || 'Integrating resilient full-stack APIs and applied AI pipelines into production with strict reliability, cost control, and immediate Dubai on-ground execution.')}</div>
    <div style="margin-top:6px;">${chips}</div>
  </div>

  <div class="box">
    <div class="sec-title">2. Proposed Week-1 Production Architecture</div>
    <svg width="100%" height="84" viewBox="0 0 680 84" style="display:block;margin-top:4px;">
      <rect x="6" y="10" width="194" height="62" rx="8" fill="#ffffff" stroke="#93c5fd" stroke-width="1.5"/>
      <text x="103" y="34" text-anchor="middle" font-size="11" font-weight="700" fill="#0f172a">${escHtml(nodes[0]?.name || 'Input / API')}</text>
      <text x="103" y="53" text-anchor="middle" font-size="9.5" fill="#475569">${escHtml(String(nodes[0]?.tech || '').slice(0, 32))}</text>
      <line x1="202" y1="41" x2="238" y2="41" stroke="#2563eb" stroke-width="2"/>
      <polygon points="238,36 246,41 238,46" fill="#2563eb"/>
      <rect x="248" y="10" width="194" height="62" rx="8" fill="#eff6ff" stroke="#2563eb" stroke-width="1.6"/>
      <text x="345" y="34" text-anchor="middle" font-size="11" font-weight="700" fill="#1e3a8a">${escHtml(nodes[1]?.name || 'AI / Core Engine')}</text>
      <text x="345" y="53" text-anchor="middle" font-size="9.5" fill="#1d4ed8">${escHtml(String(nodes[1]?.tech || '').slice(0, 32))}</text>
      <line x1="444" y1="41" x2="480" y2="41" stroke="#2563eb" stroke-width="2"/>
      <polygon points="480,36 488,41 480,46" fill="#2563eb"/>
      <rect x="490" y="10" width="184" height="62" rx="8" fill="#ffffff" stroke="#10b981" stroke-width="1.5"/>
      <text x="582" y="34" text-anchor="middle" font-size="11" font-weight="700" fill="#0f172a">${escHtml(nodes[2]?.name || 'Data / Rollout')}</text>
      <text x="582" y="53" text-anchor="middle" font-size="9.5" fill="#047857">${escHtml(String(nodes[2]?.tech || '').slice(0, 30))}</text>
    </svg>
  </div>

  <div class="box">
    <div class="sec-title">3. First 10 Days Rollout Plan</div>
    ${plan.map((p) => `<div class="plan-row"><div class="day">${escHtml(p.day)}</div><div><strong>${escHtml(p.step)}:</strong> ${escHtml(p.detail)}</div></div>`).join('')}
  </div>

  <div class="box" style="margin-bottom:0;">
    <div class="sec-title">4. Verified Production Track Record</div>
    <div>${escHtml(brief.expectedOutcome || 'Delivered 5 interconnected GCC production systems from 0-to-1 with strict reliability guardrails and immediate availability in Dubai.')}</div>
    <div class="proof-grid">
      <div class="proof-card"><div class="proof-val">12,000+ / mo</div><div class="proof-lbl">Transactions across 500+ vehicles (99.9% uptime)</div></div>
      <div class="proof-card"><div class="proof-val">-65% Cost</div><div class="proof-lbl">Multi-model AI routing &amp; Redis semantic caching</div></div>
      <div class="proof-card"><div class="proof-val">1.2s Breaker</div><div class="proof-lbl">3-layer agentic loop guardrails &amp; offline WAL sync</div></div>
    </div>
  </div>
</body>
</html>`;
}

module.exports = {
  buildResumeHtml,
  buildSolutionBriefHtml
};
