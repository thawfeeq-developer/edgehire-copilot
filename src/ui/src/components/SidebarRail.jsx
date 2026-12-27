import React from 'react';
import {
  Compass, Play, Mail, Globe, ChevronUp, X, Sparkles, Sliders
} from 'lucide-react';

const call = (fn, ...args) => window[fn]?.(...args);

const PORTALS = [
  { key: 'linkedin', label: 'LinkedIn', badge: 'in', tone: 'text-sky-300' },
  { key: 'naukrigulf', label: 'Naukrigulf', badge: 'NG', tone: 'text-emerald-300' },
  { key: 'indeed', label: 'Indeed UAE', badge: 'inD', tone: 'text-blue-300' },
  { key: 'naukri', label: 'Naukri', badge: 'NK', tone: 'text-indigo-300' },
  { key: 'bayt', label: 'Bayt', badge: 'BY', tone: 'text-teal-300' },
  { key: 'gmail', label: 'Gmail', icon: Mail, tone: 'text-rose-300' },
  { key: 'custom', label: 'Apply / Custom URL', icon: Globe, tone: 'text-amber-300' }
];

export default function SidebarRail() {
  return (
    <aside
      className="left-rail arc-dock my-2.5 ml-2.5 rounded-2xl border border-white/[0.08] bg-[#0a0f1d]/95 shadow-[0_20px_50px_rgba(0,0,0,0.65)] flex flex-col items-center py-3 gap-2 relative z-[85]"
      id="leftRail"
    >
      {/* EdgeHire Mark */}
      <button
        onClick={() => call('switchPage', 'portals')}
        title="EdgeHire Copilot — Click for Work Desk"
        className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500/20 to-emerald-500/20 border border-white/15 flex items-center justify-center shadow-inner hover:scale-105 transition-transform overflow-hidden shrink-0"
      >
        <img src="./icon.png" alt="EdgeHire" className="w-6 h-6 rounded-md object-cover block" />
      </button>

      {/* Primary Quick Triggers */}
      <div className="flex flex-col items-center gap-1.5 w-full px-2 pt-1 border-b border-white/[0.06] pb-2.5">
        <button
          onClick={() => {
            call('switchPage', 'portals');
            call('triggerJobDiscovery', 'Find today companies to apply in UAE and Remote');
          }}
          title="Find Today's Jobs (UAE + Remote)"
          className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white flex items-center justify-center shadow-lg shadow-blue-500/30 hover:brightness-110 transition-all cursor-pointer"
        >
          <Compass className="w-4 h-4" />
        </button>
        <button
          id="morningMissionBtn"
          onClick={() => {
            call('switchPage', 'portals');
            call('runMorningMission');
          }}
          title="Run Morning Mission"
          className="w-10 h-10 rounded-xl bg-emerald-500/12 border border-emerald-400/25 text-emerald-300 flex items-center justify-center hover:bg-emerald-500/22 transition-all cursor-pointer"
        >
          <Play className="w-4 h-4 fill-current" />
        </button>
      </div>

      {/* Slim Portal Dock Icons */}
      <div className="flex-1 min-h-0 overflow-y-auto w-full flex flex-col items-center gap-1.5 px-1.5 py-1">
        {PORTALS.map((p, idx) => {
          const IconComp = p.icon;
          return (
            <button
              key={p.key}
              className={`portal-tab arc-portal-btn ${idx === 0 ? 'active' : ''}`}
              data-portal={p.key}
              onClick={() => call('openPortalFromRail', p.key)}
              title={p.label}
            >
              {IconComp ? (
                <IconComp className={`w-4 h-4 ${p.tone}`} />
              ) : (
                <span className={`text-[11px] font-bold tracking-tight ${p.tone}`}>{p.badge}</span>
              )}
              <span className="dot" />
            </button>
          );
        })}
      </div>

      {/* Bottom Controls Popover Anchor */}
      <div className="relative w-full flex flex-col items-center gap-1.5 pt-2 border-t border-white/[0.06] px-2">
        <div
          id="railStatusPopover"
          className="rail-status-popover fixed-dock-popover rounded-2xl border border-white/15 bg-[#0b1020] shadow-[0_24px_60px_rgba(0,0,0,0.9)] p-3 z-[999]"
          style={{ display: 'none', left: '72px', bottom: '6px', width: '252px', right: 'auto' }}
        >
          <div className="rail-popover-head">
            <span className="flex items-center gap-1.5 text-slate-200 font-semibold">
              <Sparkles className="w-3.5 h-3.5 text-blue-400" />
              System &amp; Voice Controls
            </span>
            <button className="chip-btn px-1.5 py-0.5" onClick={() => call('toggleRailStatusPopover', false)}>
              <X className="w-3 h-3" />
            </button>
          </div>
          <button
            className="status-pill auto-on"
            id="autoFillModePill"
            onClick={() => call('toggleAutoMode')}
            title="Auto-fill forms automatically on load"
          >
            <span>Auto-Fill: ON</span>
          </button>
          <div className="flex gap-1.5">
            <button
              className="status-pill auto-on flex-1"
              id="ambientEyesPill"
              onClick={() => call('toggleAmbientEyes')}
              title="Jarvis continuously monitors every tab & speaks feedback"
            >
              Eyes: ON
            </button>
            <button
              className="status-pill auto-on flex-1"
              id="jarvisVoicePill"
              onClick={() => call('toggleJarvisVoice')}
              title="Speak Jarvis monitoring feedback out loud"
            >
              Voice: ON
            </button>
          </div>
          <button
            className="status-pill off"
            id="voiceLockPill"
            onClick={() => call('openVoiceEnrollmentCard')}
            title="Lock Jarvis Mic to YOUR voice only"
          >
            <span>Voice Lock: Unset</span>
          </button>
          <button
            className="status-pill"
            id="aiHealthPill"
            onClick={() => {
              call('toggleRailStatusPopover', false);
              call('switchPage', 'settings');
            }}
          >
            <span>Checking AI…</span>
          </button>
        </div>

        <button
          className="w-10 h-10 rounded-xl bg-white/[0.04] border border-white/[0.08] hover:bg-white/[0.09] flex flex-col items-center justify-center gap-0.5 relative cursor-pointer"
          id="railStatusTrigger"
          onClick={() => call('toggleRailStatusPopover')}
          title="System, Auto-Fill, Eyes & Voice Controls"
        >
          <Sliders className="w-3.5 h-3.5 text-slate-300" />
          <span className="rail-status-dot absolute top-1.5 right-1.5 w-2 h-2" id="railStatusDot" />
          <span id="railStatusSummary" className="hidden">Checking AI…</span>
        </button>
      </div>
    </aside>
  );
}
