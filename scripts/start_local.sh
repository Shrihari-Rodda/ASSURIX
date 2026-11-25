#!/usr/bin/env bash
# Start ASSURIX locally: demo backend, ASSURIX backend, ASSURIX frontend.
set -e
cd "$(dirname "$0")/.."
PY="${PYTHON:-python3}"
FIXED="${FIXED:-0}" "$PY" -m uvicorn demo_app.main:app --host 127.0.0.1 --port 8001 &
"$PY" -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 &
(cd frontend && npm run dev -- --host 127.0.0.1 --port 5174) &
echo "Demo: http://127.0.0.1:8001  Backend: http://127.0.0.1:8000  UI: http://127.0.0.1:5174"
wait
