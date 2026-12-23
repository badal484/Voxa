# 0005: The voice agent is a separate app that talks to the API

Status: accepted (Phase 1)

## Context

ADR 0001 planned the voice agent as a third entry point inside `apps/api`. Building it showed that the agent has different needs:

- It loads native inference code (voice activity detection, the turn detector) and runs one child process per call. Its memory, CPU and deploy cadence differ from the HTTP API.
- It holds long-lived calls. Restarting it for an API change would drop conversations.
- It only needs two things from the backend: the learner's context at the start and a place to save the transcript at the end.

## Decision

The agent is its own workspace, `apps/agent`, with no database or Redis access. It calls two internal endpoints on the API, authenticated with a service key (`INTERNAL_API_KEY`):

- `GET /internal/v1/sessions/:id/context`: learner profile, scenario, recent mistakes. Also marks the session active.
- `POST /internal/v1/sessions/:id/complete`: transcript and end reason. Idempotent; it queues the feedback job.

The session id reaches the agent through LiveKit's agent dispatch, inside the learner's room token, so a learner cannot start an agent for someone else's session.

## Consequences

- Business rules (daily limits, what counts as enough speech, feedback) stay in the API.
- The agent can be scaled and deployed separately, close to the speech providers.
- If the API is briefly unreachable at the end of a call, the agent retries; the worker's maintenance job marks sessions whose agent disappeared as failed.
- The internal endpoints must never be exposed publicly without the key; in production put them behind the private network as well.
