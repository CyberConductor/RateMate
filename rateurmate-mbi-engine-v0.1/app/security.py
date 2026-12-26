"""Password hashing, JWT sessions and OAuth token encryption.

Passwords use PBKDF2-HMAC-SHA256 with a per-user salt (standard library).
Sessions are short-lived HS256 JWTs signed with AUTH_SECRET, sent as a
Bearer token because the static frontend and the API live on different
origins. Lichess tokens are Fernet-encrypted at rest and never leave the
server.
"""
import base64
import hashlib
import hmac
import json
import os
import secrets
import time

PBKDF2_ITERATIONS = 600_000
TOKEN_TTL_SECONDS = 7 * 24 * 3600


def _secret() -> bytes:
    secret = os.environ.get("AUTH_SECRET", "").strip()
    if secret:
        return secret.encode()
    if os.environ.get("DATABASE_URL", "").strip().startswith(("postgres", "postgresql")):
        raise RuntimeError("AUTH_SECRET must be set when using a production database")
    # Local development / tests only. Production sets AUTH_SECRET in Render.
    return b"rateurmate-local-dev-secret-change-me"


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, PBKDF2_ITERATIONS)
    return "pbkdf2_sha256${}${}${}".format(
        PBKDF2_ITERATIONS,
        base64.urlsafe_b64encode(salt).decode(),
        base64.urlsafe_b64encode(digest).decode(),
    )


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, iterations, salt_b64, digest_b64 = stored.split("$")
        if scheme != "pbkdf2_sha256":
            return False
        salt = base64.urlsafe_b64decode(salt_b64.encode())
        expected = base64.urlsafe_b64decode(digest_b64.encode())
        actual = hashlib.pbkdf2_hmac(
            "sha256", password.encode(), salt, int(iterations))
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _b64url_decode(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def create_token(user_id: int, token_version: int = 0) -> str:
    now = int(time.time())
    header = _b64url(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    payload = _b64url(json.dumps(
        {"sub": str(user_id), "ver": int(token_version),
         "iat": now, "exp": now + TOKEN_TTL_SECONDS}).encode())
    signing_input = f"{header}.{payload}".encode()
    signature = _b64url(hmac.new(_secret(), signing_input, hashlib.sha256).digest())
    return f"{header}.{payload}.{signature}"


def decode_token_claims(token: str) -> tuple[int, int] | None:
    """Return (user_id, token_version); tokens without a version count as 0."""
    try:
        header, payload, signature = token.split(".")
        signing_input = f"{header}.{payload}".encode()
        expected = _b64url(hmac.new(_secret(), signing_input, hashlib.sha256).digest())
        if not hmac.compare_digest(signature, expected):
            return None
        data = json.loads(_b64url_decode(payload))
        if int(data.get("exp", 0)) < int(time.time()):
            return None
        return int(data["sub"]), int(data.get("ver", 0))
    except Exception:
        return None


def decode_token(token: str) -> int | None:
    claims = decode_token_claims(token)
    return claims[0] if claims else None


def _fernet():
    from cryptography.fernet import Fernet

    key = os.environ.get("TOKEN_ENCRYPTION_KEY", "").strip()
    if not key:
        # Derive a stable Fernet key from AUTH_SECRET so one secret is enough
        # to configure; TOKEN_ENCRYPTION_KEY can override for rotation.
        key = base64.urlsafe_b64encode(hashlib.sha256(_secret()).digest()).decode()
    return Fernet(key.encode())


def encrypt_token(plain: str) -> str:
    return _fernet().encrypt(plain.encode()).decode()


def decrypt_token(cipher: str) -> str | None:
    try:
        return _fernet().decrypt(cipher.encode()).decode()
    except Exception:
        return None
