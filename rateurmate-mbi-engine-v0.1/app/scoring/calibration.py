"""Human-intuition calibration hooks for MBI.

The engine score is a prior. Community pairwise votes ("which mate is
more beautiful?") move it through a Bradley-Terry model, blended back
with shrinkage so a handful of votes cannot swing a score wildly.
"""
from __future__ import annotations

import math
from collections import defaultdict


def fit_bradley_terry(comparisons, iterations=200, prior_strength=1.0):
    """Fit latent beauty strengths from pairwise comparisons.

    comparisons: iterable of (winner_id, loser_id) or dicts with
    winner/loser keys. Returns {id: strength} centred on zero; a
    difference of 1.0 means the stronger mate wins about 73% of votes.
    A symmetric prior keeps undefeated items finite.
    """
    wins = defaultdict(float)
    games = defaultdict(float)
    items = set()
    pairs = []
    for item in comparisons:
        if isinstance(item, dict):
            winner, loser = item["winner"], item["loser"]
        else:
            winner, loser = item
        pairs.append((winner, loser))
        items.update((winner, loser))
        wins[winner] += 1
        games[winner] += 1
        games[loser] += 1
    if not items:
        return {}
    strength = {item: 1.0 for item in items}  # multiplicative form
    for _ in range(iterations):
        updated = {}
        for item in items:
            denominator = prior_strength / (strength[item] + 1.0)
            for winner, loser in pairs:
                if winner == item or loser == item:
                    other = loser if winner == item else winner
                    denominator += 1.0 / (strength[item] + strength[other])
            updated[item] = (wins[item] + prior_strength / 2) / denominator \
                if denominator else strength[item]
        strength = updated
    logs = {item: math.log(max(value, 1e-9)) for item, value in strength.items()}
    mean = sum(logs.values()) / len(logs)
    return {item: round(value - mean, 4) for item, value in logs.items()}


def blended_score(engine_score, community_strength=None, votes=0,
                  prior_votes=25):
    """Blend engine prior with community strength using shrinkage.

    community_strength is a Bradley-Terry log-strength. It is mapped to
    the 0-100 scale around the engine score, then weighted by
    votes / (votes + prior_votes).
    """
    if community_strength is None or votes <= 0:
        return round(engine_score, 1)
    community_score = max(0.0, min(100.0, 50 + 18 * community_strength))
    weight = votes / (votes + prior_votes)
    return round((1 - weight) * engine_score + weight * community_score, 1)


def confidence(has_history, mate_in_one_options=None, votes=0):
    """Rough uncertainty label for display next to a score."""
    points = 0
    if has_history:
        points += 2
    if mate_in_one_options == 1:
        points += 1
    if votes >= 50:
        points += 2
    elif votes >= 10:
        points += 1
    if points >= 4:
        return {"level": "high", "label": "High confidence",
                "reason": "Full game history and community votes agree."}
    if points >= 2:
        return {"level": "medium", "label": "Medium confidence",
                "reason": "Scored from the game, not yet calibrated by many votes."}
    return {"level": "low", "label": "Picture only",
            "reason": "No game history, so sacrifice and drama are estimated "
                      "from the final position only."}
