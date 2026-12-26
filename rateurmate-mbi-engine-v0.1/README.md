# RateUrMate MBI Engine v2

MBI v2 analyzes completed checkmate PGNs and returns a heuristic beauty score from 0 to 100, calibrated on a curated dataset of 51 verified mates. It is not scientifically validated. Human pairwise votes calibrate it further through `app/scoring/calibration.py` (Bradley-Terry strengths blended with shrinkage).

## Setup (Windows PowerShell)

```powershell
cd C:\Users\Cyber_User\Desktop\rate\rateurmate-mbi-engine-v0.1
py -m venv .venv
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

## Run tests

```powershell
python -m pytest
```

## Launch backend

```powershell
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

API docs: http://127.0.0.1:8000/docs

## Analyze a PGN

```powershell
$body = @{
  pgn = "[Event `"Fool's Mate`"]`n[Result `"0-1`"]`n`n1. f3 e5 2. g4 Qh4#"
} | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/api/analyze/pgn -ContentType "application/json" -Body $body
```

Example input:

```json
{"pgn":"[Event \"Fool's Mate\"]\n[Result \"0-1\"]\n\n1. f3 e5 2. g4 Qh4#"}
```

The response includes `mbi_score`, `dimension_scores`, `dimension_explanations`, `detected_features`, `candidate_features`, `feature_breakdown`, `warnings`, and `analysis_mode`. Its final-position FEN is at `position.fen_after_mate`.

Actual output for Fool's Mate includes a low score, detected pattern
`fools`, component scores, a confidence label, and teaching explanations.
The Opera Game scores in the 70s and Legal mate in the 90s on the same
scale, while plain back-rank mates stay in the 40s.

The complete response also contains confirmed/candidate feature objects and evidence for each dimension. Stockfish was not used in this environment; `Get-Command stockfish` returned no installed executable.

## Exact MBI v2 calculation

Six interpretable components are extracted in `app/scoring/features.py`:
pattern (25), coordination and economy (20), purity and geometry (15),
trap (15), drama and sacrifice (15), and mating-piece elegance (10).
Named patterns include smothered, Boden, Anastasia, Arabian, epaulette,
dovetail, Opera, Legal, Blackburne, Pillsbury, Anderssen, Mayet, Greco,
corridor, kill box, queen and knight, castling, underpromotion, quiet
key, double and discovered check, king hunt, and plain back-rank mates.

Components map onto the five public API dimensions, whose weights are:

- mating elegance 15%
- tactical beauty 25%
- positional beauty 20%
- piece coordination 25%
- visual aesthetics 15%

The total is calibrated so legendary mates reach the 80s and 90s while
routine mates stay in the 30s and 40s. Responses include
`scoring_version`, `components`, `detected_patterns`, `features`,
`confidence`, and `teaching_explanations` alongside the original fields,
so existing clients keep working.

## Implemented

- Legal PGN replay and final checkmate validation
- Moves after checkmate rejection
- Mating move/piece/promotion/PGN metadata
- Header/result mismatch warnings; actual board outcome is authoritative
- Pawn, knight, bishop, rook, queen and underpromotion motifs
- En passant, double-check and discovered-check motifs
- Conservative protected-piece, pin, king restriction, escape control and mating-net features
- Coordinate-based piece coordination and visual proxies
- All five numeric dimensions and 0-100 final score
- Confirmed and candidate feature reporting
- Optional Stockfish detection/use in an explicitly reported mode

## Approximate or unsupported

- Relative pins are not separately confirmed by a full historical/engine analysis
- Sacrifice, deflection, decoy, interference and removal-of-defender conclusions are candidates unless a motif is directly established
- Visual beauty is represented only by measurable geometric proxies
- Stockfish is optional and, if unavailable or unusable, the engine runs in heuristic-only mode
- A score is heuristic calibration, not a human-rating or scientific validation

## Frontend

The React studio can submit PGN to `POST /api/analyze/pgn`, or continue using final-position FEN locally. Start the backend and frontend in separate terminals:

```powershell
cd C:\Users\Cyber_User\Desktop\rate\frontend
npm install
npm run dev
```


## Deployment

The API is a standard FastAPI app. Options, in order of simplicity:

1. Render, Railway or Fly.io using `render.yaml`, the `Procfile`, or the
   `Dockerfile` in this folder. Set `CORS_ORIGINS` to the site origin.
2. A small VPS with uvicorn behind nginx and HTTPS.
3. Namecheap cPanel Python apps where the plan supports them. Shared
   hosting limits vary, so verify Python version and long-running process
   support before relying on it for launch day.

The frontend reads the API base URL from `VITE_API_URL` at build time.
See `frontend/.env.example`.

## Accounts and Chess.com / Lichess import (version3)

Real signup/login with a database, plus importing your own checkmate wins.

- `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me`,
  `POST /api/auth/logout`, `DELETE /api/auth/me`
- `GET /api/accounts`, `DELETE /api/accounts/{chesscom|lichess}`
- Chess.com: `POST /api/accounts/chesscom` returns a one-time code to put in
  the profile location field, `POST /api/accounts/chesscom/verify` checks it,
  `POST /api/accounts/chesscom/import` imports checkmate wins from the last
  three monthly archives (up to 1000 games scanned).
- Lichess: `GET /api/accounts/lichess/start` returns an OAuth2 + PKCE
  authorize URL (unregistered public client, no client secret, no scopes
  requested), `GET /api/accounts/lichess/callback` completes the flow, and
  `POST /api/accounts/lichess/import` imports checkmate wins from the last
  300 games. Tokens are Fernet-encrypted at rest and revoked on disconnect.
- `GET /api/me/mates` returns imported mates sorted by MBI, best first.
  Re-importing never duplicates a game.
- `GET/PUT /api/me/library` syncs browser studies and favorites to the account.

Passwords are PBKDF2-HMAC-SHA256 hashed with per-user salts. Sessions are
7-day HS256 JWTs signed with `AUTH_SECRET`, sent as Bearer tokens because
the static frontend and API are on different origins.

### Environment

See `.env.example`. Production needs `DATABASE_URL` (Postgres on Render or
Supabase; SQLite is the local default), a long random `AUTH_SECRET`, and
`API_PUBLIC_URL` set to this API's public URL. The Lichess redirect URI is
`{API_PUBLIC_URL}/api/accounts/lichess/callback` (override with
`LICHESS_REDIRECT_URI`). Tables are created on startup; adopt Alembic
before the first schema change after real users exist.
