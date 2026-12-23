import copy
import io
import os
import shutil

import chess
import chess.pgn

from app.scoring.features import PATTERN_NAMES, extract_features
from app.scoring.calibration import confidence as score_confidence
from app.scoring.mbi import calculate_mbi_v2


def pin(board: chess.Board, square: chess.Square) -> bool:
    piece = board.piece_at(square)
    return piece is not None and board.is_pinned(piece.color, square)


class PGNAnalysisError(ValueError):
    """Raised when a PGN cannot be analyzed as a completed checkmate."""


def detect_motifs(board_before_mate: chess.Board, mating_move: chess.Move) -> list[dict]:
    board_after = copy.deepcopy(board_before_mate)
    moving_piece = board_before_mate.piece_at(mating_move.from_square)
    if moving_piece is None:
        return []

    is_en_passant = board_before_mate.is_en_passant(mating_move)
    is_underpromotion = mating_move.promotion is not None and mating_move.promotion != chess.QUEEN
    board_after.push(mating_move)
    if not board_after.is_checkmate():
        return []

    motifs = []

    def add_motif(motif_id: str, name: str, description: str):
        motifs.append({"id": motif_id, "name": name, "description": description})

    if is_en_passant:
        add_motif("en_passant_mate", "En passant mate", "The final move was an en passant checkmate.")
    if is_underpromotion:
        promoted_piece = chess.piece_name(mating_move.promotion)
        add_motif("underpromotion_mate", "Underpromotion mate", f"The pawn promoted to {promoted_piece} and delivered checkmate.")

    checkers = list(board_after.checkers())
    if len(checkers) >= 2:
        add_motif("double_check", "Double check", "Two pieces simultaneously check the enemy king.")

    enemy_king = board_before_mate.king(not moving_piece.color)
    checkers_before = set(board_before_mate.attackers(moving_piece.color, enemy_king))
    checkers_after = set(board_after.checkers())
    discovered_checkers = [square for square in checkers_after - checkers_before if square != mating_move.to_square]
    if discovered_checkers:
        add_motif("discovered_check", "Discovered check", "The mating move uncovered an attack from another piece.")

    mating_piece = board_after.piece_at(mating_move.to_square)
    if mating_piece is not None:
        if mating_piece.piece_type == chess.PAWN:
            add_motif("pawn_mate", "Pawn mate", "A pawn delivered checkmate.")
        elif mating_piece.piece_type == chess.KNIGHT:
            add_motif("knight_mate", "Knight mate", "A knight delivered checkmate.")
            add_motif("minor_piece_mate", "Minor-piece mate", "A minor piece delivered checkmate.")
        elif mating_piece.piece_type == chess.BISHOP:
            add_motif("bishop_mate", "Bishop mate", "A bishop delivered checkmate.")
            add_motif("minor_piece_mate", "Minor-piece mate", "A minor piece delivered checkmate.")
        elif mating_piece.piece_type == chess.ROOK:
            add_motif("rook_mate", "Rook mate", "A rook delivered checkmate.")
        elif mating_piece.piece_type == chess.QUEEN:
            add_motif("queen_mate", "Queen mate", "A queen delivered checkmate.")
    return motifs



def _king_neighbours(square: chess.Square):
    rank = chess.square_rank(square)
    file = chess.square_file(square)
    for dr in (-1, 0, 1):
        for df in (-1, 0, 1):
            if dr == 0 and df == 0:
                continue
            r, f = rank + dr, file + df
            if 0 <= r < 8 and 0 <= f < 8:
                yield chess.square(f, r)


def _stockfish_status(board: chess.Board):
    path = os.environ.get("STOCKFISH_PATH") or shutil.which("stockfish")
    if not path:
        return {"used": False, "available": False, "mode": "heuristic-only"}
    try:
        import chess.engine
        engine = chess.engine.SimpleEngine.popen_uci(path)
        try:
            engine.analyse(board, chess.engine.Limit(time=0.15, depth=12))
        finally:
            engine.quit()
        return {"used": True, "available": True, "mode": "heuristic-with-stockfish"}
    except Exception:
        return {"used": False, "available": True, "mode": "heuristic-only-engine-unavailable"}


