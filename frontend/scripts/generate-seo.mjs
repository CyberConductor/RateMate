// Generates static SEO pages into dist/ after the Vite build.
// Source of truth: src/library.ts (51 verified mates, engine scores) and
// src/exploreGames.ts (7 verified famous games with full PGNs).
// Pages are real HTML with content, so search engines read them without JS.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const SITE = 'https://rateumate.com';

const librarySrc = readFileSync(join(root, 'src/library.ts'), 'utf8');
const positions = [...librarySrc.matchAll(/^\s*(\{"id".*\}),?$/gm)].map((m) => JSON.parse(m[1]));
const byId = new Map(positions.map((p) => [p.id, p]));
if (positions.length !== 51) throw new Error(`Expected 51 library mates, got ${positions.length}`);

const gamesSrc = readFileSync(join(root, 'src/exploreGames.ts'), 'utf8');
function gameField(slug, field) {
  const start = gamesSrc.indexOf(`slug: '${slug}'`);
  if (start < 0) throw new Error(`Game not found: ${slug}`);
  const slice = gamesSrc.slice(start, start + 4000);
  const m = slice.match(new RegExp(`${field}: '((?:[^'\\\\]|\\\\.)*)'`));
  return m ? m[1].replace(/\\'/g, "'") : '';
}
function gamePgn(slug) {
  const start = gamesSrc.indexOf(`slug: '${slug}'`);
  const slice = gamesSrc.slice(start);
  const m = slice.match(/pgn: `([\s\S]*?)`,/);
  if (!m) throw new Error(`PGN not found: ${slug}`);
  return m[1];
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const glyphs = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };

function boardHtml(fen, label, mark = '') {
  const rows = fen.split(' ')[0].split('/');
  let cells = '';
  rows.forEach((row, r) => {
    let c = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) {
        for (let i = 0; i < Number(ch); i++, c++) cells += cell(r, c, '', mark);
      } else {
        cells += cell(r, c, ch, mark);
        c++;
      }
    }
  });
  return `<div class="board" role="img" aria-label="${esc(label)}">${cells}</div>`;
  function cell(r, c, piece, markSquare) {
    const square = 'abcdefgh'[c] + (8 - r);
    const light = (r + c) % 2 === 0;
    const cls = square === markSquare ? 'mark' : light ? 'light' : 'dark';
    const coord = (c === 0 ? `<span class="coord rank">${8 - r}</span>` : '') +
      (r === 7 ? `<span class="coord file">${'abcdefgh'[c]}</span>` : '');
    const glyph = piece
      ? `<span class="piece ${piece === piece.toUpperCase() ? 'white' : 'black'}">${glyphs[piece.toLowerCase()]}</span>`
      : '';
    return `<div class="sq ${cls}">${coord}${glyph}</div>`;
  }
}

const dimensions = ['Mating Elegance', 'Tactical Beauty', 'Positional Beauty', 'Piece Coordination', 'Visual Aesthetics'];
function ratingsHtml(position) {
  return `<ul class="ratings">${position.ratings.map((v, i) =>
    `<li><span>${dimensions[i]}</span><span class="bar"><span style="width:${v}%"></span></span><strong>${v}</strong></li>`).join('')}</ul>`;
}

