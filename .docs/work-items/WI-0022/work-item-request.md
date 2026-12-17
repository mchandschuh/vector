---
title: "[intake V16] File one sdlc request in the module's repository for a vocabulary gap"
priority: medium
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Milestone M5. Design v3 §4 "Deliver a request"; roadmap item V16.

## Observed need

A gap must become a work item in the repository that owns the vocabulary, once, even when the answer to the filing is lost.

## Required behavior

- An authorized host identity prepares and files the request through sdlc's supported path, at first after a person approves it.
- The request carries an opaque marker, the acceptance example, the scope and the required tests. It never contains the document, personal data, paths, credentials or prompts; examples are synthetic.
- The intent is stored before sdlc is called. After an unknown result, find the committed marker and repair the mapping. Two matches need a person.
- Equivalent gaps lead to one request. Show its state, including rejection, and whether a dispatcher serves the repository.
- Tests stop after the request was committed and recover the same work item; file the same request concurrently with one commit; and refuse a changed marker.

Depends on: V05, V09, S02 (sdlc).

## Scope limits

No new repositories (V18). Agent guards are never bypassed.
