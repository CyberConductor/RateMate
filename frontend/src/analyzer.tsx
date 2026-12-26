import { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import type { Square } from 'chess.js';
import { checkmate, dimensions, positions, scoreOf } from './chess';
import type { Position } from './chess';
import { InteractiveBoard, Piece } from './board';
import type { LegalTarget } from './board';
import { analyzeWithStockfish } from './stockfish';
import type { EngineResult } from './stockfish';
import { exploreGames } from './exploreGames';
import { apiCall, authToken, componentsToRatings, formatPlayedAt } from './api';

const files = 'abcdefgh';
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const palette = ['K', 'Q', 'R', 'B', 'N', 'P', 'k', 'q', 'r', 'b', 'n', 'p'];

const control = 'inline-flex min-h-11 items-center justify-center gap-2 px-4 py-2 text-sm font-bold transition-colors';
const primary = `${control} bg-wine text-paper hover:bg-[#622233] disabled:opacity-50`;
const secondary = `${control} border border-[#a69a8d] hover:border-wine hover:text-wine disabled:opacity-50`;
const field = 'w-full border border-[#a69a8d] bg-[#fbf6ea] px-3 py-2.5 font-mono text-sm text-ink';

function squaresOf(fen: string): string[] {
  const layout = fen.split(/\s+/)[0] ?? '';
  return layout.split('/').flatMap((rank) =>
    [...rank].flatMap((ch) => (/\d/.test(ch) ? Array<string>(Number(ch)).fill('') : [ch])));
}

function fenOf(squares: string[], turn: string, castling: string): string {
  const ranks: string[] = [];
  for (let r = 0; r < 8; r += 1) {
    let rank = '';
    let empty = 0;
    for (let c = 0; c < 8; c += 1) {
      const piece = squares[r * 8 + c];
      if (!piece) { empty += 1; continue; }
      if (empty) { rank += String(empty); empty = 0; }
      rank += piece;
    }
    if (empty) rank += String(empty);
    ranks.push(rank || '8');
  }
  return `${ranks.join('/')} ${turn} ${castling || '-'} - 0 1`;
}

function legalityError(fen: string): string | null {
  const squares = squaresOf(fen);
  const whiteKings = squares.filter((p) => p === 'K').length;
  const blackKings = squares.filter((p) => p === 'k').length;
  if (whiteKings !== 1 || blackKings !== 1) {
    return `A legal position needs exactly one white king and one black king (found ${whiteKings} and ${blackKings}).`;
  }
  const wk = squares.indexOf('K');
  const bk = squares.indexOf('k');
  if (Math.abs(Math.floor(wk / 8) - Math.floor(bk / 8)) <= 1
    && Math.abs((wk % 8) - (bk % 8)) <= 1) {
    return 'The kings are next to each other, which can never happen in a real game.';
  }
  if (squares.some((p, i) => (p === 'P' || p === 'p') && (i < 8 || i >= 56))) {
    return 'A pawn is sitting on the first or last rank. Promote it or move it.';
  }
  try {
    const game = new Chess(fen);
    // The side that just moved may not leave its own king in check: if the
    // side NOT to move is in check, the position is illegal.
    const flipped = fen.replace(/ (w|b) /, (_, t: string) => ` ${t === 'w' ? 'b' : 'w'} `);
    try {
      const other = new Chess(flipped);
      if (other.inCheck()) {
        return 'The side that just moved left its own king in check, so this position cannot occur.';
      }
    } catch { /* flipped FEN may be invalid for other reasons; ignore */ }
    void game;
  } catch {
    return 'This position is not a legal chess position. Check the kings, pawns and castling rights.';
  }
  return null;
}

type GameInfo = {
  title: string;
  white: string;
  black: string;
  whiteRating?: number | null;
  blackRating?: number | null;
  event?: string;
  date?: string;
  sourceLabel?: string;
  sourceUrl?: string;
  mbi?: number;
  patterns?: string[];
  note?: string;
  provenance?: string;
  published?: boolean;
  headers: Record<string, string>;
};

type ParsedGame = {
  baseFen: string;
  ucis: string[];
  sans: string[];
  headers: Record<string, string>;
  finalFen: string;
  isCheckmate: boolean;
};

// Parse a PGN with chess.js, keeping the main line only. Throws on an
// illegal or unreadable score.
function parsePgn(pgn: string): ParsedGame {
  const loaded = new Chess();
  loaded.loadPgn(pgn);
  const history = loaded.history({ verbose: true });
  const headers = loaded.header() as Record<string, string>;
  return {
    baseFen: headers.FEN || START_FEN,
    ucis: history.map((m) => `${m.from}${m.to}${m.promotion ?? ''}`),
    sans: history.map((m) => m.san),
    headers,
    finalFen: loaded.fen(),
    isCheckmate: loaded.isCheckmate(),
  };
}

function sansOf(baseFen: string, ucis: string[]): string[] {
  try {
    const replay = new Chess(baseFen);
    return ucis.map((uci) =>
      replay.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] ?? 'q' }).san);
  } catch {
    return [];
  }
}

function movetext(baseFen: string, sans: string[]): string {
  const startMove = Number(baseFen.split(/\s+/)[5] ?? 1);
  const blackFirst = baseFen.split(/\s+/)[1] === 'b';
  let text = '';
  sans.forEach((san, i) => {
    const moveNo = startMove + Math.floor((i + (blackFirst ? 1 : 0)) / 2);
    if (i === 0 && blackFirst) text += `${moveNo}... ${san} `;
    else if ((i + (blackFirst ? 1 : 0)) % 2 === 0) text += `${moveNo}. ${san} `;
    else text += `${san} `;
  });
  return text.trim();
}

