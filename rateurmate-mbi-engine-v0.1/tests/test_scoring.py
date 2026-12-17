from app.scoring.mbi import calculate_mbi


def test_pawn_mate_receives_elegance_points():
    result = calculate_mbi(
        mate={"piece": "pawn"},
        motifs=[{"id": "pawn_mate"}],
    )
    assert result["dimension_scores"]["mating_elegance"] == 20
    assert result["mbi_score"] is None
    assert result["scoring_status"] == "incomplete"


def test_underpromotion_is_not_double_counted():
    result = calculate_mbi(
        mate={"piece": "knight", "promotion": "knight"},
        motifs=[
            {"id": "underpromotion_mate"},
            {"id": "minor_piece_mate"},
        ],
    )
    assert result["dimension_scores"]["mating_elegance"] == 25


def test_double_and_discovered_check():
    result = calculate_mbi(
        mate={"piece": "queen"},
        motifs=[
            {"id": "double_check"},
            {"id": "discovered_check"},
        ],
    )
    assert result["dimension_scores"]["tactical_beauty"] == 50


def test_en_passant_motif_is_scored_once():
    result = calculate_mbi(
        mate={"piece": "pawn"},
        motifs=[{"id": "en_passant_mate"}, {"id": "pawn_mate"}],
    )
    assert result["dimension_scores"]["tactical_beauty"] == 30


def test_full_dimensions_are_bounded():
    result = calculate_mbi(
        mate={"piece": "queen"},
        motifs=[],
        positional_features={"meaningful_absolute_pin": True, "mating_net": True},
        coordination_features={"multiple_attackers": True, "multiple_piece_types": True},
        aesthetic_features={"converging_lines": True, "multiple_directions": True},
    )
    assert all(0 <= value <= 100 for value in result["dimension_scores"].values())
    assert 0 <= result["mbi_score"] <= 100
