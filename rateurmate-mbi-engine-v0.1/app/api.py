"""Accounts, Chess.com linking/import and Lichess OAuth/import endpoints."""
import base64
import hashlib
import json
import logging
import os
import re
import secrets
import time
import urllib.parse
from collections import defaultdict
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError

from . import external, mailer
from .analyzer import PGNAnalysisError, analyze_checkmate_pgn
from .db import (
    ImportedMate, LinkedAccount, OAuthState, PasswordResetToken, User,
    UserLibrary, get_session, utcnow,
)
from .external import ExternalError
from .security import (
    create_token, decode_token_claims, decrypt_token, encrypt_token,
    hash_password, verify_password,
)

logger = logging.getLogger("rateurmate.api")

router = APIRouter(prefix="/api")

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
USERNAME_RE = re.compile(r"^[A-Za-z0-9_-]{2,40}$")

# Basic in-memory rate limiting for auth endpoints, per IP. Behind
# Render's proxy this only sees the real client IP because the start
# command enables uvicorn proxy headers (see render.yaml); without
# that, every visitor would share one bucket and lock each other out.
_attempts: dict[str, list[float]] = defaultdict(list)

# Verified against when the email is unknown, so login timing does not
# reveal whether an account exists.
_DUMMY_HASH = hash_password(secrets.token_urlsafe(32))


def rate_limit_key(key: str, limit: int, window: int):
    now = time.time()
    _attempts[key] = [t for t in _attempts[key] if now - t < window]
    if len(_attempts[key]) >= limit:
        raise HTTPException(429, "Too many attempts. Wait a few minutes and try again.")
    _attempts[key].append(now)


def rate_limit(request: Request, bucket: str, limit: int = 20, window: int = 900):
    ip = request.client.host if request.client else "unknown"
    rate_limit_key(f"{bucket}:{ip}", limit, window)


def current_user(request: Request) -> User:
    header = request.headers.get("authorization", "")
    token = header[7:].strip() if header.lower().startswith("bearer ") else ""
    claims = decode_token_claims(token) if token else None
    if claims is None:
        raise HTTPException(401, "Please log in first.")
    user_id, token_version = claims
    with get_session() as session:
        user = session.get(User, user_id)
        # A password reset bumps token_version, revoking older sessions.
        if user is None or (user.token_version or 0) != token_version:
            raise HTTPException(401, "Please log in first.")
        session.expunge(user)
        return user


def user_payload(user: User) -> dict:
    return {"id": user.id, "email": user.email, "display_name": user.display_name}


class SignupRequest(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=8, max_length=200)
    display_name: str = Field(min_length=1, max_length=80)


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=1, max_length=200)


@router.post("/auth/signup", status_code=201)
def signup(body: SignupRequest, request: Request):
    rate_limit(request, "signup")
    email = body.email.strip().lower()
    if not EMAIL_RE.match(email):
        raise HTTPException(422, "Enter a valid email address.")
    if not body.display_name.strip():
        raise HTTPException(422, "Enter a display name.")
    with get_session() as session:
        if session.scalar(select(User).where(User.email == email)):
            raise HTTPException(409, "An account with this email already exists. Try logging in.")
        user = User(email=email, display_name=body.display_name.strip(),
                    password_hash=hash_password(body.password))
        session.add(user)
        try:
            session.commit()
        except IntegrityError:
            session.rollback()
            raise HTTPException(409, "An account with this email already exists. Try logging in.")
        session.refresh(user)
        return {"token": create_token(user.id, user.token_version or 0), "user": user_payload(user)}


@router.post("/auth/login")
def login(body: LoginRequest, request: Request):
    rate_limit(request, "login")
    email = body.email.strip().lower()
    with get_session() as session:
        user = session.scalar(select(User).where(User.email == email))
        stored = user.password_hash if user is not None else _DUMMY_HASH
        password_ok = verify_password(body.password, stored)
        if user is None or not password_ok:
            raise HTTPException(401, "Email or password is incorrect.")
        return {"token": create_token(user.id, user.token_version or 0), "user": user_payload(user)}


