"""Auth, Chess.com and Lichess tests with a mocked external transport."""
import json
import os

import pytest
from fastapi.testclient import TestClient

FOOLS_PGN = '[White "opponent"]\n[Black "hero"]\n[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4#'
SCHOLARS_PGN = ('[White "hero"]\n[Black "opponent"]\n[Result "1-0"]\n\n'
                '1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#')
RESIGN_PGN = '[White "hero"]\n[Black "opponent"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6'


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{tmp_path}/test.db")
    monkeypatch.setenv("AUTH_SECRET", "test-secret-for-accounts")
    from app import db
    db.reset_engine_for_tests()
    from app.main import app
    with TestClient(app) as test_client:
        yield test_client
    db.reset_engine_for_tests()


def signup(client, email="hero@example.com"):
    response = client.post("/api/auth/signup", json={
        "email": email, "password": "correct horse battery",
        "display_name": "Hero"})
    assert response.status_code == 201, response.text
    return response.json()["token"]


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def test_signup_login_and_protected_route(client):
    token = signup(client)
    assert client.get("/api/auth/me", headers=auth(token)).json()["user"]["email"] \
        == "hero@example.com"
    assert client.get("/api/auth/me").status_code == 401
    assert client.post("/api/auth/login", json={
        "email": "hero@example.com", "password": "wrong password"}).status_code == 401
    ok = client.post("/api/auth/login", json={
        "email": "hero@example.com", "password": "correct horse battery"})
    assert ok.status_code == 200 and ok.json()["token"]
    duplicate = client.post("/api/auth/signup", json={
        "email": "hero@example.com", "password": "another password",
        "display_name": "Copy"})
    assert duplicate.status_code == 409


def chesscom_transport(location=""):
    def transport(method, url, headers, data=None):
        assert "RateUrMate" in headers["User-Agent"]
        if url.endswith("/player/hero/stats"):
            return 200, json.dumps({
                "chess_blitz": {"last": {"rating": 1450}, "best": {"rating": 1501}},
                "chess_rapid": {"last": {"rating": 1600}}})
        if url.endswith("/player/hero/games/archives"):
            return 200, json.dumps({"archives": [
                "https://api.chess.com/pub/player/hero/games/2026/12"]})
        if url.endswith("/games/2026/12"):
            return 200, json.dumps({"games": [
                {"uuid": "g1", "url": "https://chess.com/game/1", "pgn": FOOLS_PGN,
                 "rules": "chess", "time_class": "blitz", "rated": True,
                 "end_time": 1766000000,
                 "white": {"username": "opponent", "rating": 1400, "result": "checkmated"},
                 "black": {"username": "hero", "rating": 1450, "result": "win"}},
                {"uuid": "g2", "url": "https://chess.com/game/2", "pgn": RESIGN_PGN,
                 "rules": "chess", "time_class": "blitz", "rated": True,
                 "white": {"username": "hero", "rating": 1450, "result": "win"},
                 "black": {"username": "opponent", "rating": 1400, "result": "resigned"}},
                {"uuid": "g3", "url": "https://chess.com/game/3", "pgn": SCHOLARS_PGN,
                 "rules": "chess960", "time_class": "blitz", "rated": True,
                 "white": {"username": "hero", "rating": 1450, "result": "win"},
                 "black": {"username": "opponent", "rating": 1400, "result": "checkmated"}},
            ]})
        if url.endswith("/player/hero"):
            return 200, json.dumps({"username": "hero", "location": location})
        return 404, "{}"
    return transport