const css = `
:root{--bg:#161313;--panel:#211c1a;--ink:#f3ead9;--muted:#b3a294;--wine:#9b4258;--rose:#d98a97;--rule:#3b3330;--bl:#8d8882;--bd:#454140;--mark:#a85a66;color-scheme:dark}
[data-theme=light]{--bg:#f1e4c8;--panel:#f8eed6;--ink:#241b16;--muted:#6d5b4c;--wine:#722639;--rose:#8e3448;--rule:#d8c49c;--bl:#ecd9b4;--bd:#a87f63;--mark:#b96e77;color-scheme:light}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font-family:'DM Sans',system-ui,sans-serif;line-height:1.65}
a{color:var(--rose)}header,main,footer{max-width:1060px;margin:0 auto;padding:0 20px}
header{display:flex;align-items:center;justify-content:space-between;gap:16px;padding-top:18px;padding-bottom:18px;border-bottom:1px solid var(--rule);flex-wrap:wrap}
.brand{font-family:Georgia,serif;font-size:27px;font-weight:600;color:var(--ink);text-decoration:none}
nav{display:flex;gap:22px;align-items:center;flex-wrap:wrap}nav a{color:var(--muted);text-decoration:none;font-weight:500}nav a:hover{color:var(--rose)}
#theme{background:none;border:1px solid var(--rule);border-radius:999px;color:var(--ink);padding:6px 14px;cursor:pointer;font:inherit}
main{padding-top:44px;padding-bottom:64px}
.eyebrow{text-transform:uppercase;letter-spacing:.18em;font-size:12px;font-weight:700;color:var(--rose);margin:0 0 10px}
h1,h2{font-family:Georgia,'Playfair Display',serif;line-height:1.15;margin:0 0 16px}h1{font-size:clamp(34px,6vw,56px)}h2{font-size:clamp(24px,4vw,34px);margin-top:44px}
.lede{font-size:19px;color:var(--muted);max-width:46em}
.hero{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,460px);gap:44px;align-items:start}
@media(max-width:820px){.hero{grid-template-columns:1fr}}
.board{display:grid;grid-template-columns:repeat(8,1fr);grid-template-rows:repeat(8,1fr);aspect-ratio:1;width:100%;border:10px solid var(--panel);border-radius:4px;overflow:hidden}
.sq{position:relative;display:flex;align-items:center;justify-content:center}.sq.light{background:var(--bl)}.sq.dark{background:var(--bd)}.sq.mark{background:var(--mark)}
.piece{font-size:clamp(22px,5.2vw,44px);line-height:1}.piece.white{color:#fff6e6;text-shadow:0 1px 2px #302524,0 0 2px #302524}.piece.black{color:#211a1b;text-shadow:0 1px 1px #bcab99}
.coord{position:absolute;font-size:10px;font-weight:700;opacity:.75}.coord.rank{top:2px;left:3px}.coord.file{bottom:2px;right:3px}
.score{display:flex;align-items:baseline;gap:14px;margin:22px 0 6px}.score b{font-family:Georgia,serif;font-size:76px;line-height:1}.score span{color:var(--muted)}
.ratings{list-style:none;padding:0;margin:18px 0;max-width:520px}.ratings li{display:grid;grid-template-columns:150px 1fr 32px;gap:12px;align-items:center;margin:8px 0;font-size:14px}
.bar{height:6px;background:var(--rule);border-radius:3px;overflow:hidden}.bar span{display:block;height:100%;background:var(--wine)}
.cta{display:inline-block;background:var(--wine);color:#f7ecd2;text-decoration:none;font-weight:700;padding:13px 26px;border-radius:999px;margin:14px 12px 0 0}
.ghost{display:inline-block;border:1px solid var(--rule);color:var(--ink);text-decoration:none;font-weight:600;padding:12px 24px;border-radius:999px;margin-top:14px}
.fen,.pgn{background:var(--panel);border:1px solid var(--rule);border-radius:8px;padding:14px 16px;font-family:ui-monospace,monospace;font-size:13px;overflow-x:auto;white-space:pre-wrap;word-break:break-all}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:18px;margin-top:20px}
.card{border:1px solid var(--rule);border-radius:10px;padding:18px;background:var(--panel)}.card h3{font-family:Georgia,serif;margin:0 0 6px;font-size:20px}
.card p{color:var(--muted);margin:0 0 10px;font-size:15px}.card .mbi{font-weight:700;color:var(--rose)}
table{width:100%;border-collapse:collapse;margin-top:18px}th,td{text-align:left;padding:10px 8px;border-bottom:1px solid var(--rule)}th{color:var(--muted);font-size:13px;text-transform:uppercase;letter-spacing:.08em}
footer{border-top:1px solid var(--rule);padding-top:24px;padding-bottom:36px;color:var(--muted);font-size:14px}
.crumbs{font-size:14px;color:var(--muted);margin-bottom:18px}.crumbs a{color:var(--muted)}
`;

