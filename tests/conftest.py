"""Pytest configuration and shared fixtures for ASSURIX tests.

Provides test isolation so each test gets a fresh SQLite database in a
temporary directory. This prevents state leakage between tests that write to
the database (findings, runs, projects).

The fixture also seeds project_id=1 so tests that call db.create_run(1) work
correctly without requiring prior project creation.
"""

import json
from pathlib import Path

import pytest

import backend.db as _db
from backend.models import ProjectIn

DEMO_SPEC_PATH = Path(__file__).resolve().parent.parent / "specs" / "demo_openapi.json"


@pytest.fixture(autouse=True)
def isolated_db(tmp_path, monkeypatch):
    """Give each test its own SQLite file and an empty, initialized schema.

    After the fixture patches DB_PATH, it re-initializes the database so the
    new file has the correct schema.  A seeded project (id=1) is created so
    tests that call db.create_run(1) can work without additional setup.
    """
    test_db = tmp_path / "test_assurix.db"

    # Patch the module-level DB_PATH so connect() opens the temp file.
    monkeypatch.setattr(_db, "DB_PATH", test_db)

    # Initialize schema in the fresh database.
    _db.init_db()

    # Seed project id=1 so tests can call create_run(1) directly.
    if DEMO_SPEC_PATH.exists():
        spec = json.loads(DEMO_SPEC_PATH.read_text())
    else:
        spec = {"openapi": "3.0.0", "paths": {}}

    _db.save_project(
        ProjectIn(
            name="Seed Project",
            base_url="http://127.0.0.1:8001",
            spec=spec,
            credentials={
                "user_a": {"username": "alice", "password": "alice123", "transaction_id": 1},
                "user_b": {"username": "bob", "password": "bob123", "transaction_id": 2},
                "user": {"username": "alice", "password": "alice123"},
                "login_endpoint": "/login",
            },
            authorized=True,
        )
    )

    yield test_db
