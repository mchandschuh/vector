---
title: "[intake V26] Accept PDF and other binary documents"
priority: low
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Optional increment D1. Design v3 §3 "Receive and normalize"; roadmap item V26.

## Observed need

M1 accepts text and JSON only. Many documents arrive as PDF.

## Required behavior

- Store the original by content digest and verify it before the item is accepted. Keep it even when extraction fails.
- Extract PDF text with page references in an isolated parser with resource limits and no network. Unsupported, encrypted, corrupt and oversized files get an explicit outcome, never an empty classification.
- Remove abandoned uploads after a grace period and a reference check. Tests stop during upload and cleanup: every referenced file survives.
- Report bytes and extraction success by format.

Depends on: V02.

## Scope limits

Text recognition for scanned pages only if real documents justify it.
