# ASSURIX

Automated Web & API Payment Security Assessment and Release Decision Platform.

Architecture: **AI proposes → deterministic engine executes → evidence verifies → rules decide.**
The AI planner only proposes whitelisted tests; the security engine runs real
HTTP tests; findings come from executed evidence; the GO/NO-GO decision is
computed by deterministic rules.

## Components

- `backend/` — ASSURIX API (projects, plans, runs, findings, coverage,
  reports, chat, policy), AI layer (`backend/ai/`), and the deterministic
  security engine (`backend/engine/`).
- `frontend/` — ASSURIX web UI (port 5174).
- `demo_app/` — ASSURIX Pay demo target: FastAPI backend (port 8001) plus
  its React frontend (port 5173). `FIXED=0` is intentionally vulnerable,
  `FIXED=1` is remediated. Restart the demo between modes so in-memory
  state resets.

## Setup

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env   # optional; AI is off by default
```

## Run Services (Four Terminals)

```powershell
# 1. Demo target (vulnerable mode; use FIXED=1 for remediated)
$env:FIXED="0"; uvicorn demo_app.main:app --host 127.0.0.1 --port 8001

# 2. ASSURIX backend
uvicorn backend.main:app --host 127.0.0.1 --port 8000

# 3. ASSURIX frontend
cd frontend; npm install; npm run dev        # http://127.0.0.1:5174

# 4. Demo frontend (optional)
cd demo_app\frontend; npm install; npm run dev   # http://127.0.0.1:5173
```

Then open the ASSURIX UI (`http://127.0.0.1:5174`):

1. **Projects → New project**: target `http://127.0.0.1:8001`. The demo test
   users (alice/bob) are prefilled. The OpenAPI spec is optional — when
   omitted, the backend fetches the target's `/openapi.json`.
2. **Scans → New scan**: pick the project and release, review the generated
   plan (AI or deterministic fallback, labelled honestly), confirm
   authorisation, and start the scan.
3. Watch live progress and logs, then review findings, OWASP coverage,
   the GO/NO-GO release gate, evidence, and reports.
4. Restart the demo with `FIXED=1`, run a retest linked to the first scan,
   and compare: fixed findings move to **resolved** and the gate flips to GO.

## Environment Variables & Gemini AI

See `.env.example`.
- **AI is fully optional**: With `AI_ENABLED=0`, the rule-based planner fallback, template narrations, and deterministic chat answers are used. The security engine runs identically.
- **Enabling AI (Groq free tier)**: Set:
  ```env
  AI_ENABLED=1
  LLM_PROVIDER=groq
  LLM_MODEL=llama-3.1-8b-instant
  GROQ_API_KEY=your_key_here
  ```
  Gemini (`LLM_PROVIDER=gemini`, `LLM_MODEL=gemini-2.5-flash`), OpenRouter
  and local Ollama are also supported; see `.env.example`.
- **Fallback safety**: When Gemini is enabled but encounters quota limits, rate limits (HTTP 429), or transient provider outages, ASSURIX automatically and gracefully falls back to deterministic rule-based planning and structured finding answers without failing user operations.

## Running Tests & Verification

### Unit & Acceptance Test Suite
```powershell
python -m pytest tests -v
```
All 46 tests run and pass in ~1.5s with isolated SQLite database fixtures.

### Automated End-to-End Workflow
```powershell
# Automated single-command full workflow (starts services, tests vulnerable mode -> NO-GO,
# tests fixed mode retest -> GO, verifies diff and reports, and shuts down):
python scripts\e2e_full.py

# Or manual step-by-step E2E check (with services running):
$env:EXPECT="vulnerable"; python scripts\e2e.py
$env:EXPECT="passed"; python scripts\e2e.py
```

## Security Finding & Retest Logic

1. **Status-Aware Reporting**:
   - Passed checks display positive titles (e.g. *"Object access correctly restricted to the resource owner"*) and concise verdicts explaining the tested scenario.
   - Failed checks display vulnerability titles (e.g. *"Object belonging to another user is accessible"*) and actionable remediation steps.
   - Passed findings never show vulnerability remediation instructions.
2. **Strict Retest Diffing**:
   - A finding is marked `fixed` **only** when there is valid evidence that the previously failing test now passes in the current run.
   - Errored, skipped, or unexecuted tests remain open and are never erroneously marked as fixed.
3. **Deterministic Release Decisions**:
   - `NO-GO` triggers on any Critical/High finding, untested/partial mandatory controls, or Medium findings on payment endpoints.
   - `GO` is granted only when all mandatory controls pass and no blocking severities remain.

## Known Limitations

- PDF report export (`fmt=pdf`) requires the native `weasyprint` libraries (Pango/Cairo/GTK) on Windows; HTML report generation (`fmt=html`) is self-contained and renders without any external dependencies.


## AI status and connectivity

`/health` separates configuration (`ai_config_error`) from observed
availability (`ai_available`, `ai_last_error`, `ai_checked_at`). Use the
frontend "Test Gemini connectivity" button or `POST /ai/test` for one real
minimal provider request. Plans are labeled `ai` only when the provider
actually generated them; otherwise they are labeled `fallback` with the
reason. Set `LLM_MODEL=gemini-2.5-flash`; unavailable configured models are
resolved to a supported Gemini flash model automatically.

## One-command local start

```powershell
.\scripts\start_local.ps1        # Windows
./scripts/start_local.sh          # Linux/macOS
```

Then open http://127.0.0.1:5174.

## Master upgrade notes

- Attack Paths: open **Attack paths** after a scan. The backend generates evidence-backed paths from failed findings only, persists them per run, and the UI supports pan/zoom, node selection, severity/endpoint filters, path highlighting, and SVG/PNG export.
- Reports: **Reports -> Download PDF** generates a multi-page backend PDF with security posture chart, detailed findings, attack-path analysis, remediation roadmap, retest comparison, endpoint inventory, glossary and disclaimer.
- Navigation is organised as Dashboard, Projects, API Inventory, Security Scans, Findings, Attack Paths, Retesting, Reports and Settings. Placeholder Planned pages were removed from navigation.


## ASSURIX 2.0 UI

The frontend opens with a cinematic landing experience at `/`. **Enter platform** opens the redesigned command workspace under `/app`, with a persistent sidebar, compact topbar, page transitions, command strips, and the same graphite/silver/electric-green design system across Overview, Projects, New Scan, Scan Monitor, Findings, Evidence Vault, Attack Paths, OWASP Web/API, Inventory, Release Gate, Retesting, Reports, Scan History, and Settings.

The redesign preserves the existing backend APIs, deterministic scan workflows, findings, evidence, attack paths, retesting, reports, and GO / NO-GO release decisions. AI remains assistive only: it may propose tests and explain stored evidence, while deterministic templates verify vulnerabilities and rules decide release outcomes.

### AI configuration

Copy `.env.example` to `.env` on the backend machine and set `AI_ENABLED=1`, `LLM_PROVIDER`, optional `LLM_MODEL`, and only the matching provider key. The example defaults to Groq with `llama-3.1-8b-instant`. Never commit a real `.env` or expose keys in frontend code. Use **Settings → Test AI connection** to run a real backend provider check; missing keys, quota errors, and model errors are shown without revealing secrets.
