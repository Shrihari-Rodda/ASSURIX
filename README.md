# ASSURIX
### Automated Web & API Security Assessment and Release Decision Platform

ASSURIX helps teams test a web application or API before release, collect technical evidence for security findings, compare retests after fixes, and produce a deterministic **GO / NO-GO release decision**.

It is designed for fintech and payment-style applications where authorization, authentication, object ownership, rate limiting, and API inventory mistakes can expose sensitive financial data.

**Core principle: AI proposes → deterministic engine executes → evidence verifies → rules decide.**

AI may help propose a test plan or explain results, but AI does not decide whether a vulnerability exists. Findings are produced by deterministic HTTP tests, stored evidence, fixed severity rules, and release-gate policy.

---

## Why ASSURIX?

Many security tools stop at listing vulnerabilities. ASSURIX focuses on the release question:

> Is this build safe enough to ship, and what evidence supports that decision?

ASSURIX combines:

- AI-assisted or rule-based test planning
- Deterministic security test execution
- Evidence-backed findings with masked request/response data
- OWASP coverage reporting
- Attack-path analysis from confirmed findings
- Retest comparison after fixes
- Professional HTML/PDF VAPT-style reports
- A clear GO / NO-GO release gate

---

## Key Features

### 1. Security Testing Engine

ASSURIX includes deterministic test templates for common web and API risks.

| Test | What It Checks | OWASP Mapping |
|---|---|---|
| BOLA | A user can access another user's object by changing an ID | API1, A01 |
| BFLA | A normal user can access an admin-only function | API5, A01 |
| Missing Authentication | Protected endpoints accept missing or invalid tokens | API2, A07 |
| Rate Limiting | Login/auth endpoints allow repeated failed attempts | API4, A07 |
| Mass Assignment | Privileged fields such as `role` or `is_admin` can be changed | API3 |
| Injection | Reflected XSS markers or clear injection error leakage | A05 |
| Security Headers / CORS | Missing headers, weak CORS, or verbose error exposure | A02, API8 |
| Undocumented Endpoints | Debug or hidden endpoints are reachable but not documented | API9 |

The engine is intentionally bounded and non-destructive. It is built for authorized testing only.

### 2. OWASP Coverage

ASSURIX tracks 20 OWASP controls:

- OWASP Web Top 10 2025: A01–A10
- OWASP API Security Top 10 2023: API1–API10

Only 11 controls are directly automated by the current engine:

| Category | Directly Automated Controls |
|---|---|
| Web | A01, A02, A05, A07 |
| API | API1, API2, API3, API4, API5, API8, API9 |

The remaining controls are reported honestly as not tested, not applicable, stretch, or manual review.

ASSURIX does not fake coverage for controls that cannot be verified from black-box testing alone.

**Mandatory release-gate controls:**

- A01
- API1
- API5
- A07
- API2

### 3. Attack Path Mapping

ASSURIX can turn confirmed findings into evidence-backed attack paths.

For example, a BOLA finding can be shown as:

```text
Attacker
   |
   v
API Endpoint
   |
   v
BOLA Vulnerability
   |
   v
Another User's Transaction
   |
   v
Sensitive Financial Data Exposure
```

Attack paths are generated from failed findings and stored evidence.

Multi-step chains are marked carefully when only the components are confirmed and the full chain is potential.

### 4. Evidence Replay

Findings include stored, redacted HTTP evidence.

The Evidence Replay view explains a finding step by step:

1. Test setup
2. Decisive request
3. Stored response and proof points
4. Deterministic verdict

Evidence Replay uses stored evidence only. It does not send new requests to the target.

### 5. Reports

ASSURIX generates professional reports in HTML and PDF formats.

Reports include:

- Executive summary
- Scope and methodology
- Severity summary
- OWASP coverage matrix
- Detailed findings with masked evidence
- Attack-path analysis
- Remediation roadmap
- Retest comparison
- Release decision rationale
- Endpoint inventory
- Limitations, glossary, and disclaimer

### 6. Retesting

After fixing vulnerabilities, a retest can be linked to the original scan.

ASSURIX compares the runs and reports:

- Fixed findings
- Still-open findings
- New findings

A finding is marked fixed only when the previously failing test passes with valid evidence in the retest.

---

## Architecture

```mermaid
flowchart LR
    User[Security Tester / Developer] --> UI[ASSURIX React UI]
    UI --> API[FastAPI Backend]
    API --> Planner[AI or Rule-Based Planner]
    Planner --> Engine[Deterministic Security Engine]
    Engine --> Target[Authorized Target App / API]
    Target --> Engine
    Engine --> DB[(SQLite Evidence Store)]
    DB --> Rules[Release-Gate Rules]
    Rules --> Decision[GO / NO-GO Decision]
    DB --> Reports[HTML / PDF Reports]
    DB --> Paths[Attack-Path Engine]
```

### Components