@router.post("/auth/logout")
def logout(user: User = Depends(current_user)):
    # JWTs are stateless; the frontend deletes its token. Short expiry bounds risk.
    return {"status": "logged_out"}


# --- Password reset ------------------------------------------------------
# The email provider is configured by env vars only (see app/mailer.py);
# until one is set, requests still answer generically and nothing is sent.

RESET_TOKEN_TTL = timedelta(hours=1)
_FORGOT_RESPONSE = {
    "status": "ok",
    "message": "If an account exists for that email, "
               "a password reset link is on its way.",
}


class ForgotPasswordRequest(BaseModel):
    email: str = Field(min_length=3, max_length=320)


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=10, max_length=200)
    password: str = Field(min_length=8, max_length=200)


def _reset_token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def frontend_public_url() -> str:
    return (os.environ.get("FRONTEND_PUBLIC_URL", "").strip()
            or os.environ.get("FRONTEND_URL", "https://rateumate.com").strip()
            ).rstrip("/")


def _is_production() -> bool:
    return (os.environ.get("ENVIRONMENT", "").strip().lower() == "production"
            or os.environ.get("DATABASE_URL", "").strip().startswith(
                ("postgres", "postgresql")))


def _deliver_reset_email(email: str, display_name: str, reset_link: str):
    subject = "Reset your RateUrMate password"
    text = (
        f"Hi {display_name},\n\n"
        "Someone asked to reset the password for your RateUrMate account. "
        "Open this link to choose a new password:\n\n"
        f"{reset_link}\n\n"
        "The link works once and expires in 1 hour. "
        "If you did not ask for this, you can ignore this email; "
        "your password stays unchanged.\n\n"
        "RateUrMate, the art of checkmate\n"
    )
    if mailer.send_email(email, subject, text):
        return
    # Local development escape hatch, explicit opt-in and never in
    # production: log the link so the flow can be tested without a
    # mail provider. Production logs never contain the token.
    if (os.environ.get("EMAIL_DEV_LOG_RESET_LINK", "").strip().lower()
            in ("1", "true", "yes") and not _is_production()):
        logger.warning("DEV ONLY password reset link for %s: %s", email, reset_link)
    else:
        logger.warning(
            "Password reset email could not be sent; check the mail "
            "provider configuration (MAIL_PROVIDER/MAIL_FROM).")


@router.post("/auth/forgot-password")
def forgot_password(body: ForgotPasswordRequest, request: Request,
                    background: BackgroundTasks):
    rate_limit(request, "forgot-password", limit=10, window=900)
    email = body.email.strip().lower()
    rate_limit_key(f"forgot-password-email:{email}", limit=5, window=3600)
    # Same work whether or not the account exists, and the email goes out
    # after the response, so neither timing nor the body reveals it.
    token = secrets.token_urlsafe(32)
    token_hash = _reset_token_hash(token)
    if EMAIL_RE.match(email):
        with get_session() as session:
            user = session.scalar(select(User).where(User.email == email))
            if user is not None:
                session.execute(
                    update(PasswordResetToken)
                    .where(PasswordResetToken.user_id == user.id,
                           PasswordResetToken.used_at.is_(None))
                    .values(used_at=utcnow()))
                session.add(PasswordResetToken(
                    user_id=user.id, token_hash=token_hash,
                    expires_at=utcnow() + RESET_TOKEN_TTL))
                session.commit()
                reset_link = (f"{frontend_public_url()}/?reset_token="
                              f"{urllib.parse.quote(token)}")
                background.add_task(
                    _deliver_reset_email, email, user.display_name, reset_link)
    return dict(_FORGOT_RESPONSE)


