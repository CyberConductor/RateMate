# Password reset email: provider decision

The reset flow is built and provider-agnostic (`app/mailer.py`). Choosing a
provider tomorrow is only filling env vars in Render, no code change.
Until one is configured, reset requests answer generically and no email
is sent, so do not launch accounts publicly before picking one.

Common to every option:

- `MAIL_FROM=RateUrMate <hello@rateumate.com>` (the address must belong to
  a domain the provider is allowed to send for).
- `FRONTEND_PUBLIC_URL=https://rateumate.com` for the reset link
  (falls back to `FRONTEND_URL`).
- Domain authentication in DNS at Namecheap: SPF and DKIM records the
  provider gives you, so reset mail does not land in spam. DMARC is a
  good extra once SPF/DKIM pass.

## Option A: Resend (API key)

- Env: `MAIL_PROVIDER=resend`, `RESEND_API_KEY`, `MAIL_FROM`.
- Setup: create account, add `rateumate.com` as a sending domain, copy the
  SPF/DKIM DNS records it shows into Namecheap, wait for verification,
  create an API key.
- Notes: built for transactional mail, simple dashboard and delivery logs.
  Check the current free-tier limits and pricing on their site before
  deciding; not verified here.

## Option B: Brevo or another SMTP provider

- Env: `MAIL_PROVIDER=smtp`, `SMTP_HOST`, `SMTP_PORT=587`,
  `SMTP_USERNAME`, `SMTP_PASSWORD`, `MAIL_FROM`.
- Setup: create account, authenticate the domain (SPF/DKIM records in
  Namecheap DNS), generate SMTP credentials.
- Notes: same SMTP path works for most providers, so switching later is
  again only env vars. Check current free-tier limits on their site.

## Option C: Namecheap domain mailbox (SMTP)

- Env: same SMTP variables, with the mailbox host/credentials Namecheap
  shows for the domain email account.
- Setup: needs an active email hosting plan/mailbox on the domain, then
  SPF/DKIM as Namecheap instructs.
- Notes: no new vendor, but a regular mailbox is not built for
  transactional sending (rate limits, deliverability tooling, and the
  mailbox password becomes a server secret). Fine as a stopgap, weaker
  as the long-term sender.

## Recommendation shape (decide tomorrow)

Resend or Brevo for deliverability and logs, with SPF/DKIM on
`rateumate.com` before launch. Whichever is picked: set the env vars in
Render, request a reset for a real account, and confirm the email
arrives (inbox, not spam) and the link resets the password end to end.
