---
title: "[intake V02] Submit a document once and get a durable receipt"
priority: high
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Milestone M1. Design v3 §1 and §3 "Receive and normalize"; roadmap item V02.

## Observed need

Nothing accepts a document, keeps the original and lets the caller follow it. Repeating a submission after a lost response could create a duplicate.

## Required behavior

- `vector intake submit` for text and JSON from a file, standard input or an argument, with `--namespace`, `--type`, `--key`, `--wait` and `--json`, and `vector intake status`. The client reads the file; the server never opens a client path.
- The original, its SHA-256 digest, the intake item and the journal change are committed together before the item is accepted.
- Identity is (namespace, authority, caller key). The same key with the same content and options returns the same receipt; with different content it is a conflict. A new key permits identical content.
- Waiting never owns the work. A timeout returns the item and its state. Exit codes as in design §1.
- Identical concurrent submissions give one item, one original, one receipt and no partial write. Reuse the existing mutation receipt lock.
- Record acceptance latency, bytes and operation ID.

Depends on: nothing open.

## Scope limits

Text and JSON only. Binary and PDF input is V26. No classification.
