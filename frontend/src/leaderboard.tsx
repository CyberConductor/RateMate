import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiCall, componentsToRatings, formatPlayedAt } from './api';
import { Board } from './board';
import { scoreOf } from './chess';
import type { Position } from './chess';

export type LeaderboardMate = {
  id: number;
  display_name: string;
  opponent: string;
  player_rating: number | null;
  opponent_rating: number | null;
  mbi: number;
  patterns: string[];
  played_at: string | null;
  source: string;
  final_fen: string;
  mating_move: string;
  components: Record<string, number> | number[] | null;
};

type LeaderboardPlayer = {
  display_name: string;
  best_mbi: number;
  top3_average: number | null;
  published_count: number;
  best_mate?: Omit<LeaderboardMate, 'display_name'> | null;
};

type Tab = 'accounts' | 'mates' | 'players' | 'studies' | 'favorites';

const control = 'inline-flex min-h-11 items-center justify-center gap-2 px-4 py-2 text-sm font-bold transition-colors';
const primary = `${control} bg-wine text-white hover:bg-[#622233]`;

function mateToPosition(mate: LeaderboardMate): Position {
  return {
    id: `leaderboard-${mate.id}`,
    title: `${mate.display_name}'s mate vs ${mate.opponent || 'unknown'}`,
    credit: [
      mate.source === 'lichess' ? 'Lichess' : mate.source === 'chesscom' ? 'Chess.com' : mate.source,
      mate.player_rating && mate.opponent_rating
        ? `${mate.player_rating} vs ${mate.opponent_rating}` : '',
      formatPlayedAt(mate.played_at),
    ].filter(Boolean).join(' · '),
    move: mate.mating_move,
    pattern: mate.patterns?.[0] ?? 'Checkmate',
    fen: mate.final_fen,
    marks: [],
    ratings: componentsToRatings(mate.components, mate.mbi),
    score: mate.mbi,
    note: (mate.patterns ?? []).join(', ') || 'Published mate.',
  };
}

function MateRow({ rank, mate, showPlayer, publishedCount, onOpen }: {
  rank: number;
  mate: LeaderboardMate;
  showPlayer: boolean;
  publishedCount?: number;
  onOpen: (position: Position) => void;
}) {
  const ratings = mate.player_rating && mate.opponent_rating
    ? `${mate.player_rating} vs ${mate.opponent_rating}` : '';
  const meta = [
    mate.mating_move,
    mate.patterns?.[0] ?? '',
    ratings,
    formatPlayedAt(mate.played_at),
    publishedCount !== undefined
      ? `${publishedCount} published ${publishedCount === 1 ? 'mate' : 'mates'}` : '',
  ].filter(Boolean).join(' · ');
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(mateToPosition(mate))}
        className="group grid min-h-[76px] w-full grid-cols-[34px_56px_minmax(0,1fr)_auto] items-center gap-3 border-b border-rule py-3 text-left sm:grid-cols-[40px_64px_minmax(0,1fr)_auto] sm:gap-4"
        aria-label={`Rank ${rank}: ${mate.display_name}, ${Math.round(mate.mbi)} MBI. View the mate.`}
      >
        <span className="font-editorial text-2xl text-clay tabular-nums">{rank}</span>
        <span className="block border border-[#6c554a]">
          <Board fen={mate.final_fen} label={`${mate.display_name}'s final mating position`} />
        </span>
        <span className="min-w-0">
          <span className="block truncate font-editorial text-xl leading-tight group-hover:text-wine">
            {showPlayer ? mate.display_name : `${mate.mating_move} vs ${mate.opponent || 'unknown'}`}
          </span>
          <span className="mt-1 block truncate text-sm text-clay">
            {showPlayer ? `vs ${mate.opponent || 'unknown'} · ${meta}` : `${mate.display_name} · ${meta}`}
          </span>
        </span>
        <span className="text-right">
          <span className="block font-editorial text-3xl leading-none text-wine">{Math.round(mate.mbi)}</span>
          <span className="mt-1 block text-xs font-bold tracking-[.12em] text-clay uppercase">MBI</span>
        </span>
      </button>
    </li>
  );
}

