# AI conversation export (summary of the working session)

Tools: an AI assistant (planning + verification) and GitHub Copilot CLI (code generation).
Session: 2026-12-28, started 16:40 WIB.

1. I read BRIEF.md and the sample data, then wrote SPEC.md: API contract, threading/state rules,
   grounding rules, untrusted-instruction handling, Chinese keyword dictionary, validation, logging,
   browser view, tests. No dependencies.
2. Copilot built v1 from the spec: 11/11 synthetic tests green, claimed correct reconciliation.
3. I verified against the supplied data for mornings 29 and 30 May 2026 (POSTed the real
   events.json + night-logs.md to the local endpoint, read every item). Defects found: prose
   entries starting with a bare room number (312, 309, Chinese 208) got no room and failed to
   thread; "general" entries merged; resolved-tonight mislabeled; noisy unknown-room warnings;
   untrusted-instruction item lacked a flag in its text; occupancy contradiction unpaired.
4. Copilot fixed round 1 with regression tests (19 green). I re-ran the two-morning check.
   New defects: prose filler paragraphs became pending items; "still not settled" read as
   resolved (deposit thread wrongly resolved_earlier); room 205 pairing still missing;
   finance-note topic wrong; passport threads split by room.
5. Copilot fixed round 2 (25 green). Re-verified both mornings: leak newly_resolved,
   309 deposit still_open with ambiguous-"tomorrow" flag, 312 dispute thread merged,
   205 contradiction paired with check-in ref + billing warning, safe 208 act,
   damage 226 act + unverified flag, untrusted instruction flagged not followed,
   empty feed warning, malformed JSON 400.
6. Final hand fixes: prose intro filler, finance-note deposit topic, warning noise.
   One test assertion updated to match the corrected behavior.
7. Deploy: Render free tier demanded a card, so I added a Vercel serverless entry
   (api/index.js + vercel.json), deployed on Vercel Hobby, and verified the production
   endpoint from outside with the sample data (19 items for 30 May, GET / 200).

Representative prompt to Copilot (round 1): "Read SPEC.md in this directory and build the
complete project exactly as specified. Run the tests and fix until green."
Representative correction prompt: the defect list in step 3, verbatim, with
"add/adjust tests, run npm test until green, commit nothing".
