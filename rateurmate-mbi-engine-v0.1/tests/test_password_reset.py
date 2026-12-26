"""Password reset tests with a mocked mailer; no network, no real email."""
import re
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

GENERIC = {
    "status": "ok",
    "message": "If an account exists for that email, "
               "a password reset link is on its way.",
}


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{tmp_path}/test.db")
    monkeypatch.setenv("AUTH_SECRET", "test-secret-for-reset")
    monkeypatch.setenv("FRONTEND_PUBLIC_URL", "https://rateumate.com")
    for name in ("MAIL_PROVIDER", "MAIL_FROM", "RESEND_API_KEY", "SMTP_HOST",
                 "EMAIL_DEV_LOG_RESET_LINK", "ENVIRONMENT"):
        monkeypatch.delenv(name, raising=False)
    from app import api, db
    db.reset_engine_for_tests()
    api._attempts.clear()
    from app.main import app
    with TestClient(app) as test_client:
        yield test_client
    db.reset_engine_for_tests()
    api._attempts.clear()


@pytest.fixture()
def sent(client, monkeypatch):
    from app import mailer
    messages = []

    def fake_send(to, subject, text):
        messages.append({"to": to, "subject": subject, "text": text})
        return True

    monkeypatch.setattr(mailer, "send_email", fake_send)
    return messages


def signup(client, email="hero@example.com", password="correct horse battery"):
    response = client.post("/api/auth/signup", json={
        "email": email, "password": password, "display_name": "Hero"})
    assert response.status_code == 201, response.text
    return response.json()["token"]


def token_from(message):
    match = re.search(r"reset_token=([A-Za-z0-9_\-]+)", message["text"])
    assert match, message["text"]
    return match.group(1)


def test_forgot_and_reset_flow_revokes_sessions_and_token(client, sent):
    session_token = signup(client)
    response = client.post("/api/auth/forgot-password",
                           json={"email": "Hero@Example.com"})
    assert response.status_code == 200 and response.json() == GENERIC
    assert len(sent) == 1 and sent[0]["to"] == "hero@example.com"
    assert "RateUrMate" in sent[0]["subject"]
    assert "expires in 1 hour" in sent[0]["text"]
    token = token_from(sent[0])

    reset = client.post("/api/auth/reset-password", json={
        "token": token, "password": "a brand new password"})
    assert reset.status_code == 200, reset.text

    # Old session is revoked, old password fails, new password works.
    assert client.get("/api/auth/me", headers={
        "Authorization": f"Bearer {session_token}"}).status_code == 401
    assert client.post("/api/auth/login", json={
        "email": "hero@example.com",
        "password": "correct horse battery"}).status_code == 401
    assert client.post("/api/auth/login", json={
        "email": "hero@example.com",
        "password": "a brand new password"}).status_code == 200

    # The token is single-use.
    reuse = client.post("/api/auth/reset-password", json={
        "token": token, "password": "yet another password"})
    assert reuse.status_code == 400


def test_forgot_unknown_email_same_response_no_email(client, sent):
    signup(client)
    known = client.post("/api/auth/forgot-password",
                        json={"email": "hero@example.com"})
    unknown = client.post("/api/auth/forgot-password",
                          json={"email": "nobody@example.com"})
    malformed = client.post("/api/auth/forgot-password",
                            json={"email": "not-an-email"})
    assert known.status_code == unknown.status_code == malformed.status_code == 200
    assert known.json() == unknown.json() == malformed.json() == GENERIC
    assert [m["to"] for m in sent] == ["hero@example.com"]


def test_new_request_invalidates_previous_token(client, sent):
    signup(client)
    client.post("/api/auth/forgot-password", json={"email": "hero@example.com"})
    client.post("/api/auth/forgot-password", json={"email": "hero@example.com"})
    first, second = token_from(sent[0]), token_from(sent[1])
    assert first != second
    assert client.post("/api/auth/reset-password", json={
        "token": first, "password": "a brand new password"}).status_code == 400
    assert client.post("/api/auth/reset-password", json={
        "token": second, "password": "a brand new password"}).status_code == 200


def test_expired_and_wrong_tokens_rejected(client, sent):
    signup(client)
    client.post("/api/auth/forgot-password", json={"email": "hero@example.com"})
    token = token_from(sent[0])

    from app import db
    from app.db import PasswordResetToken, get_session, utcnow
    with get_session() as session:
        row = session.query(PasswordResetToken).one()
        # Only the hash is stored, never the raw token.
        assert row.token_hash != token and len(row.token_hash) == 64
        row.expires_at = utcnow() - timedelta(minutes=1)
        session.commit()

    assert client.post("/api/auth/reset-password", json={
        "token": token, "password": "a brand new password"}).status_code == 400
    assert client.post("/api/auth/reset-password", json={
        "token": "totally-wrong-token-value",
        "password": "a brand new password"}).status_code == 400
    # Short passwords get the same validation as signup.
    assert client.post("/api/auth/reset-password", json={
        "token": token, "password": "short"}).status_code == 422


def test_forgot_without_mail_provider_still_generic(client):
    # No mailer mock and no provider configured: no crash, same response.
    signup(client)
    response = client.post("/api/auth/forgot-password",
                           json={"email": "hero@example.com"})
    assert response.status_code == 200 and response.json() == GENERIC


def test_forgot_rate_limited_per_email(client, sent):
    signup(client)
    statuses = [
        client.post("/api/auth/forgot-password",
                    json={"email": "hero@example.com"}).status_code
        for _ in range(6)
    ]
    assert statuses[:5] == [200] * 5
    assert statuses[5] == 429
    assert len(sent) == 5


def test_resend_mailer_payload(monkeypatch):
    from app import mailer
    monkeypatch.setenv("MAIL_PROVIDER", "resend")
    monkeypatch.setenv("RESEND_API_KEY", "test-key")
    monkeypatch.setenv("MAIL_FROM", "RateUrMate <hello@rateumate.com>")
    captured = {}

    def fake_post(url, headers, data):
        captured.update(url=url, headers=headers, data=data)
        return 200, "{}"

    monkeypatch.setattr(mailer, "http_post", fake_post)
    assert mailer.send_email("hero@example.com", "Subject", "Body") is True
    assert captured["url"] == "https://api.resend.com/emails"
    assert captured["headers"]["Authorization"] == "Bearer test-key"
    # Without an identifying User-Agent, Cloudflare bans the default
    # Python-urllib signature in front of Resend (403, error code 1010).
    assert captured["headers"]["User-Agent"].startswith("RateUrMate/")
    assert b"hero@example.com" in captured["data"]


def test_resend_failure_logs_sanitized_snippet(monkeypatch, caplog):
    from app import mailer
    monkeypatch.setenv("MAIL_PROVIDER", "resend")
    monkeypatch.setenv("RESEND_API_KEY", "test-key")
    monkeypatch.setenv("MAIL_FROM", "RateUrMate <hello@rateumate.com>")

    def fake_post(url, headers, data):
        return 403, "error code: 1010\nBearer re_secretvalue123"

    monkeypatch.setattr(mailer, "http_post", fake_post)
    with caplog.at_level("WARNING", logger="rateurmate.mailer"):
        assert mailer.send_email("hero@example.com", "Subject", "Body") is False
    assert "403" in caplog.text
    assert "error code: 1010" in caplog.text
    assert "re_secretvalue123" not in caplog.text
