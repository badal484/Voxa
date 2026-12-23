# ADR 0001: Modular monolith for the backend

**Status:** accepted · December 2026

## Context

Voxa needs an HTTP API, real-time voice agents and background workers. The team is small and the product is changing fast.

## Decision

One TypeScript codebase in `apps/api`, split into modules with clear boundaries (`auth`, `users`, `learning`, …). It runs as three processes: `api`, `agent` and `worker`. Modules talk to each other through service functions, never through each other's tables.

## Consequences

- One deploy pipeline, one set of types, simple local development.
- Each process scales independently.
- If a module later needs its own scaling or release cycle, its boundary is already clean enough to extract.
- Discipline is needed: no reaching into another module's repository directly. Lint rules and code review enforce it.
