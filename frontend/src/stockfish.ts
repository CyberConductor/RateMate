// Mini Stockfish: Stockfish 19 Lite (single-threaded WebAssembly) running
// in a Web Worker in the visitor's browser. Lazy: the worker and the 1.8 MB
// wasm file in /stockfish/ are only fetched when the analyzer page asks for
// an engine check, never on other pages.
//
// Stockfish is free software under the GPLv3. The engine files are served
// unmodified from frontend/public/stockfish/ with their license alongside;
// source: https://github.com/nmrugg/stockfish.js and
// https://github.com/official-stockfish/Stockfish

export type EngineLine = {
  depth: number;
  /** Centipawns from White's perspective, null when mate is announced. */
  scoreCp: number | null;
  /** Mate in N from White's perspective (negative: Black mates), or null. */
  mateIn: number | null;
  pv: string[];
};

export type EngineResult = {
  bestMove: string | null;
  line: EngineLine | null;
  /** Every root move the engine scored, best first (MultiPV). */
  lines: EngineLine[];
};

type Pending = {
  lines: Map<number, EngineLine>;
  resolve: (result: EngineResult) => void;
  timer: number;
};

let worker: Worker | null = null;
let ready: Promise<void> | null = null;
let pending: Pending | null = null;

function parseInfo(line: string, whiteToMove: boolean): { multipv: number; parsed: EngineLine } | null {
  const depth = Number(line.match(/\bdepth (\d+)/)?.[1] ?? 0);
  const multipv = Number(line.match(/\bmultipv (\d+)/)?.[1] ?? 1);
  const cp = line.match(/\bscore cp (-?\d+)/);
  const mate = line.match(/\bscore mate (-?\d+)/);
  const pv = line.match(/\bpv ((?:[a-h][1-8][a-h][1-8][qrbn]?\s?)+)/)?.[1]?.trim().split(/\s+/) ?? [];
  if (!depth || (!cp && !mate)) return null;
  const sign = whiteToMove ? 1 : -1;
  return {
    multipv,
    parsed: {
      depth,
      scoreCp: cp ? sign * Number(cp[1]) : null,
      mateIn: mate ? sign * Number(mate[1]) : null,
      pv,
    },
  };
}

function ensureWorker(): Promise<void> {
  if (ready) return ready;
  ready = new Promise<void>((resolve, reject) => {
    try {
      worker = new Worker('/stockfish/stockfish-19-lite-single.js');
    } catch (error) {
      reject(error instanceof Error ? error : new Error('Stockfish worker failed to start.'));
      return;
    }
    const bootTimer = window.setTimeout(
      () => reject(new Error('Stockfish took too long to load.')), 30_000);
    let whiteToMove = true;
    worker.onmessage = (event: MessageEvent) => {
      const line = String(event.data ?? '');
      if (line === 'uciok') {
        worker?.postMessage('setoption name Threads value 1');
        worker?.postMessage('setoption name Hash value 16');
        worker?.postMessage('isready');
        return;
      }
      if (line === 'readyok') {
        window.clearTimeout(bootTimer);
        resolve();
        return;
      }
      if (!pending) return;
      if (line.startsWith('info ') && line.includes(' pv ')) {
        const parsed = parseInfo(line, whiteToMove);
        if (parsed) pending.lines.set(parsed.multipv, parsed.parsed);
        return;
      }
      if (line.startsWith('bestmove')) {
        const bestMove = line.split(/\s+/)[1] ?? null;
        const lines = [...pending.lines.entries()]
          .sort(([a], [b]) => a - b)
          .map(([, value]) => value);
        const done = pending;
        pending = null;
        window.clearTimeout(done.timer);
        done.resolve({ bestMove: bestMove === '(none)' ? null : bestMove, line: lines[0] ?? null, lines });
      }
    };
    worker.onerror = () => {
      window.clearTimeout(bootTimer);
      reject(new Error('Stockfish failed to load in this browser.'));
    };
    // Track side to move for score sign conversion via a wrapper below.
    (worker as unknown as { __setTurn: (w: boolean) => void }).__setTurn = (w: boolean) => { whiteToMove = w; };
    worker.postMessage('uci');
  });
  return ready;
}

/**
 * Analyze a FEN for at most `movetimeMs`, returning the best line plus
 * MultiPV root lines so callers can count only-moves and defenses.
 */
export async function analyzeWithStockfish(
  fen: string,
  { movetimeMs = 900, multiPv = 4 }: { movetimeMs?: number; multiPv?: number } = {},
): Promise<EngineResult> {
  await ensureWorker();
  if (!worker) throw new Error('Stockfish is unavailable.');
  if (pending) {
    worker.postMessage('stop');
    const stale = pending;
    pending = null;
    window.clearTimeout(stale.timer);
    stale.resolve({ bestMove: null, line: null, lines: [] });
  }
  (worker as unknown as { __setTurn: (w: boolean) => void }).__setTurn(fen.split(/\s+/)[1] !== 'b');
  return new Promise<EngineResult>((resolve) => {
    const timer = window.setTimeout(() => {
      worker?.postMessage('stop');
    }, movetimeMs + 4000);
    pending = { lines: new Map(), resolve, timer };
    worker?.postMessage(`setoption name MultiPV value ${multiPv}`);
    worker?.postMessage(`position fen ${fen}`);
    worker?.postMessage(`go movetime ${movetimeMs}`);
  });
}

export function stopStockfish() {
  if (worker && pending) worker.postMessage('stop');
}
