"""Mate detail, publishing permissions and public leaderboards."""
import json
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

PGN = ('[Event "Live Chess"]\n[White "hero"]\n[Black "opponent"]\n'
       '[Result "1-0"]\n[TimeControl "600"]\n\n'
       '1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#')


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{tmp_path}/test.db")
    monkeypatch.setenv("AUTH_SECRET", "test-secret-for-mates")
    from app import db
    db.reset_engine_for_tests()
    from app.main import app
    with TestClient(app) as test_client:
        yield test_client
    db.reset_engine_for_tests()


def signup(client, email, display_name):
    response = client.post("/api/auth/signup", json={
        "email": email, "password": "correct horse battery",
        "display_name": display_name})
    assert response.status_code == 201, response.text
    body = response.json()
    return body["token"], body["user"]["id"]


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def add_account(user_id, provider, username="hero", verified=False):
    from app.db import LinkedAccount, get_session
    with get_session() as session:
        session.add(LinkedAccount(
            user_id=user_id, provider=provider, username=username,
            username_lower=username.lower(), verified=verified))
        session.commit()


def add_mate(user_id, provider="chesscom", game_id="g1", mbi=80.0,
             published=False, opponent="opponent"):
    from app.db import ImportedMate, get_session
    with get_session() as session:
        mate = ImportedMate(
            user_id=user_id, provider=provider, source_game_id=game_id,
            source_url=f"https://example.com/{game_id}",
            opponent_username=opponent, player_color="white",
            player_rating=1500, opponent_rating=1450, time_class="rapid",
            rated=True, played_at=datetime(2026, 12, 20, tzinfo=timezone.utc),
            pgn=PGN, final_fen="fen-after-mate", mating_move="Qxf7#",
            patterns_json=json.dumps(["scholar"]),
            mbi_score=mbi, components_json=json.dumps({"rarity": 0.5}),
            published=published)
        session.add(mate)
        session.commit()
        session.refresh(mate)
        return mate.id


def test_get_mate_owner_only_with_full_detail(client):
    token, user_id = signup(client, "hero@example.com", "Hero")
    other_token, _ = signup(client, "other@example.com", "Other")
    add_account(user_id, "chesscom", verified=True)
    mate_id = add_mate(user_id)

    assert client.get(f"/api/mates/{mate_id}").status_code == 401
    # Another user gets 404, so mate ids do not leak existence.
    assert client.get(f"/api/mates/{mate_id}",
                      headers=auth(other_token)).status_code == 404
    assert client.get("/api/mates/999999",
                      headers=auth(token)).status_code == 404

    response = client.get(f"/api/mates/{mate_id}", headers=auth(token))
    assert response.status_code == 200, response.text
    mate = response.json()["mate"]
    assert mate["id"] == mate_id
    assert mate["source"] == "chesscom"
    assert mate["player_color"] == "white"
    assert mate["opponent"] == "opponent"
    assert mate["player_rating"] == 1500
    assert mate["opponent_rating"] == 1450
    assert mate["time_control"] == "600"
    assert mate["mating_move"] == "Qxf7#"
    assert mate["final_fen"] == "fen-after-mate"
    assert mate["mbi"] == 80.0
    assert mate["components"] == {"rarity": 0.5}
    assert mate["patterns"] == ["scholar"]
    assert mate["pgn"] == PGN
    assert mate["headers"]["White"] == "hero"
    assert mate["headers"]["TimeControl"] == "600"
    assert mate["published"] is False
    assert mate["verified"] is True
    assert mate["can_publish"] is True


def test_publish_requires_verified_account(client):
    token, user_id = signup(client, "hero@example.com", "Hero")
    add_account(user_id, "chesscom", verified=False)
    mate_id = add_mate(user_id)

    listed = client.get("/api/me/mates", headers=auth(token)).json()["mates"]
    assert listed[0]["published"] is False
    assert listed[0]["verified"] is False
    assert listed[0]["can_publish"] is False

    denied = client.post(f"/api/mates/{mate_id}/publish",
                         json={"published": True}, headers=auth(token))
    assert denied.status_code == 403
    assert "Verify your Chess.com account" in denied.json()["detail"]

    # Unpublishing is always allowed for the owner.
    unpublished = client.post(f"/api/mates/{mate_id}/publish",
                              json={"published": False}, headers=auth(token))
    assert unpublished.status_code == 200
    assert unpublished.json()["mate"]["published"] is False

    # Another user cannot publish (or even see) the mate.
    other_token, _ = signup(client, "other@example.com", "Other")
    assert client.post(f"/api/mates/{mate_id}/publish",
                       json={"published": True},
                       headers=auth(other_token)).status_code == 404


