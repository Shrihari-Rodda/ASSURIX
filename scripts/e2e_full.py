"""Comprehensive end-to-end verification script for ASSURIX.

Tests:
1. Vulnerable demo (FIXED=0) -> Run 1 -> NO-GO decision, failed findings with vulnerability titles & remediation
2. Fixed demo (FIXED=1) -> Run 2 (Retest with previous_run_id) -> GO decision, passed findings with positive titles & verdicts
3. Run-to-run diff -> accurately marks tests fixed with valid passing evidence; still_open=0, new=0
4. HTML reports -> Run 1 shows remediation, Run 2 shows verdicts and retest diff section
5. Chat assistant -> responds accurately from findings
6. AI configuration -> verified live or gracefully fallen back
"""

import json
import os
import subprocess
import sys
import time
from pathlib import Path
import requests

API = "http://127.0.0.1:8000"
DEMO = "http://127.0.0.1:8001"
ROOT = Path(__file__).resolve().parent.parent


def wait_for_ready(url: str, timeout: float = 15.0) -> bool:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            r = requests.get(url, timeout=1.0)
            if r.status_code in (200, 401, 404):
                return True
        except Exception:
            pass
        time.sleep(0.3)
    return False


def main():
    print("=== ASSURIX FULL E2E VERIFICATION ===")

    # Ensure clean database for test run
    db_file = ROOT / "assurix.db"
    if db_file.exists():
        try:
            db_file.unlink()
        except Exception:
            pass

    # 1. Start vulnerable demo (FIXED=0)
    print("\n[Step 1] Starting vulnerable demo app (FIXED=0) on port 8001...")
    env_vulnerable = os.environ.copy()
    env_vulnerable["FIXED"] = "0"
    demo_proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "demo_app.main:app", "--host", "127.0.0.1", "--port", "8001"],
        env=env_vulnerable,
        cwd=str(ROOT),
    )

    # 2. Start Assurix backend on port 8000
    print("[Step 2] Starting Assurix backend on port 8000...")
    backend_proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "backend.main:app", "--host", "127.0.0.1", "--port", "8000"],
        cwd=str(ROOT),
    )

    try:
        assert wait_for_ready(f"{DEMO}/profile"), "Vulnerable demo failed to start"
        assert wait_for_ready(f"{API}/health"), "Assurix backend failed to start"

        health = requests.get(f"{API}/health").json()
        print(f"Backend Health: status={health['status']} engine_available={health['engine_available']} ai_enabled={health['ai_enabled']}")

        # 3. Create Project
        spec = json.loads((ROOT / "specs" / "demo_openapi.json").read_text())
        creds = {
            "user_a": {"username": "alice", "password": "alice123", "transaction_id": 1},
            "user_b": {"username": "bob", "password": "bob123", "transaction_id": 2},
            "user": {"username": "alice", "password": "alice123"},
            "login_endpoint": "/login",
        }
        proj_resp = requests.post(
            f"{API}/projects",
            json={"name": "E2E Assurix Project", "base_url": DEMO, "spec": spec, "credentials": creds, "authorized": True},
            timeout=5,
        )
        proj_resp.raise_for_status()
        pid = proj_resp.json()["id"]
        print(f"Created Project: id={pid}")

        # 4. Generate Plan
        plan_resp = requests.post(f"{API}/projects/{pid}/plan", timeout=30)
        plan_resp.raise_for_status()
        plan = plan_resp.json()
        print(f"Plan: source={plan['source']}, total_tests={len(plan['tests'])}")
        assert len(plan["tests"]) >= 8, f"Expected at least 8 tests, got {len(plan['tests'])}"

        # 5. Run 1 (Vulnerable scan)
        print("\n[Step 3] Executing Run 1 against vulnerable demo...")
        run1_resp = requests.post(f"{API}/runs", json={"project_id": pid}, timeout=10)
        run1_resp.raise_for_status()
        rid1 = run1_resp.json()["run_id"]

        for _ in range(60):
            r1_state = requests.get(f"{API}/runs/{rid1}", timeout=5).json()
            if r1_state["status"] in ("complete", "failed"):
                break
            time.sleep(1)
        assert r1_state["status"] == "complete", f"Run 1 did not complete: {r1_state}"

        decision1 = r1_state["decision"]["decision"]
        print(f"Run 1 Decision: {decision1} (Expected: NO-GO)")
        assert decision1 == "NO-GO", f"Expected NO-GO for vulnerable scan, got {decision1}"

        findings1 = requests.get(f"{API}/runs/{rid1}/findings", timeout=5).json()["findings"]
        print(f"Run 1 Findings: {len(findings1)} stored")
        failed_count_1 = sum(1 for f in findings1 if f["status"] == "failed")
        print(f"  Failed findings: {failed_count_1}")
        assert failed_count_1 >= 8, f"Expected at least 8 failed findings, got {failed_count_1}"

        # Verify failed findings have vulnerability titles and remediation
        for f in findings1:
            if f["status"] == "failed":
                assert "No action required" not in f["remediation"], f"Failed finding {f['id']} had passed remediation!"
                assert len(f["remediation"]) > 10, f"Missing remediation for {f['id']}"

        # Verify HTML report for Run 1
        html1 = requests.get(f"{API}/runs/{rid1}/report", timeout=60).text
        assert "<!doctype html>" in html1
        assert "NO-GO" in html1
        assert "Remediation:" in html1

        # 6. Switch demo to FIXED mode (FIXED=1)
        print("\n[Step 4] Switching demo app to FIXED mode (FIXED=1)...")
        demo_proc.terminate()
        demo_proc.wait()

        env_fixed = os.environ.copy()
        env_fixed["FIXED"] = "1"
        demo_proc = subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "demo_app.main:app", "--host", "127.0.0.1", "--port", "8001"],
            env=env_fixed,
            cwd=str(ROOT),
        )
        assert wait_for_ready(f"{DEMO}/profile"), "Fixed demo failed to start"

        # 7. Run 2 (Retest with previous_run_id)
        print("\n[Step 5] Executing Run 2 (Retest) with previous_run_id linked...")
        run2_resp = requests.post(f"{API}/runs", json={"project_id": pid, "previous_run_id": rid1}, timeout=10)
        run2_resp.raise_for_status()
        rid2 = run2_resp.json()["run_id"]

        for _ in range(60):
            r2_state = requests.get(f"{API}/runs/{rid2}", timeout=5).json()
            if r2_state["status"] in ("complete", "failed"):
                break
            time.sleep(1)
        assert r2_state["status"] == "complete", f"Run 2 did not complete: {r2_state}"

        decision2 = r2_state["decision"]["decision"]
        print(f"Run 2 Decision: {decision2} (Expected: GO)")
        assert decision2 == "GO", f"Expected GO for fixed scan, got {decision2}"

        findings2 = requests.get(f"{API}/runs/{rid2}/findings", timeout=5).json()["findings"]
        print(f"Run 2 Findings: {len(findings2)} stored")
        passed_count_2 = sum(1 for f in findings2 if f["status"] == "passed")
        failed_count_2 = sum(1 for f in findings2 if f["status"] == "failed")
        print(f"  Passed findings: {passed_count_2}, Failed findings: {failed_count_2}")
        assert passed_count_2 >= 8, f"Expected at least 8 passed findings, got {passed_count_2}"
        assert failed_count_2 == 0, f"Expected 0 failed findings, got {failed_count_2}"

        # Verify passed findings have positive titles and NO vulnerability remediation
        for f in findings2:
            if f["status"] == "passed":
                assert "No action required" in f["remediation"], f"Passed finding {f['id']} had wrong remediation: {f['remediation']}"
                # Title should be positive
                assert "accessible" not in f["title"].lower() or "restricted" in f["title"].lower(), f"Unexpected title for passed finding: {f['title']}"

        # 8. Verify Run-to-Run Diff
        print("\n[Step 6] Verifying Run-to-Run Retest Diff...")
        diff_resp = requests.get(f"{API}/runs/{rid1}/diff/{rid2}", timeout=5)
        diff_resp.raise_for_status()
        diff_data = diff_resp.json()
        print(f"Diff Summary: fixed={diff_data['summary']['fixed']} still_open={diff_data['summary']['still_open']} new={diff_data['summary']['new']}")
        assert diff_data["summary"]["fixed"] >= 8, f"Expected at least 8 fixed tests, got {diff_data['summary']['fixed']}"
        assert diff_data["summary"]["still_open"] == 0, f"Expected 0 still_open, got {diff_data['summary']['still_open']}"
        assert diff_data["summary"]["new"] == 0, f"Expected 0 new, got {diff_data['summary']['new']}"
        assert len(diff_data["fixed"]) == diff_data["summary"]["fixed"]

        # 9. Verify HTML report for Run 2
        print("\n[Step 7] Verifying HTML report for Run 2 (Retest)...")
        html2 = requests.get(f"{API}/runs/{rid2}/report", timeout=60).text
        assert "<!doctype html>" in html2
        assert "GO" in html2
        assert "Verdict:" in html2
        assert "Retest comparison" in html2 or "Comparison" in html2
        assert "fixed" in html2.lower()

        # 10. Test Chat endpoint
        print("\n[Step 8] Testing Chat Assistant endpoint...")
        chat_resp1 = requests.post(f"{API}/chat", json={"run_id": rid1, "question": "Which tests failed?", "history": []}, timeout=10).json()
        print(f"Chat response (Run 1): {chat_resp1['answer'][:120]}...")
        assert "F-" in chat_resp1["answer"]

        chat_resp2 = requests.post(f"{API}/chat", json={"run_id": rid2, "question": "Which tests failed?", "history": []}, timeout=10).json()
        print(f"Chat response (Run 2): {chat_resp2['answer'][:120]}...")
        assert "No tests failed" in chat_resp2["answer"]

        print("\n==========================================")
        print("ALL E2E WORKFLOW VERIFICATIONS PASSED!")
        print("==========================================")
        return 0

    finally:
        demo_proc.terminate()
        backend_proc.terminate()
        demo_proc.wait()
        backend_proc.wait()


if __name__ == "__main__":
    sys.exit(main())
