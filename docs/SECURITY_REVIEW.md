# Security review (Phase 4)

A pre-launch review of the API, the voice agent, the admin panel and the mobile app. This is an internal review, not a penetration test: book an external test before the public launch (see "Before launch").

## Summary

No critical or high issues were found in our own code. The review led to three fixes:

1. Overrides for sub-dependencies with known advisories (`pnpm-workspace.yaml`).
2. A strict Content Security Policy for the admin panel's production build.
3. Text chat was built with per-user rate limits and an owner check on every message, as the other paid endpoints are.

The remaining dependency advisories are not reachable from our code and are listed below with the reason.

## What was checked

| Area                      | What we looked for                                    | Result                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign-in                   | Brute force, code guessing, timing leaks, token theft | Codes are hashed and compared in constant time, with a cap on attempts per code. There are per-email cooldowns and hourly limits, plus per-IP limits on requesting codes, verifying them and refreshing tokens. Refresh tokens rotate; reusing an old one revokes the whole family. The refresh token is kept only in the device Keychain/Keystore.                         |
| Access control            | One learner reading or changing another's data        | Every learner endpoint that takes an id also filters by the signed-in user: conversations, text chat, notebook cards, notifications, devices and offers. Text chat has its own test for a second user (404).                                                                                                                                                                |
| Admin                     | Account takeover, abuse of access, missing audit      | An emailed code plus mandatory TOTP, with replay blocked. Sessions are opaque, with a 30-minute idle timeout and a 12-hour maximum. Permissions are checked on the server for every route. PII is masked unless revealed with a reason, and the audit log is append-only (a database trigger). Risky actions need a second admin. Responses send `Cache-Control: no-store`. |
| Admin web                 | Script injection stealing the session token           | No `innerHTML` or `dangerouslySetInnerHTML`. The production build ships a strict CSP (`script-src 'self'`, `object-src 'none'`, `base-uri 'none'`). This was checked in Chromium: the app loads with no CSP violations.                                                                                                                                                     |
| Webhooks and internal API | Forged events, leaked keys                            | The RevenueCat `Authorization` value and the internal service key are compared as SHA-256 in constant time. Events are de-duplicated by id and applied in order.                                                                                                                                                                                                            |
| Input                     | Oversized or malformed bodies                         | Every body and query goes through a shared Zod schema. JSON is capped at 100 KB (512 KB for agent transcripts). Text messages are capped at 1,000 characters and a chat at 60 learner messages.                                                                                                                                                                             |
| Cost abuse                | Scripted use of paid AI and voice                     | Per-user limits: 12 conversations an hour, 20 text messages a minute, refresh and redeem limits, plus the plan's daily minutes.                                                                                                                                                                                                                                             |
| Logs                      | Secrets or personal data in logs                      | `authorization`, `cookie`, tokens and codes are redacted. Transcripts and message text are never logged; Claude calls log only token counts and stop reasons.                                                                                                                                                                                                               |
| Errors                    | Internal details leaking to clients                   | Unknown errors return a generic message with a request id; details stay in the server log.                                                                                                                                                                                                                                                                                  |
| Transport and headers     | Downgrade, clickjacking, sniffing                     | `helmet` defaults, no `x-powered-by`, and a CORS allow-list (mobile apps send no Origin). On Android, `allowBackup="false"` and cleartext only in debug. On iOS, ATS is on, with local networking for development only.                                                                                                                                                     |
| Deep links                | Opening unexpected screens or URLs                    | Push and inbox links map to a fixed list of screens; anything else opens Today.                                                                                                                                                                                                                                                                                             |
| Account deletion          | Data left behind                                      | A 30-day grace period, then deletion; every learner table is deleted with the `users` row (cascading foreign keys). The one exception is `webhook_events`: raw store events, keyed by the pseudonymous user id with no email or name, kept as purchase records. Set its retention with your accountant before launch.                                                       |
| AI prompts                | Prompt injection                                      | Learner text only reaches that learner's own coach and feedback, so the worst case is odd feedback for themselves. Instructions sit in `system`; the coach never reveals them, and declined requests turn into a neutral line.                                                                                                                                              |

## Dependency advisories not fixed

`pnpm audit --prod` after the overrides finds 12 advisories, all in third-party sub-dependencies:

- **`domutils`, `css-what`** (through `react-native-svg` → `css-select`): slow parsing or a stack overflow on deeply nested HTML or CSS. These are only reached when an app parses SVG or CSS strings at runtime (`SvgXml`, `SvgCss`). Voxa never does: every icon is a component. The fix needs `css-select` 7, which is ESM-only and would break `react-native-svg`'s CommonJS loader. Upgrade `react-native-svg` when it moves.
- **`glob`, `minimatch`** (through `@livekit/agents` → `@livekit/throws-transformer`): denial of service from crafted glob patterns. The patterns are fixed inside the library, not taken from users. The fix needs `glob` 14, a major version the library hasn't adopted.

Fixed by overrides: `@grpc/grpc-js` (through Firebase), `adm-zip` (through `onnxruntime-node`; only used by an install script we don't run anyway) and the direct `minimatch` copy. Remove each override once the parent package ships the fix itself.

## Before launch

- Book an external penetration test of the API, admin panel and both apps.
- Production settings:
  - Put `/internal/v1` and the admin API on the private network as well as behind their keys.
  - Have the admin host send `Content-Security-Policy: frame-ancestors 'none'` as a header (a meta tag can't set it).
  - Set `TRUST_PROXY` to the real number of proxies in front of the API, or IP limits can be dodged with a forged `X-Forwarded-For`.
- Secrets: rotate every development key, keep production ones in the hosting provider's secret store, and set `ADMIN_ENCRYPTION_KEY` from a random 32+ byte value.
- Mobile: consider certificate pinning (Architecture §13) once the API's certificate setup is final; pinning a certificate that changes locks users out.
- Run `pnpm audit --prod` in CI on a schedule and review new advisories each week.
