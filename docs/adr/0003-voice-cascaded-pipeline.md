# ADR 0003: Cascaded voice pipeline on LiveKit

**Status:** accepted · December 2026

## Context

Conversation is the core product. It must feel natural (reply under 800 ms), cost under about $0.03 per minute at scale, and produce a transcript for corrections.

## Options

1. **Realtime speech-to-speech model.** Lowest latency and most natural, but several times the cost per minute, harder to get an accurate transcript, and tied to one provider.
2. **Cascaded STT → LLM → TTS, streamed.** Slightly more engineering, but cheap, gives transcripts, and each stage can switch provider.
3. **Record-and-send (no streaming).** Simple but 2–4 s replies. Rejected.

## Decision

Option 2 for all tiers, running in Node.js workers built on `@livekit/agents`, with LiveKit as the WebRTC media server and its turn detector to decide when the learner has finished. Option 1 is offered on the Premium tier behind a feature flag.

## Consequences

- Every stage streams; TTS starts on the first finished sentence.
- Provider adapters behind one interface per stage, with automatic fallback.
- Live replies stay short and conversational; detailed corrections are generated after the session by a worker job.