def test_publish_verified_chesscom_and_lichess_then_unpublish(client):
    token, user_id = signup(client, "hero@example.com", "Hero")
    add_account(user_id, "chesscom", verified=True)
    add_account(user_id, "lichess", verified=True)  # OAuth linking
    chesscom_mate = add_mate(user_id, "chesscom", "cc1", mbi=70.0)
    lichess_mate = add_mate(user_id, "lichess", "li1", mbi=90.0)

    for mate_id in (chesscom_mate, lichess_mate):
        response = client.post(f"/api/mates/{mate_id}/publish",
                               json={"published": True}, headers=auth(token))
        assert response.status_code == 200, response.text
        mate = response.json()["mate"]
        assert mate["published"] is True
        assert mate["verified"] is True
        assert mate["can_publish"] is True

    board = client.get("/api/leaderboard/mates").json()["mates"]
    assert [m["id"] for m in board] == [lichess_mate, chesscom_mate]

    removed = client.post(f"/api/mates/{lichess_mate}/publish",
                          json={"published": False}, headers=auth(token))
    assert removed.status_code == 200
    assert removed.json()["mate"]["published"] is False
    board = client.get("/api/leaderboard/mates").json()["mates"]
    assert [m["id"] for m in board] == [chesscom_mate]


def test_migration_adds_published_to_existing_table(tmp_path):
    """An imported_mates table from before version5 gains published=false."""
    from sqlalchemy import create_engine, inspect, text

    from app import db
    engine = create_engine(f"sqlite:///{tmp_path}/old.db")
    with engine.begin() as connection:
        connection.execute(text(
            "CREATE TABLE imported_mates (id INTEGER PRIMARY KEY)"))
        connection.execute(text("INSERT INTO imported_mates (id) VALUES (1)"))
    db._ensure_columns(engine)
    db._ensure_columns(engine)  # idempotent
    columns = {c["name"] for c in inspect(engine).get_columns("imported_mates")}
    assert "published" in columns
    with engine.connect() as connection:
        assert connection.execute(text(
            "SELECT published FROM imported_mates WHERE id = 1")).scalar() == 0
    engine.dispose()


def test_leaderboards_ordering_privacy_and_best_mate_per_player(client):
    hero_token, hero_id = signup(client, "hero@example.com", "Hero")
    rival_token, rival_id = signup(client, "rival@example.com", "Rival")
    add_account(hero_id, "lichess", verified=True)
    add_account(rival_id, "chesscom", verified=True)

    hero_best = add_mate(hero_id, "lichess", "h1", mbi=92.0, published=True)
    hero_second = add_mate(hero_id, "lichess", "h2", mbi=80.0, published=True)
    add_mate(hero_id, "lichess", "h3", mbi=99.0, published=False)  # private
    rival_best = add_mate(rival_id, "chesscom", "r1", mbi=85.0,
                          published=True, opponent="someone")

    mates = client.get("/api/leaderboard/mates?limit=50").json()["mates"]
    assert [m["id"] for m in mates] == [hero_best, rival_best, hero_second]
    assert mates[0]["display_name"] == "Hero"
    assert mates[0]["mbi"] == 92.0
    assert mates[0]["source"] == "lichess"
    for entry in mates:
        assert "pgn" not in entry
        assert "email" not in entry
        assert "hero@example.com" not in json.dumps(entry)
        assert "rival@example.com" not in json.dumps(entry)

    players = client.get("/api/leaderboard/players").json()["players"]
    # One entry per account, ranked by the most beautiful published mate.
    assert [p["display_name"] for p in players] == ["Hero", "Rival"]
    hero = players[0]
    assert hero["best_mbi"] == 92.0
    assert hero["published_count"] == 2
    assert hero["top3_average"] == pytest.approx(86.0)
    assert hero["best_mate"]["id"] == hero_best
    assert hero["best_mate"]["mbi"] == 92.0
    assert hero["best_mate"]["mating_move"] == "Qxf7#"
    assert hero["best_mate"]["final_fen"] == "fen-after-mate"
    assert hero["best_mate"]["patterns"] == ["scholar"]
    assert hero["best_mate"]["components"] == {"rarity": 0.5}
    assert "pgn" not in hero["best_mate"]
    rival = players[1]
    assert rival["best_mbi"] == 85.0
    assert rival["published_count"] == 1
    assert rival["top3_average"] == pytest.approx(85.0)
    assert rival["best_mate"]["id"] == rival_best
