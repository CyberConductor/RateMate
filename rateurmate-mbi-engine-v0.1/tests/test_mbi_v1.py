from fastapi.testclient import TestClient

from app.main import app
from app.scoring.mbi import calculate_mbi


FOOLS_MATE = '[Event "Fool\'s Mate"]\n[Result "1-0"]\n\n1. f3 e5 2. g4 Qh4#'


def test_full_mbi_is_bounded_and_complete():
    result = calculate_mbi(
        mate={"piece": "queen"},
        motifs=[{"id": "double_check"}, {"id": "discovered_check"}],
        positional_features={"restricted_king": True, "mating_net": True},
        coordination_features={"multiple_attackers": True},
        aesthetic_features={"compact_net": True},
    )
    assert result["scoring_status"] == "complete"
    assert 0 <= result["mbi_score"] <= 100
    assert all(0 <= score <= 100 for score in result["dimension_scores"].values())


def test_result_mismatch_is_reported_and_actual_result_is_source_of_truth():
    from app.analyzer import analyze_checkmate_pgn

    result = analyze_checkmate_pgn(FOOLS_MATE)
    assert result["checkmate_validation"]["actual_result"] == "0-1"
    assert result["checkmate_validation"]["header_result"] == "1-0"
    assert any("disagrees" in warning for warning in result["warnings"])


def test_api_response_structure():
    client = TestClient(app)
    response = client.post("/api/analyze/pgn", json={"pgn": FOOLS_MATE})
    assert response.status_code == 200
    body = response.json()
    assert body["is_checkmate"] is True
    assert set(body["dimension_scores"]) == {
        "mating_elegance",
        "tactical_beauty",
        "positional_beauty",
        "piece_coordination",
        "visual_aesthetics",
    }
    assert isinstance(body["detected_features"], list)
    assert isinstance(body["candidate_features"], list)
    assert isinstance(body["feature_breakdown"], list)
    assert "analysis_mode" in body


def test_api_rejects_game_without_mate():
    client = TestClient(app)
    response = client.post("/api/analyze/pgn", json={"pgn": '[Result "*"]\n\n1. e4 e5 2. Nf3'})
    assert response.status_code == 422
