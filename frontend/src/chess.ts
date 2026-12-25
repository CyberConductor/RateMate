import { libraryPositions } from './library';

export const dimensions = [
  { name: 'Mating Elegance', icon: 'spark', description: 'The rarity of the pattern and the piece that delivers mate. A knight or pawn finish outscores a queen.' },
  { name: 'Tactical Beauty', icon: 'diamond', description: 'Sacrifices, double and discovered checks, quiet keys and only moves in the run-up to mate.' },
  { name: 'Positional Beauty', icon: 'target', description: 'How completely the king is trapped, including flights blocked by its own pieces.' },
  { name: 'Piece Coordination', icon: 'orbit', description: 'How many attacking pieces take part in the net, and how economically they do it.' },
  { name: 'Visual Aesthetics', icon: 'layers', description: 'Named patterns, pure mates and geometry: every flight denied for exactly one reason.' },
];

export type Position = {
  id: string;
  title: string;
  credit: string;
  move: string;
  pattern: string;
  fen: string;
  marks: string[];
  ratings: number[];
  score?: number;
  note: string;
};

// The library is the verified 51-mate dataset with engine-computed scores
// (see library.ts). The Opera entry keeps its from/to marks for the hero.
export const positions: Position[] = libraryPositions.map((position) =>
  position.id === 'opera-morphy-1858'
    ? { ...position, move: '17. Rd8#', marks: ['d1', 'd8'] }
    : position);

// Public MBI dimension weights, shared with the backend engine.
export const dimensionWeights = [0.15, 0.25, 0.2, 0.25, 0.15];

export function scoreOf(position: Position) {
  if (position.score !== undefined) return Math.round(position.score);
  return Math.round(position.ratings.reduce(
    (total, rating, i) => total + rating * dimensionWeights[i], 0));
}

type Side = 'w' | 'b';
const other = (side: Side): Side => side === 'w' ? 'b' : 'w';
const color = (piece: string): Side => piece === piece.toUpperCase() ? 'w' : 'b';
const row = (index: number) => Math.floor(index / 8);
const col = (index: number) => index % 8;
const squareName = (index: number) => `${'abcdefgh'[col(index)]}${8 - row(index)}`;
const indexOf = (name: string) => (8 - Number(name[1])) * 8 + 'abcdefgh'.indexOf(name[0]);
const value: Record<string, number> = { k: 0, q: 9, r: 5, b: 3, n: 3, p: 1 };

export function decodeFen(input: string) {
  const parts = input.trim().split(/\s+/);
  if (parts.length !== 6) return null;
  const [layout, turn, castling, ep, half, full] = parts;
  if ((turn !== 'w' && turn !== 'b') || !/^(?:-|K?Q?k?q?)$/.test(castling) ||
      !/^(?:-|[a-h][36])$/.test(ep) || !/^\d+$/.test(half) || !/^[1-9]\d*$/.test(full)) return null;
  const ranks = layout.split('/');
  if (ranks.length !== 8) return null;
  const squares: string[] = [];
  for (const rank of ranks) {
    if (!/^[1-8prnbqkPRNBQK]+$/.test(rank) || /\d\d/.test(rank)) return null;
    const expanded = [...rank].flatMap((character) => /\d/.test(character) ? Array<string>(Number(character)).fill('') : [character]);
    if (expanded.length !== 8) return null;
    squares.push(...expanded);
  }
  return { squares, turn: turn as Side, ep: ep === '-' ? -1 : indexOf(ep), fen: parts.join(' ') };
}

function attacks(board: string[], from: number, to: number) {
  if (from === to || !board[from]) return false;
  const dy = row(to) - row(from);
  const dx = col(to) - col(from);
  const x = Math.abs(dx);
  const y = Math.abs(dy);
  const piece = board[from].toLowerCase();
  if (piece === 'k') return x <= 1 && y <= 1;
  if (piece === 'n') return x * y === 2;
  if (piece === 'p') return x === 1 && dy === (color(board[from]) === 'w' ? -1 : 1);
  const straight = x === 0 || y === 0;
  const diagonal = x === y;
  if (!((straight && piece !== 'b') || (diagonal && piece !== 'r'))) return false;
  const step = Math.sign(dy) * 8 + Math.sign(dx);
  for (let index = from + step; index !== to; index += step) {
    if (board[index]) return false;
  }
  return true;
}

