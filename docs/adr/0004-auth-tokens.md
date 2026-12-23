# ADR 0004: Passwordless auth with rotating refresh tokens

**Status:** accepted · December 2026

## Context

Learners sign in with Apple, Google, or an email code. Passwords add support burden and risk.

## Decision

- No passwords. Email one-time codes (6 digits, 10-minute expiry, 5 attempts) plus Apple and Google sign-in.
- Access token: signed JWT, 15 minutes, held in memory on the device.
- Refresh token: random 256-bit value, 30 days, stored only as a SHA-256 hash on the server and in the Keychain on the device. Each use returns a new one (rotation). Tokens share a `family` id; if an already-used token is presented again, the whole family is revoked (theft detection).
- JWT signing keys carry a `kid` so they can be rotated without logging everyone out.

## Consequences

- Stolen refresh tokens have a short useful life and trigger revocation when reused.
- Sign-out on one device revokes only that device's family.
- Requires Redis-backed rate limiting on the OTP endpoints.