function page({ path, title, description, eyebrow, heading, lede, body, jsonLd }) {
  const url = `${SITE}${path}`;
  return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
<meta name="theme-color" content="#161313">
<link rel="icon" type="image/png" href="/favicon.png">
<meta property="og:type" content="article">
<meta property="og:site_name" content="RateUMate">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}/og-image.svg">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${SITE}/og-image.svg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Playfair+Display:wght@500;600;700&display=swap" rel="stylesheet">
<script>try{document.documentElement.dataset.theme=localStorage.getItem('rateurmate-theme')==='light'?'light':'dark'}catch(e){}</script>
${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>` : ''}
<style>${css}</style>
</head>
<body>
<header>
<a class="brand" href="/">RateUMate</a>
<nav aria-label="Main">
<a href="/most-beautiful-checkmates/">Beautiful mates</a>
<a href="/#explore">Explore</a>
<a href="/analyze">Analyze</a>
<a href="/#leaderboard">Leaderboard</a>
<button id="theme" type="button">Light / Dark</button>
</nav>
</header>
<main>
<p class="eyebrow">${esc(eyebrow)}</p>
<h1>${esc(heading)}</h1>
<p class="lede">${lede}</p>
${body}
<h2>How beautiful is your mate?</h2>
<p>The Mate Beauty Index (MBI) scores every checkmate from 0 to 100 on pattern, coordination, purity, trap and drama. Import your Chess.com or Lichess games, or paste a PGN, and find the most beautiful mate you have ever played.</p>
<p><a class="cta" href="/analyze">Analyze a mate</a><a class="ghost" href="/#explore">Explore the library</a></p>
</main>
<footer>
<p>RateUMate: not all checkmates are equal. <a href="/most-beautiful-checkmates/">Most beautiful checkmates</a> · <a href="/privacy.html">Privacy</a> · <a href="/terms.html">Terms</a></p>
</footer>
<script>document.getElementById('theme').addEventListener('click',function(){var t=document.documentElement.dataset.theme==='light'?'dark':'light';document.documentElement.dataset.theme=t;try{localStorage.setItem('rateurmate-theme',t)}catch(e){}})</script>
</body>
</html>
`;
}

function writePage(path, html) {
  const file = join(dist, path, 'index.html');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
  return path;
}

const urls = ['/', '/most-beautiful-checkmates/'];

// ---------- Hub: most beautiful checkmates, ranked by MBI ----------
const ranked = [...positions].sort((a, b) => b.score - a.score);
const patternSlugById = new Map(); // filled below
const gameSlugByLibraryId = new Map();

