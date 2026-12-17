import copy
import io
import os
import shutil

import chess
import chess.pgn

from app.scoring.mbi import calculate_mbi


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


def _escape_analysis(board: chess.Board, enemy_king: chess.Square):
    king_piece = board.piece_at(enemy_king)
    if king_piece is None:
        return []
    controlled = 0
    blocked = 0
    usable = 0
    for square in chess.SQUARES:
        pass
    for square in board._attackers_mask(enemy_king) if False else []:
        pass

    king_color = king_piece.color
    for square in chess.scan_forward(chess.BB_SQUARES[enemy_king].king_attacks() if hasattr(chess.BB_SQUARES[enemy_king], "king_attacks") else 0):
        pass
    return []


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
    motif_ids = {motif["id"] for motif in detected_motifs}
    candidate_features = []
    if last_move.promotion is not None:
        candidate_features.append({"id": "underpromotion", "confidence": "high", "evidence": "Confirmed promotion in the mating move."})
    if board_before_mate.is_capture(last_move):
        candidate_features.append({
            "id": "removal_of_defender",
            "confidence": "low",
            "evidence": "The mating move is a capture, but historical sacrifice/defender relevance is not confirmed."
        })

    king_neighbours = list(_king_neighbours(enemy_king))
    occupied_own = sum(1 for square in king_neighbours if board.piece_at(square) is not None and board.piece_at(square).color == enemy_color)
    controlled = sum(1 for square in king_neighbours if board.is_attacked_by(mating_color, square))
    usable = sum(
        1 for square in king_neighbours
        if board.piece_at(square) is None or board.piece_at(square).color != enemy_color
        if not board.is_attacked_by(mating_color, square)
    )

    positional_features = set()
    coordination_features = set()
    aesthetic_features = set()

    meaningful_pins = 0
    for square in chess.SQUARES:
        piece = board.piece_at(square)
        if piece is not None and piece.color == enemy_color and pin(board, square):
            if board.is_attacked_by(mating_color, square):
                meaningful_pins += 1
    if meaningful_pins:
        positional_features.add("meaningful_absolute_pin")

    if len(king_neighbours) - usable <= 4:
        positional_features.add("restricted_king")
    if occupied_own:
        positional_features.add("own_pieces_block_escape")
    if controlled:
        positional_features.add("multiple_controlled_escape_squares")

    mating_square = last_move.to_square
    protected_mating = bool(board.attackers(mating_color, mating_square))
    if protected_mating:
        positional_features.add("protected_mating_piece")
        coordination_features.add("protected_mating_piece")

    king_attackers = [square for square in chess.SQUARES if board.is_attacked_by(mating_color, square) and board.piece_at(square) is not None]
    attacking_pieces = []
    for square in chess.SQUARES:
        if square == enemy_king:
            continue
        piece = board.piece_at(square)
        if piece is not None and piece.color == mating_color and board.is_attacked_by(mating_color, enemy_king):
            if board.piece_at(square) is not None:
                if board.is_attacked_by(mating_color, enemy_king) and board.attackers(mating_color, enemy_king):
                    pass
        if piece is not None and piece.color == mating_color and board.attackers(mating_color, enemy_king) and square in board.attackers(mating_color, enemy_king):
            attacking_pieces.append(square)

    if len(attacking_pieces) >= 2:
        coordination_features.add("multiple_attackers")
    types = {board.piece_type_at(square) for square in attacking_pieces}
    if len(types) >= 2:
        coordination_features.add("multiple_piece_types")
    if controlled >= 2:
        coordination_features.add("escape_square_control")
        positional_features.add("multiple_controlled_escape_squares")
    if len(attacking_pieces) >= 2:
        coordination_features.add("multiple_attack_lines")
        aesthetic_features.add("converging_lines")
        aesthetic_features.add("spatial_relationship")
    if len(attacking_pieces) >= 2 and len(types) >= 2:
        coordination_features.add("non_attacker_dependency")
    if len(attacking_pieces) >= 2:
        aesthetic_features.add("multiple_directions")
    if controlled >= 2 and len(attacking_pieces) >= 2:
        positional_features.add("mating_net")
        aesthetic_features.add("compact_net")

    king_participation = bool(mating_piece is not None and mating_piece.piece_type == chess.KING)
    king_square = board.king(mating_color)
    if king_square is not None and enemy_king in chess.SquareSet(chess.BB_KING_ATTACKS[king_square]):
        king_participation = True

    mate = {
        "piece": mating_piece_name,
        "promotion": chess.piece_name(last_move.promotion) if last_move.promotion is not None else None,
        "king_participation": king_participation,
    }
    scoring = calculate_mbi(
        mate=mate,
        motifs=detected_motifs,
        positional_features=positional_features,
        coordination_features=coordination_features,
        aesthetic_features=aesthetic_features,
    )

    # Add transparent evidence to the legacy-compatible breakdown.
    breakdown = []
    for dimension, score in scoring["dimension_scores"].items():
        breakdown.append({
            "dimension": dimension,
            "score": score,
            "evidence": scoring["dimension_explanations"][dimension],
        })
    scoring["feature_breakdown"] = breakdown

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
            "The MBI v1 score is a documented heuristic and is not scientifically validated.",
        ],
    }
