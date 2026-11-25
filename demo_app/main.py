"""ASSURIX demo payment application.

This is the controlled target that ASSURIX scans. It is a small FastAPI
payment-style API with synthetic in-memory data only. It never processes real
payments and should only be run locally.

Modes:
    FIXED=0  Intentionally vulnerable (default).
    FIXED=1  The same endpoints with the seeded vulnerabilities corrected.

Demo accounts (passwords are intentionally predictable for automated tests):
    alice / alice123  (normal user, id=1)
    bob   / bob123    (normal user, id=2)
    admin / admin123  (administrator, id=3)

Authentication uses a predictable bearer token returned by POST /login:
    Authorization: Bearer demo-token-alice

Run from the repository root:
    FIXED=0 uvicorn demo_app.main:app --host 127.0.0.1 --port 8001
    FIXED=1 uvicorn demo_app.main:app --host 127.0.0.1 --port 8001
"""

from __future__ import annotations

import html
import os
import time
import traceback
from dataclasses import dataclass
from datetime import datetime, timezone

from fastapi import FastAPI, Query, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, JSONResponse
from pydantic import BaseModel, ConfigDict, Field

FIXED_MODE: bool = os.getenv("FIXED", "0").strip().lower() in {"1", "true", "yes"}
ALLOWED_ORIGIN: str = os.getenv("ALLOWED_ORIGIN", "http://127.0.0.1:5173")

MAX_FAILED_LOGINS = 5
LOGIN_WINDOW_SECONDS = 60

RESTRICTED_PROFILE_FIELDS = {"role", "is_admin", "balance_cents"}


# ---------------------------------------------------------------------------
# In-memory synthetic data
# ---------------------------------------------------------------------------


@dataclass
class User:
    id: int
    username: str
    password: str
    email: str
    full_name: str
    role: str
    is_admin: bool
    balance_cents: int


@dataclass
class Transaction:
    id: int
    owner_id: int
    amount_cents: int
    currency: str
    merchant: str
    description: str
    status: str
    created_at: str


def _seed_users() -> dict[int, User]:
    return {
        1: User(
            id=1,
            username="alice",
            password="alice123",
            email="alice@example.com",
            full_name="Alice Demo",
            role="user",
            is_admin=False,
            balance_cents=100_000,
        ),
        2: User(
            id=2,
            username="bob",
            password="bob123",
            email="bob@example.com",
            full_name="Bob Demo",
            role="user",
            is_admin=False,
            balance_cents=80_000,
        ),
        3: User(
            id=3,
            username="admin",
            password="admin123",
            email="admin@example.com",
            full_name="Admin Demo",
            role="admin",
            is_admin=True,
            balance_cents=0,
        ),
    }


def _seed_transactions() -> dict[int, Transaction]:
    return {
        1: Transaction(
            id=1,
            owner_id=1,
            amount_cents=2_599,
            currency="USD",
            merchant="Coffee Shop",
            description="Coffee purchase",
            status="completed",
            created_at="2026-01-01T10:00:00Z",
        ),
        2: Transaction(
            id=2,
            owner_id=2,
            amount_cents=4_999,
            currency="USD",
            merchant="Book Store",
            description="Book purchase",
            status="completed",
            created_at="2026-01-01T11:00:00Z",
        ),
        3: Transaction(
            id=3,
            owner_id=1,
            amount_cents=12_000,
            currency="USD",
            merchant="Utility Co",
            description="Electricity bill",
            status="completed",
            created_at="2026-01-02T10:00:00Z",
        ),
        4: Transaction(
            id=4,
            owner_id=2,
            amount_cents=7_500,
            currency="USD",
            merchant="Grocery Mart",
            description="Groceries",
            status="completed",
            created_at="2026-01-02T11:00:00Z",
        ),
    }


USERS: dict[int, User] = _seed_users()
USERS_BY_USERNAME: dict[str, User] = {user.username: user for user in USERS.values()}
TOKENS: dict[str, int] = {f"demo-token-{user.username}": user.id for user in USERS.values()}
TRANSACTIONS: dict[int, Transaction] = _seed_transactions()
DEFAULT_USER_ID = 1

