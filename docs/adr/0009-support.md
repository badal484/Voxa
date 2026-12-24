# 0009: Support built into Voxa

Status: accepted

## Context

Learners need somewhere to go with a question or a problem, and the team needs one place to answer. The options were a support service (Zendesk, Freshdesk, Intercom) or building it in. The founder chose to build it in.

## Decision

**One help centre, two audiences.** The help articles (`HELP_ARTICLES` in `@voxa/shared`) are the single source for the app's help screen and for the reply drafter, so the app and the team never give different answers. Every article must stay true to the app: update it in the same change as the feature.

**Requests are threads.** A learner writes from Help and support (or "Report a problem" on feedback, which links the conversation). A request (`support_tickets`) holds messages (`support_messages`) from the learner, the team, or team-only notes.

- Status is `open` (team's turn), `waiting` (learner's turn) or `resolved`. Any reply from the learner reopens it.
- Reports about the AI and anything from a child (child mode) start at high priority.
- Limits: 5 unresolved requests per learner, 100 messages per thread, 10 new requests an hour.
- Another learner's request reads as not found.
- Requests are deleted with the account.

**The team works in the admin panel.**

- Permissions: `support.read` and `support.write` (super admin, ops and support roles).
- The queue shows urgent first, then whoever has waited longest. The ticket view shows the learner's plan, minutes today, level, age mode and device, but not their email.
- Replies, notes and changes are audited (the audit records that a message was sent, not its text).
- Whoever answers an unassigned request takes it. Only people with `support.write` can be assigned.

**Replies reach the learner without waking them.** A team reply sets an unread flag (badge on Help and support) and sends an `account` notification. It is marked deferrable, so during quiet hours it is held. Deferral only skips a send, so the hourly journey run announces unread replies once quiet hours end, deduplicated per message.

**AI drafts, people send.** "Draft a reply with AI" calls Claude (`SUPPORT_DRAFT_MODEL`, low effort, cached rules and articles, server-side fallbacks) with the thread (never the team notes) and account facts. The draft:

- only states facts from the articles
- never promises refunds or credit
- marks anything the agent must check as `[Agent: …]`; the panel won't send while those remain
- treats the learner's words as data, not instructions

Nothing is sent or stored until a person presses Send. Drafts are limited to 60 per agent an hour.

Signed-out learners (for example, no sign-in code) can't open a request, so the code screen offers "Need help?", which emails `config.supportEmail`.

## Consequences

- Someone must answer within a day, as the app promises. Watch the queue's "Needs reply" count and the oldest wait.
- Support email for signed-out learners needs a real mailbox (`support@` on the app's domain).
- Not built: an email channel into the queue, canned replies, satisfaction ratings, and help articles in other languages.