def analyze_checkmate_pgn(pgn_text: str) -> dict:
    if not isinstance(pgn_text, str) or not pgn_text.strip():
        raise PGNAnalysisError("Please provide a PGN game.")

    try:
        game = chess.pgn.read_game(io.StringIO(pgn_text))
    except Exception as exc:
        raise PGNAnalysisError(f"Could not read PGN: {exc}") from exc
    if game is None:
        raise PGNAnalysisError("No chess game was found in the supplied PGN.")
    if game.errors:
        raise PGNAnalysisError("The PGN contains invalid or illegal moves: " + "; ".join(str(error) for error in game.errors))

    moves = list(game.mainline_moves())
    if not moves:
        raise PGNAnalysisError("The PGN does not contain any moves.")

    board = game.board()
    last_move = None
    board_before_mate = None
    for move in moves:
        if board.is_checkmate():
            raise PGNAnalysisError("The PGN contains moves after checkmate.")
        board_before_mate = board.copy()
        last_move = move
        board.push(move)

    if not board.is_checkmate():
        raise PGNAnalysisError("The game does not end in checkmate. MBI analysis requires an actual checkmate.")

    assert last_move is not None
    assert board_before_mate is not None
    moving_piece = board_before_mate.piece_at(last_move.from_square)
    if moving_piece is None:
        raise PGNAnalysisError("Could not identify the piece that delivered mate.")

    mating_piece = board.piece_at(last_move.to_square)
    mating_piece_name = chess.piece_name(moving_piece.piece_type)
    mating_color = moving_piece.color
    enemy_color = not mating_color
    enemy_king = board.king(enemy_color)
    if enemy_king is None:
        raise PGNAnalysisError("Could not identify the checkmated king.")

    san = board_before_mate.san(last_move)
    winner = "White" if mating_color == chess.WHITE else "Black"
    actual_result = "1-0" if mating_color == chess.WHITE else "0-1"
    header_result = game.headers.get("Result", "").strip()
    warnings = []
    if not header_result:
        warnings.append("PGN result header is missing; the actual board result is used.")
    elif header_result != actual_result:
        warnings.append(f"PGN result header '{header_result}' disagrees with actual checkmate result '{actual_result}'.")

    detected_motifs = detect_motifs(board_before_mate, last_move)
    initial_board = game.board()
    # A FEN-setup PGN with a single mating move carries no story; treat
    # that as no history so drama is estimated from the picture only.
    history = moves[:-1]
    has_story = len(moves) > 1
    features = extract_features(
        board_before_mate, last_move,
        initial_board=initial_board,
        history=history if has_story else [],
    )
    scoring = calculate_mbi_v2(features)

    candidate_features = []
    if features.net_sacrifice_value >= 2:
        candidate_features.append({
            "id": "sacrifice",
            "confidence": "medium",
            "evidence": (
                f"Net material lost by the attacker in the last 12 plies: "
                f"{features.net_sacrifice_value:g} points. Whether every "
                f"capture was a deliberate sacrifice needs engine or human "
                f"confirmation."),
        })
    if board_before_mate.is_capture(last_move):
        candidate_features.append({
            "id": "removal_of_defender",
            "confidence": "low",
            "evidence": "The mating move is a capture, but historical sacrifice/defender relevance is not confirmed."
        })

    breakdown = []
    for dimension, score in scoring["dimension_scores"].items():
        breakdown.append({
            "dimension": dimension,
            "score": score,
            "evidence": scoring["dimension_explanations"][dimension],
        })
    for component, score in scoring["components"].items():
        breakdown.append({
            "dimension": f"component:{component}",
            "score": score,
            "evidence": [],
        })

    engine = _stockfish_status(board)
    san_move = san
    return {
        "status": "checkmate_detected",
        "checkmate_validation": {
            "is_checkmate": True,
            "actual_result": actual_result,
            "header_result": header_result or None,
            "winner": winner,
        },
        "is_checkmate": True,
        "mbi_score": scoring["mbi_score"],
        "dimension_scores": scoring["dimension_scores"],
        "dimension_explanations": scoring["dimension_explanations"],
        "scoring_status": scoring["scoring_status"],
        "scoring_version": scoring["scoring_version"],
        "components": scoring["components"],
        "detected_patterns": [
            {"id": pid, "name": PATTERN_NAMES.get(pid, pid)}
            for pid in scoring["patterns"]
        ],
        "features": features.to_dict(),
        "confidence": score_confidence(
            features.has_history, features.mate_in_one_options),
        "teaching_explanations": [
            text for values in scoring["dimension_explanations"].values()
            for text in values
        ],
        "detected_features": [
            {"id": motif["id"], "confidence": "high", "evidence": motif["description"]}
            for motif in detected_motifs
        ],
        "candidate_features": candidate_features,
        "feature_breakdown": breakdown,
        "analysis_mode": engine["mode"],
        "engine": engine,
        "warnings": warnings,
        "game": {
            "event": game.headers.get("Event", ""),
            "site": game.headers.get("Site", ""),
            "date": game.headers.get("Date", ""),
            "round": game.headers.get("Round", ""),
            "white": game.headers.get("White", ""),
            "black": game.headers.get("Black", ""),
            "result": game.headers.get("Result", ""),
            "winner": winner,
        },
        "mate": {
            "san": san_move,
            "uci": last_move.uci(),
            "from": chess.square_name(last_move.from_square),
            "to": chess.square_name(last_move.to_square),
            "piece": mating_piece_name,
            "piece_symbol": moving_piece.symbol(),
            "promotion": chess.piece_name(last_move.promotion) if last_move.promotion is not None else None,
            "is_en_passant": board_before_mate.is_en_passant(last_move),
            "is_check": board.is_check(),
            "is_double_check": len(board.checkers()) == 2,
            "ply": len(moves),
            "fullmove_number": board_before_mate.fullmove_number,
        },
        "position": {
            "fen_before_mate": board_before_mate.fen(),
            "fen_after_mate": board.fen(),
        },
        "move_count": len(moves),
        "detected_motifs": detected_motifs,
        "explanations": [
            "The supplied PGN was replayed successfully.",
            "The final position is a legal checkmate.",
            "MBI v2 scores pattern, coordination, purity, trap, drama and elegance, mapped onto the five public dimensions.",
            "The score is a documented heuristic calibrated on a curated mate dataset, not a scientific validation.",
        ],
    }
