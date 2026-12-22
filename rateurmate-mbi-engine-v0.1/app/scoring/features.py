"""Feature extraction for MBI v2.

Beauty is treated as picture + story + rarity: the final geometry, the
sacrifices and forcing sequence that produced it, and how unusual the
mating pattern is. Features are deliberately interpretable so the UI can
explain every point.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass, field

import chess

PIECE_VALUES = {
    chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3,
    chess.ROOK: 5, chess.QUEEN: 9, chess.KING: 0,
}

PATTERN_SCORES = {
    "smothered": 25, "legal": 25, "opera": 23, "boden": 23,
    "anastasia": 22, "arabian": 21, "epaulette": 21, "dovetail": 20,
    "castling_mate": 24, "underpromotion": 20, "quiet_key": 18,
    "swallowtail": 18, "blackburne": 18, "minor_pieces": 18,
    "king_hunt": 18, "suffocation": 17, "morphy": 17,
    "double_check": 17, "discovered_check": 16, "pawn_mate": 16,
    "hook": 16, "damiano": 15, "lolli": 15, "greco": 15,
    "bishop_knight": 14, "queen_knight": 16, "pillsbury": 17,
    "anderssen": 15, "mayet": 15, "greco": 15, "corridor": 13,
    "kill_box": 12, "two_bishops": 13, "knight_mate": 12,
    "kiss_of_death": 12, "bishop_mate": 11, "back_rank": 8,
    "rook_mate": 7, "generic": 7, "scholars": 6, "queen_mate": 6,
    "fools": 5, "ladder": 5,
}

PATTERN_NAMES = {
    "smothered": "Smothered mate", "legal": "Legal mate",
    "opera": "Opera mate", "boden": "Boden mate",
    "anastasia": "Anastasia mate", "arabian": "Arabian mate",
    "epaulette": "Epaulette mate", "dovetail": "Dovetail mate",
    "castling_mate": "Castling mate", "underpromotion": "Underpromotion mate",
    "quiet_key": "Quiet key move", "swallowtail": "Swallowtail mate",
    "blackburne": "Blackburne mate", "minor_pieces": "Minor-piece mate",
    "king_hunt": "King hunt", "suffocation": "Suffocation mate",
    "morphy": "Morphy mate", "double_check": "Double check",
    "discovered_check": "Discovered check", "pawn_mate": "Pawn mate",
    "hook": "Hook mate", "damiano": "Damiano mate", "lolli": "Lolli mate",
    "greco": "Greco mate", "bishop_knight": "Bishop and knight mate",
    "queen_knight": "Queen and knight mate",
    "pillsbury": "Pillsbury mate", "anderssen": "Anderssen mate",
    "mayet": "Mayet mate", "greco": "Greco mate",
    "corridor": "Corridor mate", "kill_box": "Kill box mate",
    "two_bishops": "Two bishops mate", "knight_mate": "Knight mate",
    "kiss_of_death": "Kiss of death", "bishop_mate": "Bishop mate",
    "back_rank": "Back-rank mate", "rook_mate": "Rook mate",
    "generic": "Checkmate", "scholars": "Scholar's mate",
    "queen_mate": "Queen mate", "fools": "Fool's mate",
    "ladder": "Ladder mate",
}


@dataclass
class MateFeatures:
    is_checkmate: bool = False
    mating_piece: str | None = None
    checkers: list[str] = field(default_factory=list)
    king_square: str = ""
    king_zone: str = ""
    flight_squares: list[str] = field(default_factory=list)
    self_blocked: list[str] = field(default_factory=list)
    covered_once: list[str] = field(default_factory=list)
    covered_multiple: list[str] = field(default_factory=list)
    participating: list[str] = field(default_factory=list)
    attacker_pieces: int = 0
    economy_ratio: float = 0.0
    purity_ratio: float = 0.0
    double_check: bool = False
    discovered_check: bool = False
    underpromotion: bool = False
    en_passant: bool = False
    castling_mate: bool = False
    patterns: list[str] = field(default_factory=list)
    sacrifice_value: float = 0.0
    net_sacrifice_value: float = 0.0
    quiet_key: bool = False
    only_mating_move: bool | None = None
    mate_in_one_options: int | None = None
    material_deficit: float = 0.0
    recent_checks: int = 0
    total_checks: int = 0
    discovered_checks_history: int = 0
    max_material_deficit: float = 0.0
    king_travel: int = 0
    history_plies: int = 0
    has_history: bool = False

    def to_dict(self) -> dict:
        return asdict(self)


def _neighbors(sq: int) -> list[int]:
    f, r = chess.square_file(sq), chess.square_rank(sq)
    return [chess.square(f + df, r + dr)
            for df in (-1, 0, 1) for dr in (-1, 0, 1)
            if (df or dr) and 0 <= f + df < 8 and 0 <= r + dr < 8]


def _king_zone(sq: int) -> str:
    f, r = chess.square_file(sq), chess.square_rank(sq)
    edge = min(f, 7 - f, r, 7 - r)
    if edge == 0 and f in (0, 7) and r in (0, 7):
        return "corner"
    if edge == 0:
        return "edge"
    return "center" if edge >= 2 else "near_edge"


def _history_features(feats: MateFeatures, initial_board: chess.Board,
                      history: list[chess.Move], attacker: bool,
                      defender: bool) -> None:
    """Sacrifice, checking sequence, quiet key and king travel from history.

    Sacrifice is measured net: material the attacker lost to captures in
    the last 12 plies minus material the attacker captured in the same
    window, floored at zero for the headline value. A queen given for a
    knight therefore counts, a fair exchange does not.
    """
    feats.has_history = bool(history)
    feats.history_plies = len(history)
    if not history:
        return
    board = initial_board.copy()
    window = max(0, len(history) - 12)
    lost = gained = 0.0
    king_squares: list[int] = []
    attacker_moves: list[tuple[int, bool, bool]] = []  # ply, is_check, is_capture
    for i, move in enumerate(history):
        mover = board.turn
        captured = board.piece_at(move.to_square)
        if board.is_en_passant(move):
            captured = chess.Piece(chess.PAWN, not mover)
        is_capture = captured is not None
        if i >= window and captured is not None:
            if captured.color == attacker:
                lost += PIECE_VALUES[captured.piece_type]
            elif mover == attacker:
                gained += PIECE_VALUES[captured.piece_type]
        board.push(move)
        if mover == attacker:
            attacker_moves.append((i, board.is_check(), is_capture))
            if board.is_check():
                feats.total_checks += 1
                if move.to_square not in set(board.checkers()):
                    feats.discovered_checks_history += 1
                if i >= window:
                    feats.recent_checks += 1
        material = {chess.WHITE: 0, chess.BLACK: 0}
        for sq in chess.SquareSet(board.occupied):
            pc = board.piece_at(sq)
            material[pc.color] += PIECE_VALUES[pc.piece_type]
        feats.max_material_deficit = max(
            feats.max_material_deficit,
            material[defender] - material[attacker])
        ksq = board.king(defender)
        if ksq is not None and (not king_squares or king_squares[-1] != ksq):
            king_squares.append(ksq)
    feats.sacrifice_value = lost
    feats.net_sacrifice_value = max(0.0, lost - gained)
    feats.king_travel = sum(
        chess.square_distance(a, b)
        for a, b in zip(king_squares, king_squares[1:]))
    # Quiet key: the attacker's last move before the mating move was
    # neither check nor capture, in a game long enough for it to be a
    # deliberate waiting move rather than an opening move. Require the
    # defender to have replied in between (a real zugzwang flavour).
    for ply, was_check, was_capture in attacker_moves:
        recent = ply >= len(history) - 8
        composed = len(history) <= 4 and ply == attacker_moves[0][0]
        if (recent or composed) and not was_check and not was_capture \
                and ply < len(history) - 1 and len(history) > 2:
            feats.quiet_key = True


def participating_squares(board, attacker, neighbors):
    squares = set()
    for sq in neighbors:
        squares.update(board.attackers(attacker, sq))
    return squares


def detect_patterns(board: chess.Board, move: chess.Move,
                    feats: MateFeatures) -> list[str]:
    """Named-pattern detection on the final (mated) board."""
    patterns: list[str] = []
    defender = board.turn
    attacker = not defender
    ksq = board.king(defender)
    if ksq is None:
        return ["generic"]
    kf, kr = chess.square_file(ksq), chess.square_rank(ksq)
    checkers = list(board.checkers())
    mating_sq = move.to_square
    mating_piece = board.piece_at(mating_sq)
    neighbors = _neighbors(ksq)
    own_blocked = [s for s in neighbors
                   if (p := board.piece_at(s)) and p.color == defender]

    def attackers_of(sq: int) -> list[int]:
        return list(board.attackers(attacker, sq))

    if feats.castling_mate:
        patterns.append("castling_mate")
    if feats.underpromotion:
        patterns.append("underpromotion")
    if feats.double_check:
        patterns.append("double_check")
    if feats.discovered_check:
        patterns.append("discovered_check")

    if mating_piece:
        pt = mating_piece.piece_type
        if pt == chess.KNIGHT and len(own_blocked) == len(neighbors):
            patterns.append("smothered")
        elif pt == chess.KNIGHT and len(own_blocked) >= len(neighbors) - 1:
            patterns.append("suffocation")
        if pt == chess.PAWN:
            patterns.append("pawn_mate")

        if pt == chess.ROOK and feats.king_zone == "corner":
            knights = [s for s in attackers_of(mating_sq)
                       if board.piece_at(s).piece_type == chess.KNIGHT
                       and abs(chess.square_file(s) - kf) == 2
                       and abs(chess.square_rank(s) - kr) == 2]
            if knights and chess.square_distance(mating_sq, ksq) == 1:
                patterns.append("arabian")
            elif any(board.piece_at(s).piece_type == chess.KNIGHT
                     for s in attackers_of(mating_sq)):
                patterns.append("hook")

        if pt == chess.ROOK and feats.king_zone in ("edge", "corner") and (chess.square_file(mating_sq) == kf or chess.square_rank(mating_sq) == kr):
            for nsq in board.pieces(chess.KNIGHT, attacker):
                covered = [s for s in neighbors if nsq in attackers_of(s)]
                if len(covered) >= 2 and "arabian" not in patterns:
                    patterns.append("anastasia")
                    break

        if pt == chess.BISHOP:
            bishops = list(board.pieces(chess.BISHOP, attacker))
            if len(bishops) >= 2:
                other = [b for b in bishops if b != mating_sq]
                # Boden needs the crossing diagonals plus the defender's
                # own pieces closing flights. Two bishops herding a bare
                # king into a corner is an endgame technique, not Boden.
                crosses = bool(other) and any(
                    b in attackers_of(s)
                    for b in other for s in [*neighbors, mating_sq])
                if crosses and len(own_blocked) >= 2:
                    patterns.append("boden")
                else:
                    patterns.append("two_bishops")
            if feats.king_zone in ("corner", "edge") and \
                    list(board.pieces(chess.KNIGHT, attacker)):
                knight_covers = any(
                    n in attackers_of(s)
                    for n in board.pieces(chess.KNIGHT, attacker)
                    for s in neighbors)
                if knight_covers and "boden" not in patterns \
                        and "two_bishops" not in patterns:
                    patterns.append("blackburne")
            if board.pieces(chess.ROOK, attacker):
                for rsq in board.pieces(chess.ROOK, attacker):
                    if chess.square_file(rsq) == kf or chess.square_rank(rsq) == kr:
                        if not {"boden", "blackburne", "two_bishops"} & set(patterns):
                            patterns.append("morphy")
                        break

        back_rank = 7 if defender == chess.BLACK else 0
        if pt == chess.ROOK and chess.square_rank(mating_sq) == back_rank:
            bishop_defends = any(
                board.piece_at(s).piece_type == chess.BISHOP
                for s in attackers_of(mating_sq))
            if bishop_defends and abs(kf - chess.square_file(mating_sq)) <= 2:
                patterns.append("opera")
            elif "arabian" not in patterns and "anastasia" not in patterns:
                patterns.append("back_rank")

        if pt == chess.QUEEN:
            dq = chess.square_distance(mating_sq, ksq)
            qf, qr = chess.square_file(mating_sq), chess.square_rank(mating_sq)
            side_blocked = 0
            for df in (-1, 1):
                if 0 <= kf + df < 8:
                    p = board.piece_at(chess.square(kf + df, kr))
                    if p and p.color == defender:
                        side_blocked += 1
            if qf == kf and 1 <= abs(qr - kr) <= 2 and side_blocked == 2:
                patterns.append("epaulette")
            elif abs(qf - kf) == 1 and abs(qr - kr) == 1:
                rear = []
                rear_f = kf + (1 if qf < kf else -1)
                for dr in (-1, 1):
                    nf, nr = rear_f, kr + dr
                    if 0 <= nf < 8 and 0 <= nr < 8:
                        p = board.piece_at(chess.square(nf, nr))
                        if p and p.color == defender:
                            rear.append((nf, nr))
                patterns.append("dovetail" if len(rear) == 2 else "kiss_of_death")
            elif dq == 1:
                pawn_support = any(
                    board.piece_at(s).piece_type == chess.PAWN
                    for s in attackers_of(mating_sq))
                patterns.append("damiano" if pawn_support else "kiss_of_death")
            elif chess.square_rank(mating_sq) == back_rank:
                patterns.append("back_rank")
            # Queen and knight closing a cornered king: the knight covers
            # flights the queen cannot, a classic practical finish.
            if feats.king_zone in ("corner", "edge") and dq <= 2:
                for nsq in board.pieces(chess.KNIGHT, attacker):
                    covered = [sq for sq in neighbors
                               if nsq in attackers_of(sq)]
                    if len(covered) >= 2 or nsq in attackers_of(mating_sq):
                        patterns.append("queen_knight")
                        break

    # Rook/queen corner patterns distinguished by the supporting piece.
    if mating_piece and mating_piece.piece_type in (chess.ROOK, chess.QUEEN) \
            and feats.king_zone in ("corner", "edge"):
        supporters = [board.piece_at(s).piece_type
                      for s in attackers_of(mating_sq)]
        bishop_covers = any(
            board.piece_at(s).piece_type == chess.BISHOP
            for s in participating_squares(board, attacker, neighbors))
        if chess.PAWN in supporters and feats.king_zone == "corner":
            patterns.append("anderssen")
        elif chess.BISHOP in supporters and feats.king_zone == "corner":
            patterns.append("mayet")
        elif mating_piece.piece_type == chess.ROOK and bishop_covers \
                and "opera" not in patterns and "anastasia" not in patterns:
            patterns.append("pillsbury")
        if len(own_blocked) >= 3 and chess.square_distance(mating_sq, ksq) >= 2 \
                and "back_rank" not in patterns and "opera" not in patterns:
            patterns.append("corridor")
    if mating_piece and mating_piece.piece_type == chess.QUEEN \
            and chess.square_distance(mating_sq, ksq) == 1 \
            and board.pieces(chess.ROOK, attacker):
        rook_covers = any(
            r in attackers_of(sq)
            for r in board.pieces(chess.ROOK, attacker) for sq in neighbors)
        if rook_covers and "kiss_of_death" in patterns:
            patterns.remove("kiss_of_death")
            patterns.append("kill_box")
    if mating_piece and mating_piece.piece_type == chess.BISHOP \
            and feats.king_zone == "corner" \
            and board.pieces(chess.ROOK, attacker) and own_blocked:
        if not {"boden", "blackburne", "two_bishops"} & set(patterns):
            patterns.append("greco")

    minors = [s for s in chess.SquareSet(board.occupied_co[attacker])
              if board.piece_at(s).piece_type in (chess.KNIGHT, chess.BISHOP)]
    participating_minors = [s for s in minors
                            if chess.square_name(s) in feats.participating]
    if mating_piece and mating_piece.piece_type in (chess.KNIGHT, chess.BISHOP) \
            and len(participating_minors) >= 3 \
            and not board.pieces(chess.QUEEN, attacker):
        patterns.append("legal" if feats.net_sacrifice_value >= 5
                        or feats.sacrifice_value >= 5 else "minor_pieces")

    home_rank = 7 if defender == chess.BLACK else 0
    if feats.king_zone in ("center", "near_edge") and abs(kr - home_rank) >= 3:
        patterns.append("king_hunt")
    if feats.quiet_key:
        patterns.append("quiet_key")

    if not patterns:
        if mating_piece:
            patterns.append({
                chess.QUEEN: "queen_mate", chess.ROOK: "rook_mate",
                chess.KNIGHT: "knight_mate", chess.BISHOP: "bishop_mate",
                chess.PAWN: "pawn_mate", chess.KING: "generic",
            }[mating_piece.piece_type])
        else:
            patterns.append("generic")
    return list(dict.fromkeys(patterns))


def extract_features(board_before: chess.Board, move: chess.Move,
                     initial_board: chess.Board | None = None,
                     history: list[chess.Move] | None = None) -> MateFeatures:
    """Extract interpretable beauty features for a mating move."""
    feats = MateFeatures()
    attacker = board_before.turn
    defender = not attacker
    history = history or []
    _history_features(feats, initial_board or board_before, history,
                      attacker, defender)

    # Only-move analysis: how many moves mate in one from here?
    options = 0
    probe = board_before.copy()
    for candidate in probe.legal_moves:
        probe.push(candidate)
        if probe.is_checkmate():
            options += 1
        probe.pop()
    feats.mate_in_one_options = options
    feats.only_mating_move = options == 1
    feats.underpromotion = bool(move.promotion and move.promotion != chess.QUEEN)
    feats.en_passant = board_before.is_en_passant(move)
    moving = board_before.piece_at(move.from_square)
    feats.castling_mate = bool(
        moving and moving.piece_type == chess.KING
        and abs(chess.square_file(move.to_square)
                - chess.square_file(move.from_square)) == 2)

    board = board_before.copy()
    board.push(move)
    feats.is_checkmate = board.is_checkmate()
    if board.is_check():
        checker_squares = set(board.checkers())
        feats.discovered_check = move.to_square not in checker_squares
        feats.double_check = len(checker_squares) >= 2

    ksq = board.king(defender)
    if ksq is None:
        return feats
    feats.king_square = chess.square_name(ksq)
    feats.king_zone = _king_zone(ksq)
    checkers = list(board.checkers())
    feats.checkers = [chess.square_name(s) for s in checkers]
    piece = board.piece_at(move.to_square)
    feats.mating_piece = piece.symbol() if piece else None

    neighbors = _neighbors(ksq)
    feats.flight_squares = [chess.square_name(s) for s in neighbors]
    participating: set[int] = set(checkers)
    pure = 0
    for sq in neighbors:
        occupant = board.piece_at(sq)
        attackers = list(board.attackers(attacker, sq))
        if occupant and occupant.color == defender:
            feats.self_blocked.append(chess.square_name(sq))
            reasons = 1 + (1 if attackers else 0)
        elif occupant and occupant.color == attacker:
            reasons = 1 + len(attackers)
            participating.add(sq)
        else:
            reasons = len(attackers)
            if len(attackers) == 1:
                feats.covered_once.append(chess.square_name(sq))
            elif len(attackers) > 1:
                feats.covered_multiple.append(chess.square_name(sq))
        if reasons == 1:
            pure += 1
        participating.update(attackers)
    participating.update(board.attackers(attacker, move.to_square))
    feats.participating = sorted(
        chess.square_name(s) for s in participating if board.piece_at(s))
    feats.purity_ratio = pure / len(neighbors) if neighbors else 0.0

    attacker_squares = [s for s in chess.SquareSet(board.occupied_co[attacker])
                        if board.piece_at(s).piece_type != chess.KING]
    feats.attacker_pieces = len(attacker_squares)
    participating_non_king = [
        s for s in participating
        if board.piece_at(s) and board.piece_at(s).piece_type != chess.KING]
    # Economy is judged against the pieces that could plausibly take part,
    # capped at six, so a famous middlegame mate is not punished for every
    # idle pawn on the board while a bare endgame still reads as economical.
    denominator = min(len(attacker_squares), 6)
    feats.economy_ratio = (len(participating_non_king) / denominator
                           if denominator else 0.0)

    material = {chess.WHITE: 0, chess.BLACK: 0}
    for sq in chess.SquareSet(board.occupied):
        pc = board.piece_at(sq)
        material[pc.color] += PIECE_VALUES[pc.piece_type]
    feats.material_deficit = material[defender] - material[attacker]

    # Opening traps are their own (unflattering) pattern.
    if feats.history_plies and feats.history_plies <= 7:
        target = chess.square_name(move.to_square)
        if target in ("h4", "h5"):
            feats.patterns = ["fools"]
            return feats
        if target in ("f7", "f2"):
            feats.patterns = ["scholars"]
            return feats
    feats.patterns = detect_patterns(board, move, feats)
    return feats