| Component | Purpose |
|---|---|
| `frontend/` | React + TypeScript ASSURIX user interface |
| `backend/` | FastAPI API, persistence, rules, reports, coverage, attack paths |
| `backend/engine/` | Deterministic security test runner and templates |
| `backend/ai/` | Optional AI planning, explanation, narration, and chat support |
| `demo_app/` | Intentionally vulnerable/remediated payment demo target |
| `tests/` | Backend, engine, planner, rules, masking, diff, and attack-path tests |
| `scripts/` | Local startup and end-to-end verification scripts |
| `specs/` | Sample OpenAPI specifications |

---

## Tech Stack

| Layer | Technologies |
|---|---|
| Backend | Python, FastAPI, Pydantic, SQLite |
| Security Engine | Python, Requests, deterministic test templates |
| Frontend | React, TypeScript, Vite, Tailwind CSS, TanStack Query, React Router |
| Reports | Jinja2 HTML, ReportLab PDF |
| AI Providers | Groq, Gemini, OpenRouter, Ollama, OpenAI, Anthropic |
| Testing | Pytest, FastAPI TestClient, end-to-end scripts |

**AI is optional.** ASSURIX works with deterministic fallback planning when AI is disabled or unavailable.

---

## Demo Target: ASSURIX Pay

The repository includes a demo payment application for safe local testing.

### Demo Modes

| Mode | Meaning |
|---|---|
| `FIXED=0` | Intentionally vulnerable mode |
| `FIXED=1` | Remediated mode |

### Demo Accounts

| Username | Password | Role |
|---|---|---|
| `alice` | `alice123` | Normal user |
| `bob` | `bob123` | Normal user |
| `admin` | `admin123` | Admin |

Restart the demo backend when switching between `FIXED=0` and `FIXED=1` so its in-memory state resets.

**ASSURIX scans the demo backend API at:**

