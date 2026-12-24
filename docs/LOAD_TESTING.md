# Load testing

Two kinds of load: the HTTP API (every app launch) and live voice calls (the expensive part). Test both before launch, and again before any marketing push.

## HTTP API

The test replays the requests the app makes on every launch, as many learners at once:

- `/v1/me`
- `/v1/plan/today`
- `/v1/billing`
- `/v1/notifications/inbox`
- `/v1/offers/active`
- `/v1/progress`
- `/v1/notebook`

It fails (exit code 1) if p97.5 latency is over 300 ms, p99 is over 500 ms, or more than 1% of requests fail.

Never run it against production. Use a staging copy with production-sized data.

Create test learners. They use the reserved `.invalid` domain, so no email can be sent to them; the script refuses to run when `NODE_ENV=production`. The tokens last as long as `ACCESS_TOKEN_TTL_SECONDS`.

```bash
pnpm --filter @voxa/api loadtest:users -- --count 200 --out loadtest-users.json
```

Run it:

```bash
pnpm --filter @voxa/api loadtest -- --url https://staging-api.example.com --users loadtest-users.json --connections 100 --duration 60
```

Remove the test learners:

```bash
pnpm --filter @voxa/api loadtest:users -- --cleanup
```

### Baseline (one API process, 4 CPUs, Postgres and Redis on the same machine)

| Connections | Requests/s | p97.5  | p99    | Errors      |
| ----------- | ---------- | ------ | ------ | ----------- |
| 20          | 788        | 47 ms  | 54 ms  | 0 of 11,821 |
| 100         | 744        | 222 ms | 288 ms | 0 of 14,870 |

Throughput stays flat as connections rise while latency grows, so one Node process is CPU-bound at about 750 requests/s. That's about 100 app launches a second. Scale by running more API processes behind the load balancer; the API keeps no state in memory. Re-run on staging hardware and record the numbers here.

## Voice calls

A call costs real money: LiveKit, speech-to-text, text-to-speech and Claude. The limits to find are:

- agent CPU per call
- each provider's concurrency and rate limits
- time from the learner stopping to the coach starting to speak (p95 under 1.5 s)

1. **Media server:** LiveKit's CLI simulates rooms with synthetic audio and checks the SFU, not the agent. Run it on the staging LiveKit, stepping up to 1.5× the expected peak. Its flags change between versions, so check them first:

   ```bash
   lk load-test --help
   ```

   ```bash
   lk load-test --url wss://staging-livekit.example.com --api-key "$LIVEKIT_API_KEY" --api-secret "$LIVEKIT_API_SECRET" --room load --audio-publishers 100 --subscribers 100 --duration 5m
   ```

2. **Agent and providers:** synthetic tones don't make the speech-to-text produce turns, so the voice load test plays recorded speech. Each simulated learner:
   - starts a conversation through the API (learners from `loadtest:users`)
   - joins the room with the returned token
   - plays a WAV of recorded answers on a loop, in real time
   - times each coach reply: from the learner going quiet (600 ms of silence) to the coach's first sound

   Record about a minute of answers with natural pauses of 2–3 seconds, then convert it:

   ```bash
   ffmpeg -i answers.m4a -ac 1 -ar 16000 -sample_fmt s16 answers.wav
   ```

   Run it on staging (it refuses `voxa.app` hosts):

   ```bash
   pnpm --filter @voxa/agent loadtest:voice -- --api https://staging-api.example.com --users ../api/loadtest-users.json --wav answers.wav --calls 10 --ramp 30 --duration 120
   ```

   It prints the reply latency (p50, p95, max) and the time from joining to the coach's greeting. It exits 1 when more than 2% of calls fail or the reply p95 is over `--p95` (1500 ms by default). The latency includes the network between the test machine and LiveKit, so run it from the same region.

   Step up 10 → 50 → 200 → 500 concurrent calls. One test machine can play about 100 calls; spread bigger steps over several machines, each with its own `loadtest-users.json`. At each step, watch:
   - agent CPU and memory per call
   - error rates from Deepgram and Cartesia
   - Claude rate-limit responses (429) and time to first token
   - the agent's turn latency

   Before the 500-call step, raise the provider limits with each vendor. Every call counts towards the test learners' daily allowance, so create enough learners for the step.

3. **Write down the result:** calls per agent machine at acceptable latency, and the first provider limit you hit. Set `CONVERSATIONS_PER_DAY`, the plans' daily minutes and autoscaling from those numbers.
