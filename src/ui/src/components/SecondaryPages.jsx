import React from 'react';
import EvalTelemetryCard from './EvalTelemetryCard.jsx';

const call = (fn, ...args) => window[fn]?.(...args);

export function ResumeStudioPage() {
  return (
    <section id="page-resume" className="page">
      <div className="studio-toolbar backdrop-blur-xl bg-[#0a0d16]/85 border-b border-white/[0.06] px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <strong className="text-sm font-semibold text-slate-100">Resume Studio</strong>
          <span className="text-slate-400 font-mono text-[11px]" id="activeResumeLabel">
            Active PDF: Loading…
          </span>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          <select
            className="studio-input modern-select w-[140px] py-1 px-2"
            id="resumeTemplateSelect"
            defaultValue="consulting"
            onChange={(e) => {
              call('setSelectedResumeTemplate', e.currentTarget.value);
              call('refreshResumePreviewNow');
            }}
            title="Choose ATS Resume layout template"
          >
            <option value="consulting">Consulting</option>
            <option value="modern">Modern Tech</option>
            <option value="compact">Compact</option>
          </select>
          <select
            className="studio-input modern-select w-[190px] py-1 px-2"
            id="generatedPdfSelect"
            onChange={(e) => call('onSelectGeneratedPdf', e.currentTarget.value)}
            title="Switch active resume PDF"
          >
            <option value="">Active PDF…</option>
          </select>
          <input
            className="studio-input w-[170px] py-1 px-2"
            id="pdfFileNameInput"
            defaultValue="Mohamed_Thawfeeq_Resume"
            placeholder="PDF filename"
          />
          <button className="icon-btn" id="tailorResumeBtn" onClick={() => call('tailorResumeToOpenJob')}>
            Tailor to Open Job
          </button>
          <button className="icon-btn" id="undoTailorBtn" onClick={() => call('undoResumeTailor')} style={{ display: 'none' }}>
            Undo Tailor
          </button>
          <button className="icon-btn" onClick={() => call('saveStudioProfile', true)}>
            Save &amp; Sync RAG
          </button>
          <button className="green-btn" id="exportPdfBtn" onClick={() => call('exportAndActivateResumePdf')}>
            Export PDF &amp; Use
          </button>
          <button className="icon-btn" id="downloadCommonPdfBtn" onClick={() => call('downloadCommonResumePdf')} title="Download & share clean master Mohamed_Thawfeeq_Resume.pdf">
            Download Common PDF
          </button>
          <button className="icon-btn" onClick={() => call('openActivePdfInFolder')} title="Show generated PDF in Explorer">
            Folder
          </button>
        </div>
      </div>

      <div className="studio-split">
        <div className="studio-editor" id="studioEditor">
          <div id="atsCoverageCard" className="card p-4" style={{ display: 'none' }} />
          <div className="card p-4 space-y-3">
            <div className="section-label">1. Identity, Contact &amp; Preferences</div>
            <div className="studio-grid-2">
              <div className="field-block"><label>Full Name</label><input id="st-name" /></div>
              <div className="field-block"><label>Headline</label><input id="st-headline" /></div>
              <div className="field-block"><label>Location / Visa Line</label><input id="st-location" /></div>
              <div className="field-block"><label>Phone</label><input id="st-phone" /></div>
              <div className="field-block"><label>Email</label><input id="st-email" /></div>
              <div className="field-block"><label>LinkedIn URL</label><input id="st-linkedin" /></div>
              <div className="field-block"><label>GitHub URL</label><input id="st-github" /></div>
              <div className="field-block"><label>Portfolio URL</label><input id="st-portfolio" /></div>
              <div className="field-block"><label>Notice Period</label><input id="st-notice" /></div>
              <div className="field-block"><label>Expected Monthly AED</label><input id="st-salary" /></div>
            </div>
          </div>

          <div className="card p-4 space-y-2">
            <div className="section-label">2. Professional Summary</div>
            <textarea className="studio-textarea" id="st-summary" rows={4} onInput={() => call('scheduleResumePreview')} />
          </div>

          <div className="card p-4 space-y-2">
            <div className="studio-item-head">
              <div className="section-label">3. Technical Skills</div>
              <button className="icon-btn" onClick={() => call('addStudioSkillGroup')}>+ Add Group</button>
            </div>
            <div id="st-skills-list" className="flex flex-col gap-2" />
          </div>

          <div className="card p-4 space-y-2">
            <div className="studio-item-head">
              <div className="section-label">4. Professional Experience</div>
              <button className="icon-btn" onClick={() => call('addStudioExperience')}>+ Add Role</button>
            </div>
            <div id="st-exp-list" className="flex flex-col gap-2.5" />
          </div>

          <div className="card p-4 space-y-2">
            <div className="studio-item-head">
              <div className="section-label">5. AI &amp; Software Projects</div>
              <button className="icon-btn" onClick={() => call('addStudioProject')}>+ Add Project</button>
            </div>
            <div id="st-proj-list" className="flex flex-col gap-2" />
          </div>

          <div className="card p-4 space-y-2">
            <div className="studio-item-head">
              <div className="section-label">6. Education</div>
              <button className="icon-btn" onClick={() => call('addStudioEducation')}>+ Add Degree</button>
            </div>
            <div id="st-edu-list" className="flex flex-col gap-2" />
          </div>
        </div>

        <div className="studio-preview-pane">
          <div className="preview-head">
            <span>Single-Page A4 Auto-Fit Preview</span>
            <button className="icon-btn" onClick={() => call('refreshResumePreviewNow')}>Refresh Preview</button>
          </div>
          <div className="preview-sheet-wrap">
            <iframe id="resumePreviewFrame" className="preview-iframe" title="ATS Resume Preview" />
          </div>
        </div>
      </div>
    </section>
  );
}

