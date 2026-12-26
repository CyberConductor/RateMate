import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { checkmate, dimensions, positions, scoreOf } from './chess';
import { Board, Piece } from './board';
import AnalyzerPage from './analyzer';
import Leaderboard from './leaderboard';
import { apiBase, apiCall } from './api';
import { eraOf, exploreGames } from './exploreGames';
import type { Position } from './chess';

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
  return <dialog ref={ref} aria-labelledby="dialog-title" onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }} className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[min(680px,calc(100%-2rem))] overflow-y-auto border border-[#c9b995] bg-[#e9dcbc] text-ink shadow-[0_24px_60px_#21181155] backdrop:bg-black/65">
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
  published?: boolean;
  verified?: boolean;
  can_publish?: boolean;
};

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


// Actions for one imported mate: analyze the full game, publish or
// unpublish it, and see why publishing is blocked when it is.
function MateActions({ mate, busy, onTogglePublish, onBreakdown }: {
  mate: ImportedMate;
  busy: boolean;
  onTogglePublish: (mate: ImportedMate) => void;
  onBreakdown: (mate: ImportedMate) => void;
}) {
  const published = Boolean(mate.published);
  const canPublish = mate.can_publish ?? true;
  const blocked = !published && !canPublish;
  return <div>
    <div className="flex flex-wrap gap-2">
      <a href={`/analyze?mate=${mate.id}`} className={primary}>
        Analyze game <Icon name="arrow" className="size-4" />
      </a>
      <button
        type="button"
        aria-pressed={published}
        disabled={busy || blocked}
        onClick={() => onTogglePublish(mate)}
        className={`${secondary} disabled:opacity-50`}
      >
        {busy ? 'Working...' : published ? 'Unpublish' : 'Publish to leaderboard'}
      </button>
      <button type="button" className={secondary} onClick={() => onBreakdown(mate)}>
        See the breakdown
      </button>
      {mate.source_url && (
        <a className={secondary} href={mate.source_url} target="_blank" rel="noreferrer">Original game</a>
      )}
    </div>
    <p className="mt-2 text-sm leading-6 text-clay">
      <span className={`mr-2 px-2 py-0.5 text-xs font-bold tracking-[.1em] uppercase ${published ? 'bg-wine text-paper' : 'border border-rule text-clay'}`}>
        {published ? 'Published' : 'Private'}
      </span>
      {published
        ? 'This mate is on the public leaderboard, ranked under your account.'
        : blocked
          ? mate.provider === 'chesscom'
            ? 'Only you can see this mate. Verify your Chess.com account (profile code above) to publish it.'
            : 'Only you can see this mate. Verify the linked account to publish it.'
          : 'Only you can see this mate. Publish it to enter the leaderboard under your account.'}
    </p>
  </div>;
}


type TeaserPlayer = { display_name: string; best_mbi: number; published_count: number };

// Home teaser only: top three accounts by best published mate, or an
// honest invitation while the board is still empty.
function LeaderboardTeaser({ onJoin }: { onJoin: () => void }) {
  const [players, setPlayers] = useState<TeaserPlayer[] | null>(null);
  useEffect(() => {
    let live = true;
    apiCall<{ players: TeaserPlayer[] }>('/api/leaderboard/players', null)
      .then((result) => { if (live) setPlayers((result.players ?? []).slice(0, 3)); })
      .catch(() => { if (live) setPlayers([]); });
    return () => { live = false; };
  }, []);
  if (players && players.length > 0) {
    return <ol className="border-t border-rule">
      {players.map((player, i) => <li key={player.display_name} className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-baseline gap-4 border-b border-rule py-4">
        <span className="font-editorial text-2xl text-wine tabular-nums">{i + 1}</span>
        <span className="min-w-0"><span className="block truncate font-editorial text-2xl leading-tight">{player.display_name}</span>
        <span className="mt-0.5 block text-sm text-clay">{player.published_count} published {player.published_count === 1 ? 'mate' : 'mates'}</span></span>
        <span className="text-right"><span className="font-editorial text-4xl leading-none text-wine">{Math.round(player.best_mbi)}</span>
        <span className="ml-1.5 text-xs font-bold tracking-[.12em] text-clay uppercase">MBI</span></span>
      </li>)}
    </ol>;
  }
  return <div className="border-y border-rule py-8">
    <p className="font-editorial text-3xl leading-snug">The board is empty. <em className="font-normal text-wine">For now.</em></p>
    <p className="mt-3 max-w-md leading-7 text-clay">No published mates yet. Import your Chess.com or Lichess games, publish your most beautiful finish, and take the first line.</p>
    <button type="button" onClick={onJoin} className={`${primary} mt-6 min-h-12`}>Import your games <Icon name="arrow" className="size-4" /></button>
  </div>;
}