export default function Leaderboard({ apiBase, studies, favorites, onOpen, onJoin }: {
  apiBase: string;
  studies: Position[];
  favorites: Position[];
  onOpen: (position: Position) => void;
  onJoin: () => void;
}) {
  const [tab, setTab] = useState<Tab>('accounts');
  const [mates, setMates] = useState<LeaderboardMate[] | null>(null);
  const [players, setPlayers] = useState<LeaderboardPlayer[]>([]);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!apiBase) {
      setMates([]);
      return;
    }
    setLoading(true);
    setLoadError('');
    try {
      const [mateResult, playerResult] = await Promise.all([
        apiCall<{ mates: LeaderboardMate[] }>('/api/leaderboard/mates?limit=50', null),
        apiCall<{ players: LeaderboardPlayer[] }>('/api/leaderboard/players', null)
          .catch(() => ({ players: [] as LeaderboardPlayer[] })),
      ]);
      setMates(mateResult.mates ?? []);
      setPlayers(playerResult.players ?? []);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'The leaderboard could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [apiBase]);

  useEffect(() => { void load(); }, [load]);

  // Main view: one entry per account, ranked by that account's single most
  // beautiful published mate, from the players endpoint's best_mate details.
  // Falls back to deriving from the mates list if best_mate is absent.
  const byAccount = useMemo(() => {
    const fromPlayers = players
      .filter((player) => player.best_mate)
      .map((player) => ({
        mate: { ...player.best_mate!, display_name: player.display_name },
        publishedCount: player.published_count,
      }));
    if (fromPlayers.length > 0) {
      return fromPlayers.sort((a, b) => b.mate.mbi - a.mate.mbi
        || a.mate.display_name.localeCompare(b.mate.display_name));
    }
    const best = new Map<string, LeaderboardMate>();
    const counts = new Map<string, number>();
    for (const mate of mates ?? []) {
      counts.set(mate.display_name, (counts.get(mate.display_name) ?? 0) + 1);
      const current = best.get(mate.display_name);
      if (!current || mate.mbi > current.mbi) best.set(mate.display_name, mate);
    }
    for (const player of players) {
      if (player.published_count) counts.set(player.display_name, player.published_count);
    }
    return [...best.values()]
      .sort((a, b) => b.mbi - a.mbi || a.display_name.localeCompare(b.display_name))
      .map((mate) => ({ mate, publishedCount: counts.get(mate.display_name) ?? 1 }));
  }, [mates, players]);

  const sortedMates = useMemo(
    () => [...(mates ?? [])].sort((a, b) => b.mbi - a.mbi),
    [mates],
  );
  const sortedPlayers = useMemo(
    () => [...players].sort((a, b) => (b.top3_average ?? -1) - (a.top3_average ?? -1)
      || b.best_mbi - a.best_mbi),
    [players],
  );
  const localList = tab === 'studies' ? studies : favorites;
  const sortedLocal = [...localList].sort((a, b) => scoreOf(b) - scoreOf(a) || a.title.localeCompare(b.title));

  const tabs: [Tab, string][] = [
    ['accounts', 'Best mate by account'],
    ['mates', 'All published mates'],
    ['players', 'Top-3 average'],
    ['studies', 'My studies'],
    ['favorites', 'Favorites'],
  ];

  const emptyPublished = (
    <div className="py-8 text-center">
      <p className="font-editorial text-2xl leading-snug">No published mates yet.</p>
      <p className="mx-auto mt-2 max-w-md leading-7 text-clay">
        Import your games and publish your best mate. The first name on this
        board could be yours.
      </p>
      <button type="button" className={`${primary} mt-5`} onClick={onJoin}>
        Import your games
      </button>
    </div>
  );

  return (
    <div className="min-w-0 border-t-2 border-wine bg-[#f6efe0] p-4 shadow-[0_10px_28px_#4a34201f] sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-bold tracking-[.17em] text-wine uppercase">The leaderboard</p>
          <h3 className="mt-1 font-editorial text-3xl leading-tight sm:text-4xl">
            The most beautiful mate, <em className="font-normal text-wine">by account.</em>
          </h3>
        </div>
        <p className="max-w-xs text-sm leading-6 text-clay">
          One entry per account: each player's single most beautiful published
          mate, ranked by MBI. Imported mates stay private until published.
        </p>
      </div>

      <div className="mt-5 flex flex-wrap gap-1 border-b border-rule" role="group" aria-label="Leaderboard view">
        {tabs.map(([id, label]) => (
          <button
            type="button"
            key={id}
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
            className={`${control} px-2 sm:px-3 ${tab === id ? 'border-b-2 border-wine text-wine' : 'text-clay hover:text-wine'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'studies' || tab === 'favorites' ? (
        sortedLocal.length === 0 ? (
          <p className="py-6 text-sm leading-6 text-clay">
            {tab === 'favorites'
              ? <>No favorites yet. <a href="#explore" className="font-bold text-wine underline underline-offset-4">Browse the library</a> and favorite a mate to pin it here.</>
              : <>No studies yet. <a href="/analyze" className="font-bold text-wine underline underline-offset-4">Analyze and save a mate</a> to add it here.</>}
          </p>
        ) : (
          <ol>
            {sortedLocal.map((position, i) => (
              <li key={position.id}>
                <button type="button" onClick={() => onOpen(position)} className="group grid min-h-[51px] w-full grid-cols-[34px_minmax(0,1fr)_auto] items-center gap-3 border-b border-rule py-2.5 text-left">
                  <span className="font-editorial text-xl text-clay tabular-nums">{i + 1}</span>
                  <span className="truncate text-sm font-bold group-hover:text-wine">{position.title}</span>
                  <span className="text-sm font-bold whitespace-nowrap text-wine">{scoreOf(position)} MBI</span>
                </button>
              </li>
            ))}
          </ol>
        )
      ) : loading && mates === null ? (
        <p role="status" className="py-8 text-sm text-clay">Loading the leaderboard...</p>
      ) : loadError ? (
        <div className="py-8">
          <p role="alert" className="leading-7 text-clay">{loadError}</p>
          <button type="button" className={`${control} mt-4 border border-rule hover:border-wine hover:text-wine`} onClick={() => void load()}>
            Try again
          </button>
        </div>
      ) : tab === 'accounts' ? (
        byAccount.length === 0 ? emptyPublished : (
          <ol>
            {byAccount.map(({ mate, publishedCount }, i) => (
              <MateRow key={mate.id} rank={i + 1} mate={mate} showPlayer publishedCount={publishedCount} onOpen={onOpen} />
            ))}
          </ol>
        )
      ) : tab === 'mates' ? (
        sortedMates.length === 0 ? emptyPublished : (
          <ol>
            {sortedMates.map((mate, i) => (
              <MateRow key={mate.id} rank={i + 1} mate={mate} showPlayer={false} onOpen={onOpen} />
            ))}
          </ol>
        )
      ) : sortedPlayers.length === 0 ? emptyPublished : (
        <ol>
          {sortedPlayers.map((player, i) => (
            <li key={player.display_name} className="grid min-h-[64px] grid-cols-[34px_minmax(0,1fr)_auto_auto] items-center gap-3 border-b border-rule py-3 sm:gap-5">
              <span className="font-editorial text-2xl text-clay tabular-nums">{i + 1}</span>
              <span className="min-w-0">
                <span className="block truncate font-editorial text-xl leading-tight">{player.display_name}</span>
                <span className="mt-1 block text-sm text-clay">
                  {player.published_count} published {player.published_count === 1 ? 'mate' : 'mates'} · best {Math.round(player.best_mbi)} MBI
                </span>
              </span>
              <span className="text-right">
                <span className="block font-editorial text-3xl leading-none text-wine">
                  {player.top3_average === null || player.top3_average === undefined
                    ? '—' : Math.round(player.top3_average)}
                </span>
                <span className="mt-1 block text-xs font-bold tracking-[.12em] text-clay uppercase">Top-3 avg</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
