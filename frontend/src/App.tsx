import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { checkmate, decodeFen, dimensions, positions, scoreOf } from './chess';
import type { Position } from './chess';

const files = 'abcdefgh';
const frame = 'mx-auto w-full max-w-[1440px] px-6 sm:px-10 lg:px-14 xl:px-[72px]';
const overline = 'text-sm font-bold uppercase tracking-[.17em]';
const title = 'font-editorial text-[clamp(2.45rem,5vw,4.15rem)] leading-[1.08] tracking-[-.047em]';
const control = 'inline-flex min-h-11 items-center justify-center gap-2.5 px-5 py-2.5 text-sm font-bold transition-colors';
const primary = `${control} bg-wine text-white hover:bg-[#622233]`;
const secondary = `${control} border border-rule hover:border-wine hover:text-wine`;

const iconPaths: Record<string, ReactNode> = {
  arrow: <><path d="M4 12h15m-6-6 6 6-6 6"/></>,
  diagonal: <path d="M6 18 18 6M8 6h10v10"/>,
  chevron: <path d="m9 5 7 7-7 7"/>,
  left: <path d="m15 5-7 7 7 7"/>,
  diamond: <path d="M12 2.5 21.5 12 12 21.5 2.5 12 12 2.5Z"/>,
  spark: <><path d="M12 2v20M2 12h20M5 5l14 14M19 5 5 19"/></>,
  layers: <><path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/></>,
  target: <><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4"/></>,
  orbit: <><circle cx="12" cy="12" r="3"/><ellipse cx="12" cy="12" rx="11" ry="6" transform="rotate(-45 12 12)"/></>,
  search: <><circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/></>,
  menu: <path d="M3 6h18M3 12h18M3 18h18"/>,
  close: <path d="m5 5 14 14M19 5 5 19"/>,
  heart: <path d="M12 20S3 14.5 3 8.7C3 4.2 8.3 3 12 7c3.7-4 9-2.8 9 1.7C21 14.5 12 20 12 20Z"/>,
};

function Icon({ name, className = 'size-5' }: { name: string; className?: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>{iconPaths[name]}</svg>;
}

const shapes: Record<string, ReactNode> = {
  k: <><path d="M22.5 13V3m-4 4h8" fill="none"/><path d="M22.5 24s-5-7-4-11c.8-3.7 7.2-3.7 8 0 1 4-4 11-4 11Z"/><path d="M11 30c-4-3-5.7-9-2.4-12.1 4.9-4.7 11.2.2 13.9 5.4 2.7-5.2 9-10.1 13.9-5.4C39.7 21 38 27 34 30v8c-6.5 3.8-16.5 3.8-23 0Z"/><path d="M11 30c6-3 17-3 23 0m-23 4c6-2.6 17-2.6 23 0m-23 4c6-2 17-2 23 0" className="stroke-(--detail)" fill="none"/></>,
  q: <><path d="m8 16 4 14v8c4.5 4 16.5 4 21 0v-8l4-14-8 8-1-11-5.5 11L17 13l-1 11Z"/><circle cx="7.5" cy="13" r="2.6"/><circle cx="17" cy="10.5" r="2.6"/><circle cx="28" cy="10.5" r="2.6"/><circle cx="37.5" cy="13" r="2.6"/><path d="M12 30c5.5-2.5 15.5-2.5 21 0m-21 4c5.5-2.1 15.5-2.1 21 0m-21 4c5.5-2.1 15.5-2.1 21 0" className="stroke-(--detail)" fill="none"/></>,
  r: <><path d="M9 39v-4l3-3v-4l3-3V17l-4-3V7h6v4h3V7h5v4h3V7h6v7l-4 3v8l3 3v4l3 3v4Z"/><path d="M11 14h23m-19 3h15m-15 8h15m-18 3h21m-21 4h21M9 35h27" className="stroke-(--detail)" fill="none"/></>,
  b: <><path d="M10 38c-2-1.5.5-4.5 4-5.5 2-1 4.5-1 6-4h5c1.5 3 4 3 6 4 3.5 1 6 4 4 5.5-2.5 2-7.5.5-12.5.5S12.5 40 10 38Z"/><path d="M17 29c-1.5-1-2-3-1-5-5.5-4-4-9.8 6.5-16 10.5 6.2 12 12 6.5 16 1 2 .5 4-1 5Z"/><circle cx="22.5" cy="6.5" r="2.5"/><path d="m23 13-4 8m1-4 6 3m-10 4h13m-12 5h11m-14 5.5c5-1.5 12-1.5 17 0" className="stroke-(--detail)" fill="none"/></>,
  n: <><path d="M11 39c0-6.8 2.5-11.3 9-16-3 1.6-5.4 2.3-8.2 1.4l-3 1L6 21l4-4.3 2.3-4.4 4-3.3 1.7-5 3.2 4.6 3.5-2.8 1.2 3.5C34 11 38.4 20 37 39Z"/><path d="M22 10c7 2.5 12 10 11 25M10 21l1.3-1.2m5.2-3.8 1.5-1.1M12 35h24" className="stroke-(--detail)" fill="none" strokeWidth="1.8"/></>,
  p: <><path d="M22.5 9a5.3 5.3 0 0 1 3.4 9.4 7.5 7.5 0 0 1 2.7 10.5c4.2 2.3 6 5.5 6 9.1H10.4c0-3.6 1.8-6.8 6-9.1a7.5 7.5 0 0 1 2.7-10.5A5.3 5.3 0 0 1 22.5 9Z"/><path d="M16 29h13m-17 6h21" className="stroke-(--detail)" fill="none"/></>,
};

function Piece({ piece, className = 'h-full w-full' }: { piece: string; className?: string }) {
  const white = piece === piece.toUpperCase();
  return <svg viewBox="0 0 45 45" aria-hidden="true" className={`${className} ${white ? '[--detail:#624b42]' : '[--detail:#bcab99]'}`} fill={white ? '#fff6e6' : '#272223'} stroke={white ? '#302524' : '#211a1b'} strokeWidth="1.55" strokeLinejoin="round" strokeLinecap="round">{shapes[piece.toLowerCase()]}</svg>;
}

function Board({ fen, marks = [], coordinates = false, label, flip = false }: { fen: string; marks?: string[]; coordinates?: boolean; label: string; flip?: boolean }) {
  const squares = decodeFen(fen)?.squares ?? Array<string>(64).fill('');
  return <div role="img" aria-label={label} className="relative grid aspect-square w-full grid-cols-8 grid-rows-8 overflow-hidden">
    {Array.from({ length: 64 }, (_, display) => {
      const index = flip ? 63 - display : display;
      const row = Math.floor(index / 8);
      const col = index % 8;
      const rank = 8 - row;
      const tag = marks.indexOf(`${files[col]}${rank}`);
      const light = (row + col) % 2 === 0;
      const square = tag === 1 ? 'bg-[#b96e77]' : tag === 0 ? 'bg-[#bd9190]' : light ? 'bg-[#e4cfb4]' : 'bg-[#9d7e70]';
      return <div aria-hidden="true" key={display} className={`relative flex min-w-0 items-center justify-center ${square}`}>
        {squares[index] && <Piece piece={squares[index]} className="size-[92%] drop-shadow-[0_1px_0_#42271c55]" />}
        {coordinates && display % 8 === 0 && <span className="absolute top-[2px] left-[3px] text-xs leading-none font-bold text-[#382922]">{rank}</span>}
        {coordinates && display >= 56 && <span className="absolute right-[3px] bottom-[2px] text-xs leading-none font-bold text-[#382922]">{files[col]}</span>}
      </div>;
    })}
  </div>;
}

function Brand() {
  return <a href="#home" className="inline-flex min-h-11 shrink-0 items-center gap-2.5" aria-label="RateUrMate home">
    <span className="grid size-9 place-items-center bg-wine"><Piece piece="N" className="size-[29px]" /></span>
    <span className="font-editorial text-[25px] leading-none font-semibold tracking-[-.06em]">RateUrMate<span className="text-rose">.</span></span>
  </a>;
}

const links = [
  ['home', 'Home'], ['analyze', 'Analyze'], ['explore', 'Explore'], ['community', 'Community'], ['leaderboard', 'Leaderboard'],
];

function SectionLabel({ children }: { children: ReactNode }) {
  return <div className={`${overline} flex items-center gap-2.5 text-wine`}><span className="h-px w-6 bg-current" aria-hidden="true" />{children}</div>;
}

function Score({ position }: { position: Position }) {
  return <span className="inline-flex shrink-0 items-baseline gap-1.5 text-wine"><span className="font-editorial text-3xl leading-none">{scoreOf(position)}</span><span className="text-xs font-bold tracking-[.12em]">MBI</span></span>;
}

function Breakdown({ position }: { position: Position }) {
  return <ul className="space-y-3" aria-label="Score breakdown">
    {dimensions.map((dimension, i) => <li key={dimension.name} className="grid grid-cols-[minmax(100px,1fr)_1fr_27px] items-center gap-3 text-sm">
      <span>{dimension.name}</span><span className="h-1 bg-rule" aria-hidden="true"><span className="block h-full bg-wine" style={{ width: `${Math.max(0, Math.min(100, Math.round(position.ratings[i])))}%` }} /></span><span className="text-right font-bold tabular-nums">{Math.round(position.ratings[i])}</span>
    </li>)}
  </ul>;
}

function PositionCard({ position, onOpen }: { position: Position; onOpen: () => void }) {
  return <article className="min-w-0">
    <button type="button" onClick={onOpen} aria-label={`View ${position.title}`} className="group block w-full text-left">
      <div className="relative bg-[#342927] p-2.5 sm:p-3">
        <Board fen={position.fen} marks={position.marks} label={`${position.title} final position`} />
        <span className="absolute top-4 left-4 bg-night px-2.5 py-1 text-xs font-bold uppercase tracking-[.1em] text-paper">{position.pattern}</span>
      </div>
      <div className="flex items-start justify-between gap-2 border-b border-rule py-4">
        <div><h3 className="font-editorial text-[26px] leading-tight tracking-[-.035em] group-hover:text-wine">{position.title}</h3><p className="mt-1.5 text-sm text-clay">{position.credit}</p></div>
        <Score position={position} />
      </div>
    </button>
  </article>;
}

function Dialog({ title: heading, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previous = document.activeElement;
    const scrollY = window.scrollY;
    dialog.showModal();
    // showModal autofocus can scroll the page behind the dialog; restore it.
    window.scrollTo(0, scrollY);
    dialog.querySelector<HTMLElement>('button, input')?.focus({ preventScroll: true });
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);
  return <dialog ref={ref} aria-labelledby="dialog-title" onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }} className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[min(680px,calc(100%-2rem))] overflow-y-auto bg-paper text-ink backdrop:bg-black/65">
    <div className="p-5 sm:p-8">
      <div className="mb-6 flex items-start justify-between gap-4"><h2 id="dialog-title" className="font-editorial text-3xl leading-tight sm:text-4xl">{heading}</h2><button type="button" onClick={onClose} aria-label="Close dialog" className="grid size-11 shrink-0 place-items-center border border-rule hover:text-wine"><Icon name="close" /></button></div>
      {children}
    </div>
  </dialog>;
}