function buildPgn(headers: Record<string, string>, baseFen: string, sans: string[]): string {
  const merged: Record<string, string> = { ...headers };
  if (baseFen !== START_FEN && !merged.FEN) {
    merged.FEN = baseFen;
    merged.SetUp = '1';
  }
  const headerText = Object.entries(merged)
    .filter(([, value]) => value)
    .map(([key, value]) => `[${key} "${String(value).replace(/"/g, "'")}"]`)
    .join('\n');
  const result = merged.Result && merged.Result !== '*' ? ` ${merged.Result}` : '';
  return `${headerText ? `${headerText}\n\n` : ''}${movetext(baseFen, sans)}${result}`.trim();
}

type EngineInsight = {
  status: 'idle' | 'loading' | 'done' | 'error';
  note: string;
  result: EngineResult | null;
  onlyMoves: number | null;
  sacrificeNote: string;
};

type MateDetail = {
  mate: {
    id: number;
    source: string;
    source_url: string;
    player_color: string;
    opponent: string;
    player_rating: number | null;
    opponent_rating: number | null;
    time_control: string;
    played_at: string | null;
    mating_move: string;
    final_fen: string;
    mbi: number;
    components: Record<string, number> | number[] | null;
    patterns: string[];
    pgn: string;
    headers: Record<string, string> | null;
    published: boolean;
    verified: boolean;
    can_publish: boolean;
  };
};

