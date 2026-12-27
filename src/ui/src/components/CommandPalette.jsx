import React, { useEffect, useState } from 'react';
import { Command } from 'cmdk';
import {
  Search, Sparkles, Radar, Send, HeartHandshake, Compass,
  Briefcase, Bookmark, Mic, FileText, Database, Settings,
  Globe, Maximize2, Trash2, CheckCircle2, Eye, ScanSearch
} from 'lucide-react';

const ICON_MAP = {
  Posts: ScanSearch,
  Scan: Radar,
  Match: CheckCircle2,
  Fill: Sparkles,
  Audit: CheckCircle2,
  Vision: Eye,
  Share: FileText,
  PDF: FileText,
  Brief: FileText,
  DM: Send,
  Blitz: Send,
  Gmail: Send,
  Mission: Compass,
  Next: Briefcase,
  Hope: HeartHandshake,
  Decision: Compass,
  Reflect: Sparkles,
  Ayah: Sparkles,
  Desk: Globe,
  Saved: Bookmark,
  CRM: Briefcase,
  Voice: Mic,
  CV: FileText,
  RAG: Database,
  Prefs: Settings,
  Wide: Maximize2,
  Clear: Trash2
};

export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);

  useEffect(() => {
    window.__openReactCmdk = (next) => {
      if (Array.isArray(window.EDGEHIRE_CMD_ITEMS)) {
        setItems(window.EDGEHIRE_CMD_ITEMS);
      }
      setOpen((prev) => (typeof next === 'boolean' ? next : !prev));
    };

    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (Array.isArray(window.EDGEHIRE_CMD_ITEMS)) {
          setItems(window.EDGEHIRE_CMD_ITEMS);
        }
        setOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      delete window.__openReactCmdk;
    };
  }, []);

  const groups = Array.from(new Set(items.map((i) => i.group)));

  return (
    <Command.Dialog
      open={open}
      onOpenChange={setOpen}
      label="EdgeHire Command Palette"
      className="fixed inset-0 z-[9999] flex items-start justify-center pt-[12vh] bg-black/70 backdrop-blur-sm"
    >
      <div className="w-full max-w-[600px] mx-4 overflow-hidden rounded-2xl border border-white/10 bg-[#0d1220]/95 shadow-[0_28px_80px_rgba(0,0,0,0.75)] backdrop-blur-2xl">
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/[0.06]">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <Command.Input
            autoFocus
            placeholder="Run any AI tool, portal action, or Islamic guidance..."
            className="w-full bg-transparent text-sm text-slate-100 placeholder:text-slate-500 outline-none"
          />
          <kbd className="px-2 py-0.5 text-[11px] font-mono text-slate-400 rounded-md bg-white/[0.06] border border-white/[0.08]">
            Esc
          </kbd>
        </div>

        <Command.List className="max-h-[390px] overflow-y-auto p-2 space-y-2">
          <Command.Empty className="py-10 text-center text-xs text-slate-500">
            No matching EdgeHire commands found.
          </Command.Empty>

          {groups.map((grp) => (
            <Command.Group
              key={grp}
              heading={grp}
              className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[10.5px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-slate-500"
            >
              {items
                .filter((i) => i.group === grp)
                .map((item, idx) => {
                  const IconComp = ICON_MAP[item.shortcut] || Sparkles;
                  return (
                    <Command.Item
                      key={`${grp}-${idx}-${item.label}`}
                      value={`${item.group} ${item.label} ${item.desc}`}
                      onSelect={() => {
                        setOpen(false);
                        try {
                          item.run?.();
                        } catch (err) {
                          console.error('Command failed:', err);
                        }
                      }}
                      className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border border-transparent cursor-pointer transition-colors hover:bg-white/[0.04]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-white/[0.04] border border-white/[0.06] flex items-center justify-center shrink-0 text-blue-400">
                          <IconComp className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[13px] font-medium text-slate-100 truncate">{item.label}</div>
                          <div className="text-[11px] text-slate-400 truncate">{item.desc}</div>
                        </div>
                      </div>
                      {item.shortcut && (
                        <span className="shrink-0 px-2 py-0.5 text-[10.5px] font-mono text-slate-300 rounded-md bg-white/[0.05] border border-white/[0.07]">
                          {item.shortcut}
                        </span>
                      )}
                    </Command.Item>
                  );
                })}
            </Command.Group>
          ))}
        </Command.List>
      </div>
    </Command.Dialog>
  );
}