_failed_logins: dict[str, list[float]] = {}


# ---------------------------------------------------------------------------
# Request and response models
# ---------------------------------------------------------------------------


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=50)
    password: str = Field(min_length=1, max_length=100)


class ProfileResponse(BaseModel):
    id: int
    username: str
    email: str
    full_name: str
    role: str
    is_admin: bool
    balance_cents: int


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: ProfileResponse


class ProfileUpdateRequest(BaseModel):
    """Profile update payload.

    Restricted fields are modelled explicitly so that FIXED=0 can demonstrate
    mass assignment and FIXED=1 can reject them deterministically.
    """

    model_config = ConfigDict(extra="allow")

    full_name: str | None = Field(default=None, max_length=100)
    email: str | None = Field(default=None, max_length=100)
    role: str | None = None
    is_admin: bool | None = None
    balance_cents: int | None = None


class TransactionResponse(BaseModel):
    id: int
    owner_id: int
    owner_username: str
    amount_cents: int
    currency: str
    merchant: str
    description: str
    status: str
    created_at: str


class PaymentRequest(BaseModel):
    amount_cents: int = Field(gt=0)
    currency: str = Field(default="USD", min_length=3, max_length=3)
    merchant: str = Field(min_length=1, max_length=100)
    description: str = Field(default="", max_length=200)


class PaymentResponse(BaseModel):
    transaction_id: int
    owner_id: int
    amount_cents: int
    currency: str
    merchant: str
    description: str
    status: str
    balance_cents: int


class DebugConfigResponse(BaseModel):
    app: str
    fixed_mode: bool
    environment: str
    database: str
    debug: bool
    allowed_origins: list[str]
    user_count: int
    transaction_count: int


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _profile(user: User) -> ProfileResponse:
    return ProfileResponse(
        id=user.id,
        username=user.username,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        is_admin=user.is_admin,
        balance_cents=user.balance_cents,
    )


def _transaction_response(transaction: Transaction) -> TransactionResponse:
    owner = USERS[transaction.owner_id]
    return TransactionResponse(
        id=transaction.id,
        owner_id=transaction.owner_id,
        owner_username=owner.username,
        amount_cents=transaction.amount_cents,
        currency=transaction.currency,
        merchant=transaction.merchant,
        description=transaction.description,
        status=transaction.status,
        created_at=transaction.created_at,
    )


def _error_response(
    status_code: int, message: str, internal_detail: str | None = None
) -> JSONResponse:
    """Return a generic error in FIXED=1 and a verbose error in FIXED=0."""
    if FIXED_MODE:
        return JSONResponse(status_code=status_code, content={"detail": message})
    return JSONResponse(
        status_code=status_code,
        content={
            "detail": message,
            "internal_detail": internal_detail or message,
            "stack_trace": "".join(traceback.format_stack()),
        },
    )


def _authenticated_user(request: Request) -> User | None:
    """Return the user for a valid bearer token, otherwise None."""
    authorization = request.headers.get("authorization", "")
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        return None
    user_id = TOKENS.get(token.strip())
    if user_id is None:
        return None
    return USERS[user_id]


def _unauthorized() -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_401_UNAUTHORIZED,
        content={"detail": "Authentication required"},
        headers={"WWW-Authenticate": "Bearer"},
    )


def _current_user_or_error(request: Request) -> User | JSONResponse:
    """Return the authenticated user or a 401 response.

    FIXED=1 rejects missing or invalid authentication. FIXED=0 deliberately
    falls back to Alice, which seeds the authentication weakness on protected
    endpoints.
    """
    user = _authenticated_user(request)
    if user is not None:
        return user
    if FIXED_MODE:
        return _unauthorized()
    return USERS[DEFAULT_USER_ID]


def _login_key(request: Request, username: str) -> str:
    client_host = request.client.host if request.client else "unknown"
    return f"{username.strip().lower()}:{client_host}"


def _is_login_rate_limited(key: str) -> bool:
    now = time.monotonic()
    attempts = [t for t in _failed_logins.get(key, []) if now - t < LOGIN_WINDOW_SECONDS]
    _failed_logins[key] = attempts
    return len(attempts) >= MAX_FAILED_LOGINS