const patterns = [
  ['smothered-mate', "Smothered Mate", 'smothered-classic',
    'A knight delivers checkmate to a king completely surrounded by its own pieces. The king is not captured by force; it is suffocated by its own army, which is why the smothered mate is the most famous mating pattern in chess. It usually begins with a queen sacrifice that drags a defender onto the escape square.'],
  ['bodens-mate', "Boden's Mate", 'boden-classic',
    "Two bishops cross the board on intersecting diagonals and mate a king caught between its own pieces. Boden's mate is the classic punishment for castling queenside carelessly, and it appears in Anderssen's Evergreen Game after a queen sacrifice."],
  ['anastasias-mate', "Anastasia's Mate", 'anastasia-classic',
    "A knight and a rook combine against a king on the edge of the board: the knight covers the escape squares while the rook mates along the file. Anastasia's mate often arrives with a rook sacrifice that pulls a pawn open."],
  ['arabian-mate', 'Arabian Mate', 'arabian-classic',
    'A rook and knight mate a king in the corner, the knight covering the two escape squares beside it. The Arabian mate is one of the oldest known patterns, dating back to the medieval shatranj era, and it is still the cleanest corner finish in chess.'],
  ['epaulette-mate', 'Epaulette Mate', 'epaulette-classic',
    'The queen mates a king whose escape squares on both sides are blocked by its own rooks, like epaulettes on a uniform. The beauty is in the symmetry: the king is trapped by the very pieces meant to protect it.'],
  ['back-rank-mate', 'Back-Rank Mate', 'back-rank-plain',
    'A rook or queen mates along the back rank while the king is boxed in by its own unmoved pawns. It is the most common mate in practical play and the reason players make luft, a little breathing space for the king. Plain, it scores low on beauty; with a queen sacrifice in front of it, as in Morphy\'s Opera Game, the same geometry becomes art.'],
  ['opera-mate', 'Opera Mate', 'opera-morphy-1858',
    'A rook mates on the back rank supported by a bishop, after the defender has been deflected. The pattern takes its name from Morphy\'s Opera Game of 1858, where a queen sacrifice on b8 forced the knight to block the king\'s escape before Rd8#.'],
  ['legals-mate', "Legal's Mate", 'legal-mate',
    'Three minor pieces mate the king in the center after the queen is offered and taken. Legal de Kermur played it in Paris in 1750, and it remains the highest-scoring mate in our library: a queen sacrifice, a bishop check, and a knight finish in eight moves.'],
  ['pillsbury-mate', 'Pillsbury Mate', 'morphy-pattern',
    'A bishop mates beside the king while a rook cuts off the escape along the rank, named for Harry Nelson Pillsbury. The pattern rewards the bishop that slips in close, protected, while the heavy piece does the quiet work of confinement.'],
  ['greco-mate', "Greco's Mate", 'greco-pattern',
    "A queen mates next to the king supported by a bishop on the long diagonal, named for Gioachino Greco, who published attacking studies in the 1620s. Greco's mate is the ancestor of countless kingside attacks against a pawn shield with a hole in it."],
  ['castling-mate', 'Castling Mate', 'lasker-thomas-1912',
    'The rarest finish in chess: castling itself delivers checkmate. Edward Lasker dragged George Thomas\'s king across the board to g1 in 1912 and mated by castling queenside, a move so unusual it is still the most famous castling mate ever played.'],
  ['underpromotion-mate', 'Underpromotion Mate', 'underpromotion-knight',
    'A pawn promotes to a knight, bishop or rook instead of a queen, because only the weaker piece mates, or because queening would stalemate. Underpromotion is the connoisseur\'s finish: choosing less power on purpose.'],
  ['double-check-mate', 'Double Check Mate', 'double-check-crafted',
    'Two pieces give check at the same time, so blocking and capturing are both impossible; the king must move. When it has nowhere to go, the double check mate is the most forcing finish in chess, and discovered checks are its usual delivery mechanism.'],
  ['blackburne-mate', 'Blackburne Mate', 'blackburne-pattern',
    "A bishop mates beside the king with a knight covering the flight squares, named for Joseph Henry Blackburne. The Blackburne mate is the minor-piece cousin of Anastasia's mate, quieter and harder to see coming."],
  ['dovetail-mate', 'Dovetail Mate', 'dovetail-classic',
    'The queen mates diagonally beside the king while its own pawns block the escape squares, fitting together like a dovetail joint. The dovetail mate is a pattern of geometry: every flight square is covered by a different reason.'],
  ['hook-mate', 'Hook Mate', 'hook-classic',
    'A rook mates beside the king, protected by a knight and a pawn, hooking the king into the corner. The hook mate is a model of piece coordination: three pieces each covering exactly what the others cannot.'],
  ['two-bishops-mate', 'Two Bishops Mate', 'two-bishops-endgame',
    'The two bishops mate a lone king in the corner, their crossing diagonals forming a net no king can slip. It is a basic endgame every player learns, and a reminder that bishops together are a mating army on their own.'],
  ['damiano-mate', "Damiano's Mate", 'damiano-classic',
    "A queen mates next to the king supported by a pawn, named for Pedro Damiano, who described it in 1512. Damiano's mate is one of the oldest named patterns and the standard finish against a king whose pawn shield has advanced too far."],
  ['pawn-mate', 'Pawn Mate', 'pawn-mate-corner',
    'The humblest piece delivers the final blow. A pawn mate scores high on elegance because the weakest unit on the board ends the game, usually with the king trapped by its own pieces or driven to the edge.'],
  ['fools-mate', "Fool's Mate", 'fools-mate',
    'The fastest possible checkmate in chess: two moves. White weakens the diagonal to the king twice, and Black\'s queen mates on h4. Fool\'s mate is a lesson in king safety disguised as a joke, and it scores low on beauty because there is no story, only a blunder.'],
  ['scholars-mate', "Scholar's Mate", 'scholars-mate',
    'The four-move mate every beginner learns and every beginner falls for: queen and bishop converge on f7, the weakest square near the king. Scholar\'s mate is efficient, famous, and, by MBI standards, plain.'],
  ['kiss-of-death-mate', 'Kiss of Death Mate', 'queen-mate-plain',
    'The queen mates directly beside the king, protected by her own king or a minor piece. The kiss of death is the most common queen finish in endgames, intimate and final.'],
];
for (const [slug, , id] of patterns) patternSlugById.set(id, slug);

const games = [
  ['opera-game-morphy-1858', 'The Opera Game: Morphy, Paris 1858'],
  ['immortal-game-anderssen-1851', 'The Immortal Game: Anderssen, London 1851'],
  ['evergreen-game-anderssen-1852', 'The Evergreen Game: Anderssen, Berlin 1852'],
  ['legal-mate-1750', "Legal's Mate: Paris 1750"],
  ['lasker-thomas-1912', 'Lasker vs Thomas: The Castling Mate, London 1912'],
  ['reti-tartakower-1910', 'Reti vs Tartakower: Vienna 1910'],
  ['byrne-fischer-1956', 'Game of the Century: Fischer, New York 1956'],
];
for (const [slug] of games) gameSlugByLibraryId.set(gameField(slug, 'libraryId'), slug);