export function SavedJobsPage() {
  return (
    <section id="page-saved" className="page scroll-page">
      <div className="page-wrap max-w-[1160px] mx-auto px-6 py-6 space-y-4">
        <div className="flex justify-between items-center gap-3 flex-wrap">
          <div>
            <h2 className="text-lg font-semibold text-slate-100 tracking-tight">
              Saved Jobs Across All Portals (<span id="queueTotalCount">0</span>)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Every job scanned &amp; saved from LinkedIn, Naukrigulf, Bayt, Indeed, and Direct ATS boards. Click any job row or <strong>Apply →</strong> to open and fill 1-by-1.
            </p>
          </div>
          <div className="flex gap-2 items-center flex-wrap">
            <button className="icon-btn" id="archiveStaleBtn" onClick={() => call('archiveStaleQueuedJobs')} title="Archive stale 30+ day old saved jobs">
              Archive Stale (30+d)
            </button>
            <button className="primary-btn" id="sniperBatchScanBtn" onClick={() => call('runSniperBatchScan')} title="Open & scan every saved job JD one-by-one — removes non-fits and keeps only real chances">
              Start Sniper Batch Scan
            </button>
            <button className="green-btn" id="startSniperQueueBtn" onClick={() => call('openNextSniperJob')}>
              Apply Next Winner →
            </button>
            <button className="icon-btn" onClick={() => call('loadSavedJobsPage')}>Refresh</button>
          </div>
        </div>

        <div
          id="sniperBatchPanel"
          className="card p-4 space-y-2.5 border border-blue-500/35 bg-blue-500/[0.06]"
          style={{ display: 'none' }}
        >
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                id="sniperBatchSpinner"
                className="inline-block w-4 h-4 rounded-full border-2 border-blue-400 border-t-transparent animate-spin shrink-0"
              />
              <strong id="sniperBatchCount" className="text-sm text-slate-100">0 / 0 completed</strong>
              <span id="sniperBatchPct" className="text-xs font-mono text-blue-300">0%</span>
            </div>
            <div className="flex items-center gap-2">
              <span id="sniperBatchStats" className="text-xs text-slate-300">APPLY: 0 · STRETCH: 0 · SKIP: 0</span>
              <button
                id="sniperBatchStopBtn"
                className="chip-btn"
                style={{ borderColor: 'rgba(248,113,113,0.45)', color: '#fca5a5' }}
                onClick={() => call('stopSniperBatchScan')}
              >
                Stop Scan
              </button>
            </div>
          </div>
          <div className="w-full h-2.5 rounded-full bg-white/[0.08] overflow-hidden">
            <div
              id="sniperBatchFill"
              className="h-full rounded-full bg-gradient-to-r from-blue-500 via-cyan-400 to-emerald-400 transition-all duration-300"
              style={{ width: '0%' }}
            />
          </div>
          <div id="sniperBatchCurrent" className="text-xs text-slate-300 truncate">
            Preparing Sniper Batch Scan…
          </div>
        </div>

        <div className="card p-4 space-y-3">
          <div className="flex justify-between items-center gap-2 flex-wrap">
            <input
              className="studio-input flex-1 min-w-[220px] max-w-[360px]"
              id="savedJobsSearchInput"
              placeholder="Filter saved jobs by title, company, or skill…"
              onInput={() => call('loadSavedJobsPage')}
            />
            <div className="flex gap-1.5 items-center flex-wrap">
              <button className="chip-btn" id="qFastSortBtn" onClick={() => call('toggleQueueFastSort')}>
                Fast High-Odds: OFF
              </button>
              <button className="chip-btn ctrl-active" id="qTierAllBtn" onClick={() => call('setQueueTierFilter', 'all')}>
                All Chances
              </button>
              <button className="chip-btn" id="qTierApplyBtn" onClick={() => call('setQueueTierFilter', 'apply_only')}>
                Top Chance (APPLY)
              </button>
              <button className="chip-btn" id="qTierSniperBtn" onClick={() => call('setQueueTierFilter', 'sniper')}>
                Sniper 90%+
              </button>
              <button className="chip-btn" id="qTierStretchBtn" onClick={() => call('setQueueTierFilter', 'stretch')}>
                Stretch (55–71%)
              </button>
              <button className="chip-btn" id="qTierReviewBtn" onClick={() => call('setQueueTierFilter', 'review')}>
                Retry / No JD
              </button>
              <button className="chip-btn" id="qClearBtn" onClick={() => call('clearQueuedJobs')}>
                Clear Queue
              </button>
            </div>
          </div>
          <div id="queueStatusPills" className="quick-chips mt-1" />
          <div id="queuePortalPills" className="quick-chips mt-1" />
          <div id="jobsQueueList" className="saved-cards-grid" />
        </div>
      </div>
    </section>
  );
}

