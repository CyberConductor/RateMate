# RateUrMate MBI Engine v1

MBI v1 analyzes completed checkmate PGNs and returns a heuristic beauty score from 0 to 100. It is not scientifically validated.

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

Actual output for Fool's Mate (with no Stockfish installed) includes:

```json
{
  "mbi_score": 15.0,
  "dimension_scores": {
    "mating_elegance": 38,
    "tactical_beauty": 18,
    "positional_beauty": 24,
    "piece_coordination": 0,
    "visual_aesthetics": 0
  },
  "warnings": [],
  "analysis_mode": "heuristic-only"
}
```

The complete response also contains confirmed/candidate feature objects and evidence for each dimension. Stockfish was not used in this environment; `Get-Command stockfish` returned no installed executable.

## Exact MBI v1 calculation

The configured weights are:

- mating elegance 15%
- tactical beauty 25%
- positional beauty 20%
- piece coordination 25%
- visual aesthetics 15%

`MBI = 0.15E + 0.25T + 0.20P + 0.25C + 0.15V`, where every dimension is clamped to 0-100 before the weighted calculation.

The implementation's feature contributions are conservative and configurable in `app/scoring/mbi.py`. Related tactical motifs are capped or prevented from stacking (for example, discovered check is not added on top of double check).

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