@router.post("/auth/reset-password")
def reset_password(body: ResetPasswordRequest, request: Request):
    rate_limit(request, "reset-password", limit=10, window=900)
    token_hash = _reset_token_hash(body.token.strip())
    invalid = HTTPException(
        400, "This reset link is invalid or has expired. Request a new one.")
    with get_session() as session:
        row = session.scalar(select(PasswordResetToken).where(
            PasswordResetToken.token_hash == token_hash))
        if row is None or row.used_at is not None:
            raise invalid
        expires = row.expires_at
        if expires.tzinfo is None:
            expires = expires.replace(tzinfo=timezone.utc)
        if expires < utcnow():
            raise invalid
        user = session.get(User, row.user_id)
        if user is None:
            raise invalid
        user.password_hash = hash_password(body.password)
        # Revoke every session issued before the reset.
        user.token_version = (user.token_version or 0) + 1
        session.execute(
            update(PasswordResetToken)
            .where(PasswordResetToken.user_id == user.id,
                   PasswordResetToken.used_at.is_(None))
            .values(used_at=utcnow()))
        session.commit()
    return {"status": "password_updated"}


@router.get("/auth/me")
def me(user: User = Depends(current_user)):
    return {"user": user_payload(user)}


@router.delete("/auth/me")
def delete_account(user: User = Depends(current_user)):
    with get_session() as session:
        record = session.get(User, user.id)
        for account in list(record.accounts):
            if account.provider == "lichess" and account.token_encrypted:
                token = decrypt_token(account.token_encrypted)
                if token:
                    external.lichess_revoke_token(token)
        session.delete(record)
        session.commit()
    return {"status": "deleted"}


class LibraryRequest(BaseModel):
    data: dict


@router.get("/me/library")
def get_library(user: User = Depends(current_user)):
    with get_session() as session:
        row = session.get(UserLibrary, user.id)
        return {"data": json.loads(row.data_json) if row else {}}


@router.put("/me/library")
def put_library(body: LibraryRequest, user: User = Depends(current_user)):
    if len(json.dumps(body.data)) > 200_000:
        raise HTTPException(413, "Library is too large to sync.")
    with get_session() as session:
        row = session.get(UserLibrary, user.id)
        if row is None:
            row = UserLibrary(user_id=user.id)
            session.add(row)
        row.data_json = json.dumps(body.data)
        row.updated_at = utcnow()
        session.commit()
    return {"status": "saved"}


# --- Linked accounts -----------------------------------------------------

def account_payload(account: LinkedAccount) -> dict:
    return {
        "provider": account.provider,
        "username": account.username,
        "verified": account.verified,
        "verification_code": account.verification_code if not account.verified else None,
        "ratings": json.loads(account.ratings_json or "{}"),
        "last_imported_at": account.last_imported_at.isoformat()
        if account.last_imported_at else None,
    }


def get_account(session, user_id: int, provider: str) -> LinkedAccount | None:
    return session.scalar(select(LinkedAccount).where(
        LinkedAccount.user_id == user_id, LinkedAccount.provider == provider))


@router.get("/accounts")
def list_accounts(user: User = Depends(current_user)):
    with get_session() as session:
        accounts = session.scalars(select(LinkedAccount).where(
            LinkedAccount.user_id == user.id)).all()
        return {"accounts": [account_payload(a) for a in accounts]}


class ChesscomLinkRequest(BaseModel):
    username: str = Field(min_length=2, max_length=40)


@router.post("/accounts/chesscom")
def link_chesscom(body: ChesscomLinkRequest, user: User = Depends(current_user)):
    username = body.username.strip()
    if not USERNAME_RE.match(username):
        raise HTTPException(422, "Enter a valid Chess.com username.")
    try:
        profile = external.chesscom_profile(username)
    except ExternalError as exc:
        raise HTTPException(exc.status or 502, str(exc)) from exc
    canonical = profile.get("username") or username
    code = "RUM-" + "".join(secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789")
                             for _ in range(6))
    with get_session() as session:
        existing = get_account(session, user.id, "chesscom")
        if existing and existing.verified and existing.username_lower == canonical.lower():
            return {"account": account_payload(existing)}
        claimed = session.scalar(select(LinkedAccount).where(
            LinkedAccount.provider == "chesscom",
            LinkedAccount.username_lower == canonical.lower(),
            LinkedAccount.verified.is_(True),
            LinkedAccount.user_id != user.id))
        if claimed:
            raise HTTPException(409, "That Chess.com account is already verified by another RateUrMate user.")
        if existing is None:
            existing = LinkedAccount(user_id=user.id, provider="chesscom")
            session.add(existing)
        existing.username = canonical
        existing.username_lower = canonical.lower()
        existing.verified = False
        existing.verification_code = code
        existing.verification_expires_at = utcnow() + timedelta(hours=24)
        try:
            session.commit()
        except IntegrityError:
            session.rollback()
            raise HTTPException(409, "That Chess.com account is already linked by another user.")
        session.refresh(existing)
        return {"account": account_payload(existing)}


