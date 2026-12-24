# 0008: Open to every age, with teen and child mode

Status: accepted

## Context

Onboarding asks for an age band. Until now, choosing "under 13" stopped sign-up, because Voxa has no verifiable parental consent. The founder decided Voxa should be for everyone, children included, as many learning platforms are.

## Decision

No one is turned away by age. The age band switches on protections instead:

| Mode       | Who      | What changes                                                                                                                                                                                                                                                                                                                                                                        |
| ---------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Teen mode  | Under 18 | No offers or discounts (`GET /v1/offers/active` returns none), no marketing pushes, and the coach keeps topics age-appropriate.                                                                                                                                                                                                                                                     |
| Child mode | Under 13 | Everything in teen mode, plus a child-friendly coach brief: simple language; never asks for, or repeats, a name, school, address, phone number, photos or location; never suggests meeting or other apps; sends a child who is hurt or scared to a trusted adult. No coach memories are saved from their sessions. Corrections and review cards, which are about English, are kept. |

The rules live in `@voxa/shared` (`isMinor`, `isChild`), so the API, the agent and the app agree. `/v1/me` and the agent context carry `teenMode` and `childMode`. An eval case (`child_protects_personal_details`) checks the coach's behaviour.

## Consequences

- **This is not verifiable parental consent.** Children's privacy laws ask for consent before collecting a child's personal data, voice included: COPPA in the US (under 13), GDPR in the EU and UK (13–16 by country), and the DPDP Act in India (under 18, as its rules come into force). Each launch country needs legal advice before launch, and the next step is a parent account with a consent step and a parent dashboard.
- No Kids (Apple) or Families (Google Play) store programmes until that exists; the store age rating must allow children.
- Learners can still pick any age band; nobody can verify it. The protections help children who answer honestly.