[http://127.0.0.1:8001](http://127.0.0.1:8001)

The demo frontend on port 5173 is only the human-facing payment UI. Scans are started from the ASSURIX UI.

---

## Quick Start

### Prerequisites

- Python 3.11+
- Node.js 20+
- npm

### 1. Clone and Install Backend Dependencies

```powershell
git clone <your-repository-url>
cd assurix

python -m venv .venv
.venv\Scripts\Activate.ps1

pip install -r requirements.txt

Copy-Item .env.example .env
```

**Linux/macOS:**

```bash
git clone <your-repository-url>
cd assurix

python3 -m venv .venv
source .venv/bin/activate

pip install -r requirements.txt

cp .env.example .env
```

### 2. Start the Demo Target

**Windows PowerShell:**

```powershell
$env:FIXED="0"
python -m uvicorn demo_app.main:app --host 127.0.0.1 --port 8001
```

**Linux/macOS:**

```bash
FIXED=0 python -m uvicorn demo_app.main:app --host 127.0.0.1 --port 8001
```

### 3. Start the ASSURIX Backend

```bash
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

### 4. Start the ASSURIX Frontend

```bash
cd frontend

npm install
npm run dev -- --host 127.0.0.1 --port 5174
```

Open:

[http://127.0.0.1:5174](http://127.0.0.1:5174)

### Optional: Start the Demo Frontend

```bash
cd demo_app/frontend

npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

Open:

[http://127.0.0.1:5173](http://127.0.0.1:5173)

### One-Command Local Start

**Windows:**

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\start_local.ps1
```

**Linux/macOS:**

```bash
./scripts/start_local.sh
```

---

## Configuration

Copy `.env.example` to `.env` and edit it locally.

**Never commit a real `.env` file or API keys.**

### Example Groq Configuration

```env
AI_ENABLED=1
LLM_PROVIDER=groq
LLM_MODEL=llama-3.1-8b-instant
GROQ_API_KEY=your_key_here
ALLOWED_HOSTS=localhost,127.0.0.1
```

### Example Gemini Configuration

```env
AI_ENABLED=1
LLM_PROVIDER=gemini
LLM_MODEL=gemini-2.5-flash
GEMINI_API_KEY=your_key_here
ALLOWED_HOSTS=localhost,127.0.0.1
```

### Disable AI Completely

```env
AI_ENABLED=0
```

When AI is disabled or unavailable, ASSURIX uses deterministic fallback planning and labels the plan source honestly.

---

## How to Run a Scan

1. Start the demo backend on port `8001`.
2. Start the ASSURIX backend on port `8000`.
3. Start the ASSURIX frontend on port `5174`.
4. Open [http://127.0.0.1:5174](http://127.0.0.1:5174).
5. Go to **Projects** and create a project.
6. Use the target URL:

   `http://127.0.0.1:8001`

7. Keep the prefilled demo test users or enter authorized test credentials for your target.
8. Go to **Security Scans → New Scan**.
9. Select the project, review the generated plan, confirm authorization, and start the scan.
10. Review findings, evidence, OWASP coverage, attack paths, and the release gate.
11. Restart the demo with `FIXED=1`.
12. Run a linked retest and compare fixed vs. still-open findings.

### Expected Demo Results

| Demo Mode | Expected Result |
|---|---|
| `FIXED=0` | Findings fail, release decision is **NO-GO** |
| `FIXED=1` | Findings pass, release decision is **GO** |

---

## Release Gate Policy

The release decision is deterministic. It is not generated by AI.

Default policy blocks release when:

- Any Critical or High finding fails.
- Mandatory OWASP controls are failed, partial, or not properly tested.
- A Medium finding affects sensitive payment endpoints such as `/payments`, `/refunds`, or `/transactions`.

The policy is defined in:

```text
policy.json
```

---

## API Overview

The backend exposes REST endpoints for projects, plans, scans, findings, coverage, reports, attack paths, retesting, policy, notifications, and chat.

### Main API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/health` | Backend health check |
| `POST` | `/ai/test` | Test AI provider connectivity |
| `GET` | `/projects` | List projects |
| `POST` | `/projects` | Create a project |
| `POST` | `/projects/{project_id}/plan` | Generate a security test plan |
| `GET` | `/runs` | List scan runs |
| `POST` | `/runs` | Start a scan |
| `GET` | `/runs/{run_id}` | Get scan details |
| `GET` | `/runs/{run_id}/findings` | Get security findings |
| `GET` | `/runs/{run_id}/coverage` | Get OWASP coverage |
| `GET` | `/runs/{run_id}/attack-paths` | Get attack paths |
| `GET` | `/runs/{run_a}/diff/{run_b}` | Compare scan runs |
| `GET` | `/runs/{run_id}/report?fmt=pdf` | Generate PDF report |
| `POST` | `/chat` | Chat interface |
| `GET` | `/policy` | Get release-gate policy |
| `PUT` | `/policy` | Update release-gate policy |

Interactive API documentation is available through FastAPI:

[http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)

---

## Testing

### Run the Backend Test Suite

```bash
python -m pytest tests -v
```

### Run the Frontend Production Build

```bash
cd frontend
npm run build
```

### Run End-to-End Checks

Make sure the demo and ASSURIX backend are running.

**Windows PowerShell:**

```powershell
$env:EXPECT="vulnerable"
python scripts\e2e.py

$env:EXPECT="passed"
python scripts\e2e.py
```

**Linux/macOS:**

```bash
EXPECT=vulnerable python scripts/e2e.py

EXPECT=passed python scripts/e2e.py
```

---

## Security and Safety Boundaries

ASSURIX is a defensive security testing tool. Use it only on systems you own or are explicitly authorized to test.

### Safety Rules Built into the Project

- Test only authorized targets.
- Keep tests bounded and non-destructive.
- Do not use AI output as proof of a vulnerability.
- Do not fabricate evidence or mark unexecuted tests as passed.
- Mask passwords, tokens, cookies, and authorization headers in evidence.
- Never expose API keys in logs, frontend code, or reports.
- Keep the deterministic engine independent from AI decision-making.

---

## Limitations

ASSURIX is a release-testing prototype, not a replacement for a full manual penetration test.

Current limitations include:

- Only a subset of OWASP controls is directly automated.
- Business-logic abuse testing is limited/stretch scope.
- SSRF testing requires controlled callback infrastructure.
- Supply-chain, cryptography, logging, and third-party API consumption need additional review methods.
- The included demo target is synthetic and intended for local demonstration.

These limitations are reported in coverage and reports instead of being hidden.

---

## Roadmap

Planned improvements include:

- More deterministic templates for business-logic abuse cases.
- SSRF testing with a controlled callback listener.
- CI/CD release-gate integration.
- Signed release passport / verification artifact.
- Policy simulation before changing release rules.
- Broader OpenAPI-driven test generation.
- Additional evidence export formats.

---

## Team

| Team Member | Contribution |
|---|---|
| Shrihari Rodda | Security Engine & Vulnerability Testing |
| Sourabh Itagi | Backend Development |
| Vikas Odugoudar | AI Implementation |
| Kiran Patil | Frontend Development |

**Shrihari Rodda led the security engine work**, including the deterministic vulnerability testing templates and test execution flow.

---

## Contributing

Contributions should preserve ASSURIX's core rule:

> **AI proposes, tests verify, rules decide.**

When adding a test template:

1. Keep the test deterministic and bounded.
2. Return structured evidence.
3. Mask secrets before storage.
4. Map the test to OWASP controls honestly.
5. Add tests for vulnerable and fixed behavior.
6. Never mark an unexecuted or errored test as passed.

---

## Project Status

ASSURIX is a **hackathon/research prototype** for automated web and API release security testing.

It demonstrates AI-assisted planning, deterministic verification, evidence-backed findings, attack-path analysis, retesting, and professional reporting in one workflow.

---

**ASSURIX — Test Before You Trust. Secure Before You Ship.**