@router.post("/accounts/chesscom/verify")
def verify_chesscom(user: User = Depends(current_user)):
    with get_session() as session:
        account = get_account(session, user.id, "chesscom")
        if account is None:
            raise HTTPException(404, "Link a Chess.com username first.")
        if account.verified:
            return {"account": account_payload(account)}
        expires = account.verification_expires_at
        if expires is not None and expires.tzinfo is None:
            expires = expires.replace(tzinfo=timezone.utc)
        if expires and expires < utcnow():
            raise HTTPException(410, "The verification code expired. Link the username again for a new code.")
        try:
            profile = external.chesscom_profile(account.username)
        except ExternalError as exc:
            raise HTTPException(exc.status or 502, str(exc)) from exc
        location = str(profile.get("location") or "")
        if not account.verification_code or account.verification_code not in location:
            raise HTTPException(
                422,
                "The code was not found in your Chess.com profile location yet. "
                "Chess.com data can refresh with a delay, so check the code and try again later.")
        account.verified = True
        account.verification_code = None
        account.verification_expires_at = None
        try:
            account.ratings_json = json.dumps(external.chesscom_ratings(account.username))
        except ExternalError:
            pass
        session.commit()
        session.refresh(account)
        return {"account": account_payload(account)}


# --- Lichess OAuth (PKCE, no client secret) ------------------------------

def lichess_client_id() -> str:
    return os.environ.get("LICHESS_CLIENT_ID", "rateumate.com").strip()


def lichess_redirect_uri() -> str:
    explicit = os.environ.get("LICHESS_REDIRECT_URI", "").strip()
    if explicit:
        return explicit
    base = os.environ.get("API_PUBLIC_URL", "http://127.0.0.1:8000").strip().rstrip("/")
    return f"{base}/api/accounts/lichess/callback"


def frontend_url() -> str:
    return os.environ.get("FRONTEND_URL", "https://rateumate.com").strip().rstrip("/")


