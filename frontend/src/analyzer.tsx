import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import type { Square } from 'chess.js';
import { checkmate, dimensions, scoreOf } from './chess';
import type { Position } from './chess';
import { Piece } from './board';
import { analyzeWithStockfish } from './stockfish';
import type { EngineResult } from './stockfish';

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

type EngineInsight = {
  status: 'idle' | 'loading' | 'done' | 'error';
  note: string;
  result: EngineResult | null;
  onlyMoves: number | null;
  sacrificeNote: string;
};

export default function AnalyzerPage({ apiBase }: { apiBase: string }) {
  const [mode, setMode] = useState<'play' | 'setup'>('play');
  const [fen, setFen] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('fen') || START_FEN;
  });
  const [moves, setMoves] = useState<string[]>(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('moves') ?? '').split(',').filter(Boolean);
  });
  const [cursor, setCursor] = useState<number>(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('moves') ?? '').split(',').filter(Boolean).length;
  });
  const [baseFen, setBaseFen] = useState(fen);
  const [flip, setFlip] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [brush, setBrush] = useState<string>('Q');
  const [setupSquares, setSetupSquares] = useState<string[]>(() => squaresOf(fen));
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
  const dragFrom = useRef<string | null>(null);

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
    if (mode !== 'play' || !selected || !game) return new Set<string>();
    return new Set(game.moves({ square: selected as Square, verbose: true }).map((m) => m.to));
  }, [mode, selected, game]);
  const lastMove = cursor > 0 ? moves[cursor - 1] : null;
  const status = game
    ? game.isCheckmate() ? `Checkmate. ${game.turn() === 'w' ? 'Black' : 'White'} wins.`
      : game.isStalemate() ? 'Stalemate.'
        : game.isDraw() ? 'Draw.'
          : `${game.turn() === 'w' ? 'White' : 'Black'} to move${game.inCheck() ? ', in check' : ''}.`
    : 'Position could not be loaded.';

  useEffect(() => { setFen(currentFen); }, [currentFen]);

  function loadPosition(nextFen: string, nextMoves: string[] = []) {
    const error = legalityError(nextFen);
    if (error) { setNote(error); return false; }
    setBaseFen(nextFen);
    setMoves(nextMoves);
    setCursor(nextMoves.length);
    setSelected(null);
    setAnalysis(null);
    setAnalysisNote('');
    setEngine({ status: 'idle', note: '', result: null, onlyMoves: null, sacrificeNote: '' });
    setNote('');
    return true;
  }

  function playMove(from: string, to: string) {
    if (!game) return;
    const trial = new Chess(game.fen());
    let move;
    try {
      move = trial.move({ from, to, promotion: 'q' });
    } catch {
      setNote('That move is not legal in this position.');
      return;
    }
    const uci = `${move.from}${move.to}${move.promotion ?? ''}`;
    const next = [...moves.slice(0, cursor), uci];
    setMoves(next);
    setCursor(next.length);
    setSelected(null);
    setNote(trial.isCheckmate() ? 'Checkmate on the board. Rate it below.' : '');
  }

  function onSquare(square: string) {
    if (mode === 'setup') {
      const index = (8 - Number(square[1])) * 8 + files.indexOf(square[0]);
      setSetupSquares((current) => {
        const next = [...current];
        next[index] = brush === 'erase' ? '' : (next[index] === brush ? '' : brush);
        return next;
      });
      return;
    }
    if (!game) return;
    const piece = game.get(square as Square);
    if (selected && legalTargets.has(square)) { playMove(selected, square); return; }
    if (piece && piece.color === game.turn()) { setSelected(square); return; }
    setSelected(null);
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

  function pgnOf(): string {
    if (!game) return '';
    const replay = new Chess(baseFen);
    const sans: string[] = [];
    for (const uci of moves) {
      const move = replay.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] ?? 'q' });
      sans.push(move.san);
    }
    const startMove = Number(baseFen.split(/\s+/)[5] ?? 1);
    const blackFirst = baseFen.split(/\s+/)[1] === 'b';
    let pgn = '';
    sans.forEach((san, i) => {
      const moveNo = startMove + Math.floor((i + (blackFirst ? 1 : 0)) / 2);
      if (i === 0 && blackFirst) pgn += `${moveNo}... ${san} `;
      else if ((i + (blackFirst ? 1 : 0)) % 2 === 0) pgn += `${moveNo}. ${san} `;
      else pgn += `${san} `;
    });
    return pgn.trim();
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
    const params = new URLSearchParams({ fen: baseFen });
    if (moves.length) params.set('moves', moves.join(','));
    void copyText(`${window.location.origin}/analyze?${params.toString()}`, 'Share link');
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
          body: JSON.stringify({ pgn: headers + pgnOf() }),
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
            title: 'Your composed mate',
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

  return (
    <div className="mx-auto w-full max-w-[1440px] px-6 pt-12 pb-16 sm:px-10 lg:px-14 xl:px-[72px]">
      <p className="text-sm font-bold tracking-[.17em] text-wine uppercase">The analysis studio</p>
      <h1 className="mt-3 font-editorial text-[clamp(2.45rem,5vw,4.15rem)] leading-[1.08] tracking-[-.047em]">
        Compose it. Play it. <em className="font-normal text-wine">Rate the mate.</em>
      </h1>
      <p className="mt-4 max-w-2xl leading-7 text-clay">
        A professional board for mating positions: build any position, play the
        sequence move by move, verify it with Stockfish Lite in your browser,
        and get the Mate Beauty Index with its full breakdown.
      </p>

      <div className="mt-9 grid gap-8 lg:grid-cols-[minmax(0,640px)_1fr] lg:gap-12">
        <div>
          <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Board mode">
            <button type="button" aria-pressed={mode === 'play'} onClick={() => { if (mode === 'setup') applySetup(); }} className={mode === 'play' ? primary : secondary}>Play mode</button>
            <button type="button" aria-pressed={mode === 'setup'} onClick={enterSetup} className={mode === 'setup' ? primary : secondary}>Setup mode</button>
            <button type="button" onClick={() => setFlip(!flip)} aria-pressed={flip} className={secondary}>Flip board</button>
            <span role="status" className="ml-auto text-sm font-bold text-clay">{mode === 'setup' ? 'Composing position' : status}</span>
          </div>

          <div className="flex gap-3">
            <div className="hidden w-4 flex-col overflow-hidden border border-[#6c554a] sm:flex" aria-hidden="true">
              <div className="bg-[#f3e9d2] transition-all duration-500" style={{ height: `${100 - evalShare}%` }} />
              <div className="grow bg-[#272223]" />
            </div>
            <div className="relative grow border border-[#6c554a] bg-[#342927] p-2 shadow-[0_18px_40px_#2a1c1240]">
              <div className="relative grid aspect-square w-full grid-cols-8 grid-rows-8 overflow-hidden" role="grid" aria-label="Interactive chessboard">
                {Array.from({ length: 64 }, (_, display) => {
                  const index = flip ? 63 - display : display;
                  const row = Math.floor(index / 8);
                  const col = index % 8;
                  const square = `${files[col]}${8 - row}`;
                  const light = (row + col) % 2 === 0;
                  const isSelected = selected === square;
                  const isTarget = legalTargets.has(square);
                  const isLast = lastMove !== null && mode === 'play'
                    && (lastMove.slice(0, 2) === square || lastMove.slice(2, 4) === square);
                  const bg = isSelected ? 'bg-[#b96e77]' : isLast ? 'bg-[#c99a7c]'
                    : light ? 'bg-[#e4cfb4]' : 'bg-[#9d7e70]';
                  return (
                    <button
                      key={display}
                      type="button"
                      role="gridcell"
                      aria-label={`${square}${squares[index] ? `, ${squares[index]}` : ''}`}
                      onClick={() => onSquare(square)}
                      draggable={mode === 'play' && Boolean(squares[index])}
                      onDragStart={() => { dragFrom.current = square; setSelected(square); }}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={(event) => {
                        event.preventDefault();
                        if (dragFrom.current && dragFrom.current !== square) playMove(dragFrom.current, square);
                        dragFrom.current = null;
                      }}
                      className={`relative flex min-w-0 touch-manipulation items-center justify-center ${bg}`}
                    >
                      {squares[index] && <Piece piece={squares[index]} className="pointer-events-none size-[92%] drop-shadow-[0_1px_0_#42271c55]" />}
                      {isTarget && <span aria-hidden="true" className="absolute size-[26%] rounded-full bg-wine/55" />}
                      {display % 8 === 0 && <span aria-hidden="true" className="absolute top-[2px] left-[3px] text-xs leading-none font-bold text-[#382922]">{8 - row}</span>}
                      {display >= 56 && <span aria-hidden="true" className="absolute right-[3px] bottom-[2px] text-xs leading-none font-bold text-[#382922]">{files[col]}</span>}
                    </button>
                  );
                })}
                {lastMove && mode === 'play' && (
                  <svg aria-hidden="true" viewBox="0 0 8 8" className="pointer-events-none absolute inset-2 h-[calc(100%-1rem)] w-[calc(100%-1rem)]">
                    {(() => {
                      const pos = (sq: string) => {
                        let x = files.indexOf(sq[0]) + 0.5;
                        let y = 8 - Number(sq[1]) + 0.5;
                        if (flip) { x = 8 - x; y = 8 - y; }
                        return [x, y] as const;
                      };
                      const [x1, y1] = pos(lastMove.slice(0, 2));
                      const [x2, y2] = pos(lastMove.slice(2, 4));
                      return <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#792c3e" strokeWidth="0.14" strokeLinecap="round" opacity="0.75" markerEnd="url(#arrowhead)" />;
                    })()}
                    <defs><marker id="arrowhead" markerWidth="4" markerHeight="4" refX="2" refY="2" orient="auto"><path d="M0 0 L4 2 L0 4 Z" fill="#792c3e" opacity="0.85" /></marker></defs>
                  </svg>
                )}
              </div>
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
            <button type="button" className={secondary} disabled={cursor === 0} onClick={() => setCursor(0)} aria-label="Go to start">|‹</button>
            <button type="button" className={secondary} disabled={cursor === 0} onClick={() => setCursor(cursor - 1)} aria-label="Previous move">‹</button>
            <button type="button" className={secondary} disabled={cursor >= moves.length} onClick={() => setCursor(cursor + 1)} aria-label="Next move">›</button>
            <button type="button" className={secondary} disabled={cursor >= moves.length} onClick={() => setCursor(moves.length)} aria-label="Go to end">›|</button>
            <span className="text-sm text-clay" role="status">
              {moves.length ? `Move ${cursor} of ${moves.length}: ${pgnOf()}` : 'No moves played yet. Click or drag a piece.'}
            </span>
          </div>
          {note && <p role="status" className="mt-3 border border-rule bg-[#f6efe0] px-3 py-2 text-sm leading-6">{note}</p>}
        </div>

        <div className="min-w-0 space-y-6">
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
                const loaded = new Chess();
                loaded.loadPgn(pgnInput);
                const history = loaded.history({ verbose: true });
                const startFen = loaded.header().FEN || START_FEN;
                if (loadPosition(startFen, history.map((m) => `${m.from}${m.to}${m.promotion ?? ''}`))) {
                  setMode('play');
                  setNote(`PGN loaded: ${history.length} moves. Step through it, then rate the mate.`);
                }
              } catch {
                setNote('That PGN could not be read. Check the moves and try again.');
              }
            }}>Load PGN</button>
            <div className="mt-5 flex flex-wrap gap-2 border-t border-rule pt-4">
              <button type="button" className={secondary} onClick={() => void copyText(currentFen, 'FEN')}>Copy FEN</button>
              <button type="button" className={secondary} disabled={!moves.length} onClick={() => void copyText(pgnOf(), 'PGN')}>Copy PGN</button>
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
