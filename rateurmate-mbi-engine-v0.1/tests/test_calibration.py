from app.scoring.calibration import blended_score, confidence, fit_bradley_terry


def test_bradley_terry_ranks_winner_higher():
    comparisons = [("legal", "fools")] * 8 + [("fools", "legal")]
    strengths = fit_bradley_terry(comparisons)
    assert strengths["legal"] > strengths["fools"]


def test_blended_score_shrinks_with_few_votes():
    few = blended_score(80, community_strength=-2, votes=2)
    many = blended_score(80, community_strength=-2, votes=200)
    assert 80 > few > many


def test_confidence_levels():
    assert confidence(False)["level"] == "low"
    assert confidence(True, mate_in_one_options=1, votes=60)["level"] == "high"