def _record_failed_login(key: str) -> None:
    _failed_logins.setdefault(key, []).append(time.monotonic())


# ---------------------------------------------------------------------------
# Application setup
# ---------------------------------------------------------------------------

app = FastAPI(
    title="ASSURIX Demo Payment App",
    description="Synthetic payment application used as the ASSURIX scan target.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if not FIXED_MODE else [ALLOWED_ORIGIN],
    allow_credentials=False,
    allow_methods=["*"] if not FIXED_MODE else ["GET", "POST", "PUT", "OPTIONS"],
    allow_headers=["*"] if not FIXED_MODE else ["Authorization", "Content-Type"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):  # type: ignore[no-untyped-def]
    response = await call_next(request)
    if FIXED_MODE:
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; frame-ancestors 'none'"
        )
        response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(
    request: Request, exc: RequestValidationError
) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={"detail": "Request validation failed"},
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    if FIXED_MODE:
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"detail": "Internal server error"},
        )
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={
            "detail": "Internal server error",
            "internal_detail": str(exc),
            "stack_trace": "".join(
                traceback.format_exception(type(exc), exc, exc.__traceback__)
            ),
        },
    )


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------


@app.post("/login", response_model=LoginResponse)
async def login(payload: LoginRequest, request: Request) -> LoginResponse | JSONResponse:
    key = _login_key(request, payload.username)
    if FIXED_MODE and _is_login_rate_limited(key):
        return JSONResponse(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            content={"detail": "Too many failed login attempts. Try again later."},
        )

    user = USERS_BY_USERNAME.get(payload.username.strip().lower())
    if user is None or user.password != payload.password:
        if FIXED_MODE:
            _record_failed_login(key)
        return JSONResponse(
            status_code=status.HTTP_401_UNAUTHORIZED,
            content={"detail": "Invalid username or password"},
        )

    _failed_logins.pop(key, None)
    return LoginResponse(access_token=f"demo-token-{user.username}", user=_profile(user))


@app.get("/profile", response_model=ProfileResponse)
async def get_profile(request: Request) -> ProfileResponse | JSONResponse:
    user = _current_user_or_error(request)
    if isinstance(user, JSONResponse):
        return user
    return _profile(user)


@app.put("/profile", response_model=ProfileResponse)
async def update_profile(
    payload: ProfileUpdateRequest, request: Request
) -> ProfileResponse | JSONResponse:
    user = _current_user_or_error(request)
    if isinstance(user, JSONResponse):
        return user

    submitted_fields = set(payload.model_fields_set)
    extra_fields = set(payload.model_extra or {})
    restricted_submitted = submitted_fields & RESTRICTED_PROFILE_FIELDS

    if FIXED_MODE and (restricted_submitted or extra_fields):
        return JSONResponse(
            status_code=status.HTTP_403_FORBIDDEN,
            content={"detail": "Restricted fields cannot be updated"},
        )

    if payload.email is not None and "@" not in payload.email:
        return JSONResponse(
            status_code=status.HTTP_400_BAD_REQUEST,
            content={"detail": "Invalid email address"},
        )

    if payload.full_name is not None:
        user.full_name = payload.full_name
    if payload.email is not None:
        user.email = payload.email

    if not FIXED_MODE:
        # Mass assignment: restricted fields are applied directly.
        if payload.role is not None:
            user.role = payload.role
        if payload.is_admin is not None:
            user.is_admin = payload.is_admin
        if payload.balance_cents is not None:
            user.balance_cents = payload.balance_cents

    return _profile(user)