function relatedCards(excludeSlug) {
  const picks = patterns.filter(([s]) => s !== excludeSlug).slice(0, 6);
  return `<h2>Mating patterns</h2><div class="cards">${picks.map(([slug, name, id]) => {
    const p = byId.get(id);
    return `<article class="card"><h3><a href="/patterns/${slug}/">${esc(name)}</a></h3><p>${esc(p.move)} · ${esc(p.credit)}</p><p class="mbi">MBI ${p.score} / 100</p></article>`;
  }).join('')}</div>`;
}

// Hub page (built after pattern/game maps exist)
{
  const rows = ranked.slice(0, 25).map((p, i) => {
    const link = gameSlugByLibraryId.has(p.id)
      ? `/games/${gameSlugByLibraryId.get(p.id)}/`
      : patternSlugById.has(p.id) ? `/patterns/${patternSlugById.get(p.id)}/` : '/#explore';
    return `<tr><td>${i + 1}</td><td><a href="${link}">${esc(p.title)}</a><br><small>${esc(p.credit)}</small></td><td>${esc(p.pattern)}</td><td>${esc(p.move)}</td><td><strong>${p.score}</strong></td></tr>`;
  }).join('');
  const top = ranked[0];
  const body = `
<div class="hero"><div>
<p>Every checkmate below comes from a verified library of 51 finishes, scored by the Mate Beauty Index: pattern, coordination, purity, trap and drama, combined into one number from 0 to 100. Legal's Mate leads the list, ahead of Anderssen's two masterpieces, because beauty is the story behind the final move, not only the final position.</p>
<p>A plain back-rank mate scores 42. Morphy's queen sacrifice for the same final rook move scores 76. Same geometry, different story, different number. That difference is what the MBI measures.</p>
</div><div>${boardHtml(top.fen, `${top.title} final position`, top.marks[1])}
<div class="score"><b>${top.score}</b><span>MBI / 100<br>${esc(top.title)}, ${esc(top.credit)}</span></div>
${ratingsHtml(top)}</div></div>
<h2>The 25 most beautiful checkmates in the library</h2>
<table><thead><tr><th>#</th><th>Mate</th><th>Pattern</th><th>Final move</th><th>MBI</th></tr></thead><tbody>${rows}</tbody></table>
<h2>Famous games</h2>
<div class="cards">${games.map(([slug, heading]) => {
    const p = byId.get(gameField(slug, 'libraryId'));
    return `<article class="card"><h3><a href="/games/${slug}/">${esc(heading)}</a></h3><p>${esc(gameField(slug, 'note'))}</p><p class="mbi">MBI ${p.score} / 100</p></article>`;
  }).join('')}</div>
${relatedCards('')}`;
  writePage('/most-beautiful-checkmates', page({
    path: '/most-beautiful-checkmates/',
    title: 'The Most Beautiful Checkmates Ever Played, Ranked by MBI | RateUMate',
    description: 'The most beautiful checkmates in chess history, ranked by the Mate Beauty Index. Legal\'s Mate, the Immortal Game, Morphy\'s Opera Game and more, each scored 0 to 100.',
    eyebrow: 'Mate Beauty Index',
    heading: 'The most beautiful checkmates ever played',
    lede: 'Ranked by the Mate Beauty Index, from Legal\'s Mate at 92 to the plain finishes that score in the thirties. Not all checkmates are equal.',
    body,
    jsonLd: {
      '@context': 'https://schema.org', '@type': 'ItemList',
      name: 'Most beautiful checkmates ranked by Mate Beauty Index',
      itemListElement: ranked.slice(0, 10).map((p, i) => ({ '@type': 'ListItem', position: i + 1, name: `${p.title} (MBI ${p.score})` })),
    },
  }));
}

