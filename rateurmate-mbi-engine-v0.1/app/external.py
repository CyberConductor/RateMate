"""Chess.com Published-Data and Lichess API clients.

Requests are strictly sequential (one at a time), carry an identifying
User-Agent, and surface 404/429 as typed errors. The transport is
injectable so tests run with mocks and never touch the network.
"""
import json
import os
import urllib.error
import urllib.parse
import urllib.request


class ExternalError(Exception):
    def __init__(self, message: str, status: int | None = None):
        super().__init__(message)
        self.status = status


def user_agent() -> str:
    contact = os.environ.get("API_CONTACT_EMAIL", "hello@rateumate.com").strip()
    return f"RateUrMate/3.0 (https://rateumate.com; contact: {contact})"


def _default_transport(method, url, headers, data=None):
    request = urllib.request.Request(url, method=method, headers=headers, data=data)
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return response.status, response.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read().decode("utf-8", "replace")
    except urllib.error.URLError as exc:
        raise ExternalError(f"Could not reach the chess service: {exc.reason}") from exc


# Tests replace this with a mock transport.
transport = _default_transport


def _request(method, url, headers=None, data=None, accept="application/json"):
    all_headers = {"User-Agent": user_agent(), "Accept": accept}
    if headers:
        all_headers.update(headers)
    status, body = transport(method, url, all_headers, data)
    if status == 429:
        raise ExternalError(
            "The chess service is rate limiting us. Wait a minute and try again.",
            status=429)
    if status == 404:
        raise ExternalError("That username was not found.", status=404)
    if status >= 400:
        raise ExternalError(f"The chess service returned an error ({status}).", status=status)
    return body


def _get_json(url, headers=None):
    body = _request("GET", url, headers=headers)
    try:
        return json.loads(body)
    except json.JSONDecodeError as exc:
        raise ExternalError("The chess service returned unreadable data.") from exc


# --- Chess.com -----------------------------------------------------------

CHESSCOM_BASE = "https://api.chess.com/pub"


def chesscom_profile(username: str) -> dict:
    return _get_json(f"{CHESSCOM_BASE}/player/{urllib.parse.quote(username.lower())}")


def chesscom_ratings(username: str) -> dict:
    stats = _get_json(f"{CHESSCOM_BASE}/player/{urllib.parse.quote(username.lower())}/stats")
    ratings = {}
    for key, label in (("chess_rapid", "rapid"), ("chess_blitz", "blitz"),
                       ("chess_bullet", "bullet"), ("chess_daily", "daily")):
        entry = stats.get(key) or {}
        last = entry.get("last") or {}
        if last.get("rating"):
            ratings[label] = {
                "rating": last["rating"],
                "best": (entry.get("best") or {}).get("rating"),
            }
    return ratings


def chesscom_recent_games(username: str, months: int = 3, max_games: int = 1000) -> list[dict]:
    """Games from the most recent monthly archives, newest archive first."""
    data = _get_json(
        f"{CHESSCOM_BASE}/player/{urllib.parse.quote(username.lower())}/games/archives")
    archives = list(reversed(data.get("archives") or []))[:months]
    games: list[dict] = []
    for archive_url in archives:  # sequential on purpose: parallel calls get 429
        month = _get_json(archive_url)
        games.extend(reversed(month.get("games") or []))
        if len(games) >= max_games:
            break
    return games[:max_games]


# --- Lichess -------------------------------------------------------------

LICHESS_BASE = "https://lichess.org"


def lichess_account(token: str) -> dict:
    return _get_json(f"{LICHESS_BASE}/api/account",
                     headers={"Authorization": f"Bearer {token}"})


def lichess_ratings(profile: dict) -> dict:
    ratings = {}
    for key in ("bullet", "blitz", "rapid", "classical", "correspondence"):
        perf = (profile.get("perfs") or {}).get(key) or {}
        if perf.get("rating") and perf.get("games"):
            ratings[key] = {"rating": perf["rating"], "games": perf["games"]}
    return ratings


def lichess_recent_games(username: str, token: str | None = None,
                         max_games: int = 300) -> list[dict]:
    """Export recent games as NDJSON, newest first, one request at a time."""
    query = urllib.parse.urlencode({
        "max": max_games, "pgnInJson": "true", "moves": "true",
        "opening": "false", "clocks": "false", "evals": "false",
    })
    headers = {"Authorization": f"Bearer {token}"} if token else None
    body = _request(
        "GET",
        f"{LICHESS_BASE}/api/games/user/{urllib.parse.quote(username)}?{query}",
        headers=headers, accept="application/x-ndjson")
    games = []
    for line in body.splitlines():
        line = line.strip()
        if line:
            try:
                games.append(json.loads(line))
            except json.JSONDecodeError:
                continue
    return games


def lichess_exchange_code(code: str, code_verifier: str, redirect_uri: str,
                          client_id: str) -> dict:
    data = urllib.parse.urlencode({
        "grant_type": "authorization_code",
        "code": code,
        "code_verifier": code_verifier,
        "redirect_uri": redirect_uri,
        "client_id": client_id,
    }).encode()
    body = _request("POST", f"{LICHESS_BASE}/api/token",
                    headers={"Content-Type": "application/x-www-form-urlencoded"},
                    data=data)
    try:
        return json.loads(body)
    except json.JSONDecodeError as exc:
        raise ExternalError("Lichess returned an unreadable token response.") from exc


def lichess_revoke_token(token: str) -> None:
    try:
        _request("DELETE", f"{LICHESS_BASE}/api/token",
                 headers={"Authorization": f"Bearer {token}"})
    except ExternalError:
        pass  # Local deletion still proceeds; a dead token is harmless.