export default function AnalyzerPage({ apiBase }: { apiBase: string }) {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const [mode, setMode] = useState<'play' | 'setup'>('play');
  const initialFen = params.get('fen') || START_FEN;
  const initialMoves = (params.get('moves') ?? '').split(',').filter(Boolean);
  const [fen, setFen] = useState(initialFen);
  const [baseFen, setBaseFen] = useState(initialFen);
  // `moves` is the line currently on the board; `mainMoves` is the game
  // itself. Playing a different move mid-game branches into one analysis
  // variation (branchPly = ply where it diverged) and keeps the main line
  // intact for "Return to game".
  const [moves, setMoves] = useState<string[]>(initialMoves);
  const [mainMoves, setMainMoves] = useState<string[]>(initialMoves);
  const [branchPly, setBranchPly] = useState<number | null>(null);
  const [cursor, setCursor] = useState(initialMoves.length);
  const [gameInfo, setGameInfo] = useState<GameInfo | null>(null);
  const [replayLoading, setReplayLoading] = useState(
    Boolean(params.get('mate') || params.get('explore')));
  const [flip, setFlip] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [brush, setBrush] = useState<string>('Q');
  const [setupSquares, setSetupSquares] = useState<string[]>(() => squaresOf(initialFen));
  const [setupTurn, setSetupTurn] = useState<'w' | 'b'>('w');
  const [setupCastling, setSetupCastling] = useState('KQkq');
  const [fenInput, setFenInput] = useState('');
  const [pgnInput, setPgnInput] = useState('');
  const [note, setNote] = useState('');
  const [analysis, setAnalysis] = useState<Position | null>(null);
  const [analysisNote, setAnalysisNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [engine, setEngine] = useState<EngineInsight>({
    status: 'idle', note: '', result: null, onlyMoves: null, sacrificeNote: '',
  });

  const inVariation = branchPly !== null;
  const minCursor = branchPly ?? 0;

  const game = useMemo(() => {
    try {
      const g = new Chess(baseFen);
      for (const uci of moves.slice(0, cursor)) {
        g.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] ?? 'q' });
      }
      return g;
    } catch {
      return null;
    }
  }, [baseFen, moves, cursor]);

  const currentFen = mode === 'setup'
    ? fenOf(setupSquares, setupTurn, setupCastling)
    : (game?.fen() ?? fen);
  const squares = squaresOf(currentFen);
  const legalTargets = useMemo(() => {
    const targets = new Map<string, LegalTarget>();
    if (mode !== 'play' || !selected || !game) return targets;
    for (const move of game.moves({ square: selected as Square, verbose: true })) {
      const existing = targets.get(move.to);
      targets.set(move.to, {
        capture: Boolean(move.captured) || move.flags.includes('e') || (existing?.capture ?? false),
        promotion: move.flags.includes('p') || (existing?.promotion ?? false),
      });
    }
    return targets;
  }, [mode, selected, game]);
  const lastMove = cursor > 0 ? moves[cursor - 1] : null;
  const status = game
    ? game.isCheckmate() ? `Checkmate. ${game.turn() === 'w' ? 'Black' : 'White'} wins.`
      : game.isStalemate() ? 'Stalemate.'
        : game.isDraw() ? 'Draw.'
          : `${game.turn() === 'w' ? 'White' : 'Black'} to move${game.inCheck() ? ', in check' : ''}.`
    : 'Position could not be loaded.';

  const mainSans = useMemo(() => sansOf(baseFen, mainMoves), [baseFen, mainMoves]);
  const variationSans = useMemo(
    () => (inVariation ? sansOf(baseFen, moves).slice(branchPly) : []),
    [baseFen, moves, branchPly, inVariation]);
  const matePly = useMemo(() => {
    if (!mainMoves.length) return -1;
    try {
      const replay = new Chess(baseFen);
      for (const uci of mainMoves) {
        replay.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] ?? 'q' });
      }
      return replay.isCheckmate() ? mainMoves.length - 1 : -1;
    } catch {
      return -1;
    }
  }, [baseFen, mainMoves]);

  useEffect(() => { setFen(currentFen); }, [currentFen]);

  function loadPosition(
    nextFen: string,
    nextMoves: string[] = [],
    info: GameInfo | null = null,
    startCursor?: number,
    orientFlip?: boolean,
  ) {
    const error = legalityError(nextFen);
    if (error) { setNote(error); return false; }
    setBaseFen(nextFen);
    setMoves(nextMoves);
    setMainMoves(nextMoves);
    setBranchPly(null);
    setCursor(startCursor ?? nextMoves.length);
    setGameInfo(info);
    if (orientFlip !== undefined) setFlip(orientFlip);
    setSelected(null);
    setAnalysis(null);
    setAnalysisNote('');
    setEngine({ status: 'idle', note: '', result: null, onlyMoves: null, sacrificeNote: '' });
    setNote('');
    return true;
  }

  // Load a full game for replay: main line preserved, board oriented to
  // the mating side, cursor one move before mate so the finish is played
  // by stepping forward.
  function loadGame(pgn: string, info: GameInfo, orientFlip: boolean, preset?: Position) {
    const parsed = parsePgn(pgn);
    const startCursor = parsed.isCheckmate && parsed.ucis.length
      ? parsed.ucis.length - 1 : parsed.ucis.length;
    const ok = loadPosition(parsed.baseFen, parsed.ucis,
      { ...info, headers: { ...parsed.headers, ...info.headers } },
      startCursor, orientFlip);
    if (ok && preset) {
      setAnalysis(preset);
      setAnalysisNote(`MBI ${scoreOf(preset)} / 100. Step forward to play the mating move.`);
    }
    return ok;
  }

  // Replay deep links: ?mate=<id> (your imported game, needs login) and
  // ?explore=<slug> (curated beautiful game, public).
  useEffect(() => {
    const exploreSlug = params.get('explore');
    const mateId = params.get('mate');
    if (exploreSlug) {
      const entry = exploreGames.find((gameEntry) => gameEntry.slug === exploreSlug);
      if (!entry) {
        setNote('That game is not in the Beautiful games collection.');
        setReplayLoading(false);
        return;
      }
      try {
        const libraryEntry = positions.find((position) => position.id === entry.libraryId);
        const preset: Position | undefined = libraryEntry ? {
          ...libraryEntry,
          title: entry.title,
          credit: `${entry.white} vs ${entry.black} · ${entry.site}, ${entry.year}`,
          score: entry.mbi,
        } : undefined;
        loadGame(entry.pgn, {
          title: entry.title,
          white: entry.white,
          black: entry.black,
          event: entry.event,
          date: String(entry.year),
          sourceLabel: `${entry.site}, ${entry.year}`,
          mbi: entry.mbi,
          patterns: [entry.pattern],
          note: entry.note,
          provenance: entry.provenance,
          headers: {},
        }, entry.result === '0-1', preset);
      } catch {
        setNote('That game score could not be read.');
      }
      setReplayLoading(false);
      return;
    }
    if (!mateId) return;
    const token = authToken();
    if (!token) {
      setNote('Log in to analyze your imported game. Your mates are private to your account.');
      setReplayLoading(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const { mate } = await apiCall<MateDetail>(`/api/mates/${mateId}`, token);
        if (cancelled) return;
        const playerIsBlack = mate.player_color === 'black' || mate.player_color === 'b';
        const headers = mate.headers ?? {};
        const white = headers.White || (playerIsBlack ? mate.opponent : 'You');
        const black = headers.Black || (playerIsBlack ? 'You' : mate.opponent);
        const preset: Position = {
          id: `mate-${mate.id}`,
          title: `Your mate vs ${mate.opponent || 'unknown'}`,
          credit: mate.source === 'lichess' ? 'Lichess' : 'Chess.com',
          move: mate.mating_move,
          pattern: mate.patterns?.[0] ?? 'Checkmate',
          fen: mate.final_fen,
          marks: [],
          ratings: componentsToRatings(mate.components, mate.mbi),
          score: mate.mbi,
          note: (mate.patterns ?? []).join(', '),
        };
        if (mate.pgn) {
          loadGame(mate.pgn, {
            title: `Your game vs ${mate.opponent || 'unknown'}`,
            white,
            black,
            whiteRating: playerIsBlack ? mate.opponent_rating : mate.player_rating,
            blackRating: playerIsBlack ? mate.player_rating : mate.opponent_rating,
            event: headers.Event || (mate.time_control ? `${mate.time_control} game` : undefined),
            date: formatPlayedAt(mate.played_at) || headers.Date,
            sourceLabel: mate.source === 'lichess' ? 'Lichess' : 'Chess.com',
            sourceUrl: mate.source_url || undefined,
            mbi: mate.mbi,
            patterns: mate.patterns,
            published: mate.published,
            headers,
          }, playerIsBlack, preset);
        } else {
          // No stored PGN: show the final position honestly instead of a
          // replay we cannot reconstruct.
          loadPosition(mate.final_fen, [], {
            title: `Your mate vs ${mate.opponent || 'unknown'}`,
            white, black,
            sourceLabel: mate.source === 'lichess' ? 'Lichess' : 'Chess.com',
            sourceUrl: mate.source_url || undefined,
            mbi: mate.mbi,
            patterns: mate.patterns,
            published: mate.published,
            headers,
          }, 0, playerIsBlack);
          setAnalysis(preset);
          setNote('The full game score is not stored for this mate yet, so here is the final position.');
        }
      } catch (error) {
        if (!cancelled) {
          setNote(error instanceof Error ? error.message : 'That game could not be loaded.');
        }
      } finally {
        if (!cancelled) setReplayLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function playMove(from: string, to: string, promotion = 'q') {
    if (!game) return;
    const trial = new Chess(game.fen());
    let move;
    try {
      move = trial.move({ from, to, promotion });
    } catch {
      setNote('That move is not legal in this position.');
      return;
    }
    const uci = `${move.from}${move.to}${move.promotion ?? ''}`;
    setSelected(null);
    if (cursor < moves.length && moves[cursor] === uci) {
      // Replaying the line already on the board: just step forward.
      setCursor(cursor + 1);
      setNote('');
      return;
    }
    if (inVariation) {
      // One active variation: a different move replaces its tail.
      const next = [...moves.slice(0, cursor), uci];
      setMoves(next);
      setCursor(next.length);
    } else if (cursor < moves.length) {
      // Branch off the main line; the game itself stays untouched.
      setBranchPly(cursor);
      const next = [...moves.slice(0, cursor), uci];
      setMoves(next);
      setCursor(next.length);
      setNote('Analysis variation. The game line is preserved; return to it any time.');
      return;
    } else {
      const next = [...moves, uci];
      setMoves(next);
      setMainMoves(next);
      setCursor(next.length);
    }
    setNote(trial.isCheckmate() ? 'Checkmate on the board. Rate it below.' : '');
  }

  function returnToGame() {
    if (!inVariation) return;
    setMoves(mainMoves);
    setCursor(branchPly);
    setBranchPly(null);
    setSelected(null);
    setNote('Back to the game line.');
  }

  function jumpToMain(ply: number) {
    if (inVariation) {
      setMoves(mainMoves);
      setBranchPly(null);
    }
    setCursor(Math.max(0, Math.min(mainMoves.length, ply)));
    setSelected(null);
  }

  function goTo(ply: number) {
    setCursor(Math.max(minCursor, Math.min(moves.length, ply)));
    setSelected(null);
  }

  // Keyboard navigation, unless the user is typing in a field.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA'
        || target.tagName === 'SELECT' || target.isContentEditable)) return;
      if (event.key === 'ArrowLeft') { event.preventDefault(); goTo(cursor - 1); }
      else if (event.key === 'ArrowRight') { event.preventDefault(); goTo(cursor + 1); }
      else if (event.key === 'Home') { event.preventDefault(); goTo(minCursor); }
      else if (event.key === 'End') { event.preventDefault(); goTo(moves.length); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  function onSetupSquare(square: string) {
    const index = (8 - Number(square[1])) * 8 + files.indexOf(square[0]);
    setSetupSquares((current) => {
      const next = [...current];
      next[index] = brush === 'erase' ? '' : (next[index] === brush ? '' : brush);
      return next;
    });
  }

  function enterSetup() {
    setSetupSquares(squaresOf(currentFen));
    const parts = currentFen.split(/\s+/);
    setSetupTurn(parts[1] === 'b' ? 'b' : 'w');
    setSetupCastling(parts[2] === '-' ? '' : (parts[2] ?? ''));
    setMode('setup');
    setSelected(null);
    setNote('Setup mode: pick a piece, then click squares to place it. Click a placed piece again to remove it.');
  }

  function applySetup() {
    const nextFen = fenOf(setupSquares, setupTurn, setupCastling);
    if (loadPosition(nextFen)) {
      setMode('play');
      setNote('Position set. Play the mating sequence, or rate it as it stands.');
    }
  }

  function currentMovetext(): string {
    return movetext(baseFen, sansOf(baseFen, moves));
  }

  function fullPgn(): string {
    const headers = gameInfo?.headers && Object.keys(gameInfo.headers).length
      ? gameInfo.headers
      : { Event: 'RateUrMate analysis', Site: 'rateumate.com' };
    return buildPgn(headers, baseFen, mainSans);
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNote(`${label} copied.`);
    } catch {
      setNote(`Copy failed. Here it is: ${text}`);
    }
  }

  function shareLink() {
    const exploreSlug = params.get('explore');
    const mateId = params.get('mate');
    if (exploreSlug) {
      void copyText(`${window.location.origin}/analyze?explore=${encodeURIComponent(exploreSlug)}`, 'Share link');
      return;
    }
    if (mateId) {
      void copyText(`${window.location.origin}/analyze?mate=${encodeURIComponent(mateId)}`, 'Share link (opens for your account)');
      return;
    }
    const shareParams = new URLSearchParams({ fen: baseFen });
    if (mainMoves.length) shareParams.set('moves', mainMoves.join(','));
    void copyText(`${window.location.origin}/analyze?${shareParams.toString()}`, 'Share link');
  }

  async function rateMate() {
    setBusy(true);
    setAnalysisNote('');
    try {
      const error = legalityError(currentFen);
      if (error) { setAnalysisNote(error); return; }
      if (moves.length > 0 && apiBase) {
        const headers = baseFen === START_FEN ? '' : `[FEN "${baseFen}"]\n[SetUp "1"]\n\n`;
        const response = await fetch(`${apiBase}/api/analyze/pgn`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pgn: headers + currentMovetext() }),
        });
        const result = await response.json().catch(() => null);
        if (response.ok && result) {
          const ratings = [
            result.dimension_scores.mating_elegance,
            result.dimension_scores.tactical_beauty,
            result.dimension_scores.positional_beauty,
            result.dimension_scores.piece_coordination,
            result.dimension_scores.visual_aesthetics,
          ];
          setAnalysis({
            id: `analyzer-${Date.now()}`,
            title: gameInfo?.title ?? 'Your composed mate',
            credit: result.game?.winner ? `${result.game.winner} wins` : 'Analyzer',
            move: result.mate?.san ?? '',
            pattern: (result.detected_patterns ?? []).map((p: { name: string }) => p.name).slice(0, 2).join(', ') || 'Checkmate',
            fen: result.position?.fen_after_mate ?? currentFen,
            marks: result.mate?.to ? [result.mate.to] : [],
            ratings,
            score: result.mbi_score,
            note: (result.detected_patterns ?? []).map((p: { name: string }) => p.name).join(', '),
          });
          setAnalysisNote(`MBI ${Math.round(result.mbi_score)} / 100, full sequence analysis.`);
          return;
        }
        setAnalysisNote(result?.detail
          ? `${result.detail} Finish the sequence with checkmate, then rate it.`
          : 'The sequence does not end in checkmate yet. Play it out, then rate it.');
        return;
      }
      const local = checkmate(currentFen);
      if (typeof local === 'string') {
        setAnalysisNote(`${local} Build a mating sequence in play mode for a full MBI analysis.`);
        return;
      }
      setAnalysis(local);
      setAnalysisNote(`MBI ${scoreOf(local)} / 100, position-only studio estimate.`);
    } finally {
      setBusy(false);
    }
  }

  async function engineCheck() {
    const error = legalityError(currentFen);
    if (error) { setEngine({ status: 'error', note: error, result: null, onlyMoves: null, sacrificeNote: '' }); return; }
    setEngine({ status: 'loading', note: 'Stockfish Lite is loading in your browser...', result: null, onlyMoves: null, sacrificeNote: '' });
    try {
      // Analyze the position before the last played move when there is one,
      // so forced-mate and only-move counts describe the mating decision.
      let targetFen = currentFen;
      if (mode === 'play' && cursor > 0) {
        const before = new Chess(baseFen);
        for (const uci of moves.slice(0, cursor - 1)) {
          before.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] ?? 'q' });
        }
        targetFen = before.fen();
      }
      const result = await analyzeWithStockfish(targetFen, { movetimeMs: 900, multiPv: 6 });
      const matingLines = result.lines.filter((line) => line.mateIn !== null && line.mateIn > 0);
      const onlyMoves = result.line?.mateIn !== null && (result.line?.mateIn ?? 0) > 0
        ? matingLines.length : null;
      let sacrificeNote = '';
      if (mode === 'play' && moves.length > 0) {
        const start = await analyzeWithStockfish(baseFen, { movetimeMs: 600, multiPv: 1 });
        const startCp = start.line?.scoreCp;
        if (startCp !== null && startCp !== undefined) {
          sacrificeNote = `Engine evaluation at the start of your sequence: ${(startCp / 100).toFixed(2)} pawns for White. A mate found from a worse or equal position carries more drama in the MBI.`;
        }
      }
      setEngine({
        status: 'done',
        note: result.line?.mateIn !== null && result.line?.mateIn !== undefined
          ? result.line.mateIn > 0
            ? `Forced mate verified by Stockfish: mate in ${result.line.mateIn} at depth ${result.line.depth}.`
            : `Stockfish sees mate against the side to move in ${Math.abs(result.line.mateIn)}.`
          : 'No forced mate found at this depth. The position may still be winning, but the mate is not forced yet.',
        result,
        onlyMoves,
        sacrificeNote,
      });
    } catch (err) {
      setEngine({
        status: 'error',
        note: err instanceof Error ? err.message : 'Stockfish could not run in this browser.',
        result: null, onlyMoves: null, sacrificeNote: '',
      });
    }
  }

  const evalCp = engine.result?.line?.scoreCp ?? null;
  const evalMate = engine.result?.line?.mateIn ?? null;
  const evalShare = evalMate !== null
    ? (evalMate > 0 ? 97 : 3)
    : evalCp !== null ? Math.max(3, Math.min(97, 50 + evalCp / 12)) : 50;
  const bestLineSan = useMemo(() => {
    if (!engine.result?.line?.pv?.length) return '';
    try {
      const replay = new Chess(mode === 'play' && cursor > 0
        ? (() => { const b = new Chess(baseFen); for (const uci of moves.slice(0, cursor - 1)) b.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] ?? 'q' }); return b.fen(); })()
        : currentFen);
      return engine.result.line.pv.slice(0, 8).map((uci) =>
        replay.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] ?? 'q' }).san).join(' ');
    } catch { return engine.result.line.pv.join(' '); }
  }, [engine.result, mode, cursor, baseFen, moves, currentFen]);

  // Move-list rows: pairs of plies, honoring a black-to-move start.
  const moveRows = useMemo(() => {
    const startMove = Number(baseFen.split(/\s+/)[5] ?? 1);
    const blackFirst = baseFen.split(/\s+/)[1] === 'b';
    const rows: { number: number; whitePly: number | null; blackPly: number | null }[] = [];
    mainSans.forEach((_, ply) => {
      const isWhite = (ply + (blackFirst ? 1 : 0)) % 2 === 0;
      const number = startMove + Math.floor((ply + (blackFirst ? 1 : 0)) / 2);
      const row = rows[rows.length - 1];
      if (isWhite || !row || row.number !== number) {
        rows.push({ number, whitePly: isWhite ? ply : null, blackPly: isWhite ? null : ply });
      } else {
        row.blackPly = ply;
      }
    });
    return rows;
  }, [baseFen, mainSans]);

  const moveCell = (ply: number | null) => {
    if (ply === null) return <span className="block px-2 py-1.5 text-clay">…</span>;
    const isCurrent = !inVariation && cursor === ply + 1;
    const isMate = ply === matePly;
    return (
      <button
        type="button"
        onClick={() => jumpToMain(ply + 1)}
        aria-current={isCurrent ? 'true' : undefined}
        aria-label={`Go to move ${mainSans[ply]}${isMate ? ', checkmate' : ''}`}
        className={`flex min-h-9 w-full items-center gap-1.5 px-2 py-1.5 text-left text-sm tabular-nums transition-colors ${
          isCurrent ? 'bg-wine font-bold text-paper' : 'hover:bg-[#e9dcc3] hover:text-wine'
        } ${isMate && !isCurrent ? 'font-bold text-wine' : ''}`}
      >
        {mainSans[ply]}
        {isMate && (
          <span className={`px-1.5 py-0.5 text-[10px] font-bold tracking-[.1em] uppercase ${isCurrent ? 'bg-paper text-wine' : 'bg-wine text-paper'}`}>
            Mate
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="animate-rise mx-auto w-full max-w-[1440px] px-6 pt-12 pb-16 sm:px-10 lg:px-14 xl:px-[72px]">
      <p className="text-sm font-bold tracking-[.17em] text-wine uppercase">The analysis studio</p>
      <h1 className="mt-3 font-editorial text-[clamp(2.45rem,5vw,4.15rem)] leading-[1.08] tracking-[-.047em]">
        {gameInfo ? <>{gameInfo.title}. <em className="font-normal text-wine">Play the finish.</em></>
          : <>Compose it. Play it. <em className="font-normal text-wine">Rate the mate.</em></>}
      </h1>
      <p className="mt-4 max-w-2xl leading-7 text-clay">
        {gameInfo
          ? 'The full game is on the board, one move before mate. Step through it, branch into your own analysis variation, and verify the finish with Stockfish Lite in your browser.'
          : 'A professional board for mating positions: build any position, play the sequence move by move, verify it with Stockfish Lite in your browser, and get the Mate Beauty Index with its full breakdown.'}
      </p>
      {replayLoading && <p role="status" className="mt-4 text-sm font-bold text-wine">Loading the game...</p>}

      <div className="mt-9 grid gap-8 lg:grid-cols-[minmax(0,640px)_1fr] lg:gap-12">
        <div>
          <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Board mode">
            <button type="button" aria-pressed={mode === 'play'} onClick={() => { if (mode === 'setup') applySetup(); }} className={mode === 'play' ? primary : secondary}>Play mode</button>
            <button type="button" aria-pressed={mode === 'setup'} onClick={enterSetup} className={mode === 'setup' ? primary : secondary}>Setup mode</button>
            <button type="button" onClick={() => setFlip(!flip)} aria-pressed={flip} className={secondary}>Flip board</button>
            <span role="status" className="ml-auto text-sm font-bold text-clay">{mode === 'setup' ? 'Composing position' : status}</span>
          </div>

          {inVariation && mode === 'play' && (
            <div className="mb-3 flex flex-wrap items-center gap-3 border border-wine bg-[#f6efe0] px-3 py-2">
              <span className="text-sm font-bold tracking-[.12em] text-wine uppercase">Analysis variation</span>
              <span className="text-sm text-clay">You branched off the game line. It is preserved.</span>
              <button type="button" className={`${secondary} ml-auto`} onClick={returnToGame}>Return to game</button>
            </div>
          )}

          <div className="flex gap-3">
            <div className="hidden w-4 flex-col overflow-hidden border border-[#6c554a] sm:flex" aria-hidden="true">
              <div className="bg-[#f3e9d2] transition-all duration-500" style={{ height: `${100 - evalShare}%` }} />
              <div className="grow bg-[#272223]" />
            </div>
            <div className="relative grow border border-[#6c554a] bg-[#342927] p-2 shadow-[0_18px_40px_#2a1c1240]">
              <InteractiveBoard
                squares={squares}
                flip={flip}
                mode={mode}
                turn={mode === 'setup' ? setupTurn : (game?.turn() ?? 'w')}
                selected={selected}
                legalTargets={legalTargets}
                lastMove={lastMove}
                onSelect={setSelected}
                onMove={playMove}
                onSetupSquare={onSetupSquare}
              />
            </div>
          </div>

          {mode === 'setup' && (
            <div className="mt-4 border border-rule bg-[#f6efe0] p-4">
              <p className="text-sm font-bold">Piece palette</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {palette.map((piece) => (
                  <button key={piece} type="button" aria-pressed={brush === piece} aria-label={`Place ${piece}`}
                    onClick={() => setBrush(piece)}
                    className={`grid size-11 place-items-center border ${brush === piece ? 'border-wine bg-[#e9dcc3]' : 'border-rule bg-[#fbf6ea]'}`}>
                    <Piece piece={piece} className="size-9" />
                  </button>
                ))}
                <button type="button" aria-pressed={brush === 'erase'} onClick={() => setBrush('erase')}
                  className={`min-h-11 border px-3 text-sm font-bold ${brush === 'erase' ? 'border-wine bg-[#e9dcc3]' : 'border-rule bg-[#fbf6ea]'}`}>Erase</button>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-4 text-sm">
                <label className="flex items-center gap-2 font-bold">To move
                  <select value={setupTurn} onChange={(e) => setSetupTurn(e.target.value as 'w' | 'b')} className="min-h-11 border border-[#a69a8d] bg-[#fbf6ea] px-2">
                    <option value="w">White</option><option value="b">Black</option>
                  </select>
                </label>
                <fieldset className="flex items-center gap-3">
                  <legend className="float-left mr-2 font-bold">Castling</legend>
                  {['K', 'Q', 'k', 'q'].map((right) => (
                    <label key={right} className="flex min-h-11 items-center gap-1.5">
                      <input type="checkbox" checked={setupCastling.includes(right)}
                        onChange={(e) => setSetupCastling((current) => e.target.checked
                          ? ['K', 'Q', 'k', 'q'].filter((r) => current.includes(r) || r === right).join('')
                          : current.replace(right, ''))} />
                      {right}
                    </label>
                  ))}
                </fieldset>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={secondary} onClick={() => setSetupSquares(Array<string>(64).fill(''))}>Clear board</button>
                <button type="button" className={secondary} onClick={() => { setSetupSquares(squaresOf(START_FEN)); setSetupTurn('w'); setSetupCastling('KQkq'); }}>Start position</button>
                <button type="button" className={primary} onClick={applySetup}>Use this position</button>
              </div>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button type="button" className={secondary} disabled={cursor <= minCursor} onClick={() => goTo(minCursor)} aria-label={inVariation ? 'Go to start of variation' : 'Go to start'}>|‹</button>
            <button type="button" className={secondary} disabled={cursor <= minCursor} onClick={() => goTo(cursor - 1)} aria-label="Previous move">‹</button>
            <button type="button" className={secondary} disabled={cursor >= moves.length} onClick={() => goTo(cursor + 1)} aria-label="Next move">›</button>
            <button type="button" className={secondary} disabled={cursor >= moves.length} onClick={() => goTo(moves.length)} aria-label="Go to end">›|</button>
            <span className="text-sm text-clay" role="status">
              {moves.length
                ? `${inVariation ? 'Variation' : 'Move'} ${cursor - minCursor} of ${moves.length - minCursor}${cursor > minCursor ? `: ${sansOf(baseFen, moves)[cursor - 1] ?? ''}` : ''}`
                : 'No moves played yet. Drag or click a piece.'}
            </span>
          </div>
          <p className="mt-2 text-xs text-clay">Keyboard: ← → step through moves, Home and End jump to the start and finish. Drag pieces, or click a piece then its destination.</p>
          {note && <p role="status" className="mt-3 border border-rule bg-[#f6efe0] px-3 py-2 text-sm leading-6">{note}</p>}
        </div>

        <div className="min-w-0 space-y-6">
          {gameInfo && (
            <section aria-labelledby="game-header-title" className="border-t-2 border-wine bg-[#f6efe0] p-5 sm:p-6">
              <p className="text-sm font-bold tracking-[.17em] text-wine uppercase">
                {gameInfo.sourceLabel ?? 'Game'}{gameInfo.published !== undefined
                  ? gameInfo.published ? ' · Published' : ' · Private' : ''}
              </p>
              <h2 id="game-header-title" className="mt-2 font-editorial text-3xl leading-tight">
                {gameInfo.white}{gameInfo.whiteRating ? <span className="text-xl text-clay"> ({gameInfo.whiteRating})</span> : ''}
                <span className="text-wine"> vs </span>
                {gameInfo.black}{gameInfo.blackRating ? <span className="text-xl text-clay"> ({gameInfo.blackRating})</span> : ''}
              </h2>
              <p className="mt-2 text-sm leading-6 text-clay">
                {[gameInfo.event, gameInfo.date].filter(Boolean).join(' · ')}
                {gameInfo.patterns?.length ? ` · ${gameInfo.patterns.join(', ')}` : ''}
              </p>
              {gameInfo.mbi !== undefined && (
                <p className="mt-3 font-editorial text-5xl leading-none text-wine">
                  {Math.round(gameInfo.mbi)} <span className="text-lg">MBI</span>
                </p>
              )}
              {gameInfo.note && <p className="mt-3 leading-7 text-clay">{gameInfo.note}</p>}
              {gameInfo.provenance && <p className="mt-2 text-xs leading-5 text-clay">{gameInfo.provenance}</p>}
              {gameInfo.sourceUrl && (
                <a href={gameInfo.sourceUrl} target="_blank" rel="noreferrer" className={`${secondary} mt-4`}>
                  Original game
                </a>
              )}
            </section>
          )}

          {mainSans.length > 0 && (
            <section aria-labelledby="move-list-title" className="border border-rule bg-[#f6efe0] p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id="move-list-title" className="font-editorial text-2xl">Moves</h2>
                <button type="button" className={secondary} onClick={() => void copyText(fullPgn(), 'PGN')}>
                  Copy PGN
                </button>
              </div>
              <div className="mt-3 max-h-80 overflow-y-auto border-y border-rule">
                <table className="w-full border-collapse">
                  <caption className="sr-only">Game moves. Select a move to jump to that position.</caption>
                  <tbody>
                    {moveRows.map((row) => (
                      <tr key={row.number} className="border-b border-rule/60 last:border-b-0">
                        <th scope="row" className="w-12 px-2 py-1 text-left text-sm font-normal text-clay tabular-nums">{row.number}.</th>
                        <td className="w-[calc(50%-24px)] p-0">{moveCell(row.whitePly)}</td>
                        <td className="w-[calc(50%-24px)] p-0">{moveCell(row.blackPly)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {inVariation && (
                <div className="mt-4 border border-wine bg-[#fbf6ea] p-3">
                  <p className="text-sm font-bold tracking-[.12em] text-wine uppercase">Analysis variation</p>
                  <p className="mt-2 flex flex-wrap gap-1">
                    {variationSans.map((san, i) => {
                      const ply = branchPly + i;
                      const isCurrent = cursor === ply + 1;
                      return (
                        <button
                          key={ply}
                          type="button"
                          onClick={() => goTo(ply + 1)}
                          aria-current={isCurrent ? 'true' : undefined}
                          className={`min-h-9 px-2 py-1 text-sm tabular-nums ${isCurrent ? 'bg-wine font-bold text-paper' : 'hover:bg-[#e9dcc3] hover:text-wine'}`}
                        >
                          {san}
                        </button>
                      );
                    })}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" className={secondary} disabled={cursor <= minCursor} onClick={() => goTo(cursor - 1)}>Undo</button>
                    <button type="button" className={secondary} disabled={cursor >= moves.length} onClick={() => goTo(cursor + 1)}>Redo</button>
                    <button type="button" className={primary} onClick={returnToGame}>Return to game</button>
                  </div>
                </div>
              )}

              <details className="mt-4">
                <summary className="min-h-11 cursor-pointer py-2 text-sm font-bold text-wine">
                  Read the full PGN
                </summary>
                <pre className="mt-1 max-h-72 overflow-auto border border-rule bg-[#fbf6ea] p-3 font-mono text-xs leading-6 whitespace-pre-wrap">{fullPgn()}</pre>
              </details>
            </section>
          )}

          <section aria-labelledby="rate-title" className="border-t-2 border-wine bg-[#f6efe0] p-5 sm:p-6">
            <h2 id="rate-title" className="font-editorial text-3xl">Mate Beauty Index</h2>
            <p className="mt-2 text-sm leading-6 text-clay">
              Play a sequence that ends in checkmate for a full MBI analysis, or
              rate a final mating position as a studio estimate.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" className={primary} disabled={busy} onClick={() => void rateMate()}>
                {busy ? 'Rating...' : 'Rate this mate'}
              </button>
              <button type="button" className={secondary} onClick={() => void engineCheck()}>
                {engine.status === 'loading' ? 'Stockfish thinking...' : 'Verify with Stockfish'}
              </button>
            </div>
            {analysisNote && <p role="status" className="mt-3 text-sm leading-6 font-bold text-wine">{analysisNote}</p>}
            {analysis && (
              <div className="mt-4">
                <p className="font-editorial text-6xl leading-none text-wine">
                  {scoreOf(analysis)} <span className="text-xl">MBI</span>
                </p>
                {analysis.pattern && <p className="mt-2 text-sm text-clay">{analysis.pattern}{analysis.move ? ` · ${analysis.move}` : ''}</p>}
                <ul className="mt-4 space-y-3" aria-label="MBI breakdown">
                  {dimensions.map((dimension, i) => (
                    <li key={dimension.name} className="grid grid-cols-[minmax(110px,1fr)_1fr_30px] items-center gap-3 text-sm">
                      <span>{dimension.name}</span>
                      <span className="h-1 bg-rule" aria-hidden="true">
                        <span className="block h-full bg-wine transition-all duration-500" style={{ width: `${Math.max(0, Math.min(100, Math.round(analysis.ratings[i])))}%` }} />
                      </span>
                      <span className="text-right font-bold tabular-nums">{Math.round(analysis.ratings[i])}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {engine.status !== 'idle' && (
              <div className="mt-5 border-t border-rule pt-4" aria-live="polite">
                <p className="text-sm font-bold tracking-[.14em] text-wine uppercase">Stockfish Lite, in your browser</p>
                <p className="mt-2 text-sm leading-6">{engine.note}</p>
                {engine.result?.line && (
                  <ul className="mt-2 space-y-1.5 text-sm leading-6 text-clay">
                    <li>Evaluation: {evalMate !== null
                      ? (evalMate > 0 ? `mate in ${evalMate} for White` : `mate in ${Math.abs(evalMate)} for Black`)
                      : evalCp !== null ? `${(evalCp / 100).toFixed(2)} pawns for White` : 'not available'}
                      {' '}at depth {engine.result.line.depth}.</li>
                    {bestLineSan && <li>Best line: <span className="font-bold text-ink">{bestLineSan}</span></li>}
                    {engine.onlyMoves !== null && (
                      <li>{engine.onlyMoves === 1
                        ? 'Only one move keeps the forced mate. An only-move mate earns extra beauty.'
                        : `${engine.onlyMoves} different moves keep a forced mate here.`}</li>
                    )}
                    {engine.sacrificeNote && <li>{engine.sacrificeNote}</li>}
                  </ul>
                )}
                <p className="mt-3 text-xs leading-5 text-clay">
                  Engine: Stockfish 19 Lite, free software under the{' '}
                  <a className="font-bold text-wine underline underline-offset-4" href="/stockfish/LICENSE.txt" target="_blank" rel="noreferrer">GPLv3</a>.
                  Source: <a className="font-bold text-wine underline underline-offset-4" href="https://github.com/nmrugg/stockfish.js" target="_blank" rel="noreferrer">stockfish.js</a>{' '}
                  and <a className="font-bold text-wine underline underline-offset-4" href="https://github.com/official-stockfish/Stockfish" target="_blank" rel="noreferrer">Stockfish</a>.
                  It runs only on this page, on your device.
                </p>
              </div>
            )}
          </section>

          <section aria-labelledby="position-tools" className="border border-rule bg-[#f6efe0] p-5 sm:p-6">
            <h2 id="position-tools" className="font-editorial text-2xl">Position tools</h2>
            <label htmlFor="analyzer-fen" className="mt-4 block text-sm font-bold">Load FEN</label>
            <div className="mt-1.5 flex flex-wrap gap-2">
              <input id="analyzer-fen" value={fenInput} onChange={(e) => setFenInput(e.target.value)} spellCheck={false}
                placeholder="Paste a FEN" className={`${field} min-w-0 flex-auto`} />
              <button type="button" className={secondary} onClick={() => { if (loadPosition(fenInput.trim())) setMode('play'); }}>Load</button>
            </div>
            <label htmlFor="analyzer-pgn" className="mt-4 block text-sm font-bold">Load PGN</label>
            <textarea id="analyzer-pgn" rows={4} value={pgnInput} onChange={(e) => setPgnInput(e.target.value)} spellCheck={false}
              placeholder={'[Result "1-0"]\n\n1. e4 e5 ...'} className={`${field} mt-1.5 resize-y`} />
            <button type="button" className={`${secondary} mt-2`} onClick={() => {
              try {
                const parsed = parsePgn(pgnInput);
                const info: GameInfo = {
                  title: parsed.headers.Event || 'Loaded game',
                  white: parsed.headers.White || 'White',
                  black: parsed.headers.Black || 'Black',
                  event: parsed.headers.Event,
                  date: parsed.headers.Date,
                  headers: parsed.headers,
                };
                if (loadPosition(parsed.baseFen, parsed.ucis, info)) {
                  setMode('play');
                  setNote(`PGN loaded: ${parsed.ucis.length} moves. Step through it, branch into a variation, then rate the mate.`);
                }
              } catch {
                setNote('That PGN could not be read. Check the moves and try again.');
              }
            }}>Load PGN</button>
            <div className="mt-5 flex flex-wrap gap-2 border-t border-rule pt-4">
              <button type="button" className={secondary} onClick={() => void copyText(currentFen, 'FEN')}>Copy FEN</button>
              <button type="button" className={secondary} disabled={!mainMoves.length} onClick={() => void copyText(fullPgn(), 'PGN')}>Copy PGN</button>
              <button type="button" className={secondary} onClick={shareLink}>Copy share link</button>
              <button type="button" className={secondary} onClick={() => { loadPosition(START_FEN); setMode('play'); }}>New game</button>
            </div>
            <p className="mt-3 font-mono text-xs break-all text-clay">{fen}</p>
          </section>
        </div>
      </div>
    </div>
  );
}