@app.get("/transactions/{transaction_id}", response_model=TransactionResponse)
async def get_transaction(
    transaction_id: int, request: Request
) -> TransactionResponse | JSONResponse:
    user = _current_user_or_error(request)
    if isinstance(user, JSONResponse):
        return user

    transaction = TRANSACTIONS.get(transaction_id)
    if transaction is None:
        return _error_response(
            status.HTTP_404_NOT_FOUND,
            "Transaction not found",
            internal_detail=(
                f"transaction lookup failed for id={transaction_id}; "
                f"known_ids={sorted(TRANSACTIONS)}; store=in-memory"
            ),
        )

    if FIXED_MODE and not (user.is_admin or transaction.owner_id == user.id):
        return JSONResponse(
            status_code=status.HTTP_403_FORBIDDEN,
            content={"detail": "You do not have access to this transaction"},
        )

    return _transaction_response(transaction)


@app.post(
    "/payments",
    response_model=PaymentResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_payment(
    payload: PaymentRequest, request: Request
) -> PaymentResponse | JSONResponse:
    user = _current_user_or_error(request)
    if isinstance(user, JSONResponse):
        return user

    if payload.amount_cents > user.balance_cents:
        return JSONResponse(
            status_code=status.HTTP_400_BAD_REQUEST,
            content={"detail": "Insufficient funds"},
        )

    user.balance_cents -= payload.amount_cents
    transaction_id = max(TRANSACTIONS, default=0) + 1
    transaction = Transaction(
        id=transaction_id,
        owner_id=user.id,
        amount_cents=payload.amount_cents,
        currency=payload.currency.upper(),
        merchant=payload.merchant,
        description=payload.description,
        status="completed",
        created_at=datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    )
    TRANSACTIONS[transaction_id] = transaction

    return PaymentResponse(
        transaction_id=transaction.id,
        owner_id=user.id,
        amount_cents=transaction.amount_cents,
        currency=transaction.currency,
        merchant=transaction.merchant,
        description=transaction.description,
        status=transaction.status,
        balance_cents=user.balance_cents,
    )


@app.get("/admin/users", response_model=list[ProfileResponse])
async def list_admin_users(request: Request) -> list[ProfileResponse] | JSONResponse:
    user = _authenticated_user(request)
    if FIXED_MODE:
        if user is None:
            return _unauthorized()
        if not user.is_admin:
            return JSONResponse(
                status_code=status.HTTP_403_FORBIDDEN,
                content={"detail": "Administrator access required"},
            )
    # FIXED=0 deliberately skips the administrator check (BFLA), including
    # for the unauthenticated fallback user.
    return [_profile(user) for user in sorted(USERS.values(), key=lambda item: item.id)]


@app.get("/search", response_class=HTMLResponse)
async def search(q: str = Query(default="", max_length=200)) -> HTMLResponse:
    query = q.strip().lower()
    matches = [
        transaction
        for transaction in sorted(TRANSACTIONS.values(), key=lambda item: item.id)
        if not query
        or query in transaction.merchant.lower()
        or query in transaction.description.lower()
        or query in USERS[transaction.owner_id].username.lower()
    ]

    displayed_query = html.escape(q) if FIXED_MODE else q
    items = "".join(
        "<li>"
        f"{html.escape(transaction.merchant)} - "
        f"{html.escape(transaction.description)} - "
        f"{transaction.amount_cents} {html.escape(transaction.currency)}"
        "</li>"
        for transaction in matches
    )
    if not items:
        items = "<li>No results found</li>"

    content = (
        "<!doctype html><html><head><title>Search</title></head><body>"
        "<h1>Search results</h1>"
        f"<p>Results for: {displayed_query}</p>"
        f"<ul>{items}</ul>"
        "</body></html>"
    )
    return HTMLResponse(content=content)


@app.get("/debug/config", response_model=DebugConfigResponse, include_in_schema=False)
async def debug_config() -> DebugConfigResponse | JSONResponse:
    if FIXED_MODE:
        return JSONResponse(
            status_code=status.HTTP_404_NOT_FOUND,
            content={"detail": "Not Found"},
        )
    return DebugConfigResponse(
        app="ASSURIX Demo Payment App",
        fixed_mode=False,
        environment="demo",
        database="in-memory",
        debug=True,
        allowed_origins=["*"],
        user_count=len(USERS),
        transaction_count=len(TRANSACTIONS),
    )


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        app,
        host=os.getenv("HOST", "127.0.0.1"),
        port=int(os.getenv("PORT", "8001")),
    )