function attackers(board: string[], square: number, side: Side) {
  return board.flatMap((piece, i) => piece && color(piece) === side && attacks(board, i, square) ? [i] : []);
}

function canEscape(board: string[], side: Side, king: number, ep: number) {
  for (let from = 0; from < 64; from++) {
    const piece = board[from];
    if (!piece || color(piece) !== side) continue;
    const pawn = piece.toLowerCase() === 'p';
    const direction = side === 'w' ? -1 : 1;
    for (let to = 0; to < 64; to++) {
      const target = board[to];
      if (from === to || (target && (color(target) === side || target.toLowerCase() === 'k'))) continue;
      let allowed = attacks(board, from, to);
      let epCapture = -1;
      if (pawn && !target) {
        if (allowed && to === ep && board[to - 8 * direction] === (side === 'w' ? 'p' : 'P')) {
          epCapture = to - 8 * direction;
        } else {
          const distance = (row(to) - row(from)) * direction;
          allowed = col(to) === col(from) && (distance === 1 ||
            (distance === 2 && row(from) === (side === 'w' ? 6 : 1) && !board[from + direction * 8]));
        }
      }
      if (!allowed) continue;
      const next = [...board];
      next[from] = '';
      next[to] = piece;
      if (epCapture !== -1) next[epCapture] = '';
      if (!attackers(next, from === king ? to : king, other(side)).length) return true;
    }
  }
  return false;
}

export function checkmate(input: string): Position | string {
  const parsed = decodeFen(input);
  if (!parsed) return 'Enter a valid six-field FEN for the final position.';
  const { squares, turn, ep, fen } = parsed;
  if (squares.filter((piece) => piece === 'K').length !== 1 ||
      squares.filter((piece) => piece === 'k').length !== 1 ||
      squares.some((piece, i) => piece.toLowerCase() === 'p' && (row(i) === 0 || row(i) === 7))) {
    return 'The position needs one king per side and no pawns on the first or eighth rank.';
  }
  const side = other(turn);
  const king = squares.indexOf(turn === 'w' ? 'K' : 'k');
  const winningKing = squares.indexOf(side === 'w' ? 'K' : 'k');
  if (attackers(squares, winningKing, turn).length) return 'Invalid position: the side that just moved cannot be in check.';
  const checks = attackers(squares, king, side);
  if (!checks.length) return 'The side to move is not in check.';
  if (canEscape(squares, turn, king, ep)) return 'This is check, but not checkmate. The defending side still has a legal move.';
  const contributors = new Set(checks);
  let controlled = 0;
  for (let i = 0; i < 64; i++) {
    if (i === king || Math.abs(row(king) - row(i)) > 1 || Math.abs(col(king) - col(i)) > 1) continue;
    const guards = attackers(squares, i, side);
    if (guards.length) controlled++;
    guards.forEach((guard) => contributors.add(guard));
  }
  const material = (team: Side) => squares.reduce((sum, piece) => sum + (piece && color(piece) === team ? value[piece.toLowerCase()] : 0), 0);
  const kind = squares[checks[0]].toLowerCase();
  const clamp = (number: number) => Math.max(0, Math.min(100, number));
  return {
    id: `studio-${fen.split(' ').slice(0, 2).join(' ')}`,
    title: `${turn === 'b' ? 'White' : 'Black'} checkmates`,
    credit: 'Studio estimate',
    move: '',
    pattern: 'Studio study',
    fen,
    marks: ['', squareName(checks[0])],
    ratings: [
      clamp((kind === 'p' ? 85 : kind === 'n' ? 80 : kind === 'b' ? 68 : kind === 'r' ? 52 : 38) + (checks.length - 1) * 8),
      clamp(30 + (checks.length - 1) * 25 + Math.max(0, material(turn) - material(side)) * 4),
      clamp(35 + controlled * 8),
      clamp(25 + contributors.size * 14),
      clamp(30 + controlled * 6 + contributors.size * 6),
    ],
    note: 'Verified from the final board. This position-only estimate scores elegance from the mating piece, tactics from double checks and material imbalance, and the rest from the mating net. Paste the full PGN for the backend engine, which also sees sacrifices and the forcing sequence.',
  };
}
