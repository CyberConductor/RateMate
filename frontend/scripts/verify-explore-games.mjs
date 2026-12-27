// Verify every Explore game in src/exploreGames.ts:
// - the full PGN replays legally move by move with chess.js
// - the final position is checkmate and the last move is the mating move
// - the final FEN matches the stored finalFen (board and side to move)
// - the MBI score matches the verified library entry in src/library.ts
//
// Run from frontend/:  node scripts/verify-explore-games.mjs
import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';

const source = readFileSync(new URL('../src/exploreGames.ts', import.meta.url), 'utf8');
const library = readFileSync(new URL('../src/library.ts', import.meta.url), 'utf8');

const libraryScores = new Map();
for (const match of library.matchAll(/"id":\s*"([^"]+)"[\s\S]*?"score":\s*(\d+)/g)) {
  if (!libraryScores.has(match[1])) libraryScores.set(match[1], Number(match[2]));
}
const libraryFens = new Map();
for (const match of library.matchAll(/"id":\s*"([^"]+)"[\s\S]*?"fen":\s*"([^"]+)"/g)) {
  if (!libraryFens.has(match[1])) libraryFens.set(match[1], match[2]);
}

const entryPattern =
  /slug:\s*'([^']+)',\s*\n\s*libraryId:\s*'([^']+)'[\s\S]*?mbi:\s*(\d+),\s*\n\s*finalFen:\s*'([^']+)',\s*\n\s*matingMove:\s*'([^']+)'[\s\S]*?pgn:\s*`([^`]+)`/g;

let failures = 0;
let count = 0;
for (const match of source.matchAll(entryPattern)) {
  const [, slug, libraryId, mbiText, finalFen, matingMove, pgn] = match;
  count += 1;
  const problems = [];
  const game = new Chess();
  try {
    game.loadPgn(pgn);
  } catch (error) {
    problems.push(`PGN does not replay legally: ${error.message}`);
  }
  if (problems.length === 0) {
    const history = game.history();
    if (!game.isCheckmate()) problems.push('final position is not checkmate');
    if (history[history.length - 1] !== matingMove) {
      problems.push(`last move ${history[history.length - 1]} !== matingMove ${matingMove}`);
    }
    const boardOf = (fen) => fen.split(/\s+/).slice(0, 2).join(' ');
    if (boardOf(game.fen()) !== boardOf(finalFen)) {
      problems.push(`final FEN ${game.fen()} !== stored ${finalFen}`);
    }
    const libraryFen = libraryFens.get(libraryId);
    if (!libraryFen) problems.push(`library entry ${libraryId} not found`);
    else if (boardOf(libraryFen) !== boardOf(finalFen)) {
      problems.push(`stored FEN differs from library FEN ${libraryFen}`);
    }
    const libraryScore = libraryScores.get(libraryId);
    if (libraryScore !== Number(mbiText)) {
      problems.push(`MBI ${mbiText} !== library score ${libraryScore}`);
    }
    console.log(
      `${slug}: ${history.length} plies, last ${history[history.length - 1]}, ` +
      `checkmate=${game.isCheckmate()}, MBI ${mbiText} (library ${libraryScore})`,
    );
  }
  if (problems.length) {
    failures += 1;
    for (const problem of problems) console.error(`FAIL ${slug}: ${problem}`);
  }
}

if (count === 0) {
  console.error('No explore games found; the extraction pattern is broken.');
  process.exit(1);
}
console.log(`Verified ${count} explore games, ${failures} failures.`);
process.exit(failures ? 1 : 0);