export function AppliedCrmPage() {
  return (
    <section id="page-digest" className="page scroll-page">
      <div className="page-wrap max-w-[1160px] mx-auto px-6 py-6 space-y-4">
        <div className="flex justify-between items-center gap-3 flex-wrap">
          <div>
            <h2 className="text-lg font-semibold text-slate-100 tracking-tight">Application Track &amp; HR Outreach CRM</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Every submitted job, tailored PDF sent, HR contacted / not found status, and 3-day follow-ups.
            </p>
          </div>
          <div className="flex gap-2 items-center flex-wrap">
            <button className="icon-btn" id="scanGmailCrmBtn" onClick={() => call('scanGmailRepliesIntoCrm')}>
              Scan Gmail Replies
            </button>
            <button className="primary-btn" id="hrBlitzBtn" onClick={() => call('runHrBlitzQueue')}>
              HR Blitz (Top 10 Pending)
            </button>
            <button className="icon-btn" onClick={() => call('loadCRM')}>Refresh</button>
          </div>
        </div>

        <div id="crmOutcomeBrainCard" className="outcome-brain-card" style={{ display: 'none' }} />
        <div id="crmFunnelBar" className="crm-funnel-card" />
        <div className="telemetry-grid" id="crmSummaryStrip" />
        <div id="crmFollowUpBanner" className="context-action-card m-0" style={{ display: 'none' }} />

        <div className="grid-2">
          <div className="card p-4" id="crmChannelRoiCard" />
          <div className="card p-4 space-y-2.5" id="dubaiCompCalcCard">
            <div className="flex justify-between items-center">
              <strong className="text-sm text-slate-100">Dubai Salary &amp; Offer Benchmark</strong>
              <span className="chip-btn cursor-default">0% Income Tax</span>
            </div>
            <div className="flex gap-2 items-center flex-wrap">
              <div className="field-block flex-1 min-w-[120px]">
                <label>Monthly Gross (AED)</label>
                <input type="number" id="compAedInput" defaultValue="14000" step="500" onInput={() => call('updateDubaiCompCalc')} />
              </div>
              <div className="field-block flex-1 min-w-[110px]">
                <label>Monthly Hours (Consult)</label>
                <input type="number" id="compHoursInput" defaultValue="160" step="10" onInput={() => call('updateDubaiCompCalc')} />
              </div>
            </div>
            <div id="compCalcOutput" className="text-slate-300 text-xs" />
          </div>
        </div>

        <div className="card p-4 space-y-3">
          <div className="flex justify-between items-center gap-2 flex-wrap">
            <strong className="text-sm text-slate-100">Applications &amp; Submitted Q&amp;A</strong>
            <div id="crmFilterPills" className="quick-chips" />
          </div>
          <div id="applicationsList" className="crm-cards-list" />
        </div>

        <div className="card p-4 space-y-2">
          <strong className="text-sm text-slate-100">Quick Paste Links / Alerts</strong>
          <textarea className="studio-textarea" id="digestInput" rows={2} placeholder="Paste job alert email text or URLs here…" />
          <div className="flex justify-end">
            <button className="primary-btn" id="ingestBtn" onClick={() => call('ingestDailyDigest')}>Parse &amp; Save Links</button>
          </div>
        </div>
      </div>
    </section>
  );
}

