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


# ---------------------------------------------------------------------------
# MBI v2: merged engine.
#
# Six interpretable components (pattern, coordination/economy,
# purity/geometry, trap, drama, elegance) are mapped onto the five public
# API dimensions so existing clients keep working, while the total keeps
# the component ranking. Dimension scores are rescaled by one bounded
# calibration factor toward the calibrated total.
# ---------------------------------------------------------------------------

from app.scoring.features import PATTERN_NAMES, PATTERN_SCORES, MateFeatures

SCORING_VERSION = "2.0"


def _components(f: MateFeatures) -> dict:
    pattern_scores = sorted((PATTERN_SCORES.get(p, 7) for p in f.patterns),
                            reverse=True)
    pattern = min(25.0, pattern_scores[0]
                  + min(2.0, 0.5 * sum(pattern_scores[1:3])))
    if f.underpromotion and (f.mating_piece or "").lower() == "r":
        # Promoting to a rook is clever, usually to avoid stalemate, but
        # far less rare than a knight underpromotion mate.
        pattern = min(pattern, 14.0)

    count = len(f.participating)
    base = {0: 0.0, 1: 4.0, 2: 10.0, 3: 13.0}.get(count, 15.0)
    coordination = min(20.0, base + 5.0 * min(1.0, f.economy_ratio))
    if count <= 1:
        coordination = min(coordination, 6.0)

    purity = 11.0 * f.purity_ratio
    if f.purity_ratio == 1.0:
        purity += 2.0
    if {"epaulette", "boden"} & set(f.patterns):
        purity += 2.0
    purity = min(15.0, purity)

    self_block_ratio = (len(f.self_blocked) / len(f.flight_squares)
                        if f.flight_squares else 0.0)
    trap = 10.0 * self_block_ratio
    trap += {"center": 5.0, "near_edge": 3.5, "edge": 2.0,
             "corner": 2.5}[f.king_zone]
    if self_block_ratio >= 0.6:
        trap += 2.0
    trap = min(15.0, trap)

    drama = 0.0
    drama += min(9.0, 1.2 * f.net_sacrifice_value)
    deficit = max(f.material_deficit, f.max_material_deficit - 2)
    if deficit >= 5:
        drama += 4.0
    elif deficit >= 2:
        drama += 2.0
    drama += min(3.0, 0.75 * f.recent_checks)
    if f.total_checks >= 8:
        drama += 2.0
    elif f.total_checks >= 5:
        drama += 1.0
    if f.discovered_checks_history >= 3:
        drama += 2.0  # windmill
    elif f.discovered_checks_history >= 1:
        drama += 0.5
    if f.king_travel >= 6:
        drama += 2.0
    elif f.king_travel >= 4:
        drama += 1.0
    if f.double_check:
        drama += 3.0
    if f.discovered_check:
        drama += 2.5
    if f.quiet_key:
        drama += 3.0
    if f.castling_mate:
        drama += 2.0
    if f.only_mating_move:
        drama += 2.0
    elif f.mate_in_one_options and f.mate_in_one_options >= 4:
        drama -= 2.0
    if not f.has_history:
        # Unknown story: neutral, but a named classic pattern implies a
        # constructed finish, so it earns more benefit of the doubt than
        # a plain rook mate with no history.
        drama += 4.5 if pattern_scores[0] >= 18 else 2.5
    drama = max(0.0, min(15.0, drama))

    piece = (f.mating_piece or "").lower()
    elegance = {"p": 9.0, "n": 8.5, "b": 7.0, "r": 5.5,
                "q": 3.5, "k": 6.0}.get(piece, 5.0)
    if f.underpromotion:
        elegance = 10.0

    return {
        "pattern": round(pattern, 1),
        "coordination_economy": round(coordination, 1),
        "purity_geometry": round(purity, 1),
        "trap": round(trap, 1),
        "drama": round(drama, 1),
        "elegance": round(elegance, 1),
    }


def _calibrate(raw: float, patterns: list[str]) -> float:
    if {"fools", "scholars"} & set(patterns):
        raw -= 4.0  # opening traps: famous, but not beautiful
    if raw > 60:
        raw = raw + (raw - 60) * 0.35
    elif raw < 45:
        raw = raw - (45 - raw) * 0.25
    return round(max(0.0, min(100.0, raw)), 1)


def calculate_mbi_v2(f: MateFeatures) -> dict:
    """Score extracted features into the five public dimensions."""
    c = _components(f)
    total = _calibrate(sum(c.values()), f.patterns)

    pattern_n = c["pattern"] / 25 * 100
    coord_n = c["coordination_economy"] / 20 * 100
    purity_n = c["purity_geometry"] / 15 * 100
    trap_n = c["trap"] / 15 * 100
    drama_n = c["drama"] / 15 * 100
    elegance_n = c["elegance"] / 10 * 100

    dimensions = {
        "mating_elegance": 0.60 * elegance_n + 0.40 * pattern_n,
        "tactical_beauty": 0.65 * drama_n + 0.35 * pattern_n,
        "positional_beauty": 0.55 * trap_n + 0.45 * purity_n,
        "piece_coordination": 0.85 * coord_n + 0.15 * purity_n,
        "visual_aesthetics": 0.55 * pattern_n + 0.45 * purity_n,
    }
    weighted = sum(dimensions[k] * WEIGHTS[k] for k in WEIGHTS)
    if weighted > 0:
        # One calibration factor, bounded so no dimension saturates at
        # 100 just because the total was stretched.
        factor = max(0.85, min(1.12, total / weighted))
        dimensions = {k: clamp(round(v * factor, 1), 0, 98)
                      for k, v in dimensions.items()}

    pattern_names = [PATTERN_NAMES.get(p, p) for p in f.patterns]
    explanations = {
        "mating_elegance": [f"Pattern: {', '.join(pattern_names)}"],
        "tactical_beauty": [],
        "positional_beauty": [],
        "piece_coordination": [
            f"{len(f.participating)} attacking pieces take part in the mate"],
        "visual_aesthetics": [],
    }
    if f.net_sacrifice_value:
        explanations["tactical_beauty"].append(
            f"Net material sacrificed in the run-up: "
            f"{f.net_sacrifice_value:g} points")
    if f.double_check:
        explanations["tactical_beauty"].append(
            "Double check: the king must move, nothing can block or capture")
    if f.discovered_check:
        explanations["tactical_beauty"].append("Discovered check")
    if f.quiet_key:
        explanations["tactical_beauty"].append(
            "Quiet key move before the finish")
    if f.only_mating_move:
        explanations["tactical_beauty"].append(
            "The only mating move in the position")
    if f.self_blocked:
        explanations["positional_beauty"].append(
            f"The king is blocked by its own pieces on "
            f"{len(f.self_blocked)} squares: {', '.join(f.self_blocked)}")
    if f.purity_ratio == 1.0:
        explanations["visual_aesthetics"].append(
            "Pure mate: every flight square is denied for exactly one reason")
    if not f.has_history:
        explanations["tactical_beauty"].append(
            "No game history supplied, so sacrifice and drama are estimated "
            "from the final picture only")

    return {
        "mbi_score": total,
        "dimension_scores": dimensions,
        "dimension_explanations": explanations,
        "scoring_status": "complete",
        "scoring_version": SCORING_VERSION,
        "components": c,
        "patterns": f.patterns,
        "pattern_names": pattern_names,
    }
