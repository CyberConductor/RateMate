from app.analyzer import analyze_checkmate_pgn

OPERA = (
    "1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 "
    "7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 "
    "12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 "
    "16. Qb8+ Nxb8 17. Rd8#"
)
LEGAL = "1. e4 e5 2. Nf3 Nc6 3. Bc4 d6 4. Nc3 Bg4 5. h3 Bh5 6. Nxe5 Bxd1 7. Bxf7+ Ke7 8. Nd5#"
FOOLS = "1. f3 e5 2. g4 Qh4#"
SCHOLARS = "1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#"


def fen_pgn(fen, san):
    return f'[SetUp "1"]\n[FEN "{fen}"]\n[Result "*"]\n\n{san}'


def test_opera_scores_as_legendary_not_routine():
    result = analyze_checkmate_pgn(OPERA)
    assert result["scoring_version"] == "2.0"
    assert result["mbi_score"] >= 70
    assert "opera" in [p["id"] for p in result["detected_patterns"]]
    assert result["features"]["net_sacrifice_value"] >= 5
    assert result["dimension_scores"]["tactical_beauty"] >= 80


def test_legal_mate_outscores_opera_and_opening_traps():
    legal = analyze_checkmate_pgn(LEGAL)["mbi_score"]
    opera = analyze_checkmate_pgn(OPERA)["mbi_score"]
    fools = analyze_checkmate_pgn(FOOLS)["mbi_score"]
    scholars = analyze_checkmate_pgn(SCHOLARS)["mbi_score"]
    assert legal > opera > fools
    assert scholars < 40
    assert fools < 40


def test_smothered_and_boden_patterns():
    # Knight on g5 mates a king smothered by rook g8 and pawns g7/h7.
    smothered = analyze_checkmate_pgn(fen_pgn(
        "6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1", "Nf7#"))
    assert "smothered" in [p["id"] for p in smothered["detected_patterns"]]
    assert smothered["mbi_score"] >= 75

    boden = analyze_checkmate_pgn(fen_pgn(
        "2kr4/3p4/8/8/2B2B2/8/8/4K3 w - - 0 1", "Ba6#"))
    assert "boden" in [p["id"] for p in boden["detected_patterns"]]
    assert boden["mbi_score"] >= 70


def test_plain_back_rank_stays_plain():
    result = analyze_checkmate_pgn(fen_pgn(
        "6k1/5ppp/8/8/8/8/8/4R1K1 w - - 0 1", "Re8#"))
    assert result["mbi_score"] < 50
    assert "back_rank" in [p["id"] for p in result["detected_patterns"]]


def test_two_bishop_endgame_is_not_boden():
    result = analyze_checkmate_pgn(fen_pgn(
        "7k/5K2/6BB/8/8/8/8/8 w - - 0 1", "Bg7#"))
    ids = [p["id"] for p in result["detected_patterns"]]
    assert "boden" not in ids
    assert result["mbi_score"] < 60


def test_dimensions_bounded_and_components_present():
    result = analyze_checkmate_pgn(OPERA)
    assert all(0 <= v <= 100 for v in result["dimension_scores"].values())
    assert set(result["components"]) == {
        "pattern", "coordination_economy", "purity_geometry",
        "trap", "drama", "elegance",
    }
