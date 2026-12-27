import React from 'react';
import {
  ChevronLeft, ChevronRight, RotateCw, Command as CmdIcon,
  Check, Search, ChevronDown, PanelRightOpen, Sparkles, ArrowRight,
  LayoutGrid, Bookmark, Briefcase, Mic, FileText, Database, Settings, PanelLeft
} from 'lucide-react';

const call = (fn, ...args) => window[fn]?.(...args);

export default function TopHeader() {
  return (
    <div className="px-2.5 pt-2.5 pb-1.5 space-y-2 shrink-0 relative z-[90]">
      {/* PRIMARY UNIFIED COMMAND & NAVIGATION HEADER */}
      <header className="h-[46px] px-3 rounded-2xl border border-white/[0.07] bg-[#0b101e]/95 shadow-lg flex items-center justify-between gap-3 relative z-[95]">
        {/* Global Top Navigation Tabs (Replaces cramped old sidebar list) */}
        <nav className="flex items-center gap-1 p-1 rounded-xl bg-black/35 border border-white/[0.05] overflow-x-auto no-scrollbar">
          <button
            className="ghost-nav-btn w-7 h-7"
            id="showRailBtn"
            onClick={() => call('toggleLeftRail')}
            title="Show Portal Dock"
            style={{ display: 'none' }}
          >
            <PanelLeft className="w-3.5 h-3.5" />
          </button>

          <button className="nav-tab top-nav-pill active" id="nav-portals" onClick={() => call('switchPage', 'portals')}>
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Work Desk</span>
          </button>
          <button className="nav-tab top-nav-pill" id="nav-saved" onClick={() => call('switchPage', 'saved')}>
            <Bookmark className="w-3.5 h-3.5" />
            <span>Saved</span>
            <span className="queue-count-pill" id="scannedQueueBadge">0</span>
          </button>
          <button className="nav-tab top-nav-pill" id="nav-digest" onClick={() => call('switchPage', 'digest')}>
            <Briefcase className="w-3.5 h-3.5" />
            <span>CRM</span>
          </button>
          <button className="nav-tab top-nav-pill" id="nav-interview" onClick={() => call('switchPage', 'interview')}>
            <Mic className="w-3.5 h-3.5" />
            <span>Interview</span>
          </button>
          <button className="nav-tab top-nav-pill" id="nav-resume" onClick={() => call('switchPage', 'resume')}>
            <FileText className="w-3.5 h-3.5" />
            <span>Resume</span>
          </button>
          <button className="nav-tab top-nav-pill" id="nav-rag" onClick={() => call('switchPage', 'rag')}>
            <Database className="w-3.5 h-3.5" />
            <span>RAG</span>
          </button>
          <button className="nav-tab top-nav-pill" id="nav-settings" onClick={() => call('switchPage', 'settings')}>
            <Settings className="w-3.5 h-3.5" />
            <span>Settings</span>
          </button>
        </nav>

        {/* Right Primary Actions */}
        <div id="browserActions" className="flex items-center gap-1.5 relative shrink-0">
          <button
            className="autonomy-pill mode-autoprep"
            id="autonomyDialBtn"
            onClick={() => call('cycleAutonomyMode')}
            title="Agent Freedom Level: Co-Pilot (ask first) · Auto-Prep (prep & fill automatically, pause at Submit) · Delegate (auto-run safe local routines)"
          >
            <span className="autonomy-dot" />
            <span id="autonomyDialLabel">Auto-Prep</span>
          </button>
          <button
            className="icon-btn px-2.5 py-1.5 text-[11.5px] text-slate-200 bg-white/[0.04] border border-white/[0.08] hover:bg-white/[0.09]"
            onClick={() => call('openCommandPalette')}
            title="Open Quick Command Palette (Ctrl+K)"
          >
            <CmdIcon className="w-3.5 h-3.5 text-blue-400" />
            <span>Ctrl+K</span>
          </button>
          <button
            className="icon-btn px-2.5 py-1.5 bg-emerald-500/10 border-emerald-500/25 text-emerald-200 hover:bg-emerald-500/20"
            id="quickAutofillTopBtn"
            onClick={() => call('autofillAndCheckPage')}
            title="Scan & autofill visible application form"
          >
            <Check className="w-3.5 h-3.5 text-emerald-400" />
            <span>Autofill</span>
          </button>
          <button
            className="primary-btn px-3 py-1.5"
            id="scanListBtn"
            onClick={() => call('scanAndSaveCurrentPage')}
            title="Scan & save current portal page into Saved Jobs"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Scan Page</span>
          </button>
          <button
            className="ghost-nav-btn w-auto px-2.5 gap-1 bg-white/[0.03] border border-white/[0.07]"
            id="moreToolsBtn"
            onClick={() => call('toggleMoreToolsMenu')}
            title="X-Ray, Mistakes, Gmail & Diagnostics"
          >
            <span className="text-xs font-medium">Tools</span>
            <ChevronDown className="w-3 h-3" />
          </button>
          <button
            className="ghost-nav-btn bg-white/[0.03] border border-white/[0.07]"
            id="wideChatBtn"
            onClick={() => call('toggleWideChat')}
            title="Expand or restore Copilot width"
          >
            <PanelRightOpen className="w-4 h-4" />
          </button>

          <div
            id="moreToolsPopover"
            className="tools-popover rounded-2xl border border-white/15 bg-[#0b1020] shadow-[0_24px_60px_rgba(0,0,0,0.88)] p-1.5 z-[999]"
            style={{ display: 'none', top: '44px', right: '0' }}
          >
            <button className="icon-btn" id="downloadCommonTopBtn" onClick={() => { call('toggleMoreToolsMenu', false); call('downloadCommonResumePdf'); }}>
              Download Common Resume
            </button>
            <button className="icon-btn" id="scanLiPostsTopBtn" onClick={() => { call('toggleMoreToolsMenu', false); call('runLinkedInHiringPostsScan'); }}>
              Find LinkedIn Hiring Posts
            </button>
            <button className="icon-btn" id="draftDmAttachTopBtn" onClick={() => { call('toggleMoreToolsMenu', false); call('runLinkedInDmAndAttach'); }}>
              Fill Open DM + Attach CV
            </button>
            <button className="icon-btn" id="scanAnyJdTopBtn" onClick={() => { call('toggleMoreToolsMenu', false); call('switchSubtab', 'fit'); call('analyzeActiveJob'); }}>
              Check JD Fit (Scan Open JD)
            </button>
            <button className="icon-btn" id="visualInspectTopBtn" onClick={() => { call('toggleMoreToolsMenu', false); call('runVisualFormInspect'); }}>
              Visual Form Check (AI Eyes)
            </button>
            <button className="icon-btn" id="mistakeTopBtn" onClick={() => { call('toggleMoreToolsMenu', false); call('checkFormBeforeSubmit'); }}>
              Check Form Mistakes
            </button>
            <button className="icon-btn" id="xrayTopBtn" onClick={() => { call('toggleMoreToolsMenu', false); call('triggerCompanyXRay'); }}>
              X-Ray Company
            </button>
            <button className="icon-btn" id="gmailDraftTopBtn" onClick={() => { call('toggleMoreToolsMenu', false); call('openGmailEmailFlow'); }}>
              Draft Gmail Email
            </button>
            <button className="icon-btn" id="findHiringTopBtn" onClick={() => { call('toggleMoreToolsMenu', false); call('findHiringContacts'); }}>
              Find Hiring Team
            </button>
            <button className="icon-btn" id="sweepPortalsToggle" onClick={() => call('togglePortalAutoSweep')}>
              Portals: ON
            </button>
            <button className="icon-btn" id="domDebugBtn" onClick={() => { call('toggleMoreToolsMenu', false); call('copyPortalDomDiagnostic'); }}>
              Copy DOM Debug
            </button>
          </div>
        </div>
      </header>

      {/* SECONDARY ARC OMNIBOX + QUR'AN HOPE SANCTUARY BAR */}
      <div className="flex items-center gap-2.5 flex-wrap">
        <div
          className="topbar-left flex-1 min-w-[280px] h-9 px-2 rounded-full border border-white/[0.06] bg-[#0a0f1c]/75 backdrop-blur-xl flex items-center gap-1"
          id="browserToolbar"
        >
          <button className="ghost-nav-btn w-7 h-7 rounded-full" onClick={() => call('toggleLeftRail')} title="Toggle Portal Dock">
            <PanelLeft className="w-3.5 h-3.5 text-slate-400" />
          </button>
          <button className="ghost-nav-btn w-7 h-7 rounded-full" onClick={() => call('navAction', 'back')} title="Back">
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button className="ghost-nav-btn w-7 h-7 rounded-full" onClick={() => call('navAction', 'forward')} title="Forward">
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <button className="ghost-nav-btn w-7 h-7 rounded-full" onClick={() => call('navAction', 'reload')} title="Reload">
            <RotateCw className="w-3 h-3" />
          </button>
          <input
            className="url-input flex-1 bg-transparent border-0 text-xs text-slate-200 px-2 focus:outline-none focus:ring-0"
            id="urlInput"
            placeholder="Enter job or portal URL and press Enter…"
            onKeyDown={(e) => {
              if (e.key === 'Enter') call('navigateUrl', e.currentTarget.value);
            }}
          />
        </div>

        {/* 1-Minute Qur'an Sanctuary Pill */}
        <div
          className="quran-hope-bar flex-1 min-w-[340px] h-9 px-3 rounded-full border border-emerald-500/20 bg-gradient-to-r from-emerald-950/45 via-slate-900/65 to-blue-950/35 backdrop-blur-xl"
          id="quranHopeBar"
          title="Rotates every minute to ground your heart in Hope, Rizq & Tawakkul"
        >
          <div className="quran-hope-main">
            <span className="quran-ref-pill" id="quranRefLabel">Qur&apos;an 94:5–6</span>
            <span className="quran-arabic" id="quranArabicLabel">فَإِنَّ مَعَ الْعُسْرِ يُسْرًا</span>
            <span className="quran-english" id="quranEnglishLabel">
              &quot;For indeed, with hardship [will be] ease. Indeed, with hardship [will be] ease.&quot;
            </span>
          </div>
          <div className="quran-actions">
            <button
              className="chip-btn px-2 py-0.5 text-[10.5px] border-emerald-500/35 text-emerald-200 hover:bg-emerald-500/15 flex items-center gap-1 rounded-full"
              onClick={() => call('reflectCurrentQuranVerse')}
              title="Discuss this Ayah & get calm AI guidance"
            >
              <Sparkles className="w-2.5 h-2.5" />
              <span>Reflect</span>
            </button>
            <button
              className="chip-btn px-2 py-0.5 text-[10.5px] flex items-center gap-1 rounded-full"
              onClick={() => call('advanceQuranVerse', true)}
              title="Show next Ayah of Hope"
            >
              <span>Next</span>
              <ArrowRight className="w-2.5 h-2.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
