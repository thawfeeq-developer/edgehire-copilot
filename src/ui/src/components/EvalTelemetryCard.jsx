import React, { useEffect, useState } from 'react';
import { Activity, Play, Cpu, CheckCircle2, Globe2 } from 'lucide-react';

export default function EvalTelemetryCard() {
  const [report, setReport] = useState(null);
  const [pwStatus, setPwStatus] = useState(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    window.copilotAPI?.getLastEval?.().then((r) => { if (r) setReport(r); }).catch(() => {});
    window.copilotAPI?.playwrightStatus?.().then((p) => { if (p) setPwStatus(p); }).catch(() => {});
  }, []);

  const runEval = async (includeLive) => {
    if (!window.copilotAPI?.runAiEval || running) return;
    setRunning(true);
    try {
      const res = await window.copilotAPI.runAiEval({ includeLive });
      setReport(res);
    } catch (err) {
      console.error('Eval failed:', err);
    } finally {
      setRunning(false);
    }
  };

  const scoreTone = (val) => (val >= 90 ? 'text-emerald-400' : val >= 75 ? 'text-blue-400' : 'text-amber-400');

  return (
    <div className="card p-4 space-y-3">
      <div className="flex justify-between items-center gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-emerald-400" />
          <strong className="text-sm text-slate-100">Quantitative AI Eval Benchmark &amp; Playwright Engine</strong>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            className="icon-btn px-2.5 py-1 text-xs"
            disabled={running}
            onClick={() => runEval(false)}
          >
            <Play className="w-3 h-3" />
            <span>{running ? 'Running…' : 'Run Fast Eval'}</span>
          </button>
          <button
            className="primary-btn px-2.5 py-1 text-xs"
            disabled={running}
            onClick={() => runEval(true)}
          >
            <Cpu className="w-3 h-3" />
            <span>{running ? 'Benchmarking…' : 'Run Live LLM Eval'}</span>
          </button>
        </div>
      </div>

      {/* Playwright Engine Status Pill */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.025] border border-white/[0.06] text-xs">
        <span className="flex items-center gap-2 text-slate-300">
          <Globe2 className="w-3.5 h-3.5 text-sky-400" />
          Playwright SPA Hybrid Engine (Workday / Oracle Wizards)
        </span>
        <span className={pwStatus?.ready ? 'text-emerald-400 font-medium' : 'text-amber-400'}>
          {pwStatus?.ready ? `Ready · ${pwStatus.browserName}` : 'Checking browser binary…'}
        </span>
      </div>

      {report ? (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
            <div className="stat-tile p-2.5">
              <div className="stat-label">Composite AI Score</div>
              <div className={`stat-val text-base font-bold ${scoreTone(report.compositeScore)}`}>
                {report.compositeScore} / 100
              </div>
            </div>
            <div className="stat-tile p-2.5">
              <div className="stat-label">RAG Hit@3 / MRR</div>
              <div className="stat-val text-xs">
                {report.rag?.hitRateAt3}% · MRR {report.rag?.mrr}
              </div>
            </div>
            <div className="stat-tile p-2.5">
              <div className="stat-label">RAG Latency</div>
              <div className="stat-val text-xs">
                {report.rag?.avgLatencyMs} ms ({report.rag?.modesUsed?.[0] || 'rag'})
              </div>
            </div>
            <div className="stat-tile p-2.5">
              <div className="stat-label">Role &amp; Trap F1</div>
              <div className="stat-val text-xs">
                {report.classifier?.f1Pct}% ({report.classifier?.accuracyPct}% acc)
              </div>
            </div>
            <div className="stat-tile p-2.5">
              <div className="stat-label">JSON Contract</div>
              <div className="stat-val text-xs">
                {report.llmJsonContract?.executed ? `${report.llmJsonContract.jsonPassRatePct}% (${report.llmJsonContract.avgLatencyMs}ms)` : 'Fast mode (Run Live)'}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span className="flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3 text-emerald-400" />
              Feed Guardrail Blocked: {report.guardrails?.genericFeedBlocked ? 'YES' : 'NO'} · Duration: {report.durationMs}ms
            </span>
            <span>Last run: {new Date(report.ranAt).toLocaleTimeString()}</span>
          </div>
        </div>
      ) : (
        <div className="text-xs text-slate-400">
          Click <strong>Run Fast Eval</strong> (~2s) or <strong>Run Live LLM Eval</strong> to measure LanceDB `bge-m3` Retrieval MRR, Role/Trap F1, and Structured JSON Contract pass rate.
        </div>
      )}
    </div>
  );
}
