# EdgeHire Copilot

> **Privacy-First Autonomous AI Career Agent** — Local-first Ollama (`qwen2.5` + `bge-m3`) + Gemini Flash hybrid routing, Vector RAG, Closed-Loop Outcome Brain, ReAct Goal Loop, Autofill Details Vault, and a Human-in-the-Loop multi-portal desktop workspace.

---

## Demo Videos

- **Full Architecture Walkthrough (78s, 1080p + Music, PII Redacted):** [`demo/EdgeHire_How_It_Works_v2_Music.mp4`](demo/EdgeHire_How_It_Works_v2_Music.mp4)
- **Product Launch Reel (1080p + Music):** [`demo/EdgeHire_Copilot_Launch_With_Music.mp4`](demo/EdgeHire_Copilot_Launch_With_Music.mp4)

---

## Core Capabilities

- **Autonomy Dial (`Co-Pilot` · `Auto-Prep` · `Delegate`):** Control how much freedom the agent gets — from suggesting actions to autonomously scanning, auditing, tailoring PDFs, and pre-filling forms while **always** pausing before irreversible external Submit/Send clicks.
- **Closed-Loop Outcome Brain (`src/services/learningEngine.js`):** Learns real reply and interview rates by portal, role family, and HR outreach (requiring `5+` samples before claiming lift), boosting rankings and injecting live Outcome Memory into agent planning.
- **Multi-Step Autonomous Goal Loop (`src/main/goalPlanner.js`):** Bounded ReAct planner (`Thought → Action → Observation`, max `6` steps, cancelable mid-stream) restricted to a strict allow-list of 15 safe workspace tools.
- **1-Click Full Apply Bundle & 9 AM Routine:** Chains *Open → Fit Check → Single-Page ATS Resume PDF → Week-1 Solution Brief PDF (85%+) → Smart Autofill → HR Outreach prep* and optionally delivers a daily Telegram Morning Brief.
- **Guided Multi-Portal Scanning & Sniper Batch Audit:** Fast `<1.5s` Phase 1 card filtering with real pagination detection (`hasNextPage`), exact `company + role` duplicate skipping, strict JSON-mode full-JD auditing, and live selector health diagnostics (`getSelectorHealth`).
- **Autofill Details Vault & Reusable Form Memory:** Edit phone (`country code` + `local`), full address, emirate, postal code, nationality, visa, salary, driving license, and global/per-site reusable Q&A facts once inside **Settings**.
- **Separate `Commands` & `Personal` Chat Spaces:** Isolated conversation histories, structured message boxes, live **Stop (`■`)** cancellation, exact early-stop reason banners (`user_stopped`, `max_tokens`, `safety`, `timeout`, error, truncation), and 1-click **Continue / Retry**.
- **Strict JSON Reliability Layer (`src/main/jsonGuard.js`):** Enforces `format: 'json'` on Ollama and `responseMimeType: 'application/json'` + `thinkingBudget: 0` + `maxOutputTokens >= 2048` on Gemini Flash with local fallback retries.

---

## Architecture Overview

```mermaid
flowchart LR
  UI["React + Vite Renderer<br/>WorkDesk · Saved · CRM · Vault"] -->|77 IPC Channels| Main["Electron Main Process<br/>main.js · jsonGuard · goalPlanner"]
  Main --> Brain["Outcome Brain<br/>learningEngine.js"]
  Main --> RAG["Vector RAG Engine<br/>bge-m3 + Lexical Fallback"]
  Main --> Router["Hybrid AI Router<br/>3-Layer Circuit Breaker"]
  Router -->|Local GPU| Ollama["Ollama<br/>qwen2.5:7b / 14b / vl"]
  Router -->|Fallback / Fast| Gemini["Gemini Flash<br/>SSE + JSON Mode"]
  UI --> Bridge["PortalBridge<br/>DOM + Selector Health + Autofill"]
  Main --> Store["Local JSON Store<br/>Profile · Apps · Form Memory"]
```

---

## Quality & Verification

Every build runs a full automated verification pipeline (`npm run check`):

- `build:ui` — Vite + React + Tailwind production build + legacy asset sync
- `verify:bundle` — Byte-for-byte integrity check (`src/renderer/*` ↔ `dist-renderer/*`)
- `test` — Syntax checks across **24** source files + unit tests (`tests/verify_core.js`)
- `test:e2e` — Contract tests (`tests/verify_e2e.js`): **77/77** IPC channels, **108/108** JSX UI actions, **17/17** DOM anchors, GoalPlanner safety clamping, selector health, and `build:win` guard

CI runs automatically via [.github/workflows/ci.yml](.github/workflows/ci.yml).

---

## Quick Start

```bash
# 1. Install dependencies
npm ci

# 2. Configure local environment & profile (never commit .env or data/profile.json)
cp .env.example .env
cp data/profile.example.json data/profile.json

# 3. (Optional) Start local Ollama models
ollama pull qwen2.5:7b
ollama pull bge-m3

# 4. Run full build, bundle integrity, unit & E2E contract checks
npm run check

# 5. Launch desktop app (or package Windows NSIS installer)
npm start
# npm run build:win
```

---

## Privacy & Security

- All personal data (`data/*` except `data/profile.example.json`), secrets (`.env`), generated PDFs, local vector databases, and build artifacts are excluded via `.gitignore`.
- Designed as a **human-in-the-loop** copilot — never submits applications or sends external emails/DMs without explicit user review.
