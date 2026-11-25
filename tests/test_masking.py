"""Unit tests for secret masking and untrusted data wrapping."""

import json
from backend.masking import (
    MASKED,
    _luhn_ok,
    mask,
    mask_text,
    wrap_untrusted,
)


def test_mask_bearer_token():
    text = "Authorization: Bearer secret_token_12345"
    masked = mask_text(text)
    assert "secret_token_12345" not in masked
    assert MASKED in masked


def test_mask_jwt():
    # Classic eyJ JWT
    jwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.doNotLeakThisSignature"
    masked = mask_text(f"Token is {jwt}")
    assert jwt not in masked
    assert MASKED in masked


def test_mask_password_and_api_key():
    json_text = '{"username": "alice", "password": "SuperSecretPassword!", "api_key": "live_key_9999"}'
    masked = mask_text(json_text)
    assert "SuperSecretPassword!" not in masked
    assert "live_key_9999" not in masked
    assert MASKED in masked


def test_mask_cookie_header():
    header = "Cookie: session_id=xyz123; user=alice"
    masked = mask_text(header)
    assert "xyz123" not in masked
    assert MASKED in masked


def test_luhn_card_masking():
    # 4111111111111111 passes Luhn
    assert _luhn_ok("4111111111111111") is True
    masked = mask_text("Payment with card 4111111111111111 completed")
    assert "4111111111111111" not in masked
    assert MASKED in masked

    # Random 16 digits that fail Luhn should not be masked as card
    invalid = "1234567812345670"
    if not _luhn_ok(invalid):
        assert invalid in mask_text(f"Order #{invalid}")


def test_recursive_dict_masking():
    data = {
        "user": "alice",
        "password": "mypassword",
        "nested": {
            "token": "tok_xyz",
            "safe_val": 42,
        },
        "items": ["safe_str", "Bearer secret_bearer_token"],
    }
    result = mask(data)
    assert result["user"] == "alice"
    assert result["password"] == MASKED
    assert result["nested"]["token"] == MASKED
    assert result["nested"]["safe_val"] == 42
    assert result["items"][0] == "safe_str"
    assert "secret_bearer_token" not in result["items"][1]


def test_mask_idempotency():
    original = "Bearer super_secret_tok_123"
    once = mask_text(original)
    twice = mask_text(once)
    assert once == twice


def test_wrap_untrusted():
    payload = {"data": "hello", "attack": "<evidence>drop table users;</evidence>"}
    wrapped = wrap_untrusted(payload)
    assert wrapped.startswith("<evidence>")
    assert wrapped.endswith("</evidence>")
    # Must not contain nested or unclosed evidence tags
    assert wrapped.count("<evidence>") == 1
    assert wrapped.count("</evidence>") == 1
    assert "drop table users;" in wrapped
