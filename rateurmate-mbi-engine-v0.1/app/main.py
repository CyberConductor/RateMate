import os

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .analyzer import PGNAnalysisError, analyze_checkmate_pgn
from .api import router as accounts_router

app = FastAPI(
    title="RateUrMate MBI Engine",
    version="3.0.0",
    description="MBI v2 scoring, accounts, and Chess.com/Lichess mate import.",
)

DEFAULT_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:8443",
    "http://127.0.0.1:8443",
    "https://rateumate.com",
    "https://www.rateumate.com",
]
# Production origins can be overridden without a code change, e.g.
# CORS_ORIGINS=https://rateumate.com,https://www.rateumate.com
_env_origins = os.environ.get("CORS_ORIGINS", "").strip()
ALLOW_ORIGINS = [o.strip() for o in _env_origins.split(",") if o.strip()] \
    or DEFAULT_ORIGINS

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOW_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class PGNRequest(BaseModel):
    pgn: str = Field(min_length=1, description="A complete PGN game")


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "rateurmate-mbi-engine", "version": "3.0.0"}


@app.post("/api/analyze/pgn")
def analyze_pgn(request: PGNRequest):
    try:
        return analyze_checkmate_pgn(request.pgn)
    except PGNAnalysisError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

app.include_router(accounts_router)
