"""Database layer for accounts, linked chess accounts and imported mates.

DATABASE_URL selects the database: Postgres in production (Render or
Supabase), SQLite for local development and tests. Tables are created on
startup with SQLAlchemy create_all, which is enough for launch; adopt
Alembic migrations before the first schema change after real users exist.
"""
import os
from datetime import datetime, timezone

from sqlalchemy import (
    Boolean, DateTime, Float, ForeignKey, Integer, String, Text,
    UniqueConstraint, create_engine, inspect, text,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship, sessionmaker


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def database_url() -> str:
    url = os.environ.get("DATABASE_URL", "").strip() or "sqlite:///./rateurmate.db"
    # Render/Heroku style URLs start with postgres://, SQLAlchemy wants postgresql://
    if url.startswith("postgres://"):
        url = "postgresql+psycopg://" + url[len("postgres://"):]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    display_name: Mapped[str] = mapped_column(String(80))
    password_hash: Mapped[str] = mapped_column(String(255))
    # Bumped on password reset so every JWT issued before it stops working.
    token_version: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    accounts: Mapped[list["LinkedAccount"]] = relationship(
        back_populates="user", cascade="all, delete-orphan")
    mates: Mapped[list["ImportedMate"]] = relationship(
        back_populates="user", cascade="all, delete-orphan")


class LinkedAccount(Base):
    """A Chess.com or Lichess account linked to a RateUrMate user."""
    __tablename__ = "linked_accounts"
    __table_args__ = (
        UniqueConstraint("user_id", "provider", name="uq_user_provider"),
        UniqueConstraint("provider", "username_lower", name="uq_provider_username"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    provider: Mapped[str] = mapped_column(String(20))  # chesscom | lichess
    username: Mapped[str] = mapped_column(String(80))
    username_lower: Mapped[str] = mapped_column(String(80), index=True)
    verified: Mapped[bool] = mapped_column(Boolean, default=False)
    # Chess.com ownership code the user puts in their profile location.
    verification_code: Mapped[str | None] = mapped_column(String(32), nullable=True)
    verification_expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True)
    # Lichess OAuth token, Fernet-encrypted, never sent to the frontend.
    token_encrypted: Mapped[str | None] = mapped_column(Text, nullable=True)
    ratings_json: Mapped[str] = mapped_column(Text, default="{}")
    last_imported_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    user: Mapped[User] = relationship(back_populates="accounts")


class PasswordResetToken(Base):
    """One-time password reset token; only its SHA-256 hash is stored."""
    __tablename__ = "password_reset_tokens"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class OAuthState(Base):
    """Short-lived Lichess OAuth PKCE state, stored server-side only."""
    __tablename__ = "oauth_states"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    provider: Mapped[str] = mapped_column(String(20), default="lichess")
    state: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    code_verifier: Mapped[str] = mapped_column(String(128))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ImportedMate(Base):
    __tablename__ = "imported_mates"
    __table_args__ = (
        UniqueConstraint("user_id", "provider", "source_game_id",
                         name="uq_user_provider_game"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    provider: Mapped[str] = mapped_column(String(20))
    source_game_id: Mapped[str] = mapped_column(String(120))
    source_url: Mapped[str] = mapped_column(String(500), default="")
    opponent_username: Mapped[str] = mapped_column(String(80), default="")
    player_color: Mapped[str] = mapped_column(String(5), default="")
    player_rating: Mapped[int | None] = mapped_column(Integer, nullable=True)
    opponent_rating: Mapped[int | None] = mapped_column(Integer, nullable=True)
    time_class: Mapped[str] = mapped_column(String(30), default="")
    rated: Mapped[bool] = mapped_column(Boolean, default=False)
    played_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    pgn: Mapped[str] = mapped_column(Text, default="")
    final_fen: Mapped[str] = mapped_column(String(120), default="")
    mating_move: Mapped[str] = mapped_column(String(20), default="")
    patterns_json: Mapped[str] = mapped_column(Text, default="[]")
    mbi_score: Mapped[float] = mapped_column(Float, default=0)
    components_json: Mapped[str] = mapped_column(Text, default="{}")
    dimension_scores_json: Mapped[str] = mapped_column(Text, default="{}")
    scoring_version: Mapped[str] = mapped_column(String(40), default="")
    # Opt-in: only published mates appear on the public leaderboards.
    # Publishing requires a verified linked account (enforced in app/api.py).
    published: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    user: Mapped[User] = relationship(back_populates="mates")


class UserLibrary(Base):
    """Synced browser library (studies, favorites, votes, guess) as one JSON blob."""
    __tablename__ = "user_library"

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    data_json: Mapped[str] = mapped_column(Text, default="{}")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow)


_engine = None
_Session = None


def _ensure_columns(engine):
    """Lightweight migration for columns added after real users exist.

    create_all only creates missing tables, never missing columns, so a
    production Postgres (or an older SQLite file) would keep the old
    imported_mates shape. Add new columns in place when absent; existing
    rows get the default (unpublished), which is the safe opt-in state.
    """
    inspector = inspect(engine)
    if "imported_mates" not in inspector.get_table_names():
        return
    columns = {c["name"] for c in inspector.get_columns("imported_mates")}
    if "published" not in columns:
        default = "0" if engine.dialect.name == "sqlite" else "false"
        with engine.begin() as connection:
            connection.execute(text(
                "ALTER TABLE imported_mates "
                f"ADD COLUMN published BOOLEAN NOT NULL DEFAULT {default}"))


def get_engine():
    global _engine, _Session
    if _engine is None:
        url = database_url()
        connect_args = {"check_same_thread": False} if url.startswith("sqlite") else {}
        _engine = create_engine(url, connect_args=connect_args, pool_pre_ping=True)
        _Session = sessionmaker(bind=_engine, expire_on_commit=False)
        Base.metadata.create_all(_engine)
        _ensure_columns(_engine)
    return _engine


def get_session():
    get_engine()
    return _Session()


def reset_engine_for_tests():
    global _engine, _Session
    if _engine is not None:
        _engine.dispose()
    _engine = None
    _Session = None
