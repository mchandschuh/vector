---
title: "[intake V25] Compare a graph-based classifier with the direct call, in shadow mode"
priority: low
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Optional increment A1. Design v3 §7; roadmap item V25.

## Observed need

A graph with a bounded repair step may classify better than one call, at a higher cost. That needs evidence.

## Required behavior

- An optional adapter runs a langgraph-exec graph behind the same proposal contract as V06, once per attempt, with stage events that hold no content.
- The same labeled documents, grader and limits as V06. Compare quality, abstention, time, processor and memory use, calls, cost and how well failures can be diagnosed.
- The direct call stays available. The graph stays in shadow mode if the benefit is unclear, and cannot leave it without G03.

Depends on: V06, G01 and G02 (langgraph-exec), L02 (llm).

## Scope limits

The graph gets no file, Git or database access. It does not run the document lifecycle.
