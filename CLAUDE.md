# Voxa: guide for working in this repo

Read `docs/ARCHITECTURE.md` before structural changes and `docs/ROADMAP.md` for what is next. Record significant decisions as a new ADR in `docs/adr/`.

## Layout

- `packages/shared`: Zod schemas for every API request/response, error codes, design tokens. The API and the app both import it, so change contracts here first. It builds to `dist/` (`pnpm --filter @voxa/shared build`; also runs on install).
- `packages/learning-engine`: pure TypeScript teaching logic (skill graph, IRT placement, mastery, FSRS reviews, planner). No I/O; the API persists its state. Change teaching rules here, with tests in `test/engine.test.ts`.
- `apps/api`: modular monolith. Each feature is a folder in `src/modules/<name>/` with `*.routes.ts` (HTTP, validation) and `*.service.ts` (logic). Services receive `Deps` from `src/container.ts`; never import infrastructure singletons directly.
- `packages/coach`: the coach's instructions (voice and text rules, per-session brief), shared by the agent and the API's text chat. Change the coach's behaviour here, then run the evals (`docs/EVALS.md`).
- `apps/agent`: voice agent worker (LiveKit Agents, Deepgram, Cartesia, Claude). No database access: it talks to the API's `/internal/v1` endpoints. Its prompt comes from `@voxa/coach`.
- `apps/admin`: admin panel (React 19, Vite, Tailwind, TanStack Query). Talks only to `/admin/v1`; permissions come from `@voxa/shared` `ADMIN_ROLES` and are enforced by the API, the UI only hides what a role cannot use.
- `apps/mobile`: React Native CLI app. `src/features/<area>/` for screens, `src/components/` for shared UI, `src/stores/` (Zustand), `src/services/api/` (the only place that calls the API).

## Rules

- pnpm with `node-linker=hoisted` (needed by React Native). Add dependencies with `pnpm --filter <pkg> add`.
- TypeScript strict with `noUncheckedIndexedAccess` everywhere. TypeScript 6 (typescript-eslint does not support 7 yet).
- API errors: throw `AppError(code, message)` with a code from `ERROR_CODES`; the error handler formats `{ error: { code, message, requestId } }`.
- Validate every request body and query with the shared Zod schema via `parse()`.
- Database changes: edit `apps/api/src/db/schema.ts`, then `pnpm --filter @voxa/api db:generate` and commit the SQL in `apps/api/drizzle/`. Never edit an applied migration.
- Secrets only in environment variables; `.env` is gitignored, keep `.env.example` current. `loadEnv` refuses example secrets in production.
- Mobile UI: colours, spacing, radii and fonts come from `src/theme` (design tokens), never literals in screens except brand colours in the splash. All copy in `src/i18n/en.ts`. Every pressable needs an accessibility role and label. Animations must respect Reduce Motion (`useReducedMotion`).
- Reanimated shared values in event handlers: use `sv.set(...)`, not `sv.value =` (React Compiler lint).
- Any change to a prompt, model or effort level: run the affected eval suite 3 times before and after (`pnpm --filter @voxa/api eval -- --suite <name> --repeat 3`; billed).
- Help articles (`HELP_ARTICLES` in `packages/shared/src/support.ts`) are what the app and the support drafter tell learners: when a feature, label, price or limit changes, update the article in the same change.
- A new table with learner data: give it a `user_id` foreign key with `onDelete: 'cascade'` (so deletion after the grace period removes it) and add it to the data export (`apps/api/src/modules/users/export.ts`).
- Keep the refresh token only in Keychain (`services/auth/keychainTokenStore.ts`); access tokens stay in memory.

## Checks before committing

```bash
pnpm exec prettier --check . && pnpm lint && pnpm typecheck && pnpm test
```

API tests need Postgres (`voxa_test` database) and Redis running. Mobile Jest mocks native modules in `apps/mobile/jest.setup.js`.
