import pytest

from app.analyzer import PGNAnalysisError, analyze_checkmate_pgn


FOOLS_MATE = """
[Event "Fool's Mate"]
[Site "?"]
[Date "2026.12.17"]
[Round "?"]
[White "White"]
[Black "Black"]
[Result "0-1"]

1. f3 e5 2. g4 Qh4#
"""


def test_detects_checkmate_and_mating_piece():
    result = analyze_checkmate_pgn(FOOLS_MATE)

    assert result["is_checkmate"] is True
    assert 0 <= result["mbi_score"] <= 100
    assert set(result["dimension_scores"]) == {
        "mating_elegance",
        "tactical_beauty",
        "positional_beauty",
        "piece_coordination",
        "visual_aesthetics",
    }
    assert result["mate"]["san"] == "Qh4#"
    assert result["mate"]["piece"] == "queen"
    assert result["game"]["winner"] == "Black"
    assert result["game"]["result"] == "0-1" if result["game"]["winner"] == "Black" else "1-0"
    assert result["position"]["fen_after_mate"]


def test_rejects_game_without_checkmate():
    with pytest.raises(PGNAnalysisError, match="does not end in checkmate"):
        analyze_checkmate_pgn('[Result "*"]\n1. e4 e5 2. Nf3')


def test_rejects_empty_input():
    with pytest.raises(PGNAnalysisError):
        analyze_checkmate_pgn("   ")
