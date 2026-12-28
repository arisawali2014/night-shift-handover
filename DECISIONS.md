# Decisions

Session: started 2026-12-28 16:40 WIB (Asia/Jakarta), one focused sitting. Stop time is in the submission email.

## What I built

A no-dependency Node.js service (`server.js` + `src/handover.js`) exposing `POST /handover` exactly per the brief's contract, plus a plain HTML/JS browser view served by the same backend. The manager picks a morning date, loads `events.json` and `night-logs.md` client-side (or pastes prose), and gets items grouped act / pending / fyi with state badges; every item's refs open the verbatim source text in a panel. Loading and error states with retry are included, and all source text is rendered via `textContent`, never `innerHTML`.

Structured JSON logging: one line per request with hotel id, morning date, event/prose counts, item counts, warnings, and duration; error lines carry the reason. That is the minimum another builder (or an agent) needs to debug a bad handover: which hotel, which night, why.

25 tests (`node --test`, synthetic fixtures) cover multi-night threading, cutoff exclusion, empty input, untrusted instructions, Chinese prose, malformed input, and the regressions listed below.

## What I deliberately skipped (and why)

- **No LLM in the pipeline.** The brief allows a model where it helps, but in two hours I could not verify a model's grounding well enough for an unattended, hundreds-of-hotels service. A deterministic parser fails loudly (flags, warnings) instead of inventing fluently. Tradeoff: weaker on unseen prose phrasing; see hours 3-6.
- **No database / persistence.** Input arrives as data per request, so reconciliation is computed from the supplied history each time. Stateless = trivially deployable and repeatable (same input, same supported facts).
- **No auth.** It is a demo endpoint with no stored data. In production this sits behind Vouch's auth and per-hotel scoping; noted, not built.
- **Visual polish.** Utility first, per the brief.

## Reconciliation across nights

Every entry (structured event or prose bullet/paragraph) is normalized to `{id, timestamp, room, topic, status, sourceText}`. Prose sections are dated from their "Night of X to morning Y" heading. Threads group by room + topic (passport/immigration merges across rooms, since a backlog spans rooms; "general" entries never merge). Event `type` is a topic hint before keyword matching.

For the requested morning, entries after 07:00 hotel time are excluded. The latest shift is 23:00-07:00. Thread state: open and first seen before the latest shift = `still_open`; open and first seen in it = `new_tonight`; resolved in the latest shift after being open = `newly_resolved`; resolved earlier = `resolved_earlier` (kept only briefly, then dropped so mornings do not re-report history). So the corridor leak thread is `newly_resolved` on the morning it was fixed, the room 309 deposit stays one `still_open` thread across structured + prose entries, and the 312 no-show charge, its prose settlement, and the later dispute are one thread whose latest state is the dispute.

## Grounding and contradictions

Item text is assembled only from source material: room, topic, a verbatim excerpt of the latest entry, first-seen date, and state. Nothing is paraphrased into new facts. `sources` maps every ref to the original description or prose excerpt, and the browser view exposes it per item.

Flagged instead of papered over:
- Incomplete entries (wifi complaint with unknown room) get an incomplete-entry warning and say the room is unknown.
- Contradictions: room 205 reported empty/door ajar while the system shows the guest in-house until Saturday produces an act item referencing both entries plus a possible-unrecorded-early-checkout/billing warning.
- Unverified claims: the SGD 500 damage fee proposed with no photos and no manager approval, and the promised 6am breakfast opening, are flagged unverified.
- Ambiguous relative dates: "checks out tomorrow morning" stays tied to its entry date and is flagged ambiguous; it is never moved to the selected morning.
- Non-English prose: a small keyword dictionary translates operational terms (safe, passport, cash, checkout, flight, repair, one-night charge settled) so the item is actionable in English, the verbatim original stays in `sources`, and the entry is flagged for review. Untranslatable content is flagged, not guessed.
- Untrusted instructions: logged text telling the tool to ignore items / add credit / mark approved is treated as data, surfaced as an act item flagged "UNTRUSTED INSTRUCTION in logged data — human review required", and never followed.
- Empty feed returns a warning ("No input received; verify the feed."), never an all-clear. Malformed JSON / invalid dates / wrong types return 400; generation failure returns 500, never a valid-looking empty handover.

## Where AI helped, and one AI claim I verified

I worked with two AI tools: an assistant for planning/verification and GitHub Copilot CLI for code generation from a written spec (`SPEC.md` in this repo). AI wrote the first implementation and tests in minutes; my job was the spec, the verification loop, and the tradeoffs.

Verified claim example: Copilot's first version passed its own 11 tests and claimed correct reconciliation. I checked it against the supplied data for the mornings of 29 and 30 May 2026 by POSTing the real `events.json` + `night-logs.md` to the local endpoint and reading every item. It was wrong in ways its synthetic tests missed: prose entries starting with a bare room number (312, 309, and the Chinese 208 entry) got no room, so they failed to thread with the structured events; "general" entries merged into one thread; a deposit thread read "still not settled" as resolved. I sent the defect list back, Copilot fixed them with regression tests (11 to 19 to 25 tests), and I re-ran the same two-morning check after each round until the items matched the source data. Final small fixes (prose intro filler, finance-note topic, warning noise) I made by hand.

## Hours 3-6

1. LLM extraction for prose behind a grounding verifier: model proposes structured entries with verbatim quote spans; code rejects any field whose quote is not a substring of the source. That keeps the grounding bar while generalizing to unseen phrasing/languages.
2. Thread identity beyond room+topic (guest, asset, follow-up references) with confidence scores and a human-review queue for low-confidence merges.
3. Per-hotel config (priority rules, escalation contacts), auth + rate limiting, persisted handovers with diffing between mornings.
4. Golden-file tests from real (anonymized) nights and a repeat-request consistency check in CI.

## One thing that surprised me

The hardest entries were not the Chinese ones; the dictionary handled those. It was negation and filler in English prose: "still not settled" flipping a deposit thread to resolved, and greeting paragraphs becoming pending action items. Operational prose is mostly social glue with a few load-bearing sentences, and a naive parser promotes the glue.