export function MockInterviewPage() {
  return (
    <section id="page-interview" className="page scroll-page">
      <div className="page-wrap max-w-[1020px] mx-auto px-6 py-6 space-y-4">
        <div className="flex justify-between items-center gap-3 flex-wrap">
          <div>
            <h2 className="text-lg font-semibold text-slate-100 tracking-tight">Voice Mock Interviewer</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Practice real spoken interviews with Kokoro Neural Voice (`af_heart`) + Offline Whisper Mic &amp; Adaptive Coaching.
            </p>
          </div>
          <div className="flex gap-2 items-center">
            <button className="chip-btn ctrl-active" id="mockVoiceToggleBtn" onClick={() => call('toggleMockInterviewerVoice')}>
              AI Voice: ON
            </button>
            <button className="icon-btn" onClick={() => call('loadMockInterviewPage')}>Refresh Targets</button>
          </div>
        </div>

        <div className="card p-4 space-y-3">
          <div className="flex gap-2.5 items-end flex-wrap">
            <div className="field-block flex-[1.6] min-w-[220px]">
              <label>Target Company &amp; Role</label>
              <select id="interviewTargetSelect" className="modern-select" onChange={() => call('onMockTargetSelectChange')} />
            </div>
            <div className="field-block flex-1 min-w-[170px]">
              <label>Interviewer Round / Persona</label>
              <select id="interviewModeSelect" className="modern-select" defaultValue="cto">
                <option value="cto">CTO / Systems Architecture</option>
                <option value="behavioral">Hiring Manager / Behavioral (STAR)</option>
                <option value="negotiation">UAE Comp &amp; Offer Close</option>
              </select>
            </div>
            <button className="primary-btn h-[34px] px-4" id="startMockBtn" onClick={() => call('startMockInterview')}>
              Start Mock Interview
            </button>
          </div>
          <textarea
            className="studio-textarea"
            id="mockCustomJdInput"
            rows={2}
            placeholder="Selected role JD context appears here automatically — or paste custom interview notes…"
          />
        </div>

        <div className="card p-4 space-y-3" id="mockQuestionStage" style={{ display: 'none' }}>
          <div className="flex justify-between items-center gap-2 flex-wrap">
            <span className="score-badge" id="mockTopicBadge">Round 1</span>
            <button className="chip-btn" onClick={() => call('replayCurrentMockQuestion')}>Replay Question Audio</button>
          </div>
          <div id="mockCurrentQuestionText" className="text-[15px] font-semibold text-slate-100 leading-relaxed" />
          <div id="mockCurrentTip" className="text-xs text-slate-400" />
          <div className="flex gap-2 items-center flex-wrap pt-2 border-t border-white/[0.06]">
            <button className="green-btn" id="mockMicBtn" onClick={() => call('toggleMockMicAnswer')}>
              Speak Answer (Whisper Mic)
            </button>
            <span className="text-xs text-slate-400" id="mockMicStatus">
              Click to speak out loud (auto-stops on pause, or click again to grade).
            </span>
          </div>
          <div className="flex gap-2 items-center">
            <textarea className="studio-textarea flex-1" id="mockTextAnswerInput" rows={2} placeholder="Or type/edit your answer here…" />
            <button className="icon-btn" id="mockSubmitTextBtn" onClick={() => call('submitMockAnswerText')}>Grade Answer →</button>
          </div>
        </div>

        <div id="mockFeedbackFeed" className="flex flex-col gap-2.5" />
      </div>
    </section>
  );
}

