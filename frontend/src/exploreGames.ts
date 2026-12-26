// Curated famous checkmate games with their full published scores.
//
// Every PGN below is the standard published game score. Each one is
// verified programmatically by scripts/verify-explore-games.mjs, which
// replays the score move by move with chess.js, asserts every move is
// legal, asserts the final position is checkmate, and asserts the final
// FEN and MBI score match the verified library entry (library.ts), where
// the score was computed by the MBI engine from the full sequence.

export type ExploreGame = {
  slug: string;
  libraryId: string;
  title: string;
  white: string;
  black: string;
  event: string;
  site: string;
  year: number;
  pattern: string;
  mbi: number;
  finalFen: string;
  matingMove: string;
  result: string;
  note: string;
  provenance: string;
  pgn: string;
};

const provenance =
  'Standard published game score, as printed in chess histories and game collections. ' +
  'Replayed and verified move by move with chess.js; final position and MBI score match the verified library entry.';

export const exploreGames: ExploreGame[] = [
  {
    slug: 'opera-game-morphy-1858',
    libraryId: 'opera-morphy-1858',
    title: 'The Opera Game',
    white: 'Paul Morphy',
    black: 'Duke Karl and Count Isouard',
    event: 'Casual game',
    site: 'Paris',
    year: 1858,
    pattern: 'Opera mate',
    mbi: 76,
    finalFen: '1n1Rkb1r/p4ppp/4q3/4p1B1/4P3/8/PPP2PPP/2K5 b k - 1 17',
    matingMove: 'Rd8#',
    result: '1-0',
    note: 'Morphy sacrifices both rooks and his queen in an opera box, then mates with the last rook. The model game for rapid development.',
    provenance,
    pgn: `[Event "Casual game"]
[Site "Paris"]
[Date "1858.??.??"]
[White "Paul Morphy"]
[Black "Duke Karl and Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7
8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7
14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`,
  },
  {
    slug: 'immortal-game-anderssen-1851',
    libraryId: 'immortal-anderssen-1851',
    title: 'The Immortal Game',
    white: 'Adolf Anderssen',
    black: 'Lionel Kieseritzky',
    event: 'Casual game',
    site: 'London',
    year: 1851,
    pattern: 'Blackburne mate',
    mbi: 83,
    finalFen: 'r1bk3r/p2pBpNp/n4n2/1p1NP2P/6P1/3P4/P1P1K3/q5b1 b - - 1 23',
    matingMove: 'Be7#',
    result: '1-0',
    note: 'Anderssen gives up both rooks and his queen, then mates with his three remaining minor pieces. The most famous sacrificial game ever played.',
    provenance,
    pgn: `[Event "Casual game"]
[Site "London"]
[Date "1851.??.??"]
[White "Adolf Anderssen"]
[Black "Lionel Kieseritzky"]
[Result "1-0"]

1. e4 e5 2. f4 exf4 3. Bc4 Qh4+ 4. Kf1 b5 5. Bxb5 Nf6 6. Nf3 Qh6 7. d3 Nh5
8. Nh4 Qg5 9. Nf5 c6 10. g4 Nf6 11. Rg1 cxb5 12. h4 Qg6 13. h5 Qg5 14. Qf3 Ng8
15. Bxf4 Qf6 16. Nc3 Bc5 17. Nd5 Qxb2 18. Bd6 Bxg1 19. e5 Qxa1+ 20. Ke2 Na6
21. Nxg7+ Kd8 22. Qf6+ Nxf6 23. Be7# 1-0`,
  },
  {
    slug: 'evergreen-game-anderssen-1852',
    libraryId: 'evergreen-anderssen-1852',
    title: 'The Evergreen Game',
    white: 'Adolf Anderssen',
    black: 'Jean Dufresne',
    event: 'Casual game',
    site: 'Berlin',
    year: 1852,
    pattern: 'Boden mate',
    mbi: 83,
    finalFen: '1r3kr1/pbpBBp1p/1b3P2/8/8/2P2q2/P4PPP/3R2K1 b - - 0 24',
    matingMove: 'Bxe7#',
    result: '1-0',
    note: 'A queen sacrifice draws the black king into the open, and the two bishops finish with a Boden mate. Steinitz called it evergreen.',
    provenance,
    pgn: `[Event "Casual game"]
[Site "Berlin"]
[Date "1852.??.??"]
[White "Adolf Anderssen"]
[Black "Jean Dufresne"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. b4 Bxb4 5. c3 Ba5 6. d4 exd4 7. O-O d3
8. Qb3 Qf6 9. e5 Qg6 10. Re1 Nge7 11. Ba3 b5 12. Qxb5 Rb8 13. Qa4 Bb6
14. Nbd2 Bb7 15. Ne4 Qf5 16. Bxd3 Qh5 17. Nf6+ gxf6 18. exf6 Rg8 19. Rad1 Qxf3
20. Rxe7+ Nxe7 21. Qxd7+ Kxd7 22. Bf5+ Ke8 23. Bd7+ Kf8 24. Bxe7# 1-0`,
  },
  {
    slug: 'legal-mate-1750',
    libraryId: 'legal-mate',
    title: "Legal's Mate",
    white: 'Legal de Kermur',
    black: 'Saint Brie',
    event: 'Casual game',
    site: 'Paris',
    year: 1750,
    pattern: 'Legal mate',
    mbi: 92,
    finalFen: 'r2q1bnr/ppp1kBpp/2np4/3NN3/4P3/7P/PPPP1PP1/R1BbK2R b KQ - 2 8',
    matingMove: 'Nd5#',
    result: '1-0',
    note: 'The queen is offered and taken, and three minor pieces mate the king in the center. The highest MBI in the library.',
    provenance,
    pgn: `[Event "Casual game"]
[Site "Paris"]
[Date "1750.??.??"]
[White "Legal de Kermur"]
[Black "Saint Brie"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 d6 4. Nc3 Bg4 5. h3 Bh5 6. Nxe5 Bxd1 7. Bxf7+ Ke7
8. Nd5# 1-0`,
  },
  {
    slug: 'lasker-thomas-1912',
    libraryId: 'lasker-thomas-1912',
    title: 'Lasker vs Thomas',
    white: 'Edward Lasker',
    black: 'George Alan Thomas',
    event: 'Casual game',
    site: 'London',
    year: 1912,
    pattern: 'Castling mate',
    mbi: 75,
    finalFen: 'rn3r2/pbppq1p1/1p2pN2/8/3P2NP/6P1/PPP1BP1R/2KR2k1 b - - 6 18',
    matingMove: 'O-O-O#',
    result: '1-0',
    note: 'A queen sacrifice drags the black king across the board to g1, where queenside castling delivers checkmate. The most famous castling mate.',
    provenance,
    pgn: `[Event "Casual game"]
[Site "London"]
[Date "1912.??.??"]
[White "Edward Lasker"]
[Black "George Alan Thomas"]
[Result "1-0"]

1. d4 f5 2. Nf3 e6 3. Nc3 Nf6 4. Bg5 Be7 5. Bxf6 Bxf6 6. e4 fxe4 7. Nxe4 b6
8. Ne5 O-O 9. Bd3 Bb7 10. Qh5 Qe7 11. Qxh7+ Kxh7 12. Nxf6+ Kh6 13. Neg4+ Kg5
14. h4+ Kf4 15. g3+ Kf3 16. Be2+ Kg2 17. Rh2+ Kg1 18. O-O-O# 1-0`,
  },
  {
    slug: 'reti-tartakower-1910',
    libraryId: 'reti-tartakower-1910',
    title: 'Reti vs Tartakower',
    white: 'Richard Reti',
    black: 'Savielly Tartakower',
    event: 'Casual game',
    site: 'Vienna',
    year: 1910,
    pattern: 'Two bishops mate',
    mbi: 74,
    finalFen: 'rnbB1b1r/ppk2ppp/2p5/4q3/4n3/8/PPP2PPP/2KR1BNR b - - 3 11',
    matingMove: 'Bd8#',
    result: '1-0',
    note: 'Reti offers his queen on d8; after the king takes, a bishop check and a quiet bishop move mate in the middle of the board.',
    provenance,
    pgn: `[Event "Casual game"]
[Site "Vienna"]
[Date "1910.??.??"]
[White "Richard Reti"]
[Black "Savielly Tartakower"]
[Result "1-0"]

1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Nf6 5. Qd3 e5 6. dxe5 Qa5+ 7. Bd2 Qxe5
8. O-O-O Nxe4 9. Qd8+ Kxd8 10. Bg5+ Kc7 11. Bd8# 1-0`,
  },
  {
    slug: 'byrne-fischer-1956',
    libraryId: 'byrne-fischer-1956',
    title: 'Game of the Century',
    white: 'Donald Byrne',
    black: 'Robert James Fischer',
    event: 'Rosenwald Memorial',
    site: 'New York',
    year: 1956,
    pattern: 'Anastasia mate',
    mbi: 67,
    finalFen: '1Q6/5pk1/2p3p1/1p2N2p/1b5P/1bn5/2r3P1/2K5 w - - 16 42',
    matingMove: 'Rc2#',
    result: '0-1',
    note: 'Thirteen-year-old Fischer sacrifices his queen, hunts the white king across the board, and finishes with a rook mate supported by two bishops and a knight.',
    provenance,
    pgn: `[Event "Rosenwald Memorial"]
[Site "New York"]
[Date "1956.10.17"]
[White "Donald Byrne"]
[Black "Robert James Fischer"]
[Result "0-1"]

1. Nf3 Nf6 2. c4 g6 3. Nc3 Bg7 4. d4 O-O 5. Bf4 d5 6. Qb3 dxc4 7. Qxc4 c6
8. e4 Nbd7 9. Rd1 Nb6 10. Qc5 Bg4 11. Bg5 Na4 12. Qa3 Nxc3 13. bxc3 Nxe4
14. Bxe7 Qb6 15. Bc4 Nxc3 16. Bc5 Rfe8+ 17. Kf1 Be6 18. Bxb6 Bxc4+ 19. Kg1 Ne2+
20. Kf1 Nxd4+ 21. Kg1 Ne2+ 22. Kf1 Nc3+ 23. Kg1 axb6 24. Qb4 Ra4 25. Qxb6 Nxd1
26. h3 Rxa2 27. Kh2 Nxf2 28. Re1 Rxe1 29. Qd8+ Bf8 30. Nxe1 Bd5 31. Nf3 Ne4
32. Qb8 b5 33. h4 h5 34. Ne5 Kg7 35. Kg1 Bc5+ 36. Kf1 Ng3+ 37. Ke1 Bb4+
38. Kd1 Bb3+ 39. Kc1 Ne2+ 40. Kb1 Nc3+ 41. Kc1 Rc2# 0-1`,
  },
];

export function eraOf(year: number): string {
  if (year < 1900) return 'Before 1900';
  if (year < 1950) return '1900 to 1949';
  return '1950 and later';
}