def test_chesscom_verify_and_import_without_duplicates(client, monkeypatch):
    from app import external
    token = signup(client)
    monkeypatch.setattr(external, "transport", chesscom_transport(location=""))
    linked = client.post("/api/accounts/chesscom", json={"username": "hero"},
                         headers=auth(token))
    assert linked.status_code == 200, linked.text
    code = linked.json()["account"]["verification_code"]
    assert code.startswith("RUM-")
    # Import before verification works, but the account stays unverified.
    early = client.post("/api/accounts/chesscom/import", headers=auth(token))
    assert early.status_code == 200, early.text
    assert early.json()["imported"] == 1
    assert early.json()["account"]["verified"] is False
    # Wrong location does not verify.
    assert client.post("/api/accounts/chesscom/verify",
                       headers=auth(token)).status_code == 422
    monkeypatch.setattr(external, "transport", chesscom_transport(location=code))
    verified = client.post("/api/accounts/chesscom/verify", headers=auth(token))
    assert verified.status_code == 200 and verified.json()["account"]["verified"]
    assert verified.json()["account"]["ratings"]["blitz"]["rating"] == 1450

    first = client.post("/api/accounts/chesscom/import", headers=auth(token))
    assert first.status_code == 200, first.text
    body = first.json()
    assert body["imported"] == 0 and body["duplicates"] == 1
    assert body["best_mate"]["opponent"] == "opponent"
    assert body["best_mate"]["mating_move"] == "Qh4#"
    second = client.post("/api/accounts/chesscom/import", headers=auth(token))
    assert second.json()["imported"] == 0 and second.json()["duplicates"] == 1
    mates = client.get("/api/me/mates?provider=chesscom", headers=auth(token))
    assert len(mates.json()["mates"]) == 1


def lichess_transport(method, url, headers, data=None):
    if url.endswith("/api/token") and method == "POST":
        assert b"code_verifier=" in data and b"grant_type=authorization_code" in data
        return 200, json.dumps({"access_token": "lichess-secret-token"})
    if url.endswith("/api/token") and method == "DELETE":
        return 200, json.dumps({"ok": True})
    if url.endswith("/api/account"):
        assert headers["Authorization"] == "Bearer lichess-secret-token"
        return 200, json.dumps({
            "username": "hero",
            "perfs": {"blitz": {"rating": 1700, "games": 120},
                      "rapid": {"rating": 1800, "games": 40}}})
    if "/api/games/user/hero" in url:
        games = [
            {"id": "abc123", "variant": "standard", "status": "mate",
             "winner": "white", "speed": "blitz", "rated": True,
             "createdAt": 1766000000000, "pgn": SCHOLARS_PGN,
             "players": {"white": {"user": {"name": "hero"}, "rating": 1700},
                         "black": {"user": {"name": "opponent"}, "rating": 1650}}},
            {"id": "def456", "variant": "standard", "status": "resign",
             "winner": "white", "speed": "blitz", "rated": True,
             "pgn": RESIGN_PGN,
             "players": {"white": {"user": {"name": "hero"}, "rating": 1700},
                         "black": {"user": {"name": "opponent"}, "rating": 1650}}},
            {"id": "ghi789", "variant": "standard", "status": "mate",
             "winner": "black", "speed": "blitz", "rated": True,
             "pgn": FOOLS_PGN,
             "players": {"white": {"user": {"name": "hero"}, "rating": 1700},
                         "black": {"user": {"name": "opponent"}, "rating": 1650}}},
        ]
        return 200, "\n".join(json.dumps(g) for g in games)
    return 404, "{}"


def test_lichess_oauth_callback_import_and_disconnect(client, monkeypatch):
    from app import external
    monkeypatch.setattr(external, "transport", lichess_transport)
    token = signup(client)
    start = client.get("/api/accounts/lichess/start", headers=auth(token))
    assert start.status_code == 200, start.text
    authorize_url = start.json()["authorize_url"]
    assert "code_challenge_method=S256" in authorize_url
    assert "scope" not in authorize_url  # minimal scopes: none requested
    state = authorize_url.split("state=")[1].split("&")[0]

    callback = client.get(f"/api/accounts/lichess/callback?code=authcode&state={state}",
                          follow_redirects=False)
    assert callback.status_code in (302, 307)
    assert "lichess=connected" in callback.headers["location"]

    accounts = client.get("/api/accounts", headers=auth(token)).json()["accounts"]
    lichess = [a for a in accounts if a["provider"] == "lichess"][0]
    assert lichess["verified"] and lichess["username"] == "hero"
    assert lichess["ratings"]["blitz"]["rating"] == 1700
    assert "lichess-secret-token" not in json.dumps(accounts)

    imported = client.post("/api/accounts/lichess/import", headers=auth(token))
    assert imported.status_code == 200, imported.text
    assert imported.json()["imported"] == 1
    assert imported.json()["best_mate"]["source_url"] == "https://lichess.org/abc123"
    again = client.post("/api/accounts/lichess/import", headers=auth(token))
    assert again.json()["duplicates"] == 1

    removed = client.delete("/api/accounts/lichess", headers=auth(token))
    assert removed.status_code == 200
    assert client.get("/api/accounts", headers=auth(token)).json()["accounts"] == []
