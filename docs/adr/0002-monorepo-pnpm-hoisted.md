# ADR 0002: pnpm workspaces with a hoisted node_modules

**Status:** accepted · December 2026

## Context

The mobile app, API and admin share types and schemas. React Native's Metro bundler and native build tools (Gradle, CocoaPods) expect packages in a normal, flat `node_modules` folder, and break with pnpm's default symlinked layout.

## Decision

Use pnpm workspaces with `node-linker=hoisted` in `.npmrc`. Shared code lives in `packages/shared` and is consumed as TypeScript source.

## Consequences

- Fast installs and one lockfile for the whole repo.
- Metro and native tooling work without custom resolvers.
- We lose pnpm's strict isolation, so undeclared dependencies can slip through; ESLint's `import/no-extraneous-dependencies` and CI catch them.
