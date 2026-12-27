import { useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { decodeFen } from './chess';

const files = 'abcdefgh';

const shapes: Record<string, ReactNode> = {
  k: <><path d="M22.5 13V3m-4 4h8" fill="none"/><path d="M22.5 24s-5-7-4-11c.8-3.7 7.2-3.7 8 0 1 4-4 11-4 11Z"/><path d="M11 30c-4-3-5.7-9-2.4-12.1 4.9-4.7 11.2.2 13.9 5.4 2.7-5.2 9-10.1 13.9-5.4C39.7 21 38 27 34 30v8c-6.5 3.8-16.5 3.8-23 0Z"/><path d="M11 30c6-3 17-3 23 0m-23 4c6-2.6 17-2.6 23 0m-23 4c6-2 17-2 23 0" className="stroke-(--detail)" fill="none"/></>,
  q: <><path d="m8 16 4 14v8c4.5 4 16.5 4 21 0v-8l4-14-8 8-1-11-5.5 11L17 13l-1 11Z"/><circle cx="7.5" cy="13" r="2.6"/><circle cx="17" cy="10.5" r="2.6"/><circle cx="28" cy="10.5" r="2.6"/><circle cx="37.5" cy="13" r="2.6"/><path d="M12 30c5.5-2.5 15.5-2.5 21 0m-21 4c5.5-2.1 15.5-2.1 21 0m-21 4c5.5-2.1 15.5-2.1 21 0" className="stroke-(--detail)" fill="none"/></>,
  r: <><path d="M9 39v-4l3-3v-4l3-3V17l-4-3V7h6v4h3V7h5v4h3V7h6v7l-4 3v8l3 3v4l3 3v4Z"/><path d="M11 14h23m-19 3h15m-15 8h15m-18 3h21m-21 4h21M9 35h27" className="stroke-(--detail)" fill="none"/></>,
  b: <><path d="M10 38c-2-1.5.5-4.5 4-5.5 2-1 4.5-1 6-4h5c1.5 3 4 3 6 4 3.5 1 6 4 4 5.5-2.5 2-7.5.5-12.5.5S12.5 40 10 38Z"/><path d="M17 29c-1.5-1-2-3-1-5-5.5-4-4-9.8 6.5-16 10.5 6.2 12 12 6.5 16 1 2 .5 4-1 5Z"/><circle cx="22.5" cy="6.5" r="2.5"/><path d="m23 13-4 8m1-4 6 3m-10 4h13m-12 5h11m-14 5.5c5-1.5 12-1.5 17 0" className="stroke-(--detail)" fill="none"/></>,
  n: <><path d="M11 39c0-6.8 2.5-11.3 9-16-3 1.6-5.4 2.3-8.2 1.4l-3 1L6 21l4-4.3 2.3-4.4 4-3.3 1.7-5 3.2 4.6 3.5-2.8 1.2 3.5C34 11 38.4 20 37 39Z"/><path d="M22 10c7 2.5 12 10 11 25M10 21l1.3-1.2m5.2-3.8 1.5-1.1M12 35h24" className="stroke-(--detail)" fill="none" strokeWidth="1.8"/></>,
  p: <><path d="M22.5 9a5.3 5.3 0 0 1 3.4 9.4 7.5 7.5 0 0 1 2.7 10.5c4.2 2.3 6 5.5 6 9.1H10.4c0-3.6 1.8-6.8 6-9.1a7.5 7.5 0 0 1 2.7-10.5A5.3 5.3 0 0 1 22.5 9Z"/><path d="M16 29h13m-17 6h21" className="stroke-(--detail)" fill="none"/></>,
};

export function Piece({ piece, className = 'h-full w-full' }: { piece: string; className?: string }) {
  const white = piece === piece.toUpperCase();
  return <svg viewBox="0 0 45 45" aria-hidden="true" className={`${className} ${white ? '[--detail:#624b42]' : '[--detail:#bcab99]'}`} fill={white ? '#fff6e6' : '#272223'} stroke={white ? '#302524' : '#211a1b'} strokeWidth="1.55" strokeLinejoin="round" strokeLinecap="round">{shapes[piece.toLowerCase()]}</svg>;
}

export function Board({ fen, marks = [], coordinates = false, label, flip = false }: { fen: string; marks?: string[]; coordinates?: boolean; label: string; flip?: boolean }) {
  const squares = decodeFen(fen)?.squares ?? Array<string>(64).fill('');
  return <div role="img" aria-label={label} className="relative grid aspect-square w-full grid-cols-8 grid-rows-8 overflow-hidden">
    {Array.from({ length: 64 }, (_, display) => {
      const index = flip ? 63 - display : display;
      const row = Math.floor(index / 8);
      const col = index % 8;
      const rank = 8 - row;
      const tag = marks.indexOf(`${files[col]}${rank}`);
      const light = (row + col) % 2 === 0;
      const square = tag >= 0 ? 'bg-(--board-mark)' : light ? 'bg-(--board-light)' : 'bg-(--board-dark)';
      return <div aria-hidden="true" key={display} className={`relative flex min-w-0 items-center justify-center ${square}`}>
        {squares[index] && <Piece piece={squares[index]} className="size-[92%] drop-shadow-[0_1px_0_#42271c55]" />}
        {coordinates && display % 8 === 0 && <span className={`absolute top-[2px] left-[3px] text-xs leading-none font-bold ${light ? 'text-[#382922]' : 'text-[#f3ead9]'}`}>{rank}</span>}
        {coordinates && display >= 56 && <span className={`absolute right-[3px] bottom-[2px] text-xs leading-none font-bold ${light ? 'text-[#382922]' : 'text-[#f3ead9]'}`}>{files[col]}</span>}
      </div>;
    })}
  </div>;
}


export type LegalTarget = { capture: boolean; promotion: boolean };

type DragState = {
  from: string;
  piece: string;
  pointerId: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  active: boolean;
  over: string | null;
};

// Interactive board driven by Pointer Events (mouse, touch, pen):
// - press a piece and drag: the piece follows the pointer, legal squares
//   show dots (quiet moves) or rings (captures), release to drop.
// - click-click also works: click a piece, then click its destination.
// - pawn promotion opens a picker instead of auto-queening.
// - touch-action: none keeps touch drags from scrolling the page.
// In setup mode every press reports the square so the caller can place
// or remove pieces with its brush.
export function InteractiveBoard({
  squares,
  flip,
  mode,
  turn,
  selected,
  legalTargets,
  lastMove,
  onSelect,
  onMove,
  onSetupSquare,
}: {
  squares: string[];
  flip: boolean;
  mode: 'play' | 'setup';
  turn: 'w' | 'b';
  selected: string | null;
  legalTargets: Map<string, LegalTarget>;
  lastMove: string | null;
  onSelect: (square: string | null) => void;
  onMove: (from: string, to: string, promotion?: string) => void;
  onSetupSquare: (square: string) => void;
}) {
  const boardRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const handledClickAt = useRef(0);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null);

  const squareAt = (clientX: number, clientY: number): string | null => {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const col = Math.floor(((clientX - rect.left) / rect.width) * 8);
    const row = Math.floor(((clientY - rect.top) / rect.height) * 8);
    if (col < 0 || col > 7 || row < 0 || row > 7) return null;
    const display = row * 8 + col;
    const index = flip ? 63 - display : display;
    return `${files[index % 8]}${8 - Math.floor(index / 8)}`;
  };

  const pieceAt = (square: string) => squares[(8 - Number(square[1])) * 8 + files.indexOf(square[0])] ?? '';
  const ownPiece = (square: string) => {
    const piece = pieceAt(square);
    return piece !== '' && (turn === 'w') === (piece === piece.toUpperCase());
  };

  const attemptMove = (from: string, to: string) => {
    if (legalTargets.get(to)?.promotion) {
      setPromotion({ from, to });
      return;
    }
    onMove(from, to);
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (promotion) return;
    const square = squareAt(event.clientX, event.clientY);
    if (!square) return;
    handledClickAt.current = Date.now();
    if (mode === 'setup') {
      onSetupSquare(square);
      return;
    }
    boardRef.current?.setPointerCapture(event.pointerId);
    if (selected && selected !== square && legalTargets.has(square)) {
      // Second click of a click-click move (or a press on the target).
      dragRef.current = null;
      setDrag(null);
      attemptMove(selected, square);
      return;
    }
    if (ownPiece(square)) {
      onSelect(square);
      const next: DragState = {
        from: square, piece: pieceAt(square), pointerId: event.pointerId,
        startX: event.clientX, startY: event.clientY,
        x: event.clientX, y: event.clientY, active: false, over: square,
      };
      dragRef.current = next;
      setDrag(next);
    } else if (selected !== square) {
      onSelect(null);
    }
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = dragRef.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const moved = Math.hypot(event.clientX - current.startX, event.clientY - current.startY);
    const next: DragState = {
      ...current,
      x: event.clientX, y: event.clientY,
      active: current.active || moved > 6,
      over: squareAt(event.clientX, event.clientY),
    };
    dragRef.current = next;
    setDrag(next);
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    handledClickAt.current = Date.now();
    const current = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (!current || current.pointerId !== event.pointerId || !current.active) return;
    const target = squareAt(event.clientX, event.clientY);
    if (target && target !== current.from && legalTargets.has(target)) {
      attemptMove(current.from, target);
    }
    // Illegal drop: the piece snaps back and stays selected, so the
    // player can still click a destination.
  };

  const onSquareClick = (square: string) => {
    // Pointer input already handled this press; only keyboard activation
    // (Enter/Space on a focused square) should reach here.
    if (Date.now() - handledClickAt.current < 600) return;
    if (promotion) return;
    if (mode === 'setup') { onSetupSquare(square); return; }
    if (selected && selected !== square && legalTargets.has(square)) {
      attemptMove(selected, square);
    } else if (ownPiece(square)) {
      onSelect(square);
    } else {
      onSelect(null);
    }
  };

  const boardRect = boardRef.current?.getBoundingClientRect();
  const squareSize = boardRect ? boardRect.width / 8 : 0;

  return (
    <div
      ref={boardRef}
      role="grid"
      aria-label="Interactive chessboard"
      className="relative grid aspect-square w-full touch-none grid-cols-8 grid-rows-8 overflow-hidden select-none"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { dragRef.current = null; setDrag(null); }}
    >
      {Array.from({ length: 64 }, (_, display) => {
        const index = flip ? 63 - display : display;
        const row = Math.floor(index / 8);
        const col = index % 8;
        const square = `${files[col]}${8 - row}`;
        const light = (row + col) % 2 === 0;
        const target = mode === 'play' ? legalTargets.get(square) : undefined;
        const isSelected = mode === 'play' && selected === square;
        const isLast = mode === 'play' && lastMove !== null
          && (lastMove.slice(0, 2) === square || lastMove.slice(2, 4) === square);
        const isDragOver = drag?.active && drag.over === square && drag.from !== square;
        const bg = isSelected ? 'bg-[#b96e77]'
          : isDragOver ? (target ? 'bg-[#a85768]' : 'bg-[#c4a189]')
          : isLast ? 'bg-[#c99a7c]'
          : light ? 'bg-(--board-light)' : 'bg-(--board-dark)';
        const draggingThis = drag?.active && drag.from === square;
        return (
          <button
            key={display}
            type="button"
            role="gridcell"
            aria-label={`${square}${squares[index] ? `, ${squares[index]}` : ''}`}
            onClick={() => onSquareClick(square)}
            className={`relative flex min-w-0 items-center justify-center ${bg} ${mode === 'play' && ownPiece(square) ? 'cursor-grab active:cursor-grabbing' : ''}`}
          >
            {squares[index] && (
              <Piece
                piece={squares[index]}
                className={`pointer-events-none size-[92%] drop-shadow-[0_1px_0_#42271c55] ${draggingThis ? 'opacity-25' : ''}`}
              />
            )}
            {target && !target.capture && (
              <span aria-hidden="true" className="pointer-events-none absolute size-[27%] rounded-full bg-wine/50" />
            )}
            {target && target.capture && (
              <span aria-hidden="true" className="pointer-events-none absolute inset-[3%] rounded-full border-[5px] border-wine/60" />
            )}
            {display % 8 === 0 && <span aria-hidden="true" className={`pointer-events-none absolute top-[2px] left-[3px] text-xs leading-none font-bold ${light ? 'text-[#382922]' : 'text-[#f3ead9]'}`}>{8 - row}</span>}
            {display >= 56 && <span aria-hidden="true" className={`pointer-events-none absolute right-[3px] bottom-[2px] text-xs leading-none font-bold ${light ? 'text-[#382922]' : 'text-[#f3ead9]'}`}>{files[col]}</span>}
          </button>
        );
      })}

      {lastMove && mode === 'play' && !drag?.active && (
        <svg aria-hidden="true" viewBox="0 0 8 8" className="pointer-events-none absolute inset-0 h-full w-full">
          {(() => {
            const pos = (sq: string) => {
              let x = files.indexOf(sq[0]) + 0.5;
              let y = 8 - Number(sq[1]) + 0.5;
              if (flip) { x = 8 - x; y = 8 - y; }
              return [x, y] as const;
            };
            const [x1, y1] = pos(lastMove.slice(0, 2));
            const [x2, y2] = pos(lastMove.slice(2, 4));
            return <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#792c3e" strokeWidth="0.13" strokeLinecap="round" opacity="0.7" markerEnd="url(#move-arrowhead)" />;
          })()}
          <defs><marker id="move-arrowhead" markerWidth="4" markerHeight="4" refX="2" refY="2" orient="auto"><path d="M0 0 L4 2 L0 4 Z" fill="#792c3e" opacity="0.85" /></marker></defs>
        </svg>
      )}

      {drag?.active && boardRect && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute z-20 drop-shadow-[0_10px_14px_#21181166]"
          style={{
            width: squareSize, height: squareSize,
            left: drag.x - boardRect.left - squareSize / 2,
            top: drag.y - boardRect.top - squareSize / 2,
          }}
        >
          <Piece piece={drag.piece} className="size-full" />
        </div>
      )}

      {promotion && (
        <div className="absolute inset-0 z-30 grid place-items-center bg-night/55 p-4" role="dialog" aria-label="Choose promotion piece">
          <div className="border border-rule bg-panel p-4 shadow-[0_18px_40px_#21181166]">
            <p className="text-center text-sm font-bold tracking-[.14em] text-wine uppercase">Promote to</p>
            <div className="mt-3 flex gap-2">
              {['q', 'r', 'b', 'n'].map((kind) => {
                const piece = turn === 'w' ? kind.toUpperCase() : kind;
                return (
                  <button
                    key={kind}
                    type="button"
                    aria-label={`Promote to ${kind === 'q' ? 'queen' : kind === 'r' ? 'rook' : kind === 'b' ? 'bishop' : 'knight'}`}
                    className="grid size-16 place-items-center border border-rule bg-field transition-colors hover:border-wine hover:bg-hover sm:size-20"
                    onClick={() => {
                      const pending = promotion;
                      setPromotion(null);
                      onMove(pending.from, pending.to, kind);
                    }}
                  >
                    <Piece piece={piece} className="size-[88%]" />
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="mt-3 min-h-11 w-full border border-rule text-sm font-bold hover:border-wine hover:text-wine"
              onClick={() => setPromotion(null)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