@router.get("/accounts/lichess/start")
def lichess_start(user: User = Depends(current_user)):
    verifier = base64.urlsafe_b64encode(secrets.token_bytes(48)).rstrip(b"=").decode()
    challenge = base64.urlsafe_b64encode(
        hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    state = secrets.token_urlsafe(24)
    with get_session() as session:
        session.add(OAuthState(
            user_id=user.id, state=state, code_verifier=verifier,
            expires_at=utcnow() + timedelta(minutes=10)))
        session.commit()
    # Minimal scopes: public profile and games need none. We never ask for
    # email, board play or bot scopes.
    query = urllib.parse.urlencode({
        "response_type": "code",
        "client_id": lichess_client_id(),
        "redirect_uri": lichess_redirect_uri(),
        "code_challenge_method": "S256",
        "code_challenge": challenge,
        "state": state,
    })
    return {"authorize_url": f"https://lichess.org/oauth?{query}"}


@router.get("/accounts/lichess/callback")
def lichess_callback(code: str = "", state: str = "", error: str = ""):
    fail = RedirectResponse(f"{frontend_url()}/#community?lichess=error")
    if error or not code or not state:
        return fail
    with get_session() as session:
        row = session.scalar(select(OAuthState).where(OAuthState.state == state))
        if row is None:
            return fail
        expires = row.expires_at
        if expires.tzinfo is None:
            expires = expires.replace(tzinfo=timezone.utc)
        user_id, verifier = row.user_id, row.code_verifier
        session.delete(row)
        session.commit()
        if expires < utcnow():
            return fail
    try:
        token_data = external.lichess_exchange_code(
            code, verifier, lichess_redirect_uri(), lichess_client_id())
        token = token_data.get("access_token")
        if not token:
            return fail
        profile = external.lichess_account(token)
    except ExternalError:
        return fail
    username = profile.get("username") or profile.get("id") or ""
    if not username:
        return fail
    with get_session() as session:
        claimed = session.scalar(select(LinkedAccount).where(
            LinkedAccount.provider == "lichess",
            LinkedAccount.username_lower == username.lower(),
            LinkedAccount.user_id != user_id))
        if claimed:
            return RedirectResponse(f"{frontend_url()}/#community?lichess=claimed")
        account = get_account(session, user_id, "lichess")
        if account is None:
            account = LinkedAccount(user_id=user_id, provider="lichess")
            session.add(account)
        account.username = username
        account.username_lower = username.lower()
        account.verified = True
        account.token_encrypted = encrypt_token(token)
        account.ratings_json = json.dumps(external.lichess_ratings(profile))
        try:
            session.commit()
        except IntegrityError:
            session.rollback()
            return fail
    return RedirectResponse(f"{frontend_url()}/#community?lichess=connected")


@router.delete("/accounts/{provider}")
def disconnect(provider: str, user: User = Depends(current_user)):
    if provider not in ("chesscom", "lichess"):
        raise HTTPException(404, "Unknown provider.")
    with get_session() as session:
        account = get_account(session, user.id, provider)
        if account is None:
            raise HTTPException(404, "That account is not linked.")
        if provider == "lichess" and account.token_encrypted:
            token = decrypt_token(account.token_encrypted)
            if token:
                external.lichess_revoke_token(token)
        session.delete(account)
        session.commit()
    return {"status": "disconnected", "provider": provider}


# --- Import --------------------------------------------------------------

_PGN_HEADER_RE = re.compile(r'\[(\w+)\s+"([^"]*)"\]')


def parse_pgn_headers(pgn: str) -> dict:
    """PGN tag pairs as a dict; later duplicates win, as in most parsers."""
    return {name: value for name, value in _PGN_HEADER_RE.findall(pgn or "")}


def linked_accounts_map(session, user_id: int) -> dict:
    accounts = session.scalars(select(LinkedAccount).where(
        LinkedAccount.user_id == user_id)).all()
    return {account.provider: account for account in accounts}


def mate_is_verified(mate: ImportedMate, accounts_by_provider: dict) -> bool:
    """True when the mate came from a verified linked account.

    Lichess linking goes through OAuth, so a linked Lichess account is
    verified by construction; Chess.com needs the profile-code flag.
    When the PGN names the player, it must match the linked username, so
    re-linking a different (verified) account does not retroactively
    verify mates imported from someone else's games.
    """
    account = (accounts_by_provider or {}).get(mate.provider)
    if account is None:
        return False
    if mate.provider == "chesscom" and not account.verified:
        return False
    if mate.provider not in ("chesscom", "lichess"):
        return False
    headers = parse_pgn_headers(mate.pgn)
    player_name = headers.get(
        "White" if mate.player_color == "white" else "Black", "").strip()
    if player_name and player_name.lower() != (account.username_lower or ""):
        return False
    return True


def mate_payload(mate: ImportedMate, verified: bool = False) -> dict:
    return {
        "id": mate.id,
        "provider": mate.provider,
        "source": mate.provider,
        "source_url": mate.source_url,
        "opponent": mate.opponent_username,
        "player_color": mate.player_color,
        "player_rating": mate.player_rating,
        "opponent_rating": mate.opponent_rating,
        "time_class": mate.time_class,
        "time_control": parse_pgn_headers(mate.pgn).get("TimeControl")
        or mate.time_class or None,
        "rated": mate.rated,
        "played_at": mate.played_at.isoformat() if mate.played_at else None,
        "final_fen": mate.final_fen,
        "mating_move": mate.mating_move,
        "patterns": json.loads(mate.patterns_json or "[]"),
        "mbi_score": mate.mbi_score,
        "mbi": mate.mbi_score,
        "components": json.loads(mate.components_json or "{}"),
        "dimension_scores": json.loads(mate.dimension_scores_json or "{}"),
        "scoring_version": mate.scoring_version,
        "published": bool(mate.published),
        "verified": bool(verified),
        "can_publish": bool(verified),
    }


def mate_detail_payload(mate: ImportedMate, verified: bool = False) -> dict:
    payload = mate_payload(mate, verified=verified)
    payload["pgn"] = mate.pgn or ""
    payload["headers"] = parse_pgn_headers(mate.pgn)
    return payload


def public_mate_payload(mate: ImportedMate) -> dict:
    """Leaderboard-safe mate fields: never the PGN, never owner identity
    beyond the display name the caller adds."""
    return {
        "id": mate.id,
        "opponent": mate.opponent_username,
        "player_rating": mate.player_rating,
        "opponent_rating": mate.opponent_rating,
        "mbi": mate.mbi_score,
        "mbi_score": mate.mbi_score,
        "patterns": json.loads(mate.patterns_json or "[]"),
        "played_at": mate.played_at.isoformat() if mate.played_at else None,
        "source": mate.provider,
        "provider": mate.provider,
        "final_fen": mate.final_fen,
        "mating_move": mate.mating_move,
        "components": json.loads(mate.components_json or "{}"),
    }


def store_mate(session, user_id, provider, game_id, url, opponent, color,
               player_rating, opponent_rating, time_class, rated, played_at, pgn):
    """Analyze one candidate PGN and store it if it is a real mate by the user."""
    existing = session.scalar(select(ImportedMate).where(
        ImportedMate.user_id == user_id,
        ImportedMate.provider == provider,
        ImportedMate.source_game_id == str(game_id)))
    if existing:
        return "duplicate"
    try:
        result = analyze_checkmate_pgn(pgn)
    except PGNAnalysisError:
        return "skipped"
    winner = result["checkmate_validation"]["winner"].lower()
    if winner != color:
        return "skipped"
    mate = ImportedMate(
        user_id=user_id, provider=provider, source_game_id=str(game_id),
        source_url=url or "", opponent_username=opponent or "",
        player_color=color, player_rating=player_rating,
        opponent_rating=opponent_rating, time_class=time_class or "",
        rated=bool(rated), played_at=played_at, pgn=pgn,
        final_fen=result["position"]["fen_after_mate"],
        mating_move=result["mate"]["san"],
        patterns_json=json.dumps(
            [p["name"] for p in result.get("detected_patterns", [])]),
        mbi_score=result["mbi_score"],
        components_json=json.dumps(result.get("components", {})),
        dimension_scores_json=json.dumps(result.get("dimension_scores", {})),
        scoring_version=result.get("scoring_version", ""),
    )
    session.add(mate)
    session.flush()
    return "imported"


def import_chesscom(session, user: User, account: LinkedAccount) -> dict:
    games = external.chesscom_recent_games(account.username, months=3, max_games=1000)
    counts = {"scanned": len(games), "imported": 0, "duplicates": 0, "skipped": 0}
    username = account.username_lower
    for game in games:
        if game.get("rules", "chess") != "chess" or not game.get("pgn"):
            continue
        white, black = game.get("white") or {}, game.get("black") or {}
        if str(white.get("username", "")).lower() == username:
            color, mine, theirs = "white", white, black
        elif str(black.get("username", "")).lower() == username:
            color, mine, theirs = "black", black, white
        else:
            continue
        if mine.get("result") != "win" or theirs.get("result") != "checkmated":
            continue
        played_at = (datetime.fromtimestamp(game["end_time"], tz=timezone.utc)
                     if game.get("end_time") else None)
        outcome = store_mate(
            session, user.id, "chesscom", game.get("uuid") or game.get("url"),
            game.get("url"), theirs.get("username"), color,
            mine.get("rating"), theirs.get("rating"),
            game.get("time_class"), game.get("rated"), played_at, game["pgn"])
        counts["imported" if outcome == "imported"
               else "duplicates" if outcome == "duplicate" else "skipped"] += 1
    account.ratings_json = json.dumps(external.chesscom_ratings(account.username))
    return counts


def import_lichess(session, user: User, account: LinkedAccount) -> dict:
    token = decrypt_token(account.token_encrypted) if account.token_encrypted else None
    games = external.lichess_recent_games(account.username, token=token, max_games=300)
    counts = {"scanned": len(games), "imported": 0, "duplicates": 0, "skipped": 0}
    username = account.username_lower
    for game in games:
        if game.get("variant", "standard") != "standard" or not game.get("pgn"):
            continue
        if game.get("status") != "mate":
            continue
        players = game.get("players") or {}
        white = (players.get("white") or {}).get("user") or {}
        black = (players.get("black") or {}).get("user") or {}
        if str(white.get("name", "")).lower() == username:
            color, mine, theirs = "white", players["white"], players["black"]
        elif str(black.get("name", "")).lower() == username:
            color, mine, theirs = "black", players["black"], players["white"]
        else:
            continue
        if game.get("winner") != color:
            continue
        played_at = (datetime.fromtimestamp(game["createdAt"] / 1000, tz=timezone.utc)
                     if game.get("createdAt") else None)
        outcome = store_mate(
            session, user.id, "lichess", game.get("id"),
            f"https://lichess.org/{game.get('id')}",
            ((theirs.get("user") or {}).get("name")), color,
            mine.get("rating"), theirs.get("rating"),
            game.get("speed"), game.get("rated"), played_at, game["pgn"])
        counts["imported" if outcome == "imported"
               else "duplicates" if outcome == "duplicate" else "skipped"] += 1
    if token:
        try:
            profile = external.lichess_account(token)
            account.ratings_json = json.dumps(external.lichess_ratings(profile))
        except ExternalError:
            pass
    return counts


@router.post("/accounts/{provider}/import")
def import_games(provider: str, user: User = Depends(current_user)):
    if provider not in ("chesscom", "lichess"):
        raise HTTPException(404, "Unknown provider.")
    with get_session() as session:
        account = get_account(session, user.id, provider)
        if account is None:
            raise HTTPException(404, "Link that account first.")
        # Chess.com import is allowed before profile-code verification so a
        # slow Chess.com cache never blocks a new user. The account stays
        # marked unverified; verification will be required later for
        # publishing mates to leaderboards and competitions.
        try:
            counts = (import_chesscom(session, user, account) if provider == "chesscom"
                      else import_lichess(session, user, account))
        except ExternalError as exc:
            session.rollback()
            raise HTTPException(exc.status or 502, str(exc)) from exc
        account.last_imported_at = utcnow()
        session.commit()
        mates = session.scalars(select(ImportedMate).where(
            ImportedMate.user_id == user.id,
            ImportedMate.provider == provider).order_by(
            ImportedMate.mbi_score.desc())).all()
        accounts = {provider: account}
        payloads = [mate_payload(m, verified=mate_is_verified(m, accounts))
                    for m in mates]
        return {
            "provider": provider,
            **counts,
            "account": account_payload(account),
            "mates": payloads,
            "best_mate": payloads[0] if payloads else None,
        }


@router.get("/me/mates")
def my_mates(provider: str = "", user: User = Depends(current_user)):
    with get_session() as session:
        query = select(ImportedMate).where(ImportedMate.user_id == user.id)
        if provider in ("chesscom", "lichess"):
            query = query.where(ImportedMate.provider == provider)
        mates = session.scalars(query.order_by(ImportedMate.mbi_score.desc())).all()
        accounts = linked_accounts_map(session, user.id)
        payloads = [mate_payload(m, verified=mate_is_verified(m, accounts))
                    for m in mates]
        return {"mates": payloads,
                "best_mate": payloads[0] if payloads else None}


# --- Mate detail, publishing and public leaderboards ---------------------
# Mates only ever enter imported_mates through Chess.com/Lichess import
# (there is no manual-PGN path), and only mates from a verified linked
# account may be published. Unpublished mates are private to their owner.

def _owned_mate(session, user_id: int, mate_id: int) -> ImportedMate:
    mate = session.get(ImportedMate, mate_id)
    # 404 (not 403) for another user's mate, so ids do not leak existence.
    if mate is None or mate.user_id != user_id:
        raise HTTPException(404, "Mate not found.")
    return mate


@router.get("/mates/{mate_id}")
def get_mate(mate_id: int, user: User = Depends(current_user)):
    with get_session() as session:
        mate = _owned_mate(session, user.id, mate_id)
        verified = mate_is_verified(mate, linked_accounts_map(session, user.id))
        return {"mate": mate_detail_payload(mate, verified=verified)}


class PublishRequest(BaseModel):
    published: bool


@router.post("/mates/{mate_id}/publish")
def publish_mate(mate_id: int, body: PublishRequest,
                 user: User = Depends(current_user)):
    with get_session() as session:
        mate = _owned_mate(session, user.id, mate_id)
        verified = mate_is_verified(mate, linked_accounts_map(session, user.id))
        if body.published and not mate.published and not verified:
            if mate.provider == "chesscom":
                detail = ("Verify your Chess.com account before publishing "
                          "this mate to the leaderboard.")
            else:
                detail = ("Link and verify the account this mate came from "
                          "before publishing it to the leaderboard.")
            raise HTTPException(403, detail)
        # Unpublishing is always allowed for the owner.
        mate.published = bool(body.published)
        session.commit()
        session.refresh(mate)
        return {"mate": mate_payload(mate, verified=verified)}


@router.get("/leaderboard/mates")
def leaderboard_mates(limit: int = 50):
    limit = max(1, min(limit, 100))
    with get_session() as session:
        rows = session.execute(
            select(ImportedMate, User.display_name)
            .join(User, User.id == ImportedMate.user_id)
            .where(ImportedMate.published.is_(True))
            .order_by(ImportedMate.mbi_score.desc(), ImportedMate.id.asc())
            .limit(limit)).all()
        mates = []
        for mate, display_name in rows:
            payload = public_mate_payload(mate)
            payload["display_name"] = display_name
            mates.append(payload)
        return {"mates": mates}


@router.get("/leaderboard/players")
def leaderboard_players(limit: int | None = None):
    """One entry per account, ranked by its most beautiful published mate."""
    if limit is not None:
        limit = max(1, min(limit, 100))
    with get_session() as session:
        rows = session.execute(
            select(ImportedMate, User.display_name)
            .join(User, User.id == ImportedMate.user_id)
            .where(ImportedMate.published.is_(True))
            .order_by(ImportedMate.mbi_score.desc(), ImportedMate.id.asc())
        ).all()
        by_user: dict[int, dict] = {}
        for mate, display_name in rows:
            entry = by_user.setdefault(mate.user_id, {
                "display_name": display_name, "mates": []})
            entry["mates"].append(mate)
        players = []
        for entry in by_user.values():
            mates = entry["mates"]  # already MBI-descending
            top3 = mates[:3]
            players.append({
                "display_name": entry["display_name"],
                "best_mbi": mates[0].mbi_score,
                "top3_average": (sum(m.mbi_score for m in top3) / len(top3)
                                 if top3 else None),
                "published_count": len(mates),
                "best_mate": public_mate_payload(mates[0]),
            })
        players.sort(key=lambda p: (-p["best_mbi"],
                                    -(p["top3_average"] or 0),
                                    p["display_name"].lower()))
        return {"players": players[:limit] if limit is not None else players}
