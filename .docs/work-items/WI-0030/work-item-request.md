---
title: "[intake V24] Migrate records with model proposals and human answers where code cannot decide"
priority: low
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Milestone M8, its last item. Design v3 §8 "Inference and people"; roadmap item V24.

## Observed need

Some changes need judgment, such as splitting free text or rating something again.

## Required behavior

- A step says why code is not enough. A person approves a sample per step, release and data scope; a change to its instructions voids the approval.
- Store the intent before a call, and the proposal with model, prompt digest, evidence and checks before applying it. A resumed run reuses the stored proposal.
- If the answer was lost after the request was sent, the outcome is unknown: query the provider where supported, otherwise ask, or allow a metered repeat under an explicit policy. The guarantee is one applied change, not one call.
- Questions hold no lease. A person can approve, amend or decline against the exact version.
- Tests stop before sending, after sending and after the proposal was stored: one applied change, no unapproved repeat call, and the budget adds up.

Depends on: V06, V23, L02 (llm). Uses llm's data policies (WI-0043, complete), budgets (WI-0042, active) and agent rounds (WI-0049, active).

## Scope limits

Paid sampling needs the owner's budget.
