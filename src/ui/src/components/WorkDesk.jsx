import React from 'react';
import {
  X, ArrowUp, Mic, Sparkles, Compass, SlidersHorizontal,
  Plus, Eye, ShieldAlert, ScanSearch, Heart, RotateCcw, Terminal, Trash2
} from 'lucide-react';

const call = (fn, ...args) => window[fn]?.(...args);

export default function WorkDesk() {
  return (
    <section id="page-portals" className="page active px-2.5 pb-2.5 pt-0.5 gap-0">
      {/* ARC FLOATING ROUNDED BROWSER ISLAND */}
      <div className="browser-col rounded-2xl overflow-hidden border border-white/[0.08] bg-[#090d18] shadow-[0_22px_65px_rgba(0,0,0,0.68)] relative z-[10]">
        <div
          className="jarvis-whisper-bar bg-[#0b1020] border border-blue-400/30 shadow-2xl rounded-xl relative z-[50]"
          id="jarvisWhisperBar"
          style={{ display: 'none' }}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span className="tool-action-tag shrink-0 m-0" id="whisperBadge">JARVIS</span>
            <span id="whisperText" className="text-[11.5px] text-slate-200 truncate" />
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button className="chip-btn" id="whisperActionBtn" onClick={() => call('runWhisperAction')}>
              Act
            </button>
            <button className="chip-btn p-1" onClick={() => call('dismissWhisper')}>
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="webview-stack" id="webviewStack">
          <webview id="wv-linkedin" className="portal-webview active" partition="persist:portals" src="https://www.linkedin.com/jobs/" allowpopups="true" />
          <webview id="wv-naukrigulf" className="portal-webview" partition="persist:portals" data-src="https://www.naukrigulf.com/" allowpopups="true" />
          <webview id="wv-indeed" className="portal-webview" partition="persist:portals" data-src="https://ae.indeed.com/" allowpopups="true" />
          <webview id="wv-naukri" className="portal-webview" partition="persist:portals" data-src="https://www.naukri.com/nlogin/login" allowpopups="true" />
          <webview id="wv-bayt" className="portal-webview" partition="persist:portals" data-src="https://www.bayt.com/en/uae/jobs/" allowpopups="true" />
          <webview id="wv-gmail" className="portal-webview" partition="persist:portals" data-src="https://mail.google.com/mail/u/0/#inbox" allowpopups="true" />
          <webview id="wv-custom" className="portal-webview" partition="persist:portals" data-src="https://mthawfeeq.com" allowpopups="true" />
        </div>
      </div>

      <div className="split-resizer w-2.5 bg-transparent" id="splitResizer" title="Drag to resize Agent Chat width" />

      {/* FLOATING FROSTED AI COPILOT STUDIO */}
      <aside className="copilot-col rounded-2xl border border-white/[0.08] bg-[#0b101d]/95 shadow-[0_22px_65px_rgba(0,0,0,0.68)] relative z-[40]">
        <div className="copilot-subtabs mx-2.5 mt-2.5 mb-2 p-1 rounded-xl bg-black/40 border border-white/[0.05] gap-0.5">
          <button className="subtab active rounded-lg" id="sub-jobs" onClick={() => call('switchSubtab', 'jobs')}>
            Jobs
          </button>
          <button className="subtab rounded-lg" id="sub-chat" onClick={() => call('switchSubtab', 'chat')} title="Fast operational commands, tools, Gmail, LinkedIn DM & autofill">
            Commands
          </button>
          <button className="subtab subtab-personal rounded-lg" id="sub-personal" onClick={() => call('switchSubtab', 'personal')} title="Private reflection, faith, Istikhara & emotional companion">
            Personal
          </button>
          <button className="subtab rounded-lg" id="sub-form" onClick={() => call('switchSubtab', 'form')}>
            Form Q&amp;A
          </button>
          <button className="subtab rounded-lg" id="sub-fit" onClick={() => call('switchSubtab', 'fit')}>
            Match
          </button>
        </div>

        {/* TAB 1: 1-BY-1 JOBS WORKSPACE */}
        <div id="subpanel-jobs" className="subpanel active p-0 gap-0">
          <div className="command-deck-top px-3.5 pb-2.5">
            <div id="dailyGoalBar" className="daily-goal-bar p-2.5 rounded-xl bg-white/[0.025] border border-white/[0.05]">
              <div className="flex items-center justify-between gap-2 w-full">
                <span className="text-[12.5px] text-slate-400 whitespace-nowrap">
                  <strong id="dailyAppliedCount" className="text-slate-100">0/5 Applied</strong>
                  {' · '}
                  <strong id="dailyOutreachCount" className="text-blue-400">0 HR</strong>
                  <span id="dailyGoalStatus" className="text-xs text-emerald-400 ml-1.5">Ready</span>
                </span>
                <button
                  className="ghost-filter-btn rounded-lg"
                  id="toggleFilterBarBtn"
                  onClick={() => call('toggleFilterDrawer')}
                  title="Location, Freshness & Keyword filter"
                >
                  UAE+Rem · 7d ▾
                </button>
              </div>
              <div className="goal-progress-track mt-1.5">
                <div className="goal-progress-fill" id="dailyGoalBarFill" style={{ width: '0%' }} />
              </div>
            </div>

            <div className="radar-scope-bar mt-2" id="radarScopeBar" style={{ display: 'none' }}>
              <select
                className="studio-input modern-select flex-1 min-w-[118px] h-7 text-[11.5px] px-1.5"
                id="radarLocationSelect"
                onChange={() => call('onRadarFilterChange')}
                defaultValue="uae_remote"
                title="Filter search location"
              >
                <option value="uae_remote">All UAE + Remote</option>
                <option value="uae_only">All UAE Only (7 Emirates)</option>
                <option value="gcc_remote">GCC + Remote</option>
                <option value="remote_only">EMEA / Global Remote</option>
                <option value="custom">Custom City…</option>
              </select>
              <input
                className="studio-input w-[92px] h-7 text-[11.5px] px-1.5"
                id="radarCustomCity"
                placeholder="City / Country"
                onInput={() => call('onRadarFilterChange')}
                style={{ display: 'none' }}
              />
              <select
                className="studio-input modern-select w-[94px] h-7 text-[11.5px] px-1.5"
                id="radarFreshnessSelect"
                onChange={() => call('onRadarFilterChange')}
                defaultValue="7"
                title="Posted date window"
              >
                <option value="1">Last 24h</option>
                <option value="3">Last 3 Days</option>
                <option value="7">Last 7 Days</option>
                <option value="14">Last 14 Days</option>
                <option value="0">Any Active</option>
              </select>
              <input
                className="studio-input flex-1 min-w-[100px] h-7 text-[11.5px] px-2"
                id="radarKeywordInput"
                placeholder="Keyword (e.g. React, AI)"
                onInput={() => call('onRadarFilterChange')}
                title="Optional role/tech filter across all portals"
              />
              <button
                className="primary-btn h-7 px-2.5 text-[11.5px]"
                onClick={() => call('scanAndSaveCurrentPage', { forceSearchLoad: true })}
                title="Apply these filters to open portal, search, and scan"
              >
                Search
              </button>
            </div>

            <div id="guidedStepperBar" className="guided-stepper-bar mt-2">
              <button className="step-pill ctrl-active" id="step-btn-0" onClick={() => call('runGuidedPlatformStage', 0)}>
                LinkedIn
              </button>
              <button className="step-pill" id="step-btn-posts" onClick={() => call('runLinkedInHiringPostsScan')} title="Search LinkedIn Feed Posts for direct hiring calls across UAE">
                LI Posts
              </button>
              <button className="step-pill" id="step-btn-1" onClick={() => call('runGuidedPlatformStage', 1)}>
                Naukrigulf
              </button>
              <button className="step-pill" id="step-btn-2" onClick={() => call('runGuidedPlatformStage', 2)}>
                Bayt
              </button>
              <button className="step-pill" id="step-btn-3" onClick={() => call('runGuidedPlatformStage', 3)}>
                Indeed
              </button>
              <button className="step-pill" id="step-btn-4" onClick={() => call('runGuidedPlatformStage', 4)}>
                ATS
              </button>
            </div>
          </div>

          <div id="agentThoughtCard" className="agent-thought-card" style={{ display: 'none' }} />
          <div id="activeMissionBanner" className="active-mission-banner" style={{ display: 'none' }} />
          <div className="jobs-feed px-3.5 pb-3.5 space-y-2.5" id="jobsFeed" />
        </div>

        {/* TAB 2: OPERATIONAL COMMAND CENTER CHAT */}
        <div id="subpanel-chat" className="subpanel p-0 gap-0">
          <div className="commands-header">
            <div className="flex items-center gap-2 min-w-0">
              <span className="cmd-dot" />
              <Terminal className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              <span className="text-[12px] font-semibold text-slate-200 truncate">Command Center</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-blue-500/15 text-blue-300 border border-blue-400/20 shrink-0">Tools</span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                className="chip-btn px-2 py-0.5 text-[10.5px] border-blue-400/35 text-blue-200 hover:bg-blue-500/20"
                id="runGoalQuickBtn"
                onClick={() => call('promptAndRunGoalLoop')}
                title="Run a multi-step autonomous AI Goal Loop (Thought → Action → Result)"
              >
                Goal
              </button>
              <button className="chip-btn px-2 py-0.5 text-[10.5px]" onClick={() => call('cleanFinishedChatItems')} title="Hide completed action cards">Tidy</button>
              <button className="chip-btn px-2 py-0.5 text-[10.5px] flex items-center gap-1" onClick={() => call('clearAgentChat')} title="Clear Command Center history">
                <Trash2 className="w-2.5 h-2.5" />
                <span>Clear</span>
              </button>
            </div>
          </div>

          <div id="contextActionCard" className="context-action-card" style={{ display: 'none' }} />
          <div className="chat-feed px-4 py-3 space-y-3" id="chatFeed" />

          <div className="chat-composer px-3.5 pt-2 pb-3.5 bg-transparent">
            <div
              id="chatToolsDrawer"
              className="chat-tools-drawer rounded-2xl border border-white/15 bg-[#0b1020] shadow-[0_20px_50px_rgba(0,0,0,0.85)] relative z-[80]"
            >
              <button className="chip-btn" onClick={() => { call('toggleChatToolsDrawer', false); call('scanAndSaveCurrentPage'); }}>Scan This Page</button>
              <button className="chip-btn" onClick={() => { call('toggleChatToolsDrawer', false); call('runLinkedInHiringPostsScan'); }}>LI Hiring Posts</button>
              <button className="chip-btn" onClick={() => { call('toggleChatToolsDrawer', false); call('triggerJobDiscovery', 'Find today companies to apply in UAE and Remote'); }}>All Portals + ATS</button>
              <button className="chip-btn" onClick={() => { call('toggleChatToolsDrawer', false); call('switchSubtab', 'fit'); call('analyzeActiveJob'); }}>Check Open JD</button>
              <button className="chip-btn" onClick={() => { call('toggleChatToolsDrawer', false); call('runSmartAutofill', { silentEmpty: false }); }}>Autofill Form</button>
              <button className="chip-btn" onClick={() => { call('toggleChatToolsDrawer', false); call('checkFormBeforeSubmit'); }}>Catch Mistakes</button>
              <button className="chip-btn" onClick={() => { call('toggleChatToolsDrawer', false); call('runVisualFormInspect'); }}>Visual Check</button>
              <button className="chip-btn" onClick={() => { call('toggleChatToolsDrawer', false); call('runLinkedInDmAndAttach'); }}>Fill DM + CV</button>
              <button className="chip-btn" onClick={() => { call('toggleChatToolsDrawer', false); call('runHrBlitzQueue'); }}>HR Blitz</button>
              <button className="chip-btn" onClick={() => { call('toggleChatToolsDrawer', false); call('scanGmailRepliesIntoCrm', { silent: false }); }}>Gmail Replies</button>
              <button className="chip-btn" onClick={() => { call('toggleChatToolsDrawer', false); call('generateSolutionBriefForActive'); }}>Solution Brief PDF</button>
              <button className="chip-btn" onClick={() => { call('toggleChatToolsDrawer', false); call('tailorActiveResumeFromPortal'); }}>Tailor CV</button>
              <button className="chip-btn" onClick={() => { call('toggleChatToolsDrawer', false); call('downloadCommonResumePdf'); }}>Common Resume PDF</button>
              <button className="chip-btn" onClick={() => { call('toggleChatToolsDrawer', false); call('switchPage', 'interview'); }}>Mock Interview</button>
              <button className="chip-btn" onClick={() => { call('toggleChatToolsDrawer', false); call('switchPage', 'saved'); }}>Saved Jobs</button>
              <button className="chip-btn" onClick={() => { call('toggleChatToolsDrawer', false); call('switchPage', 'digest'); }}>Applied &amp; CRM</button>
              <button className="chip-btn" onClick={() => { call('toggleChatToolsDrawer', false); call('cleanFinishedChatItems'); }}>Tidy Chat</button>
              <button className="chip-btn" onClick={() => { call('toggleChatToolsDrawer', false); call('clearAgentChat'); }}>Reset History</button>
            </div>

            <div className="ag-composer-box p-3">
              <div className="ai-controls-row mb-2" id="aiControlBar" style={{ display: 'none' }}>
                <button className="chip-btn" id="ctrl-length" onClick={() => call('cycleAiControl', 'length')}>Length: Normal</button>
                <button className="chip-btn" id="ctrl-tone" onClick={() => call('cycleAiControl', 'tone')}>Tone: Technical</button>
                <button className="chip-btn" id="ctrl-critic" onClick={() => call('cycleAiControl', 'criticMode')}>Mode: Draft</button>
                <button className="chip-btn" onClick={() => call('critiqueComposerDraft')}>Critique Draft</button>
              </div>
              <textarea
                id="chatInput"
                placeholder="Command EdgeHire: mail hr@..., draft LinkedIn DM, scan JD, autofill…"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    call('sendCopilotChat');
                  }
                }}
              />
              <div className="ag-composer-bar pt-2">
                <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                  <button
                    className="chip-btn px-2.5 py-1 text-[11.5px] flex items-center gap-1"
                    id="chatToolsToggleBtn"
                    onClick={() => call('toggleChatToolsDrawer')}
                    title="All EdgeHire Tools"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Tools</span>
                  </button>
                  <button
                    className="chip-btn px-2.5 py-1 text-[11.5px] flex items-center gap-1"
                    id="toggleAiControlsBtn"
                    onClick={() => call('toggleAiControlsDrawer')}
                    title="Tone & Length"
                  >
                    <SlidersHorizontal className="w-3 h-3" />
                    <span>Tone</span>
                  </button>
                  <span className="ag-model-tag" id="composerModelTag" style={{ display: 'none' }}>
                    qwen2.5:7b · Local RTX 4080
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    className="chip-btn px-2.5 py-1 text-[11.5px] flex items-center gap-1"
                    id="micCmdBtn"
                    onClick={() => call('toggleJarvisMic')}
                    title="Voice command to Jarvis (Ctrl+Shift+J)"
                  >
                    <Mic className="w-3 h-3" />
                    <span>Mic</span>
                  </button>
                  <button
                    className="send-circle bg-gradient-to-br from-blue-500 to-indigo-600 hover:brightness-110 text-white shadow-lg shadow-blue-500/35"
                    id="chatSendBtn"
                    onClick={() => call('onChatSendOrStopClick', 'command')}
                    title="Send command (Enter)"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* TAB 3: PRIVATE PERSONAL COMPANION CHAT */}
        <div id="subpanel-personal" className="subpanel personal-panel p-0 gap-0">
          <div className="personal-header">
            <div className="flex items-center gap-2 min-w-0">
              <span className="personal-dot" />
              <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="text-[12px] font-semibold text-emerald-100 truncate">Personal Companion</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/25 shrink-0">Private</span>
            </div>
            <button
              className="chip-btn px-2 py-0.5 text-[10.5px] flex items-center gap-1 border-emerald-500/25 text-emerald-200 hover:bg-emerald-500/15"
              onClick={() => call('clearPersonalChat')}
              title="Start a fresh private conversation"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              <span>Reset</span>
            </button>
          </div>

          <div className="personal-preset-strip">
            <button className="personal-pill" onClick={() => call('askEmotionalGuidancePreset', 'doubt')}>
              <Sparkles className="w-3 h-3 text-emerald-400" />
              <span>Hope</span>
            </button>
            <button className="personal-pill" onClick={() => call('askEmotionalGuidancePreset', 'decision')}>
              <Compass className="w-3 h-3 text-amber-300" />
              <span>Decision / Istikhara</span>
            </button>
            <button className="personal-pill" onClick={() => call('askEmotionalGuidancePreset', 'stress')}>
              <Heart className="w-3 h-3 text-teal-300" />
              <span>Stress &amp; Peace</span>
            </button>
            <button className="personal-pill" onClick={() => call('askEmotionalGuidancePreset', 'gratitude')}>
              <Sparkles className="w-3 h-3 text-yellow-300" />
              <span>Gratitude</span>
            </button>
          </div>

          <div className="chat-feed personal-feed px-4 py-3 space-y-3" id="personalChatFeed" />

          <div className="chat-composer px-3.5 pt-2 pb-3.5 bg-transparent">
            <div className="ag-composer-box personal-composer-box p-3">
              <textarea
                id="personalChatInput"
                placeholder="Share what's on your heart, a decision, family stress, or seek calm guidance…"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    call('sendPersonalChat');
                  }
                }}
              />
              <div className="ag-composer-bar pt-2">
                <span className="text-[10.5px] text-emerald-300/75 truncate">
                  Saved separately · No job tools triggered here
                </span>
                <button
                  className="send-circle bg-gradient-to-br from-emerald-500 to-teal-600 hover:brightness-110 text-white shadow-lg shadow-emerald-500/30"
                  id="personalChatSendBtn"
                  onClick={() => call('onChatSendOrStopClick', 'personal')}
                  title="Send reflection (Enter)"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* TAB 3: FORM Q&A */}
        <div id="subpanel-form" className="subpanel p-3.5 space-y-2.5">
          <button className="primary-btn w-full py-2.5" id="smartAutofillBtn" onClick={() => call('runSmartAutofill', { silentEmpty: false })}>
            1-Click Smart Autofill Everything
          </button>
          <div className="flex gap-1.5 flex-wrap">
            <button className="icon-btn flex-1" onClick={() => call('scanPortalQuestions')}>
              <ScanSearch className="w-3.5 h-3.5" />
              <span>Scan Fields</span>
            </button>
            <button className="icon-btn flex-1" id="attachCvBtn" onClick={() => call('attachResumePdf')}>
              Attach CV
            </button>
            <button className="green-btn flex-1" id="fillFormBtn" onClick={() => call('fillApprovedAnswers')}>
              Re-Fill
            </button>
            <button className="icon-btn flex-1" id="visualFormBtn" onClick={() => call('runVisualFormInspect')} title="Capture screenshot & check visible errors using Vision AI">
              <Eye className="w-3.5 h-3.5" />
              <span>Visual Check</span>
            </button>
            <button
              className="icon-btn flex-1 border-sky-500/35 text-sky-300"
              id="playwrightSpaBtn"
              onClick={() => call('launchPlaywrightSpaAssist')}
              title="Open current Workday/Oracle URL in Playwright browser for resilient multi-step autofill + PDF attach"
            >
              <span>Playwright SPA</span>
            </button>
            <button
              className="icon-btn flex-1 border-amber-500/40 text-amber-300"
              id="checkMistakesBtn"
              onClick={() => call('checkFormBeforeSubmit')}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Catch Mistakes</span>
            </button>
            <button
              className="icon-btn flex-1 border-emerald-500/35 text-emerald-300"
              id="openVaultBtn"
              onClick={() => call('openAutofillVault')}
              title="Edit your phone, address, visa, salary & reusable saved answers"
            >
              <span>My Details</span>
            </button>
          </div>
          <div id="mistakeGuardBox" />
          <div className="text-[11px] text-slate-400 leading-relaxed">
            Green border = filled, Amber = verify/consent. Run <strong>Catch Mistakes</strong> before Submit to verify CV filename, traps, and answer quality.
          </div>
          <div id="formQuestionsContainer" className="flex flex-col gap-2" />
        </div>

        {/* TAB 4: MATCH & OUTREACH */}
        <div id="subpanel-fit" className="subpanel p-3.5 space-y-3">
          <div className="flex gap-1.5">
            <button className="primary-btn flex-1 py-2" id="analyzeBtn" onClick={() => call('analyzeActiveJob')}>
              Scan Open JD
            </button>
            <button className="icon-btn px-3" onClick={() => call('saveCurrentToTracker')}>
              Save App
            </button>
          </div>
          <div id="fitResultCard" className="card p-3.5">
            <div className="text-slate-400 text-xs">
              Open any job page and click <strong>Scan Open JD</strong>, or paste any JD below to check instantly if it suits you.
            </div>
          </div>
          <details className="card-details rounded-2xl border border-white/[0.06] bg-white/[0.025] p-3" open>
            <summary className="text-xs font-semibold text-slate-200 cursor-pointer">
              Scan Any Pasted JD (Email / WhatsApp / LinkedIn)
            </summary>
            <div className="flex flex-col gap-2 mt-2">
              <input className="studio-input" id="pastedJdCompanyInput" placeholder="Company / Role title (optional)" />
              <textarea
                className="studio-textarea"
                id="pastedJdInput"
                rows={4}
                placeholder="Paste any full Job Description here to check Fit Score, Traps, ATS Match & whether you should apply…"
              />
              <button className="green-btn py-2" id="scanPastedJdBtn" onClick={() => call('scanPastedJdFit')}>
                Check Does This Suit Me? →
              </button>
            </div>
          </details>
          <div className="card p-3.5 space-y-2.5">
            <div className="flex justify-between items-center gap-1.5 flex-wrap">
              <strong className="text-xs text-slate-100">Hiring Manager Outreach</strong>
              <div className="flex gap-1.5">
                <button className="green-btn px-2.5 py-1 text-[11.5px]" onClick={() => call('runLinkedInDmAndAttach')}>
                  Fill Chat + Attach CV
                </button>
                <button className="icon-btn px-2.5 py-1 text-[11.5px]" onClick={() => call('draftOutreachNote')}>
                  Draft DM
                </button>
              </div>
            </div>
            <div className="field-block">
              <label>Company / Contact</label>
              <input id="outreachCompany" placeholder="Company name" />
              <input id="outreachContact" placeholder="Recruiter / Manager name (optional)" />
            </div>
            <div className="field-block">
              <label>LinkedIn Connect Note (&lt; 275 chars)</label>
              <textarea id="outreachNoteBox" rows={3} placeholder="Drafted referral note…" />
            </div>
            <div className="field-block">
              <label>Follow-Up Pitch</label>
              <textarea id="outreachFollowUpBox" rows={4} placeholder="Longer follow-up message…" />
            </div>
          </div>
        </div>
      </aside>
    </section>
  );
}
