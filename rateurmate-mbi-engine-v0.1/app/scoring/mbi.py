WEIGHTS = {
    "mating_elegance": 0.15,
    "tactical_beauty": 0.25,
    "positional_beauty": 0.20,
    "piece_coordination": 0.25,
    "visual_aesthetics": 0.15,
}


def clamp(value, minimum=0, maximum=100):
    return max(minimum, min(maximum, value))


def _feature_ids(features):
    if features is None:
        return set()
    if isinstance(features, dict):
        return {key for key, value in features.items() if value}
    return {item["id"] if isinstance(item, dict) else item for item in features}


def score_elegance(mate, motifs):
    score = 0
    reasons = []
    motif_ids = {motif["id"] for motif in motifs}
    piece = mate["piece"]

    if "underpromotion_mate" in motif_ids:
        score += 25
        reasons.append("Underpromotion delivered checkmate: +25")
    elif piece == "pawn":
        score += 20
        reasons.append("Pawn delivered checkmate: +20")
    elif piece in ("knight", "bishop"):
        score += 12
        reasons.append("Minor piece delivered checkmate: +12")

    return clamp(score), reasons


def score_tactics(motifs):
    score = 0
    reasons = []
    motif_ids = {motif["id"] for motif in motifs}

    if "en_passant_mate" in motif_ids:
        score += 30
        reasons.append("En passant checkmate: +30")
    if "double_check" in motif_ids:
        score += 25
        reasons.append("Double check: +25")
    if "discovered_check" in motif_ids:
        score += 25
        reasons.append("Discovered check: +25")

    return clamp(score), reasons


def _full_elegance(mate, motif_ids):
    piece = mate.get("piece")
    if "underpromotion_mate" in motif_ids:
        return 82, ["Underpromotion mate"]
    base = {"pawn": 68, "knight": 62, "bishop": 58, "rook": 45, "queen": 38}
    score = base.get(piece, 40)
    explanation = [f"{piece or 'Mating'} piece delivered checkmate"]
    if mate.get("king_participation"):
        score = clamp(score + 12)
        explanation.append("King participated meaningfully")
    return score, explanation


def _full_tactics(motif_ids):
    score = 18
    explanations = ["Checkmate construction"]
    if "underpromotion_mate" in motif_ids:
        score += 22
        explanations.append("Underpromotion")
    if "en_passant_mate" in motif_ids:
        score += 20
        explanations.append("En passant mate")
    if "double_check" in motif_ids:
        score += 20
        explanations.append("Double check")
    elif "discovered_check" in motif_ids:
        score += 14
        explanations.append("Discovered check")
    # Discovered check is deliberately not added on top of double check.
    if "discovered_check" in motif_ids and "double_check" in motif_ids:
        explanations.append("Discovered-check aspect controlled to avoid double-counting")
    return clamp(score), explanations


def _count_score(features, mappings):
    score = 0
    explanations = []
    for feature_id, contribution, label in mappings:
        if feature_id in features:
            score += contribution
            explanations.append(label)
    return clamp(score), explanations


def calculate_mbi(
    mate,
    motifs,
    positional_features=None,
    coordination_features=None,
    aesthetic_features=None,
    weights=None,
):
    """
    Calculate MBI. If no position dimensions are supplied, retain the
    legacy two-dimension behavior: this is used by early scoring callers
    and deliberately leaves the final score incomplete.
    """
    motif_ids = {motif["id"] if isinstance(motif, dict) else motif for motif in motifs}
    elegance, elegance_reasons = score_elegance(mate, motifs)
    tactics, tactical_reasons = score_tactics(motifs)

    # A full MBI call supplies at least one of the position dimensions.
    full_mode = any(value is not None for value in (
        positional_features, coordination_features, aesthetic_features
    ))
    if not full_mode:
        dimensions = {
            "mating_elegance": elegance,
            "tactical_beauty": tactics,
            "positional_beauty": None,
            "piece_coordination": None,
            "visual_aesthetics": None,
        }
        return {
            "mbi_score": None,
            "dimension_scores": dimensions,
            "dimension_explanations": {
                "mating_elegance": elegance_reasons,
                "tactical_beauty": tactical_reasons,
                "positional_beauty": [],
                "piece_coordination": [],
                "visual_aesthetics": [],
            },
            "scoring_status": "incomplete",
            "feature_breakdown": [],
            "detected_features": sorted(motif_ids),
            "candidate_features": [],
        }

    positional = _feature_ids(positional_features)
    coordination = _feature_ids(coordination_features)
    aesthetics = _feature_ids(aesthetic_features)

    elegance_full, elegance_full_reasons = _full_elegance(mate, motif_ids)
    tactics_full, tactics_full_reasons = _full_tactics(motif_ids)
    positional_score, positional_reasons = _count_score(positional, [
        ("meaningful_absolute_pin", 18, "Defensive response restricted by an absolute pin"),
        ("meaningful_relative_pin", 12, "Defensive response restricted by a relative pin"),
        ("restricted_king", 18, "Enemy king has few usable escape squares"),
        ("own_pieces_block_escape", 12, "Defending pieces block escape squares"),
        ("protected_mating_piece", 12, "Mating piece is protected"),
        ("mating_net", 16, "A coordinated mating net restricts escapes"),
        ("multiple_controlled_escape_squares", 12, "Multiple king escape squares are controlled"),
    ])
    coordination_score, coordination_reasons = _count_score(coordination, [
        ("multiple_attackers", 18, "Multiple pieces attack the mating king"),
        ("multiple_piece_types", 16, "Different piece types cooperate"),
        ("escape_square_control", 18, "Pieces control escape squares"),
        ("protected_mating_piece", 14, "Pieces protect the mating piece"),
        ("multiple_attack_lines", 16, "Multiple attack lines converge"),
        ("non_attacker_dependency", 18, "The construction depends on supporting pieces"),
    ])
    visual_score, visual_reasons = _count_score(aesthetics, [
        ("converging_lines", 22, "Multiple attack lines converge on the king"),
        ("multiple_directions", 18, "Attack comes from multiple directions"),
        ("geometric_pattern", 16, "A recognizable geometric mating pattern"),
        ("symmetry", 10, "Objectively symmetric spatial relationships"),
        ("compact_net", 20, "Attacking pieces form a compact mating net"),
        ("spatial_relationship", 14, "The attacking pieces have relevant spatial relationships"),
    ])

    dimensions = {
        "mating_elegance": clamp(elegance_full),
        "tactical_beauty": clamp(tactics_full),
        "positional_beauty": clamp(positional_score),
        "piece_coordination": clamp(coordination_score),
        "visual_aesthetics": clamp(visual_score),
    }
    active_weights = weights or WEIGHTS
    mbi = round(sum(dimensions[name] * active_weights[name] for name in WEIGHTS), 2)

    dimensions = {name: clamp(round(value, 2)) for name, value in dimensions.items()}
    mbi = clamp(round(mbi, 2))
    return {
        "mbi_score": mbi,
        "dimension_scores": dimensions,
        "dimension_explanations": {
            "mating_elegance": elegance_full_reasons,
            "tactical_beauty": tactics_full_reasons,
            "positional_beauty": positional_reasons,
            "piece_coordination": coordination_reasons,
            "visual_aesthetics": visual_reasons,
        },
        "scoring_status": "complete",
        "feature_breakdown": [],
        "detected_features": sorted(motif_ids),
        "candidate_features": [],
    }