// Pattern pages
for (const [slug, name, id, description] of patterns) {
  const p = byId.get(id);
  const path = `/patterns/${slug}/`;
  urls.push(path);
  const body = `
<p class="crumbs"><a href="/most-beautiful-checkmates/">Beautiful mates</a> · Mating patterns · ${esc(name)}</p>
<div class="hero"><div>
<p>${esc(description)}</p>
<p>The example on this page is <strong>${esc(p.title)}</strong> (${esc(p.credit)}), finished with <strong>${esc(p.move)}</strong>. The MBI engine detected: ${esc(p.note.replace(/^Detected by the MBI engine: /, '').replace(/ Score computed.*$/, ''))}</p>
<p><a class="cta" href="/analyze?fen=${encodeURIComponent(p.fen)}">Open in the analyzer</a><a class="ghost" href="/#explore">More mates like this</a></p>
<h2>Position</h2>
<p class="fen">${esc(p.fen)}</p>
</div><div>${boardHtml(p.fen, `${name} example final position`, p.marks[1])}
<div class="score"><b>${p.score}</b><span>MBI / 100<br>${esc(p.title)} · ${esc(p.move)}</span></div>
${ratingsHtml(p)}</div></div>
${relatedCards(slug)}`;
  writePage(path, page({
    path,
    title: `${name} in Chess: Pattern, Example and MBI ${p.score} | RateUMate`,
    description: `What is the ${name.toLowerCase()}? The pattern explained with a verified example (${p.move}), scored ${p.score} out of 100 by the Mate Beauty Index.`,
    eyebrow: 'Mating pattern',
    heading: name,
    lede: `${esc(p.title)} · ${esc(p.credit)} · final move ${esc(p.move)} · MBI ${p.score} out of 100.`,
    body,
    jsonLd: {
      '@context': 'https://schema.org', '@type': 'Article',
      headline: `${name} in chess`,
      description: `The ${name.toLowerCase()} pattern explained, with a verified example scored ${p.score} by the Mate Beauty Index.`,
      author: { '@type': 'Organization', name: 'RateUMate' },
      mainEntityOfPage: `${SITE}${path}`,
    },
  }));
}

// Game pages
for (const [slug, heading] of games) {
  const libraryId = gameField(slug, 'libraryId');
  const p = byId.get(libraryId);
  const path = `/games/${slug}/`;
  urls.push(path);
  const white = gameField(slug, 'white');
  const black = gameField(slug, 'black');
  const note = gameField(slug, 'note');
  const pgn = gamePgn(slug);
  const moves = pgn.split('\n\n')[1] || pgn;
  const body = `
<p class="crumbs"><a href="/most-beautiful-checkmates/">Beautiful mates</a> · Famous games · ${esc(heading)}</p>
<div class="hero"><div>
<p>${esc(note)}</p>
<p><strong>${esc(white)}</strong> vs <strong>${esc(black)}</strong>, ${esc(gameField(slug, 'site'))}. The final move was <strong>${esc(p.move)}</strong>, a ${esc(p.pattern.toLowerCase())}. The Mate Beauty Index gives this finish <strong>${p.score} out of 100</strong>, computed by the MBI engine from the full game sequence, not assigned by hand.</p>
<p><a class="cta" href="/analyze?explore=${slug}">Replay the full game</a><a class="ghost" href="/#explore">Explore famous games</a></p>
<h2>Game score</h2>
<p class="pgn">${esc(moves.trim())}</p>
<h2>Final position</h2>
<p class="fen">${esc(p.fen)}</p>
</div><div>${boardHtml(p.fen, `${heading} final position`, p.marks[1])}
<div class="score"><b>${p.score}</b><span>MBI / 100<br>${esc(p.title)} · ${esc(p.move)}</span></div>
${ratingsHtml(p)}</div></div>
${relatedCards('')}`;
  writePage(path, page({
    path,
    title: `${heading} | MBI ${p.score} | RateUMate`,
    description: `${note} Final move ${p.move}, scored ${p.score} out of 100 by the Mate Beauty Index. Full game score and replay.`,
    eyebrow: 'Famous game',
    heading,
    lede: `${esc(white)} vs ${esc(black)} · ${esc(p.pattern)} · MBI ${p.score} out of 100.`,
    body,
    jsonLd: {
      '@context': 'https://schema.org', '@type': 'Article',
      headline: heading,
      description: note,
      author: { '@type': 'Organization', name: 'RateUMate' },
      mainEntityOfPage: `${SITE}${path}`,
    },
  }));
}

// Sitemap with every static page
const sitemapUrls = [...urls, '/privacy.html', '/terms.html'];
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapUrls.map((u) => `  <url>\n    <loc>${SITE}${u}</loc>\n    <changefreq>${u === '/' ? 'weekly' : 'monthly'}</changefreq>\n    <priority>${u === '/' ? '1.0' : u === '/most-beautiful-checkmates/' ? '0.9' : '0.7'}</priority>\n  </url>`).join('\n')}
</urlset>
`;
writeFileSync(join(dist, 'sitemap.xml'), sitemap);
console.log(`SEO: wrote ${urls.length} static pages + sitemap with ${sitemapUrls.length} URLs`);