export default function App() {
  const opera = positions[0];
  const isAnalyzerPage = window.location.pathname.replace(/^\/+|\/+$/g, '') === 'analyze';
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
  const [publishBusy, setPublishBusy] = useState<number | null>(null);
  const [gameQuery, setGameQuery] = useState('');
  const [gamePattern, setGamePattern] = useState('All patterns');
  const [gameEra, setGameEra] = useState('All eras');
  const [gameScore, setGameScore] = useState('All scores');
  const [pairIndex, setPairIndex] = useState(0);
  const [votes, setVotes] = useState<Record<string, number>>(() => {
    try { return JSON.parse(localStorage.getItem('rateurmate-votes') ?? '{}'); }
    catch { return {}; }
  });

  const view = ['explore', 'community', 'leaderboard'].includes(active) ? active : 'home';

  useEffect(() => {
    const update = () => {
      setActive(window.location.hash.slice(1) || 'home');
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);

  useEffect(() => {
    // Deep links: /#leaderboard must scroll on first load, and clean paths
    // like /analyze (served by the SPA fallback) map to their section.
    const pathSection = window.location.pathname.replace(/^\/+|\/+$/g, '');
    const section = window.location.hash.slice(1)
      || (links.some(([id]) => id === pathSection) ? pathSection : '');
    if (!section || section === 'home' || section === 'analyze') return;
    if (!window.location.hash) window.history.replaceState(null, '', `/#${section}`);
    setActive(section);
    window.scrollTo(0, 0);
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
  const gamePatterns = ['All patterns', ...new Set(exploreGames.map((game) => game.pattern))];
  const filteredGames = exploreGames.filter((game) =>
    (gamePattern === 'All patterns' || game.pattern === gamePattern)
    && (gameEra === 'All eras' || eraOf(game.year) === gameEra)
    && (gameScore === 'All scores'
      || (gameScore === '80 and above' && game.mbi >= 80)
      || (gameScore === '70 to 79' && game.mbi >= 70 && game.mbi < 80)
      || (gameScore === 'Below 70' && game.mbi < 70))
    && [game.title, game.white, game.black, game.pattern, game.site, String(game.year)]
      .join(' ').toLowerCase().includes(gameQuery.trim().toLowerCase()));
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

  async function togglePublish(mate: ImportedMate) {
    if (!authToken) return;
    const nextPublished = !mate.published;
    setPublishBusy(mate.id);
    setAccountNote('');
    try {
      const result = await apiCall<{ mate: Partial<ImportedMate> & { published?: boolean } }>(
        `/api/mates/${mate.id}/publish`, authToken, {
          method: 'POST',
          body: JSON.stringify({ published: nextPublished }),
        });
      setImportedMates((current) => current.map((entry) => entry.id === mate.id
        ? {
          ...entry,
          published: result.mate?.published ?? nextPublished,
          verified: result.mate?.verified ?? entry.verified,
          can_publish: result.mate?.can_publish ?? entry.can_publish,
        }
        : entry));
      setAccountNote(nextPublished
        ? 'Published. Your mate now ranks on the leaderboard under your account.'
        : 'Unpublished. The mate is private again and off the leaderboard.');
    } catch (error) {
      setAccountNote(error instanceof Error ? error.message : 'Publishing failed.');
    } finally {
      setPublishBusy(null);
    }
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
            {links.map(([id, label]) => <a key={id} href={id === 'analyze' ? '/analyze' : id === 'home' && isAnalyzerPage ? '/' : `#${id}`} aria-current={active === id ? 'page' : undefined} className={`relative flex min-h-[72px] items-center text-sm font-semibold transition-colors hover:text-rose ${active === id ? 'text-paper after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-rose' : 'text-[#d3c7bd]'}`}>{label}</a>)}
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
          {links.map(([id, label]) => <a key={id} href={id === 'analyze' ? '/analyze' : id === 'home' && isAnalyzerPage ? '/' : `#${id}`} aria-current={active === id ? 'page' : undefined} onClick={() => setMenu(false)} className="flex min-h-11 items-center border-b border-white/10 hover:text-rose">{label}</a>)}
          <div className="mt-3 flex flex-wrap gap-2">{name ? <button onClick={() => openAccount('profile')} className={primary}>Your account</button> : <><button onClick={() => openAccount('login')} className={control}>Log in</button><button onClick={() => openAccount('signup')} className={primary}>Sign up</button></>}</div>
        </nav>}
      </header>

      <main>
        {isAnalyzerPage ? <div className="bg-parchment text-ink"><AnalyzerPage apiBase={apiBase()} /></div> : <>
        {view === 'home' && <>
        <section aria-labelledby="hero-title" className={`${frame} animate-rise grid items-center gap-12 pt-14 pb-16 md:pt-20 md:pb-24 lg:grid-cols-[minmax(0,1fr)_minmax(325px,39%)] lg:gap-8 xl:gap-12`}>
          <div className="min-w-0">
            <div className={`${overline} flex items-center gap-3 text-rose`}><Icon name="diamond" className="size-3.5 shrink-0" /> THE ART OF CHECKMATE</div>
            <h1 id="hero-title" className="mt-6 font-editorial text-[clamp(3rem,6.5vw,5.6rem)] leading-[1.03] tracking-[-.055em]">
              Not all checkmates<br className="hidden lg:block" /> are <em className="font-normal text-rose">equal.</em>
            </h1>
            <p className="mt-7 max-w-[440px] text-[17px] leading-[1.65] text-[#dbcec3]">RateUrMate scores the beauty of a finish with the Mate Beauty Index. Analyze a mate, import your own games, and see where your best ending stands.</p>
            <div className="mt-9 flex flex-wrap items-center gap-4">
              <a href="/analyze" className={`${primary} min-h-13 border border-[#a85768] px-7 text-[15px]`}>Analyze a mate <Icon name="arrow" className="size-[18px]" /></a>
              <button type="button" onClick={() => openAccount(name ? 'profile' : 'signup')} className="min-h-11 text-[15px] font-bold text-paper underline decoration-rose decoration-2 underline-offset-8 hover:text-rose">Import your games</button>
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
            <aside className="absolute right-0 bottom-[77px] flex min-w-[100px] flex-col items-center border border-rule bg-parchment px-3.5 py-2.5 text-ink shadow-[0_8px_24px_#21181138] sm:min-w-[115px] sm:px-4 sm:py-3" aria-label={`Mate Beauty Index ${scoreOf(opera)} out of 100`}>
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

        <section className="bg-parchment text-ink" aria-labelledby="mbi-title" id="mbi">
          <div className={`${frame} py-14 sm:py-18`}>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <SectionLabel>The Mate Beauty Index</SectionLabel>
                <h2 id="mbi-title" className={`${title} mt-3`}>How beauty is <em className="font-normal text-wine">scored.</em></h2>
              </div>
              <p className="max-w-sm leading-7 text-clay">Five qualities, one number. The same final move can be routine or unforgettable, depending on the story behind it.</p>
            </div>
            <ol className="mt-10 border-t-2 border-ink">
              {dimensions.map((dimension, i) => <li key={dimension.name} className="grid grid-cols-[44px_minmax(0,1fr)] items-baseline gap-x-4 border-b border-rule py-4 sm:grid-cols-[56px_minmax(0,300px)_minmax(0,1fr)_auto] sm:gap-x-6">
                <span className="font-editorial text-xl text-wine tabular-nums">0{i + 1}</span>
                <h3 className="font-editorial text-[26px] leading-tight tracking-[-.03em]">{dimension.name}</h3>
                <p className="col-start-2 mt-1 max-w-xl text-[15px] leading-6 text-clay sm:col-start-3 sm:mt-0">{dimension.description}</p>
                <Icon name={dimension.icon} className="hidden size-6 text-wine sm:block" />
              </li>)}
            </ol>
          </div>
        </section>

        <section className="bg-night text-paper" aria-labelledby="featured-title">
          <div className={`${frame} py-14 sm:py-18`}>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className={`${overline} flex items-center gap-2.5 text-rose`}><span className="h-px w-6 bg-current" aria-hidden="true" />From the collection</p>
                <h2 id="featured-title" className={`${title} mt-3`}>Beautiful <em className="font-normal text-rose">games.</em></h2>
              </div>
              <a href="#explore" className="min-h-11 text-[15px] font-bold underline decoration-rose decoration-2 underline-offset-8 hover:text-rose">All beautiful games</a>
            </div>
            <div className="mt-10 grid gap-10 sm:grid-cols-3 sm:gap-6 lg:gap-10">
              {[...exploreGames].sort((a, b) => b.mbi - a.mbi).slice(0, 3).map((game) => <article key={game.slug} className="min-w-0">
                <a href={`/analyze?explore=${game.slug}`} className="group block" aria-label={`Replay ${game.title}, ${game.white} vs ${game.black}, ${game.year}`}>
                  <span className="relative block bg-[#342927] p-2.5">
                    <Board fen={game.finalFen} label={`${game.title} final position`} />
                    <span className="absolute top-4 left-4 bg-night px-2.5 py-1 text-xs font-bold tracking-[.1em] uppercase">{game.pattern}</span>
                  </span>
                  <span className="mt-4 flex items-start justify-between gap-3 border-b border-white/15 pb-4">
                    <span className="min-w-0">
                      <span className="block font-editorial text-[26px] leading-tight tracking-[-.03em] group-hover:text-rose">{game.title}</span>
                      <span className="mt-1.5 block text-sm text-[#cdbeb2]">{game.white} · {game.site}, {game.year}</span>
                    </span>
                    <span className="shrink-0 text-right"><span className="font-editorial text-4xl leading-none text-rose">{game.mbi}</span>
                    <span className="mt-1 block text-xs font-bold tracking-[.12em] text-[#c3afa2] uppercase">MBI</span></span>
                  </span>
                </a>
              </article>)}
            </div>
          </div>
        </section>

        <section className="bg-parchment text-ink" aria-labelledby="home-leaderboard-title">
          <div className={`${frame} grid gap-8 py-14 sm:py-18 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:gap-16`}>
            <div>
              <SectionLabel>The leaderboard</SectionLabel>
              <h2 id="home-leaderboard-title" className={`${title} mt-3`}>Whose mate is<br className="hidden lg:block" /> most <em className="font-normal text-wine">beautiful?</em></h2>
              <p className="mt-5 max-w-md leading-7 text-clay">One entry per account, ranked by each player's single most beautiful published mate.</p>
              <a href="#leaderboard" className="mt-6 inline-flex min-h-11 items-center gap-2 text-[15px] font-bold text-wine underline decoration-2 underline-offset-8 hover:text-ink">See the full leaderboard <Icon name="arrow" className="size-4" /></a>
            </div>
            <LeaderboardTeaser onJoin={() => openAccount(name ? 'profile' : 'signup')} />
          </div>
        </section>

        <section className="bg-wine text-paper" aria-labelledby="join-title">
          <div className={`${frame} relative isolate overflow-hidden py-14 sm:py-18`}>
            <svg aria-hidden="true" viewBox="0 0 260 260" className="pointer-events-none absolute -right-11 -bottom-30 -z-10 hidden w-[470px] text-white/15 sm:block" fill="none" stroke="currentColor" strokeWidth=".5"><path d="M130 3 257 130 130 257 3 130 130 3Zm0 18 109 109-109 109L21 130 130 21Zm0 22 87 87-87 87-87-87 87-87Zm0 21 66 66-66 66-66-66 66-66Z"/><path d="M130 3v254M3 130h254M65 65l130 130M195 65 65 195"/><circle cx="130" cy="130" r="105"/><circle cx="130" cy="130" r="55"/></svg>
            <p className={`${overline} text-[#f5cbd1]`}>Your move</p>
            <h2 id="join-title" className={`${title} mt-4`}>How beautiful is<br className="hidden sm:block" /> <em className="font-normal">your mate?</em></h2>
            <div className="mt-8 flex flex-wrap gap-3">
              <button type="button" className={`${control} min-h-13 bg-parchment px-7 text-[15px] text-wine hover:bg-paper`} onClick={() => openAccount(name ? 'profile' : 'signup')}>{name ? 'Open your account' : 'Import your games'} <Icon name="arrow" className="size-4" /></button>
              <a href="/analyze" className={`${control} min-h-13 border border-white/40 px-7 text-[15px] hover:border-paper`}>Analyze a mate</a>
            </div>
          </div>
        </section>
        </>}

        {view === 'explore' && <>
        <section id="explore" className="bg-parchment text-ink" aria-labelledby="library-title">
          <div className={`${frame} py-15 sm:py-20`}>
            <SectionLabel>The archive</SectionLabel>
            <h2 id="library-title" className={`${title} mt-4`}>Beautiful <em className="font-normal text-wine">games.</em></h2>
            <div className="mt-6 flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-5">
              <p className="max-w-md leading-7 text-clay">Legendary checkmate games in full, from Legal in 1750 to Fischer in 1956. Open one to replay every move, branch into your own variation, and play the mating finish yourself.</p>
              <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                <label className="flex min-h-11 flex-auto items-center gap-2 border border-[#a69a8d] px-3 text-sm sm:flex-none"><Icon name="search" className="size-4 shrink-0" /><span className="sr-only">Search beautiful games</span><input type="search" value={gameQuery} onChange={(event) => setGameQuery(event.target.value)} placeholder="Player, title, place" className="min-w-0 w-full bg-transparent sm:w-40" /></label>
                <label className="flex min-h-11 flex-auto items-center border border-[#a69a8d] px-3 text-sm sm:flex-none"><span className="sr-only">Filter games by pattern</span><select className="w-full bg-parchment" value={gamePattern} onChange={(event) => setGamePattern(event.target.value)}>{gamePatterns.map((pattern) => <option key={pattern}>{pattern}</option>)}</select></label>
                <label className="flex min-h-11 flex-auto items-center border border-[#a69a8d] px-3 text-sm sm:flex-none"><span className="sr-only">Filter games by era</span><select className="w-full bg-parchment" value={gameEra} onChange={(event) => setGameEra(event.target.value)}>{['All eras', 'Before 1900', '1900 to 1949', '1950 and later'].map((era) => <option key={era}>{era}</option>)}</select></label>
                <label className="flex min-h-11 flex-auto items-center border border-[#a69a8d] px-3 text-sm sm:flex-none"><span className="sr-only">Filter games by score</span><select className="w-full bg-parchment" value={gameScore} onChange={(event) => setGameScore(event.target.value)}>{['All scores', '80 and above', '70 to 79', 'Below 70'].map((range) => <option key={range}>{range}</option>)}</select></label>
              </div>
            </div>
            <p role="status" className="mt-4 text-sm text-clay">{filteredGames.length} {filteredGames.length === 1 ? 'game' : 'games'}</p>
            {filteredGames.length === 0 ? <p className="py-8">No games match. Try a different player, pattern or era.</p> : (
              <ul className="mt-2 grid gap-x-10 gap-y-8 md:grid-cols-2">
                {filteredGames.map((game) => <li key={game.slug}>
                  <a href={`/analyze?explore=${game.slug}`} className="group grid grid-cols-[minmax(0,150px)_1fr] gap-4 border-b border-rule pb-6 sm:grid-cols-[minmax(0,190px)_1fr] sm:gap-5" aria-label={`Replay ${game.title}, ${game.white} vs ${game.black}, ${game.year}`}>
                    <span className="relative block self-start bg-[#342927] p-2">
                      <Board fen={game.finalFen} label={`${game.title} final position`} />
                      <span className="absolute top-3.5 left-3.5 bg-night px-2 py-0.5 text-[11px] font-bold tracking-[.1em] text-paper uppercase">{game.pattern}</span>
                    </span>
                    <span className="min-w-0">
                      <span className="flex items-start justify-between gap-3">
                        <span className="font-editorial text-[26px] leading-tight tracking-[-.03em] group-hover:text-wine">{game.title}</span>
                        <span className="inline-flex shrink-0 items-baseline gap-1.5 text-wine"><span className="font-editorial text-3xl leading-none">{game.mbi}</span><span className="text-xs font-bold tracking-[.12em]">MBI</span></span>
                      </span>
                      <span className="mt-1 block text-sm font-bold">{game.white} vs {game.black}</span>
                      <span className="mt-0.5 block text-sm text-clay">{game.site}, {game.year} · {game.matingMove}</span>
                      <span className="mt-2 line-clamp-3 block text-sm leading-6 text-clay">{game.note}</span>
                      <span className="mt-3 inline-flex items-center gap-2 text-sm font-bold text-wine">Replay the game <Icon name="arrow" className="size-4 transition-transform group-hover:translate-x-1" /></span>
                    </span>
                  </a>
                </li>)}
              </ul>
            )}

            <h3 className="mt-16 font-editorial text-[clamp(2rem,4vw,3.2rem)] leading-[1.08] tracking-[-.04em]">The checkmate <em className="font-normal text-wine">library.</em></h3>
            <div className="mt-6 flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-5">
              <p className="max-w-md leading-7 text-clay">Browse 51 verified finishes, from legendary games to plain mates, every score computed by the MBI engine. Open a position to see what makes it work.</p>
              <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                <label className="flex min-h-11 flex-auto items-center gap-2 border border-[#a69a8d] px-3 text-sm sm:flex-none"><Icon name="search" className="size-4 shrink-0" /><span className="sr-only">Search library</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search positions" className="min-w-0 w-full bg-transparent sm:w-34" /></label>
                <label className="flex min-h-11 flex-auto items-center border border-[#a69a8d] px-3 text-sm sm:flex-none"><span className="sr-only">Filter by pattern</span><select className="w-full bg-parchment" value={filter} onChange={(event) => setFilter(event.target.value)}>{patterns.map((pattern) => <option key={pattern}>{pattern}</option>)}</select></label>
                <label className="flex min-h-11 flex-auto items-center border border-[#a69a8d] px-3 text-sm sm:flex-none"><span className="sr-only">Filter by score</span><select className="w-full bg-parchment" value={scoreRange} onChange={(event) => setScoreRange(event.target.value)}>{['All scores', '80 and above', '60 to 79', 'Below 60'].map((range) => <option key={range}>{range}</option>)}</select></label>
                <label className="flex min-h-11 flex-auto items-center border border-[#a69a8d] px-3 text-sm sm:flex-none"><span className="sr-only">Sort positions</span><select className="w-full bg-parchment" value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}><option value="score-desc">Highest MBI</option><option value="score-asc">Lowest MBI</option><option value="title">Name A to Z</option></select></label>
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

        </>}

        {view === 'community' && <>
        <section id="community" className="border-y border-rule bg-parchment text-ink" aria-labelledby="community-title">
          <div className={`${frame} py-15 sm:py-20`}>
            <div>
              <SectionLabel>The community</SectionLabel>
              <h2 id="community-title" className={`${title} mt-4`}>Good mates deserve<br className="hidden xl:block" /> <em className="font-normal text-wine">good company.</em></h2>
              <p className="mt-5 max-w-[560px] leading-7 text-clay">Guess today's MBI and vote on which mate is more beautiful. Your eye calibrates the index.</p>
              <div className="mt-6 flex flex-wrap gap-3"><a href="#explore" className={primary}>Find a favorite <Icon name="arrow" className="size-4" /></a><span className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-wine"><Icon name="heart" /> {liked.length} {liked.length === 1 ? 'favorite' : 'favorites'} saved locally</span></div>
            </div>
          </div>
          <div className={`${frame} pb-15 sm:pb-20`}>
            <div className="mb-8 border-t-2 border-wine bg-[#e7d9b8] p-4 shadow-[0_10px_28px_#4a34201f] sm:p-6">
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
            <div className="border-t-2 border-wine bg-[#e7d9b8] p-4 shadow-[0_10px_28px_#4a34201f] sm:p-6">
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

        </>}

        {view === 'leaderboard' && <section id="leaderboard" className="bg-parchment text-ink" aria-labelledby="leaderboard-title">
          <div className={`${frame} py-14 sm:py-18`}>
            <SectionLabel>The leaderboard</SectionLabel>
            <h2 id="leaderboard-title" className={`${title} mt-3 mb-10`}>The most beautiful mate, <em className="font-normal text-wine">by account.</em></h2>
            <div id="leaderboard" className="mt-12 scroll-mt-6">
              <Leaderboard
                apiBase={apiBase()}
                studies={saved}
                favorites={allPositions.filter((position) => liked.includes(position.id))}
                onOpen={setSelected}
                onJoin={() => openAccount(name ? 'profile' : 'signup')}
              />
            </div>
          </div>
        </section>}
        </>}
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
      <div className="mt-5 flex flex-wrap gap-3"><a href={`/analyze?fen=${encodeURIComponent(selected.fen)}`} className={primary}>Open in analyzer <Icon name="arrow" className="size-4" /></a><button type="button" aria-pressed={liked.includes(selected.id)} className={secondary} onClick={() => setLiked((current) => current.includes(selected.id) ? current.filter((id) => id !== selected.id) : [...current, selected.id])}><Icon name="heart" className={`size-4 ${liked.includes(selected.id) ? 'fill-wine text-wine' : ''}`} /> {liked.includes(selected.id) ? 'Favorited' : 'Add to favorites'}</button><button type="button" className={secondary} onClick={() => sharePosition(selected)}>Share</button></div>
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
              <p className="mt-2 text-sm leading-6 text-clay">Link your Chess.com username and import your checkmate wins from the last three months right away. A short profile code can verify the account later, and verification will be required before publishing mates to leaderboards or competitions.</p>
              <form className="mt-3 flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void accountAction('chesscom-link', async () => {
                const result = await apiCall<{ account: LinkedAccount }>('/api/accounts/chesscom', authToken, { method: 'POST', body: JSON.stringify({ username: chesscomName }) });
                return 'Chess.com linked. You can import your mates now. To verify ownership later, put the code shown below in the location field of your Chess.com profile and press Verify.';
              }); }}>
                <label className="sr-only" htmlFor="chesscom-username">Chess.com username</label>
                <input id="chesscom-username" value={chesscomName} onChange={(event) => setChesscomName(event.target.value)} required maxLength={40} placeholder="Chess.com username" className="min-h-11 flex-auto border border-[#a69a8d] bg-[#f1e7d0] px-3" />
                <button type="submit" disabled={accountBusy !== ''} className={primary}>{accountBusy === 'chesscom-link' ? 'Linking...' : 'Link Chess.com'}</button>
              </form>
            </>;
            return <>
              <p className="mt-2 text-sm leading-6 text-clay"><strong className="text-ink">{account.username}</strong> · {account.verified ? 'verified' : 'not verified yet'}
                {Object.entries(account.ratings).length > 0 && <> · {Object.entries(account.ratings).map(([kind, value]) => `${kind} ${value.rating}`).join(' · ')}</>}
              </p>
              {!account.verified && account.verification_code && <p className="mt-2 text-sm leading-6">Import works now, unverified. When you want to publish mates or compete, verify ownership: put this code in the <strong>location</strong> field of your Chess.com profile: <code className="bg-parchment px-2 py-1 font-bold text-wine">{account.verification_code}</code> then press Verify. Chess.com data can refresh with a delay, so verification may need a later retry.</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {!account.verified && <button type="button" disabled={accountBusy !== ''} className={primary} onClick={() => void accountAction('chesscom-verify', async () => {
                  await apiCall('/api/accounts/chesscom/verify', authToken, { method: 'POST' });
                  return 'Chess.com account verified. Now import your mates.';
                })}>{accountBusy === 'chesscom-verify' ? 'Checking...' : 'Verify'}</button>}
                {<button type="button" disabled={accountBusy !== ''} className={primary} onClick={() => void accountAction('chesscom-import', async () => {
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
          <p className="mt-2 text-sm leading-6 text-clay">
            Imported mates are <strong className="text-ink">private by default</strong>: only you
            can see them. Analyze the full game move by move, and publish a mate when you want
            it to rank on the leaderboard under your account.
          </p>
          <div className="mt-4 grid gap-5 sm:grid-cols-[minmax(0,240px)_1fr] sm:items-start">
            <div className="bg-[#342927] p-2"><Board fen={importedMates[0].final_fen} label={`Your most beautiful mate, ${importedMates[0].mating_move} against ${importedMates[0].opponent}`} /></div>
            <div>
              <p className="text-sm font-bold uppercase tracking-[.14em] text-wine">Your best mate</p>
              <p className="mt-1 font-editorial text-5xl text-wine">{Math.round(importedMates[0].mbi_score)} <span className="text-lg">MBI</span></p>
              <p className="mt-2 text-sm leading-6 text-clay">{importedMates[0].mating_move} vs {importedMates[0].opponent} · {importedMates[0].provider === 'lichess' ? 'Lichess' : 'Chess.com'} {importedMates[0].time_class}{importedMates[0].patterns.length ? ` · ${importedMates[0].patterns.join(', ')}` : ''}</p>
              <div className="mt-3">
                <MateActions
                  mate={importedMates[0]}
                  busy={publishBusy === importedMates[0].id}
                  onTogglePublish={(mate) => void togglePublish(mate)}
                  onBreakdown={(mate) => { setSelected(mateToPosition(mate)); setModal(null); }}
                />
              </div>
              <button type="button" className={`${secondary} mt-2`} onClick={() => sharePosition(mateToPosition(importedMates[0]))}>Share</button>
            </div>
          </div>
          <ol className="mt-5">
            {importedMates.slice(0, 10).map((mate, index) => <li key={`${mate.provider}-${mate.id}`} className="border-b border-rule py-4">
              <div className="grid grid-cols-[25px_minmax(0,1fr)_auto] items-baseline gap-2">
                <span className="text-sm tabular-nums text-clay">{String(index + 1).padStart(2, '0')}</span>
                <span className="text-sm font-bold">{mate.mating_move} vs {mate.opponent} <span className="font-normal text-clay">· {mate.provider === 'lichess' ? 'Lichess' : 'Chess.com'}{mate.player_rating ? ` · rated ${mate.player_rating}` : ''}{mate.patterns.length ? ` · ${mate.patterns.join(', ')}` : ''}</span></span>
                <span className="text-sm font-bold whitespace-nowrap text-wine">{Math.round(mate.mbi_score)} MBI</span>
              </div>
              <div className="mt-3 pl-[33px]">
                <MateActions
                  mate={mate}
                  busy={publishBusy === mate.id}
                  onTogglePublish={(entry) => void togglePublish(entry)}
                  onBreakdown={(entry) => { setSelected(mateToPosition(entry)); setModal(null); }}
                />
              </div>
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
