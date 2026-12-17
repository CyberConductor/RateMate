from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .analyzer import PGNAnalysisError, analyze_checkmate_pgn

app = FastAPI(
    title="RateUrMate MBI Engine",
    version="1.0.0",
    description="PGN checkmate analysis and heuristic MBI v1 scoring.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8443",
        "http://127.0.0.1:8443",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class PGNRequest(BaseModel):
    pgn: str = Field(min_length=1, description="A complete PGN game")


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "rateurmate-mbi-engine", "version": "1.0.0"}


@app.post("/api/analyze/pgn")
def analyze_pgn(request: PGNRequest):
    try:
        return analyze_checkmate_pgn(request.pgn)
    except PGNAnalysisError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