type AccountUser = { id: number; email: string; display_name: string };
type LinkedAccount = {
  provider: 'chesscom' | 'lichess';
  username: string;
  verified: boolean;
  verification_code: string | null;
  ratings: Record<string, { rating: number; best?: number | null; games?: number }>;
  last_imported_at: string | null;
};
type ImportedMate = {
  id: number;
  provider: string;
  source_url: string;
  opponent: string;
  player_rating: number | null;
  opponent_rating: number | null;
  time_class: string;
  played_at: string | null;
  final_fen: string;
  mating_move: string;
  patterns: string[];
  mbi_score: number;
  dimension_scores: Record<string, number>;
};

function apiBase(): string {
  return (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '')
    || (import.meta.env.DEV ? 'http://127.0.0.1:8000' : '');
}

async function apiCall<T>(path: string, token: string | null, init: RequestInit = {}): Promise<T> {
  const base = apiBase();
  if (!base) throw new Error('Accounts are not connected yet. The MBI engine address is not configured for this site.');
  let response: Response;
  try {
    response = await fetch(`${base}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new Error('Could not reach the RateUrMate server. It may be waking up, try again in a moment.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.detail || `Request failed (${response.status}).`);
  }
  return data as T;
}

function mateToPosition(mate: ImportedMate): Position {
  const scores = mate.dimension_scores ?? {};
  return {
    id: `imported-${mate.provider}-${mate.id}`,
    title: `Mate vs ${mate.opponent || 'unknown'}`,
    credit: `${mate.provider === 'lichess' ? 'Lichess' : 'Chess.com'}${mate.time_class ? ` ${mate.time_class}` : ''}${mate.player_rating ? ` · ${mate.player_rating}` : ''}`,
    move: mate.mating_move,
    pattern: mate.patterns[0] ?? 'Checkmate',
    fen: mate.final_fen,
    marks: [],
    ratings: [
      scores.mating_elegance ?? mate.mbi_score,
      scores.tactical_beauty ?? mate.mbi_score,
      scores.positional_beauty ?? mate.mbi_score,
      scores.piece_coordination ?? mate.mbi_score,
      scores.visual_aesthetics ?? mate.mbi_score,
    ],
    score: mate.mbi_score,
    note: mate.patterns.join(', '),
  };
}

export default function App() {
  const opera = positions[0];
  const [active, setActive] = useState(window.location.hash.slice(1) || 'home');
  const [menu, setMenu] = useState(false);
  const [finalMove, setFinalMove] = useState(true);
  const [modal, setModal] = useState<'login' | 'signup' | 'profile' | 'forgot' | 'reset' | null>(null);
  const [selected, setSelected] = useState<Position | null>(null);
  const [user, setUser] = useState<AccountUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(() => {
    try { return localStorage.getItem('rateurmate-token'); } catch { return null; }
  });
  const [accounts, setAccounts] = useState<LinkedAccount[]>([]);
  const [importedMates, setImportedMates] = useState<ImportedMate[]>([]);
  const [accountBusy, setAccountBusy] = useState('');
  const [accountNote, setAccountNote] = useState('');
  const [chesscomName, setChesscomName] = useState('');
  const [authForm, setAuthForm] = useState({ displayName: '', email: '', password: '', confirmPassword: '' });
  const [authNote, setAuthNote] = useState('');
  const [resetToken, setResetToken] = useState('');
  const name = user?.display_name ?? '';
  const [fen, setFen] = useState(opera.fen);
  const [pgn, setPgn] = useState('');
  const [analysis, setAnalysis] = useState<Position>(opera);
  const [feedback, setFeedback] = useState('');
  const [flip, setFlip] = useState(false);
  const [saved, setSaved] = useState<Position[]>(() => {
    try { return JSON.parse(localStorage.getItem('rateurmate-saved') ?? '[]'); }
    catch { return []; }
  });
  const [liked, setLiked] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('rateurmate-liked') ?? '[]'); }
    catch { return []; }
  });
  const [analysisLabel, setAnalysisLabel] = useState('Curated example');
  const [analysisStale, setAnalysisStale] = useState(false);
  const [authError, setAuthError] = useState('');
  const [sort, setSort] = useState<'score-desc' | 'score-asc' | 'title'>('score-desc');
  const [scoreRange, setScoreRange] = useState('All scores');
  const [shareNote, setShareNote] = useState('');
  const todayKey = new Date().toISOString().slice(0, 10);
  const mateOfDay = positions[Math.floor(Date.parse(todayKey) / 86400000) % positions.length];
  const [guess, setGuess] = useState(50);
  const [guessResult, setGuessResult] = useState<{ guess: number; actual: number } | null>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('rateurmate-guess') ?? 'null');
      return stored && stored.date === new Date().toISOString().slice(0, 10) ? stored : null;
    } catch { return null; }
  });
  const [filter, setFilter] = useState('All patterns');
  const [query, setQuery] = useState('');
  const [ranking, setRanking] = useState<'curated' | 'session' | 'favorites'>('curated');
  const [pairIndex, setPairIndex] = useState(0);
  const [votes, setVotes] = useState<Record<string, number>>(() => {
    try { return JSON.parse(localStorage.getItem('rateurmate-votes') ?? '{}'); }
    catch { return {}; }
  });

  useEffect(() => {
    const update = () => setActive(window.location.hash.slice(1) || 'home');
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);

  useEffect(() => {
    // Deep links: /#leaderboard must scroll on first load, and clean paths
    // like /analyze (served by the SPA fallback) map to their section.
    const pathSection = window.location.pathname.replace(/^\/+|\/+$/g, '');
    const section = window.location.hash.slice(1)
      || (links.some(([id]) => id === pathSection) ? pathSection : '');
    if (!section || section === 'home') return;
    if (!window.location.hash) window.history.replaceState(null, '', `/#${section}`);
    setActive(section);
    const timer = window.setTimeout(() => {
      document.getElementById(section)?.scrollIntoView();
    }, 60);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try { localStorage.setItem('rateurmate-saved', JSON.stringify(saved)); } catch { /* private mode */ }
  }, [saved]);
  useEffect(() => {
    try { localStorage.setItem('rateurmate-liked', JSON.stringify(liked)); } catch { /* private mode */ }
  }, [liked]);

  const allPositions = [...positions, ...saved];
  const patterns = ['All patterns', ...new Set(allPositions.map((position) => position.pattern))];
  const inScoreRange = (position: Position) => scoreRange === 'All scores'
    || (scoreRange === '80 and above' && scoreOf(position) >= 80)
    || (scoreRange === '60 to 79' && scoreOf(position) >= 60 && scoreOf(position) < 80)
    || (scoreRange === 'Below 60' && scoreOf(position) < 60);
  const filtered = allPositions
    .filter((position) => (filter === 'All patterns' || position.pattern === filter) && inScoreRange(position) &&
      [position.title, position.credit, position.pattern, position.move].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => sort === 'title' ? a.title.localeCompare(b.title)
      : sort === 'score-asc' ? scoreOf(a) - scoreOf(b)
      : scoreOf(b) - scoreOf(a));
  const favoritePositions = allPositions.filter((position) => liked.includes(position.id));
  const ranked = [...(ranking === 'curated' ? positions : ranking === 'session' ? saved : favoritePositions)]
    .sort((a, b) => scoreOf(b) - scoreOf(a) || a.title.localeCompare(b.title));
  const pairA = positions[pairIndex % positions.length];
  const pairB = positions[(pairIndex * 7 + 13) % positions.length === pairIndex % positions.length
    ? (pairIndex + 1) % positions.length
    : (pairIndex * 7 + 13) % positions.length];
  const totalVotes = Object.values(votes).reduce((sum, n) => sum + n, 0);
  function voteFor(position: Position) {
    const next = { ...votes, [position.id]: (votes[position.id] ?? 0) + 1 };
    setVotes(next);
    try { localStorage.setItem('rateurmate-votes', JSON.stringify(next)); } catch { /* private mode */ }
    setPairIndex((index) => index + 1);
  }
  const existing = allPositions.find((position) => position.fen.split(' ').slice(0, 2).join(' ') === analysis.fen.split(' ').slice(0, 2).join(' '));

  function usePosition(position: Position) {
    setFen(position.fen);
    setPgn('');
    setAnalysis(position);
    setAnalysisLabel(saved.some((entry) => entry.id === position.id) ? 'Session study' : 'Curated example');
    setAnalysisStale(false);
    setFeedback('');
    setFlip(false);
    setSelected(null);
  }

  function resetAnalyzer() {
    setPgn('');
    setFen(opera.fen);
    setAnalysis(opera);
    setAnalysisLabel('Curated example');
    setAnalysisStale(false);
    setFeedback('');
    setFlip(false);
  }

  async function sharePosition(position: Position) {
    const text = `${position.title}: ${scoreOf(position)} MBI on RateUrMate. How beautiful is your mate?`;
    const url = `${window.location.origin}/#explore`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'RateUrMate', text, url });
        setShareNote('Shared.');
      } else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        setShareNote('Share text copied to clipboard.');
      }
    } catch {
      setShareNote('Sharing was cancelled or is not available in this browser.');
    }
  }

  function submitGuess() {
    const result = { date: todayKey, guess, actual: scoreOf(mateOfDay) };
    setGuessResult(result);
    try { localStorage.setItem('rateurmate-guess', JSON.stringify(result)); } catch { /* private mode */ }
  }

  async function analyze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pgn.trim() && !fen.trim()) {
      setAnalysisStale(true);
      setFeedback('Paste a completed PGN or a final checkmate FEN first.');
      return;
    }
    if (pgn.trim()) {
      // In production there is no safe default API address: falling back to
      // localhost would send visitors' browsers to their own machine.
      const apiBase = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '')
        || (import.meta.env.DEV ? 'http://127.0.0.1:8000' : '');
      if (!apiBase) {
        setAnalysisStale(true);
        setFeedback('Full PGN analysis is not connected yet. You can still paste a final FEN for a position-only studio estimate.');
        return;
      }
      setFeedback('Analyzing PGN... If the MBI engine was asleep, the first request can take up to a minute.');
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 65_000);
      try {
        const response = await fetch(`${apiBase}/api/analyze/pgn`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pgn }),
          signal: controller.signal,
        });
        const result = await response.json().catch(() => null);
        if (!result) {
          setAnalysisStale(true);
          setFeedback('The MBI engine returned an unreadable response. Please try again in a moment, or paste a final FEN for a position-only studio estimate.');
          return;
        }
        if (!response.ok) {
          setAnalysisStale(true);
          setFeedback(result.detail || 'PGN analysis failed.');
          return;
        }
        const ratings = [
          result.dimension_scores.mating_elegance,
          result.dimension_scores.tactical_beauty,
          result.dimension_scores.positional_beauty,
          result.dimension_scores.piece_coordination,
          result.dimension_scores.visual_aesthetics,
        ];
        const apiAnalysis: Position = {
          id: `api-${Date.now()}`,
          title: 'PGN checkmate analysis',
          credit: result.game.winner ? `${result.game.winner} wins` : 'PGN analysis',
          move: result.mate.san,
          pattern: (result.detected_patterns ?? result.detected_motifs).map((motif: { name: string }) => motif.name).slice(0, 2).join(', ') || 'Checkmate',
          fen: result.position.fen_after_mate,
          marks: [result.mate.to],
          ratings,
          score: result.mbi_score,
          note: [
            ...(result.detected_patterns ?? []).map((pattern: { name: string }) => pattern.name),
            ...Object.values(result.dimension_explanations ?? {}).flat(),
          ].join('. ') || result.explanations.join(' '),
        };
        setAnalysis(apiAnalysis);
        setAnalysisLabel('Your PGN analysis');
        setAnalysisStale(false);
        setFen(result.position.fen_after_mate);
        setFeedback(`MBI ${scoreOf(apiAnalysis)} / 100 (${result.scoring_status}).`);
        setFlip(false);
      } catch (error) {
        setAnalysisStale(true);
        setFeedback(error instanceof DOMException && error.name === 'AbortError'
          ? 'The MBI engine took too long to wake up. Please try the PGN again, or paste a final FEN for a position-only studio estimate.'
          : 'Could not reach the MBI backend. You can still paste a final FEN for a position-only studio estimate.');
      } finally {
        window.clearTimeout(timeout);
      }
      return;
    }
    const result = checkmate(fen);
    if (typeof result === 'string') {
      setAnalysisStale(true);
      setFeedback(result);
      return;
    }
    const match = allPositions.find((position) => position.fen.split(' ').slice(0, 2).join(' ') === result.fen.split(' ').slice(0, 2).join(' '));
    setAnalysis(match ?? result);
    setAnalysisLabel(match ? 'Curated example' : 'Studio estimate');
    setAnalysisStale(false);
    setFeedback(match ? `Matched the library entry: ${match.title}. MBI ${scoreOf(match)} / 100.` : `Checkmate verified. MBI ${scoreOf(result)} / 100, a position-only estimate.`);
    setFlip(false);
  }

  function saveAnalysis() {
    if (existing) return;
    const entry = { ...analysis, title: `Studio study ${saved.length + 1}`, credit: name || 'Session study' };
    setSaved((entries) => [...entries, entry]);
    setAnalysis(entry);
    setAnalysisLabel('Session study');
    setAnalysisStale(false);
    setFeedback('Added to the library for this session.');
  }

  function openAccount(mode: 'login' | 'signup' | 'profile' | 'forgot' | 'reset') {
    setAuthError('');
    setAuthNote('');
    setAccountNote('');
    setModal(mode);
    setMenu(false);
    if (mode === 'profile' && authToken) void refreshAccount(authToken);
  }

  async function refreshAccount(token: string) {
    try {
      const [me, linked, mates] = await Promise.all([
        apiCall<{ user: AccountUser }>('/api/auth/me', token),
        apiCall<{ accounts: LinkedAccount[] }>('/api/accounts', token),
        apiCall<{ mates: ImportedMate[] }>('/api/me/mates', token),
      ]);
      setUser(me.user);
      setAccounts(linked.accounts);
      setImportedMates(mates.mates);
    } catch {
      setAuthToken(null);
      setUser(null);
      try { localStorage.removeItem('rateurmate-token'); } catch { /* private mode */ }
    }
  }

  useEffect(() => {
    if (authToken) void refreshAccount(authToken);
    const params = new URLSearchParams(window.location.search);
    const reset = params.get('reset_token');
    if (reset) {
      setResetToken(reset);
      setModal('reset');
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.hash}`);
    }
    const lichess = params.get('lichess');
    if (lichess) {
      setModal('profile');
      setAccountNote(lichess === 'connected'
        ? 'Lichess connected. Import your mates to see your most beautiful finish.'
        : lichess === 'claimed'
          ? 'That Lichess account is already linked to another RateUrMate user.'
          : 'Lichess connection did not complete. Please try again.');
      window.history.replaceState(null, '', `${window.location.pathname}#community`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submitAuth(event: FormEvent<HTMLFormElement>, mode: 'login' | 'signup') {
    event.preventDefault();
    setAuthError('');
    setAccountBusy(mode);
    try {
      const result = await apiCall<{ token: string; user: AccountUser }>(
        mode === 'signup' ? '/api/auth/signup' : '/api/auth/login', null, {
          method: 'POST',
          body: JSON.stringify(mode === 'signup'
            ? { email: authForm.email, password: authForm.password, display_name: authForm.displayName }
            : { email: authForm.email, password: authForm.password }),
        });
      setAuthToken(result.token);
      setUser(result.user);
      try { localStorage.setItem('rateurmate-token', result.token); } catch { /* private mode */ }
      setModal('profile');
      await refreshAccount(result.token);
      void syncLibrary(result.token);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Something went wrong.');
    } finally {
      setAccountBusy('');
    }
  }

  async function submitForgot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError('');
    setAuthNote('');
    setAccountBusy('forgot');
    try {
      await apiCall('/api/auth/forgot-password', null, {
        method: 'POST',
        body: JSON.stringify({ email: authForm.email }),
      });
      setAuthNote('If an account exists for that email, a password reset link is on its way. Check your inbox, the link works once and expires in 1 hour.');
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Something went wrong.');
    } finally {
      setAccountBusy('');
    }
  }

  async function submitReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError('');
    if (authForm.password !== authForm.confirmPassword) {
      setAuthError('The two passwords do not match.');
      return;
    }
    setAccountBusy('reset');
    try {
      await apiCall('/api/auth/reset-password', null, {
        method: 'POST',
        body: JSON.stringify({ token: resetToken, password: authForm.password }),
      });
      setResetToken('');
      setAuthForm((form) => ({ ...form, password: '', confirmPassword: '' }));
      openAccount('login');
      setAuthNote('Password updated. Log in with your new password.');
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Something went wrong.');
    } finally {
      setAccountBusy('');
    }
  }

  async function syncLibrary(token: string) {
    try {
      const remote = await apiCall<{ data: { saved?: Position[]; liked?: string[] } }>(
        '/api/me/library', token);
      const remoteSaved = remote.data.saved ?? [];
      const mergedSaved = [...saved];
      for (const entry of remoteSaved) {
        if (!mergedSaved.some((item) => item.id === entry.id)) mergedSaved.push(entry);
      }
      const mergedLiked = [...new Set([...liked, ...(remote.data.liked ?? [])])];
      setSaved(mergedSaved);
      setLiked(mergedLiked);
      await apiCall('/api/me/library', token, {
        method: 'PUT',
        body: JSON.stringify({ data: { saved: mergedSaved, liked: mergedLiked, votes } }),
      });
    } catch { /* library sync is best effort; local data stays intact */ }
  }

  async function accountAction(label: string, action: () => Promise<string>) {
    if (!authToken) return;
    setAccountBusy(label);
    setAccountNote('');
    try {
      setAccountNote(await action());
      await refreshAccount(authToken);
    } catch (error) {
      setAccountNote(error instanceof Error ? error.message : 'Something went wrong.');
    } finally {
      setAccountBusy('');
    }
  }

  function importResultNote(result: { imported: number; duplicates: number; scanned: number; best_mate: ImportedMate | null }, provider: string) {
    if (!result.best_mate) {
      return `Scanned ${result.scanned} recent ${provider} games and found no checkmate wins yet. Play on, then import again.`;
    }
    return `Imported ${result.imported} new mates (${result.duplicates} already known) from ${result.scanned} scanned games. Your most beautiful mate scores ${Math.round(result.best_mate.mbi_score)} MBI.`;
  }

  async function connectLichess() {
    if (!authToken) return;
    setAccountBusy('lichess-connect');
    try {
      const result = await apiCall<{ authorize_url: string }>(
        '/api/accounts/lichess/start', authToken);
      window.location.href = result.authorize_url;
    } catch (error) {
      setAccountNote(error instanceof Error ? error.message : 'Could not start Lichess connection.');
      setAccountBusy('');
    }
  }

  async function logout() {
    if (authToken) {
      try { await apiCall('/api/auth/logout', authToken, { method: 'POST' }); } catch { /* local logout still applies */ }
    }
    setAuthToken(null);
    setUser(null);
    setAccounts([]);
    setImportedMates([]);
    try { localStorage.removeItem('rateurmate-token'); } catch { /* private mode */ }
    setModal(null);
  }

  return <>
    <div className="bg-night text-paper" id="home">
      <header className="relative z-10 border-b border-white/12">
        <div className={`${frame} flex min-h-[72px] items-center justify-between gap-5`}>
          <Brand />
          <nav aria-label="Main navigation" className="hidden items-stretch gap-6 lg:flex xl:gap-8">
            {links.map(([id, label]) => <a key={id} href={`#${id}`} aria-current={active === id ? 'page' : undefined} className={`relative flex min-h-[72px] items-center text-sm font-semibold transition-colors hover:text-rose ${active === id ? 'text-paper after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-rose' : 'text-[#d3c7bd]'}`}>{label}</a>)}
          </nav>
          <div className="hidden items-center gap-2 lg:flex xl:gap-3">
            {name ? <button type="button" onClick={() => openAccount('profile')} className={`${control} max-w-[180px] truncate border border-white/25 hover:border-rose`}>{name}</button> : <>
              <button type="button" onClick={() => openAccount('login')} className={`${control} px-3 hover:text-rose`}>Log in</button>
              <button type="button" onClick={() => openAccount('signup')} className={`${primary} border border-[#a85768]`}>Sign up <Icon name="arrow" className="size-4" /></button>
            </>}
          </div>
          <button type="button" className="grid size-11 place-items-center border border-white/25 lg:hidden" aria-label={menu ? 'Close menu' : 'Open menu'} aria-expanded={menu} aria-controls="mobile-menu" onClick={() => setMenu(!menu)}><Icon name={menu ? 'close' : 'menu'} /></button>
        </div>
        {menu && <nav id="mobile-menu" aria-label="Mobile navigation" className={`${frame} absolute left-1/2 w-full -translate-x-1/2 border-b border-white/20 bg-night pb-4 lg:hidden`}>
          {links.map(([id, label]) => <a key={id} href={`#${id}`} aria-current={active === id ? 'page' : undefined} onClick={() => setMenu(false)} className="flex min-h-11 items-center border-b border-white/10 hover:text-rose">{label}</a>)}
          <div className="mt-3 flex flex-wrap gap-2">{name ? <button onClick={() => openAccount('profile')} className={primary}>Your account</button> : <><button onClick={() => openAccount('login')} className={control}>Log in</button><button onClick={() => openAccount('signup')} className={primary}>Sign up</button></>}</div>
        </nav>}
      </header>

      <main>
        <section aria-labelledby="hero-title" className={`${frame} grid items-center gap-12 pt-14 pb-12 md:pt-17 md:pb-16 lg:grid-cols-[minmax(0,1fr)_minmax(325px,39%)] lg:gap-8 lg:pt-[66px] lg:pb-[64px] xl:gap-12`}>
          <div className="min-w-0">
            <div className={`${overline} flex items-center gap-3 text-rose`}><Icon name="diamond" className="size-3.5 shrink-0" /> THE ART OF CHECKMATE</div>
            <h1 id="hero-title" className="mt-5 font-editorial text-[clamp(2.8rem,6vw,5.2rem)] leading-[1.055] tracking-[-.055em] lg:text-[clamp(3.69rem,5.3vw,5.2rem)]">
              A checkmate is<br className="hidden lg:block" /> an ending.<br />
              <em className="font-normal text-rose">Sometimes, it’s<br className="hidden lg:block" /> a masterpiece.</em>
            </h1>
            <p className="mt-6 max-w-[425px] text-base leading-[1.65] text-[#dbcec3] sm:text-[17px]">Some mates deserve more than a point. Discover, analyze, and rate the world’s most beautiful finishes with the Mate Beauty Index.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <a href="#analyze" className={`${primary} min-h-12 border border-[#a85768]`}>Analyze a mate <Icon name="arrow" className="size-[18px]" /></a>
              <a href="#explore" className={`${control} min-h-12 border border-white/30 hover:border-rose hover:text-rose`}>Explore the library</a>
            </div>
          </div>

          <figure className="relative mx-auto w-full max-w-[462px] pr-4 sm:pr-8 lg:mx-0 lg:justify-self-end">
            <div className="mb-3 flex items-center justify-between gap-2 text-sm font-semibold tracking-[.12em] text-[#dbc9bb] uppercase">
              <span className="flex items-center gap-2.5"><span className="size-1.5 bg-rose" aria-hidden="true" /> Featured position</span>
              <span className="text-xs text-[#c3afa2]">Fig. 01</span>
            </div>
            <div className="border border-[#5d4c44] bg-[#302724] p-[9px] shadow-[0_16px_38px_#0d090740]">
              <Board fen={finalMove ? opera.fen : '1n2kb1r/p4ppp/4q3/4p1B1/4P3/8/PPP2PPP/2KR4 w - - 0 17'} marks={finalMove ? opera.marks : ['d1']} coordinates label={finalMove ? 'The Opera Game. White rook on d8 checkmates the black king on e8.' : 'The Opera Game before the final move. White rook on d1.'} />
            </div>
            <aside className="absolute right-0 bottom-[77px] flex min-w-[100px] flex-col items-center border border-rule bg-paper px-3.5 py-2.5 text-ink shadow-[0_8px_24px_#21181138] sm:min-w-[115px] sm:px-4 sm:py-3" aria-label={`Mate Beauty Index ${scoreOf(opera)} out of 100`}>
              <span className="text-xs font-bold tracking-[.14em] text-wine uppercase">MBI score</span>
              <span className="font-editorial text-[43px] leading-tight tracking-[-.08em] text-wine sm:text-[48px]">{scoreOf(opera)}</span>
              <span className="text-xs font-bold tracking-[.09em] text-clay uppercase">out of 100</span>
            </aside>
            <figcaption className="mt-2.5 flex min-h-[46px] items-center justify-between gap-2">
              <span><span className="block font-editorial text-lg leading-tight">The Opera Game</span><span className="mt-1 block text-sm text-[#cdbeb2]">Paul Morphy · Paris, 1858</span></span>
              <span className="flex shrink-0 items-center gap-0.5 text-rose">
                <button type="button" onClick={() => setFinalMove(false)} disabled={!finalMove} aria-label="Show position before mate" className="grid size-11 place-items-center hover:bg-white/10 disabled:text-[#9a8a80]"><Icon name="left" className="size-4" /></button>
                <span className="hidden text-sm font-bold whitespace-nowrap min-[375px]:inline" aria-live="polite">{finalMove ? '17. Rd8#' : '16… Nxb8'}</span>
                <button type="button" onClick={() => setFinalMove(true)} disabled={finalMove} aria-label="Show the checkmating move" className="grid size-11 place-items-center hover:bg-white/10 disabled:text-[#9a8a80]"><Icon name="chevron" className="size-4" /></button>
              </span>
            </figcaption>
          </figure>
        </section>

        <section className="bg-paper text-ink" aria-labelledby="mbi-title" id="mbi">
          <div className={`${frame} py-15 sm:py-19`}>
            <SectionLabel>The Mate Beauty Index</SectionLabel>
            <div className="mt-4 grid gap-5 lg:grid-cols-[1fr_360px] lg:items-end xl:grid-cols-[1fr_414px]">
              <h2 id="mbi-title" className={title}>The anatomy of <em className="font-normal text-wine">beauty.</em></h2>
              <p className="max-w-[420px] text-base leading-7 text-clay">What makes a checkmate worth remembering? The MBI looks beyond the result, scoring five qualities that make a finish stand out.</p>
            </div>
            <div className="mt-9 grid grid-cols-1 border-y border-rule sm:grid-cols-2 lg:grid-cols-5">
              {dimensions.map((dimension, i) => <article key={dimension.name} className={`border-rule py-5 sm:px-4 lg:py-6 xl:px-5 ${i > 0 ? 'border-t lg:border-t-0 lg:border-l' : ''} ${i === 1 ? 'sm:border-t-0' : ''} ${i % 2 === 1 ? 'sm:border-l' : ''} ${i === 0 ? 'lg:pl-0 xl:pl-0' : ''}`}>
                <div className="flex items-center justify-between text-wine"><Icon name={dimension.icon} className="size-6" /><span className="text-sm font-semibold tracking-wide text-clay">0{i + 1}</span></div>
                <h3 className="mt-4 font-editorial text-[24px] leading-none tracking-[-.04em]">{dimension.name}</h3>
                <p className="mt-2.5 max-w-[245px] text-sm leading-6 text-clay">{dimension.description}</p>
              </article>)}
            </div>
          </div>
        </section>

        <section className="border-y border-rule bg-parchment text-ink" aria-labelledby="featured-title">
          <div className={`${frame} py-15 sm:py-20`}>
            <SectionLabel>From the collection</SectionLabel>
            <div className="mt-4 mb-8 flex flex-wrap items-end justify-between gap-5">
              <h2 id="featured-title" className={title}>Finishes worth <em className="font-normal text-wine">framing.</em></h2>
              <a href="#explore" className={`${control} border border-[#a69a8d] hover:border-wine hover:text-wine`}>View the collection <Icon name="diagonal" className="size-4" /></a>
            </div>
            <div className="grid gap-7 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">{positions.slice(0, 3).map((position) => <PositionCard key={position.id} position={position} onOpen={() => setSelected(position)} />)}</div>
          </div>
        </section>

        <section id="analyze" className="bg-night text-paper" aria-labelledby="analyzer-title">
          <div className={`${frame} grid gap-9 py-15 sm:py-20 lg:grid-cols-[1fr_1fr] lg:gap-18`}>
            <div>
              <p className={`${overline} text-rose`}>The analysis studio</p>
              <h2 id="analyzer-title" className={`${title} mt-4`}>Look closer at<br className="hidden sm:block" /> <em className="font-normal text-rose">the last move.</em></h2>
              <p className="mt-5 max-w-[415px] leading-7 text-[#dbcec3]">Paste a completed PGN for backend MBI analysis, or paste a final checkmate FEN for a position-only studio estimate.</p>
              <form onSubmit={analyze} noValidate className="mt-7 space-y-3">
                <label htmlFor="pgn" className="block text-sm font-bold">Completed PGN (recommended)</label>
                <textarea id="pgn" rows={5} value={pgn} onChange={(event) => { setPgn(event.target.value); setFeedback(''); }} spellCheck={false} placeholder={'[Result "1-0"]\n\n1. ...'} className="w-full max-w-lg resize-y border border-[#75655c] bg-[#2d2522] px-3 py-3 font-mono text-sm text-paper" />
                <label htmlFor="fen" className="block text-sm font-bold">Final position (FEN)</label>
                <textarea id="fen" rows={2} value={fen} onChange={(event) => { setFen(event.target.value); setFeedback(''); }} spellCheck={false} placeholder="Paste the final checkmate position" className="w-full max-w-lg resize-y border border-[#75655c] bg-[#2d2522] px-3 py-3 font-mono text-sm text-paper" />
                <div className="flex flex-wrap gap-3"><button className={primary} type="submit">Analyze position <Icon name="arrow" className="size-4" /></button><button className={`${control} border border-white/30 hover:border-rose hover:text-rose`} type="button" onClick={() => usePosition(opera)}>Load example</button><button className={`${control} border border-white/30 hover:border-rose hover:text-rose`} type="button" onClick={resetAnalyzer}>Reset</button></div>
                <p role="status" className="min-h-6 text-sm leading-6 text-rose">{feedback}</p>
              </form>
            </div>
            <div className="self-center bg-paper p-4 text-ink sm:p-6">
              <div className="mb-4 flex items-start justify-between gap-3"><div><p className={`${overline} text-wine`}>{analysisLabel}{analysisStale ? ' · previous result' : ''}</p><h3 className="mt-1 font-editorial text-2xl leading-tight">{analysis.title}</h3></div><Score position={analysis} /></div>
              {analysisStale && <p role="status" className="mb-3 border border-rule bg-parchment px-3 py-2 text-sm text-clay">The last input could not be analyzed, so this is the previous result, not a new score.</p>}
              <div className={`grid gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(175px,1fr)] sm:items-center ${analysisStale ? 'opacity-60' : ''}`}>
                <div className="border border-[#6c554a] bg-[#342927] p-1.5"><Board fen={analysis.fen} marks={analysis.marks} flip={flip} label={`${analysis.title} board, ${flip ? 'black' : 'white'} at bottom`} /></div>
                <Breakdown position={analysis} />
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><button type="button" onClick={() => setFlip(!flip)} aria-pressed={flip} className={`${control} px-0 text-wine underline underline-offset-4`}>Flip board</button><span className="flex flex-wrap items-center gap-2"><button type="button" className={secondary} onClick={() => sharePosition(analysis)}>Share</button>{!existing ? <button type="button" className={secondary} onClick={saveAnalysis}>Save to session library</button> : <span className="text-sm text-clay">In the library</span>}</span></div>
              {shareNote && <p role="status" className="mt-2 text-sm text-clay">{shareNote}</p>}
            </div>
          </div>
        </section>

        <section id="explore" className="bg-paper text-ink" aria-labelledby="library-title">
          <div className={`${frame} py-15 sm:py-20`}>
            <SectionLabel>The archive</SectionLabel>
            <h2 id="library-title" className={`${title} mt-4`}>The checkmate <em className="font-normal text-wine">library.</em></h2>
            <div className="mt-6 flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-5">
              <p className="max-w-md leading-7 text-clay">Browse 51 verified finishes, from legendary games to plain mates, every score computed by the MBI engine. Open a position to see what makes it work.</p>
              <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                <label className="flex min-h-11 flex-auto items-center gap-2 border border-[#a69a8d] px-3 text-sm sm:flex-none"><Icon name="search" className="size-4 shrink-0" /><span className="sr-only">Search library</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search positions" className="min-w-0 w-full bg-transparent sm:w-34" /></label>
                <label className="flex min-h-11 flex-auto items-center border border-[#a69a8d] px-3 text-sm sm:flex-none"><span className="sr-only">Filter by pattern</span><select className="w-full bg-paper" value={filter} onChange={(event) => setFilter(event.target.value)}>{patterns.map((pattern) => <option key={pattern}>{pattern}</option>)}</select></label>
                <label className="flex min-h-11 flex-auto items-center border border-[#a69a8d] px-3 text-sm sm:flex-none"><span className="sr-only">Filter by score</span><select className="w-full bg-paper" value={scoreRange} onChange={(event) => setScoreRange(event.target.value)}>{['All scores', '80 and above', '60 to 79', 'Below 60'].map((range) => <option key={range}>{range}</option>)}</select></label>
                <label className="flex min-h-11 flex-auto items-center border border-[#a69a8d] px-3 text-sm sm:flex-none"><span className="sr-only">Sort positions</span><select className="w-full bg-paper" value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}><option value="score-desc">Highest MBI</option><option value="score-asc">Lowest MBI</option><option value="title">Name A to Z</option></select></label>
              </div>
            </div>
            <p role="status" className="mt-4 text-sm text-clay">{filtered.length} {filtered.length === 1 ? 'position' : 'positions'}</p>
            {filtered.length === 0 ? <p className="py-8">No positions match. Try a different search or pattern.</p> : <ul className="mt-2 grid gap-x-10 md:grid-cols-2">{filtered.map((position) => <li key={position.id}>
              <button type="button" onClick={() => setSelected(position)} className="group flex min-h-[88px] w-full items-center gap-3 border-b border-rule py-3 text-left sm:gap-4">
                <span className="block w-14 shrink-0 border border-[#6c554a]"><Board fen={position.fen} marks={position.marks} label={`${position.title} thumbnail`} /></span>
                <span className="min-w-0 grow"><span className="block font-editorial text-xl leading-tight group-hover:text-wine">{position.title}</span><span className="mt-1 block text-sm text-clay">{position.pattern}{position.move ? ` · ${position.move}` : ''}</span></span>
                <Score position={position} /><Icon name="chevron" className="size-4 shrink-0 text-wine" />
              </button>
            </li>)}</ul>}
          </div>
        </section>

        <section id="community" className="border-y border-rule bg-parchment text-ink" aria-labelledby="community-title">
          <div className={`${frame} grid gap-10 py-15 sm:py-20 lg:grid-cols-[.9fr_1.1fr] lg:gap-18`}>
            <div>
              <SectionLabel>The community</SectionLabel>
              <h2 id="community-title" className={`${title} mt-4`}>Good mates deserve<br className="hidden xl:block" /> <em className="font-normal text-wine">good company.</em></h2>
              <p className="mt-5 max-w-[390px] leading-7 text-clay">Guess today's MBI, vote on which mate is more beautiful, or create an account to connect Chess.com or Lichess and import your own checkmates. Without an account, votes, favorites, studies and guesses stay in this browser.</p>
              <div className="mt-6 flex flex-wrap gap-3"><a href="#explore" className={primary}>Find a favorite <Icon name="arrow" className="size-4" /></a><span className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-wine"><Icon name="heart" /> {liked.length} {liked.length === 1 ? 'favorite' : 'favorites'} saved locally</span></div>
            </div>
            <div id="leaderboard" className="min-w-0 scroll-mt-6 border-t-2 border-wine bg-paper p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-editorial text-3xl">Leaderboard</h3><Icon name="spark" className="size-5 text-wine" /></div>
              <div className="mt-3 flex flex-wrap gap-1 border-b border-rule" role="group" aria-label="Leaderboard scope">
                {([['curated', 'Top mates'], ['session', 'My studies'], ['favorites', 'Favorites']] as const).map(([scope, label]) => <button type="button" key={scope} aria-pressed={ranking === scope} onClick={() => setRanking(scope)} className={`${control} px-2 sm:px-3 ${ranking === scope ? 'border-b-2 border-wine text-wine' : 'text-clay hover:text-wine'}`}>{label}</button>)}
              </div>
              {ranked.length === 0 ? <p className="py-5 text-sm leading-6 text-clay">{ranking === 'favorites' ? <>No favorites yet. <a href="#explore" className="font-bold text-wine underline underline-offset-4">Browse the library</a> and favorite a mate to pin it here.</> : <>No studies yet. <a href="#analyze" className="font-bold text-wine underline underline-offset-4">Analyze and save a mate</a> to add it here.</>}</p> : <ol className="mt-1">
                {ranked.map((position, i) => <li key={position.id}><button type="button" onClick={() => setSelected(position)} className="group grid min-h-[51px] w-full grid-cols-[25px_minmax(0,1fr)_auto] items-center gap-2 border-b border-rule py-2.5 text-left sm:gap-3"><span className="text-sm tabular-nums text-clay">{String(i + 1).padStart(2, '0')}</span><span className="text-sm font-bold group-hover:text-wine">{position.title}</span><span className="text-sm font-bold whitespace-nowrap text-wine">{scoreOf(position)} MBI</span></button></li>)}
              </ol>}
            </div>
          </div>
          <div className={`${frame} pb-15 sm:pb-20`}>
            <div className="mb-8 border-t-2 border-wine bg-paper p-4 sm:p-6">
              <p className={`${overline} text-wine`}>Mate of the day</p>
              <div className="mt-3 grid gap-6 sm:grid-cols-[minmax(0,320px)_1fr] sm:items-center">
                <div className="bg-[#342927] p-2"><Board fen={mateOfDay.fen} marks={mateOfDay.marks} label={`${mateOfDay.title} final position`} /></div>
                <div>
                  <h3 className="font-editorial text-3xl">{mateOfDay.title}</h3>
                  <p className="mt-1 text-sm text-clay">{mateOfDay.credit} · {mateOfDay.pattern}{mateOfDay.move ? ` · ${mateOfDay.move}` : ''}</p>
                  {guessResult ? <>
                    <p role="status" className="mt-4 leading-7">You guessed <strong>{guessResult.guess}</strong>. The engine gives it <strong className="text-wine">{guessResult.actual} MBI</strong>. {Math.abs(guessResult.guess - guessResult.actual) <= 5 ? 'Nearly exact. The index agrees with your eye.' : Math.abs(guessResult.guess - guessResult.actual) <= 15 ? 'Close. Beauty is partly in the eye of the beholder.' : 'Far apart this time. Open it in the library to see why.'}</p>
                    <div className="mt-4 flex flex-wrap gap-3"><button type="button" className={secondary} onClick={() => setSelected(mateOfDay)}>See the breakdown</button><button type="button" className={secondary} onClick={() => sharePosition(mateOfDay)}>Share</button></div>
                  </> : <>
                    <p className="mt-4 max-w-md leading-7 text-clay">How beautiful is this finish? Guess its Mate Beauty Index, then reveal the engine score. One guess a day, stored locally in this browser.</p>
                    <label htmlFor="mbi-guess" className="mt-4 block text-sm font-bold">Your guess: {guess} MBI</label>
                    <input id="mbi-guess" type="range" min={0} max={100} value={guess} onChange={(event) => setGuess(Number(event.target.value))} className="mt-2 w-full max-w-md accent-[#7a2e3f]" />
                    <div className="mt-3"><button type="button" className={primary} onClick={submitGuess}>Reveal the score</button></div>
                  </>}
                </div>
              </div>
            </div>
            <div className="border-t-2 border-wine bg-paper p-4 sm:p-6">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className={`${overline} text-wine`}>Teach the index</p>
                  <h3 className="mt-1 font-editorial text-3xl">Which mate is more beautiful?</h3>
                  <p className="mt-2 max-w-xl text-sm leading-6 text-clay">Your intuition calibrates the Mate Beauty Index. The engine score is a starting point, community votes move it. Votes are stored in this browser for now. {totalVotes} {totalVotes === 1 ? 'vote' : 'votes'} so far.</p>
                </div>
                <button type="button" className={secondary} onClick={() => setPairIndex((index) => index + 1)}>Skip pair</button>
              </div>
              <div className="mt-5 grid gap-5 sm:grid-cols-2">
                {[pairA, pairB].map((position) => (
                  <article key={position.id} className="border border-rule p-3">
                    <div className="bg-[#342927] p-2"><Board fen={position.fen} marks={position.marks} label={`${position.title} final position`} /></div>
                    <div className="mt-3 flex items-start justify-between gap-3">
                      <div><h4 className="font-editorial text-xl leading-tight">{position.title}</h4><p className="mt-1 text-sm text-clay">{position.pattern} · Engine MBI {scoreOf(position)}</p></div>
                      <span className="text-sm font-bold text-wine">{votes[position.id] ?? 0} votes</span>
                    </div>
                    <button type="button" className={`${primary} mt-3 w-full`} onClick={() => voteFor(position)}>This one is more beautiful</button>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="bg-wine text-paper" aria-labelledby="join-title">
          <div className={`${frame} relative isolate overflow-hidden py-15 sm:py-20`}>
            <svg aria-hidden="true" viewBox="0 0 260 260" className="pointer-events-none absolute -right-11 -bottom-30 -z-10 hidden w-[470px] text-white/15 sm:block" fill="none" stroke="currentColor" strokeWidth=".5"><path d="M130 3 257 130 130 257 3 130 130 3Zm0 18 109 109-109 109L21 130 130 21Zm0 22 87 87-87 87-87-87 87-87Zm0 21 66 66-66 66-66-66 66-66Z"/><path d="M130 3v254M3 130h254M65 65l130 130M195 65 65 195"/><circle cx="130" cy="130" r="105"/><circle cx="130" cy="130" r="55"/></svg>
            <p className={`${overline} text-[#f5cbd1]`}>Your move</p>
            <h2 id="join-title" className={`${title} mt-4`}>Make the ending <em className="font-normal">count.</em></h2>
            <p className="mt-5 max-w-lg leading-7 text-[#fae2e4]">Explore the collection, study the details, and give an extraordinary checkmate the credit it deserves.</p>
            <button type="button" className={`${control} mt-6 min-h-12 bg-paper text-wine hover:bg-[#f4d9dc]`} onClick={() => openAccount(name ? 'profile' : 'signup')}>{name ? 'Open your account' : 'Sign up for RateUrMate'} <Icon name="arrow" className="size-4" /></button>
          </div>
        </section>
      </main>
    </div>
    <footer className="bg-night text-paper"><div className={`${frame} flex flex-wrap items-center justify-between gap-4 py-7`}><Brand /><p className="text-sm text-[#d3c7bd]">A journal for the art of checkmate.</p>
      <nav aria-label="Footer" className="flex flex-wrap gap-4 text-sm font-bold">
        <a href="https://www.instagram.com/rateumate" target="_blank" rel="noreferrer" className="flex min-h-11 items-center hover:text-rose">Instagram @rateumate</a>
        <a href="/privacy.html" className="flex min-h-11 items-center hover:text-rose">Privacy</a>
        <a href="/terms.html" className="flex min-h-11 items-center hover:text-rose">Terms</a>
      </nav><a href="#home" className="flex min-h-11 items-center gap-2 text-sm font-bold hover:text-rose">Back to top <Icon name="diagonal" className="size-4" /></a></div></footer>

    {selected && <Dialog title={selected.title} onClose={() => setSelected(null)}>
      <div className="grid gap-5 sm:grid-cols-2 sm:items-start">
        <div className="border border-[#6c554a] bg-[#342927] p-2"><Board fen={selected.fen} marks={selected.marks} coordinates label={`${selected.title}, final position`} /></div>
        <div><p className="text-sm text-clay">{selected.credit}{selected.move ? ` · ${selected.move}` : ''}</p><div className="my-3"><Score position={selected} /></div><p className="mb-4 text-sm leading-6 text-clay">{selected.note}</p><Breakdown position={selected} /></div>
      </div>
      <div className="mt-5 flex flex-wrap gap-3"><a href="#analyze" onClick={() => usePosition(selected)} className={primary}>Open in analyzer <Icon name="arrow" className="size-4" /></a><button type="button" aria-pressed={liked.includes(selected.id)} className={secondary} onClick={() => setLiked((current) => current.includes(selected.id) ? current.filter((id) => id !== selected.id) : [...current, selected.id])}><Icon name="heart" className={`size-4 ${liked.includes(selected.id) ? 'fill-wine text-wine' : ''}`} /> {liked.includes(selected.id) ? 'Favorited' : 'Add to favorites'}</button><button type="button" className={secondary} onClick={() => sharePosition(selected)}>Share</button></div>
      {shareNote && <p role="status" className="mt-3 text-sm text-clay">{shareNote}</p>}
    </Dialog>}
    {modal && <Dialog title={modal === 'profile' ? 'Your account' : modal === 'login' ? 'Log in' : modal === 'forgot' ? 'Reset your password' : modal === 'reset' ? 'Choose a new password' : 'Join RateUrMate'} onClose={() => setModal(null)}>
      {modal === 'profile' ? (!user ? <>
        <p className="leading-7 text-clay">Log in to connect Chess.com or Lichess and import your checkmates.</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="button" className={primary} onClick={() => openAccount('login')}>Log in</button>
          <button type="button" className={secondary} onClick={() => openAccount('signup')}>Sign up</button>
        </div>
      </> : <>
        <p className="leading-7 text-clay">Signed in as <strong className="text-ink">{user.display_name}</strong> ({user.email}). Your studies and favorites sync to this account.</p>
        {accountNote && <p role="status" className="mt-4 border border-rule bg-parchment px-3 py-2 text-sm leading-6">{accountNote}</p>}

        <section aria-labelledby="chesscom-title" className="mt-6 border-t-2 border-wine pt-4">
          <h3 id="chesscom-title" className="font-editorial text-2xl">Chess.com</h3>
          {(() => {
            const account = accounts.find((entry) => entry.provider === 'chesscom');
            if (!account) return <>
              <p className="mt-2 text-sm leading-6 text-clay">Link your Chess.com username, prove it is yours with a short code in your profile, then import your checkmate wins from the last three months.</p>
              <form className="mt-3 flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void accountAction('chesscom-link', async () => {
                const result = await apiCall<{ account: LinkedAccount }>('/api/accounts/chesscom', authToken, { method: 'POST', body: JSON.stringify({ username: chesscomName }) });
                return `Put the code ${result.account.verification_code} in the location field of your Chess.com profile, then press Verify. Chess.com data can refresh with a delay.`;
              }); }}>
                <label className="sr-only" htmlFor="chesscom-username">Chess.com username</label>
                <input id="chesscom-username" value={chesscomName} onChange={(event) => setChesscomName(event.target.value)} required maxLength={40} placeholder="Chess.com username" className="min-h-11 flex-auto border border-[#a69a8d] px-3" />
                <button type="submit" disabled={accountBusy !== ''} className={primary}>{accountBusy === 'chesscom-link' ? 'Linking...' : 'Link Chess.com'}</button>
              </form>
            </>;
            return <>
              <p className="mt-2 text-sm leading-6 text-clay"><strong className="text-ink">{account.username}</strong> · {account.verified ? 'verified' : 'not verified yet'}
                {Object.entries(account.ratings).length > 0 && <> · {Object.entries(account.ratings).map(([kind, value]) => `${kind} ${value.rating}`).join(' · ')}</>}
              </p>
              {!account.verified && account.verification_code && <p className="mt-2 text-sm leading-6">Put this code in the <strong>location</strong> field of your Chess.com profile: <code className="bg-parchment px-2 py-1 font-bold text-wine">{account.verification_code}</code> You can remove it after verification. Chess.com data can refresh with a delay, so verification may need a later retry.</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {!account.verified && <button type="button" disabled={accountBusy !== ''} className={primary} onClick={() => void accountAction('chesscom-verify', async () => {
                  await apiCall('/api/accounts/chesscom/verify', authToken, { method: 'POST' });
                  return 'Chess.com account verified. Now import your mates.';
                })}>{accountBusy === 'chesscom-verify' ? 'Checking...' : 'Verify'}</button>}
                {account.verified && <button type="button" disabled={accountBusy !== ''} className={primary} onClick={() => void accountAction('chesscom-import', async () => {
                  const result = await apiCall<{ imported: number; duplicates: number; scanned: number; best_mate: ImportedMate | null }>('/api/accounts/chesscom/import', authToken, { method: 'POST' });
                  return importResultNote(result, 'Chess.com');
                })}>{accountBusy === 'chesscom-import' ? 'Importing mates...' : 'Import my mates'}</button>}
                <button type="button" disabled={accountBusy !== ''} className={secondary} onClick={() => void accountAction('chesscom-disconnect', async () => {
                  await apiCall('/api/accounts/chesscom', authToken, { method: 'DELETE' });
                  return 'Chess.com disconnected. Imported mates stay in your account.';
                })}>Disconnect</button>
              </div>
            </>;
          })()}
        </section>

        <section aria-labelledby="lichess-title" className="mt-6 border-t-2 border-wine pt-4">
          <h3 id="lichess-title" className="font-editorial text-2xl">Lichess</h3>
          {(() => {
            const account = accounts.find((entry) => entry.provider === 'lichess');
            if (!account) return <>
              <p className="mt-2 text-sm leading-6 text-clay">Connect with Lichess securely. We never see your Lichess password, and we only read your public profile and games.</p>
              <button type="button" disabled={accountBusy !== ''} className={`${primary} mt-3`} onClick={() => void connectLichess()}>{accountBusy === 'lichess-connect' ? 'Opening Lichess...' : 'Connect Lichess'}</button>
            </>;
            return <>
              <p className="mt-2 text-sm leading-6 text-clay"><strong className="text-ink">{account.username}</strong> · verified
                {Object.entries(account.ratings).length > 0 && <> · {Object.entries(account.ratings).map(([kind, value]) => `${kind} ${value.rating}`).join(' · ')}</>}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" disabled={accountBusy !== ''} className={primary} onClick={() => void accountAction('lichess-import', async () => {
                  const result = await apiCall<{ imported: number; duplicates: number; scanned: number; best_mate: ImportedMate | null }>('/api/accounts/lichess/import', authToken, { method: 'POST' });
                  return importResultNote(result, 'Lichess');
                })}>{accountBusy === 'lichess-import' ? 'Importing mates...' : 'Import my mates'}</button>
                <button type="button" disabled={accountBusy !== ''} className={secondary} onClick={() => void accountAction('lichess-disconnect', async () => {
                  await apiCall('/api/accounts/lichess', authToken, { method: 'DELETE' });
                  return 'Lichess disconnected and its token revoked. Imported mates stay in your account.';
                })}>Disconnect</button>
              </div>
            </>;
          })()}
        </section>

        {importedMates.length > 0 && <section aria-labelledby="my-mates-title" className="mt-6 border-t-2 border-wine pt-4">
          <h3 id="my-mates-title" className="font-editorial text-2xl">My most beautiful mates</h3>
          <div className="mt-3 grid gap-5 sm:grid-cols-[minmax(0,240px)_1fr] sm:items-center">
            <div className="bg-[#342927] p-2"><Board fen={importedMates[0].final_fen} label={`Your most beautiful mate, ${importedMates[0].mating_move} against ${importedMates[0].opponent}`} /></div>
            <div>
              <p className="text-sm font-bold uppercase tracking-[.14em] text-wine">Your best mate</p>
              <p className="mt-1 font-editorial text-5xl text-wine">{Math.round(importedMates[0].mbi_score)} <span className="text-lg">MBI</span></p>
              <p className="mt-2 text-sm leading-6 text-clay">{importedMates[0].mating_move} vs {importedMates[0].opponent} · {importedMates[0].provider === 'lichess' ? 'Lichess' : 'Chess.com'} {importedMates[0].time_class}{importedMates[0].patterns.length ? ` · ${importedMates[0].patterns.join(', ')}` : ''}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={secondary} onClick={() => { setSelected(mateToPosition(importedMates[0])); setModal(null); }}>See the breakdown</button>
                <button type="button" className={secondary} onClick={() => sharePosition(mateToPosition(importedMates[0]))}>Share</button>
                {importedMates[0].source_url && <a className={secondary} href={importedMates[0].source_url} target="_blank" rel="noreferrer">Original game</a>}
              </div>
            </div>
          </div>
          <ol className="mt-4">
            {importedMates.slice(0, 10).map((mate, index) => <li key={`${mate.provider}-${mate.id}`}>
              <button type="button" onClick={() => { setSelected(mateToPosition(mate)); setModal(null); }} className="group grid min-h-[51px] w-full grid-cols-[25px_minmax(0,1fr)_auto] items-center gap-2 border-b border-rule py-2.5 text-left">
                <span className="text-sm tabular-nums text-clay">{String(index + 1).padStart(2, '0')}</span>
                <span className="text-sm font-bold group-hover:text-wine">{mate.mating_move} vs {mate.opponent} <span className="font-normal text-clay">· {mate.provider === 'lichess' ? 'Lichess' : 'Chess.com'}{mate.player_rating ? ` · rated ${mate.player_rating}` : ''}</span></span>
                <span className="text-sm font-bold whitespace-nowrap text-wine">{Math.round(mate.mbi_score)} MBI</span>
              </button>
            </li>)}
          </ol>
        </section>}

        <div className="mt-6 flex flex-wrap gap-3 border-t border-rule pt-4">
          <button type="button" className={secondary} onClick={() => void logout()}>Log out</button>
          <button type="button" className={`${secondary} hover:border-wine hover:text-wine`} onClick={() => {
            if (!window.confirm('Delete your RateUrMate account, linked accounts and imported mates? This cannot be undone.')) return;
            void accountAction('delete-account', async () => {
              await apiCall('/api/auth/me', authToken, { method: 'DELETE' });
              await logout();
              return 'Account deleted.';
            });
          }}>Delete account</button>
        </div>
      </>) : modal === 'forgot' ? <form noValidate onSubmit={(event) => void submitForgot(event)}>
        <p className="mb-5 leading-7 text-clay">Enter the email you signed up with and we will send you a link to choose a new password.</p>
        <label htmlFor="forgot-email" className="mb-2 block text-sm font-bold">Email</label>
        <input id="forgot-email" type="email" value={authForm.email} onChange={(event) => setAuthForm({ ...authForm, email: event.target.value })} required autoComplete="email" className="block min-h-11 w-full border border-[#a69a8d] px-3" placeholder="you@example.com" />
        {authError && <p role="alert" className="mt-3 text-sm font-bold text-wine">{authError}</p>}
        {authNote && <p role="status" className="mt-3 border border-rule bg-parchment px-3 py-2 text-sm leading-6">{authNote}</p>}
        <button type="submit" disabled={accountBusy !== ''} className={`${primary} mt-5`}>
          {accountBusy === 'forgot' ? 'Sending...' : 'Send reset link'} <Icon name="arrow" className="size-4" />
        </button>
        <p className="mt-4 text-sm text-clay">Remembered it? <button type="button" className="font-bold text-wine underline underline-offset-4" onClick={() => openAccount('login')}>Log in</button></p>
      </form> : modal === 'reset' ? <form noValidate onSubmit={(event) => void submitReset(event)}>
        <p className="mb-5 leading-7 text-clay">Choose a new password for your RateUrMate account. This signs you out everywhere else.</p>
        <label htmlFor="reset-password" className="mb-2 block text-sm font-bold">New password</label>
        <input id="reset-password" type="password" value={authForm.password} onChange={(event) => setAuthForm({ ...authForm, password: event.target.value })} required minLength={8} autoComplete="new-password" className="mb-4 block min-h-11 w-full border border-[#a69a8d] px-3" placeholder="At least 8 characters" />
        <label htmlFor="reset-confirm" className="mb-2 block text-sm font-bold">Confirm new password</label>
        <input id="reset-confirm" type="password" value={authForm.confirmPassword} onChange={(event) => setAuthForm({ ...authForm, confirmPassword: event.target.value })} required minLength={8} autoComplete="new-password" className="block min-h-11 w-full border border-[#a69a8d] px-3" placeholder="Same password again" />
        {authError && <p role="alert" className="mt-3 text-sm font-bold text-wine">{authError}</p>}
        <button type="submit" disabled={accountBusy !== ''} className={`${primary} mt-5`}>
          {accountBusy === 'reset' ? 'Updating...' : 'Set new password'} <Icon name="arrow" className="size-4" />
        </button>
        <p className="mt-4 text-sm text-clay">Link expired? <button type="button" className="font-bold text-wine underline underline-offset-4" onClick={() => openAccount('forgot')}>Request a new one</button></p>
      </form> : <form noValidate onSubmit={(event) => void submitAuth(event, modal)}>
        <p className="mb-5 leading-7 text-clay">{modal === 'signup'
          ? 'Create a real RateUrMate account to connect Chess.com or Lichess and import your most beautiful checkmates.'
          : 'Welcome back. Log in to your mates, studies and favorites.'}</p>
        {modal === 'signup' && <>
          <label htmlFor="auth-name" className="mb-2 block text-sm font-bold">Display name</label>
          <input id="auth-name" value={authForm.displayName} onChange={(event) => setAuthForm({ ...authForm, displayName: event.target.value })} required maxLength={80} autoComplete="name" className="mb-4 block min-h-11 w-full border border-[#a69a8d] px-3" placeholder="e.g. The Open File" />
        </>}
        <label htmlFor="auth-email" className="mb-2 block text-sm font-bold">Email</label>
        <input id="auth-email" type="email" value={authForm.email} onChange={(event) => setAuthForm({ ...authForm, email: event.target.value })} required autoComplete="email" className="mb-4 block min-h-11 w-full border border-[#a69a8d] px-3" placeholder="you@example.com" />
        <label htmlFor="auth-password" className="mb-2 block text-sm font-bold">Password</label>
        <input id="auth-password" type="password" value={authForm.password} onChange={(event) => setAuthForm({ ...authForm, password: event.target.value })} required minLength={modal === 'signup' ? 8 : 1} autoComplete={modal === 'signup' ? 'new-password' : 'current-password'} className="block min-h-11 w-full border border-[#a69a8d] px-3" placeholder={modal === 'signup' ? 'At least 8 characters' : 'Your password'} />
        {authError && <p role="alert" className="mt-3 text-sm font-bold text-wine">{authError}</p>}
        {authNote && <p role="status" className="mt-3 border border-rule bg-parchment px-3 py-2 text-sm leading-6">{authNote}</p>}
        <button type="submit" disabled={accountBusy !== ''} className={`${primary} mt-5`}>
          {accountBusy === modal ? 'Working...' : modal === 'signup' ? 'Create account' : 'Log in'} <Icon name="arrow" className="size-4" />
        </button>
        {modal === 'login' && <p className="mt-4 text-sm text-clay"><button type="button" className="font-bold text-wine underline underline-offset-4" onClick={() => openAccount('forgot')}>Forgot password?</button></p>}
        <p className="mt-4 text-sm text-clay">{modal === 'signup' ? 'Already have an account?' : 'New to RateUrMate?'} <button type="button" className="font-bold text-wine underline underline-offset-4" onClick={() => openAccount(modal === 'signup' ? 'login' : 'signup')}>{modal === 'signup' ? 'Log in' : 'Sign up'}</button></p>
      </form>}
    </Dialog>}
  </>;
}
