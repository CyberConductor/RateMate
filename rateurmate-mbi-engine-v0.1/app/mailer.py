"""Outbound email behind one small interface, configured only by env vars.

The provider choice is deliberately not baked in (decided separately):
set MAIL_PROVIDER=resend with RESEND_API_KEY, or MAIL_PROVIDER=smtp with
SMTP_HOST/SMTP_PORT/SMTP_USERNAME/SMTP_PASSWORD, plus MAIL_FROM either
way. Without configuration, sending is a logged no-op that returns False
and never raises, so auth flows keep their generic responses. Message
bodies and reset links are never logged here.
"""
import json
import logging
import os
import re
import smtplib
import ssl
import urllib.error
import urllib.request
from email.message import EmailMessage

from .external import user_agent

logger = logging.getLogger("rateurmate.mailer")


def _env(name: str) -> str:
    return os.environ.get(name, "").strip()


def provider() -> str:
    """Configured provider: 'resend', 'smtp' or '' when email is off."""
    explicit = _env("MAIL_PROVIDER").lower()
    if explicit in ("resend", "smtp"):
        return explicit
    if explicit in ("none", "off", "disabled"):
        return ""
    if _env("RESEND_API_KEY"):
        return "resend"
    if _env("SMTP_HOST"):
        return "smtp"
    return ""


def is_configured() -> bool:
    return bool(provider() and _env("MAIL_FROM"))


def _default_http_post(url, headers, data):
    request = urllib.request.Request(url, method="POST", headers=headers, data=data)
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            return response.status, response.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read().decode("utf-8", "replace")


# Tests replace this with a mock transport.
http_post = _default_http_post


def _send_resend(to: str, subject: str, text: str) -> bool:
    payload = json.dumps({
        "from": _env("MAIL_FROM"),
        "to": [to],
        "subject": subject,
        "text": text,
    }).encode()
    # An identifying User-Agent is required: without one, urllib sends
    # "Python-urllib/x.y", which Cloudflare in front of Resend bans with
    # 403 "error code: 1010" (verified in production, 2026-12-26).
    status, body = http_post(
        "https://api.resend.com/emails",
        {"Authorization": f"Bearer {_env('RESEND_API_KEY')}",
         "Content-Type": "application/json",
         "User-Agent": user_agent()},
        payload,
    )
    if status >= 400:
        logger.warning(
            "Resend rejected an email with status %s: %s",
            status, _log_snippet(body))
        return False
    return True


def _log_snippet(body: str) -> str:
    """Short, sanitized slice of a provider error body for the log.

    Never includes our request, so no reset links; still redact anything
    that looks like a credential in case a provider echoes one back.
    """
    text = re.sub(r"\s+", " ", body or "").strip()
    text = re.sub(r"(?i)(bearer\s+|re_)[A-Za-z0-9._\-]+", r"\1[redacted]", text)
    return text[:200] or "(empty response body)"


def _send_smtp(to: str, subject: str, text: str) -> bool:
    host = _env("SMTP_HOST")
    port = int(_env("SMTP_PORT") or "587")
    username = _env("SMTP_USERNAME")
    password = os.environ.get("SMTP_PASSWORD", "")
    message = EmailMessage()
    message["From"] = _env("MAIL_FROM")
    message["To"] = to
    message["Subject"] = subject
    message.set_content(text)
    context = ssl.create_default_context()
    if port == 465:
        with smtplib.SMTP_SSL(host, port, timeout=15, context=context) as server:
            if username:
                server.login(username, password)
            server.send_message(message)
    else:
        with smtplib.SMTP(host, port, timeout=15) as server:
            if _env("SMTP_USE_TLS").lower() not in ("0", "false", "no"):
                server.starttls(context=context)
            if username:
                server.login(username, password)
            server.send_message(message)
    return True


def send_email(to: str, subject: str, text: str) -> bool:
    """Send one plain-text email. Returns False instead of raising."""
    chosen = provider()
    if not chosen or not _env("MAIL_FROM"):
        logger.warning(
            "Email is not configured (set MAIL_PROVIDER/MAIL_FROM and the "
            "provider credentials); skipping send.")
        return False
    try:
        if chosen == "resend":
            return _send_resend(to, subject, text)
        return _send_smtp(to, subject, text)
    except Exception:
        logger.exception("Sending email via %s failed", chosen)
        return False