export function RagVectorsPage() {
  return (
    <section id="page-rag" className="page scroll-page">
      <div className="page-wrap max-w-[1160px] mx-auto px-6 py-6 space-y-4">
        <div className="flex justify-between items-center gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-100 tracking-tight">Local Vector RAG Store (BGE-M3 + LanceDB)</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              All resume sections and submitted Q&amp;A evidence embedded locally via <code>bge-m3</code> and stored in LanceDB.
            </p>
          </div>
          <button className="primary-btn" id="syncRagBtn" onClick={() => call('rebuildRagVectors')}>Rebuild RAG Vectors</button>
        </div>

        <div className="grid-2">
          <div className="card p-4 space-y-2.5">
            <strong className="text-sm text-slate-100">Embedded Vector Chunks (<span id="ragCountLabel">0</span>)</strong>
            <div id="ragChunksList" className="flex flex-col gap-2 max-h-[500px] overflow-y-auto" />
          </div>
          <div className="card p-4 space-y-2.5">
            <strong className="text-sm text-slate-100">Raw Profile JSON (Advanced)</strong>
            <textarea className="studio-textarea font-mono text-[11px]" id="profileJsonEditor" rows={22} />
            <div className="flex justify-end">
              <button className="green-btn" onClick={() => call('saveProfileJson')}>Save Raw JSON &amp; Re-Embed</button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function SettingsPage() {
  return (
    <section id="page-settings" className="page scroll-page">
      <div className="page-wrap max-w-[1120px] mx-auto px-6 py-6 space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100 tracking-tight">Autofill Details Vault &amp; AI Settings</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Save your contact, address, visa, salary, and custom reusable Q&amp;A once — EdgeHire fills them accurately across every job form and reuses them in AI answers.
          </p>
        </div>

        <div id="autofillVaultCard" className="card p-4 space-y-3 border border-emerald-500/25 bg-emerald-500/[0.03]">
          <div className="flex justify-between items-center gap-2 flex-wrap">
            <div>
              <strong className="text-sm text-emerald-200">My Autofill Details Vault</strong>
              <div className="text-[11px] text-slate-400 mt-0.5">Edit any detail below and click Save — reused automatically on Workday, Oracle, LinkedIn, Bayt, Indeed &amp; Naukrigulf.</div>
            </div>
            <button className="green-btn" id="saveVaultBtn" onClick={() => call('saveAutofillVault')}>Save My Details Vault</button>
          </div>

          <div className="studio-grid-2">
            <div className="field-block"><label>Full Name</label><input id="vault-name" placeholder="Mohamed Thawfeeq M" /></div>
            <div className="field-block"><label>Email</label><input id="vault-email" placeholder="m.thawfeeq@gmail.com" /></div>
            <div className="field-block"><label>Phone Country Code</label><input id="vault-phoneCode" placeholder="+971" /></div>
            <div className="field-block"><label>Mobile Number (Local / No Code)</label><input id="vault-phoneLocal" placeholder="552062990" /></div>
            <div className="field-block"><label>Street Address / Building / Area</label><input id="vault-address" placeholder="e.g. Building 12, Al Barsha 1" /></div>
            <div className="field-block"><label>Address Line 2 / Apt / Flat (Optional)</label><input id="vault-address2" placeholder="e.g. Flat 402" /></div>
            <div className="field-block"><label>City</label><input id="vault-city" placeholder="Dubai" /></div>
            <div className="field-block"><label>Emirate / State</label><input id="vault-state" placeholder="Dubai" /></div>
            <div className="field-block"><label>Country</label><input id="vault-country" placeholder="United Arab Emirates" /></div>
            <div className="field-block"><label>Postal / Zip Code</label><input id="vault-postal" placeholder="e.g. 00000" /></div>
            <div className="field-block"><label>Nationality / Citizenship</label><input id="vault-nationality" placeholder="e.g. India" /></div>
            <div className="field-block"><label>Visa Status</label><input id="vault-visa" placeholder="UAE Residence Visa (Authorized, No Sponsorship Needed)" /></div>
            <div className="field-block"><label>Notice Period</label><input id="vault-notice" placeholder="Immediate Joiner (0 days)" /></div>
            <div className="field-block"><label>Years of Experience</label><input id="vault-years" placeholder="3" /></div>
            <div className="field-block"><label>Current Salary (Monthly AED)</label><input id="vault-curSalary" placeholder="Optional" /></div>
            <div className="field-block"><label>Expected Salary (Monthly AED)</label><input id="vault-expSalary" placeholder="14000" /></div>
            <div className="field-block"><label>Driving License</label><input id="vault-license" placeholder="e.g. No / Yes (UAE Valid)" /></div>
            <div className="field-block"><label>Languages</label><input id="vault-languages" placeholder="English (C2 Fluent), Tamil" /></div>
            <div className="field-block"><label>Date of Birth (Optional)</label><input id="vault-dob" placeholder="YYYY-MM-DD" /></div>
            <div className="field-block"><label>Gender (Optional)</label><input id="vault-gender" placeholder="Optional" /></div>
            <div className="field-block"><label>LinkedIn URL</label><input id="vault-linkedin" placeholder="https://linkedin.com/in/..." /></div>
            <div className="field-block"><label>GitHub URL</label><input id="vault-github" placeholder="https://github.com/..." /></div>
            <div className="field-block"><label>Portfolio URL</label><input id="vault-portfolio" placeholder="https://mthawfeeq.com" /></div>
          </div>
          <div id="vaultSaveStatus" className="text-[11px] text-emerald-300/90 min-h-[14px]" />
        </div>

        <div id="formMemoryCard" className="card p-4 space-y-3">
          <div className="flex justify-between items-center gap-2 flex-wrap">
            <div>
              <strong className="text-sm text-slate-100">Custom Reusable Answers (Form Memory)</strong>
              <div className="text-[11px] text-slate-400 mt-0.5">Feed any custom field label + answer once (e.g. &ldquo;Relocation&rdquo;, &ldquo;University Grade / GPA&rdquo;, &ldquo;Referral Source&rdquo;) to reuse on every portal.</div>
            </div>
            <button className="icon-btn" onClick={() => call('loadAutofillVault')}>Refresh</button>
          </div>
          <div className="flex gap-2 flex-wrap items-end">
            <div className="field-block flex-1 min-w-[180px]">
              <label>Form Field / Question Label</label>
              <input id="fm-label" placeholder="e.g. GPA / CGPA, UAE Driving License, Relocation" />
            </div>
            <div className="field-block flex-1 min-w-[200px]">
              <label>Answer to Reuse</label>
              <input id="fm-answer" placeholder="e.g. 8.2 / 10" />
            </div>
            <div className="field-block w-[150px]">
              <label>Apply On</label>
              <select id="fm-host" defaultValue="global">
                <option value="global">All Sites (Global)</option>
                <option value="oraclecloud.com">Oracle Cloud</option>
                <option value="myworkdayjobs.com">Workday</option>
                <option value="linkedin.com">LinkedIn</option>
                <option value="bayt.com">Bayt</option>
                <option value="indeed.com">Indeed</option>
              </select>
            </div>
            <button className="primary-btn h-[36px] px-3" onClick={() => call('addFormMemoryEntryFromUi')}>+ Save &amp; Reuse</button>
          </div>
          <div id="formMemoryList" className="flex flex-col gap-1.5 max-h-[260px] overflow-y-auto" />
        </div>

        <div className="grid-2">
          <div className="card p-4 space-y-2.5">
            <strong className="text-sm text-slate-100">Ollama Runtime Status</strong>
            <div id="engineDetailsBox" className="text-xs text-slate-400">Checking…</div>
            <div className="field-block">
              <label>Active Chat LLM</label>
              <select
                id="modelSelect"
                onChange={(e) => call('setSelectedModel', e.currentTarget.value)}
              />
            </div>
            <div className="flex gap-1.5 flex-wrap pt-1">
              <button className="icon-btn" onClick={() => call('refreshAiHealth')}>Re-check Ollama Health</button>
              <button className="chip-btn" id="pullVisionBtn" onClick={() => call('pullOllamaModelFromUi', 'qwen2.5vl:7b')}>
                Pull Vision Eyes (qwen2.5vl:7b)
              </button>
              <button className="chip-btn" id="pull14bBtn" onClick={() => call('pullOllamaModelFromUi', 'qwen2.5:14b')}>
                Pull Pro Writer (qwen2.5:14b)
              </button>
            </div>
            <div id="ollamaPullStatus" className="text-xs text-slate-400 min-h-[16px]" />
          </div>

          <div className="card p-4 space-y-2.5">
            <strong className="text-sm text-slate-100">Optional Cloud Fallback (Gemini)</strong>
            <p className="text-xs text-slate-400">Leave blank for 100% offline local inference.</p>
            <div className="field-block">
              <label>Gemini API Key (Optional)</label>
              <input type="password" id="geminiKeyInput" placeholder="AIza..." />
            </div>
            <div className="field-block">
              <label>Routing Strategy</label>
              <select
                id="routingPrefSelect"
                defaultValue="hybrid"
                onChange={(e) => call('setRoutingMode', e.currentTarget.value)}
              >
                <option value="hybrid">Smart Hybrid (Gemini for Chat &amp; Essays · Local 7B Background/Offline)</option>
                <option value="local">Local-First Only (100% Offline RTX 4080 + Gemini Backup)</option>
                <option value="cloud">Cloud-First (All Gemini Primary + Local Ollama Fallback)</option>
              </select>
            </div>
            <button className="primary-btn" onClick={() => call('saveCloudSettings')}>Save Routing Settings</button>
          </div>
        </div>

        <div className="card p-4 space-y-3">
          <div className="flex justify-between items-center">
            <strong className="text-sm text-slate-100">Live AI &amp; RAG Observability</strong>
            <button className="icon-btn" onClick={() => call('refreshTelemetry')}>Refresh Telemetry</button>
          </div>
          <div className="telemetry-grid" id="telemetryGrid">
            <div className="stat-tile"><div className="stat-label">Generation Speed</div><div className="stat-val" id="tel-tok">—</div></div>
            <div className="stat-tile"><div className="stat-label">RAG Vector Latency</div><div className="stat-val" id="tel-rag">—</div></div>
            <div className="stat-tile"><div className="stat-label">3-Layer Breaker</div><div className="stat-val" id="tel-breaker">CLOSED</div></div>
            <div className="stat-tile"><div className="stat-label">Local / Cloud Calls</div><div className="stat-val" id="tel-calls">0 / 0</div></div>
            <div className="stat-tile"><div className="stat-label">Tavily Guardrail</div><div className="stat-val" id="tel-tavily">0/30d · 0/950m</div></div>
            <div className="stat-tile"><div className="stat-label">RAG / Active Model</div><div className="stat-val" id="tel-rag-model">bge-m3 · qwen2.5</div></div>
          </div>
        </div>

        <EvalTelemetryCard />

        <div className="card p-4 space-y-2.5">
          <div className="flex justify-between items-center">
            <strong className="text-sm text-slate-100">Custom ATS Watchlist (Optional Target Companies)</strong>
            <button className="icon-btn" onClick={() => call('saveCustomBoards')}>Save Watchlist</button>
          </div>
          <p className="text-xs text-slate-400">
            Add extra company career boards (1 per line) using <code>ashby:slug</code>, <code>greenhouse:slug</code>, <code>workable:slug</code>, or <code>lever:slug</code>.
          </p>
          <textarea
            className="studio-textarea"
            id="customBoardsInput"
            rows={3}
            placeholder={'e.g.\ngreenhouse:careem\nworkable:invygo\nlever:examplecompany'}
          />
        </div>

        <div className="card p-4 space-y-2.5">
          <div className="flex justify-between items-center gap-2 flex-wrap">
            <strong className="text-sm text-slate-100">Telegram Mobile Alerts (Optional)</strong>
            <button className="icon-btn" onClick={() => call('saveAndTestTelegramAlert')}>Save &amp; Test Ping</button>
          </div>
          <p className="text-xs text-slate-400">
            Receive mobile alerts when Gmail catches an interview invite or you find urgent UAE roles. Create a bot via <code>@BotFather</code> and paste your Chat ID.
          </p>
          <div className="studio-grid-2">
            <div className="field-block"><label>Telegram Bot Token</label><input type="password" id="telegramBotTokenInput" placeholder="123456:ABC-DEF..." /></div>
            <div className="field-block"><label>Telegram Chat ID</label><input id="telegramChatIdInput" placeholder="e.g. 987654321" /></div>
          </div>
        </div>

        <div className="card p-4 space-y-2">
          <div className="flex justify-between items-center gap-2">
            <strong className="text-sm text-slate-100">Offline Whisper Mic &amp; Owner Voiceprint Lock</strong>
            <div className="flex gap-1.5">
              <button className="primary-btn" onClick={() => { call('switchPage', 'portals'); call('openVoiceEnrollmentCard'); }}>
                Enroll My Voice (3 Samples)
              </button>
              <button className="icon-btn" onClick={() => call('clearOwnerVoiceprint')}>Reset Lock</button>
            </div>
          </div>
          <div id="voiceLockSettingsStatus" className="text-xs text-slate-400">Checking Whisper &amp; Voiceprint status…</div>
        </div>
      </div>
    </section>
  );
}
