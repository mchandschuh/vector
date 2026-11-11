-- P3-13 reserves the temporal JSONL compatibility slice.
-- JSONL negotiation is implemented in the transfer service; the replay-safe marker keeps
-- PostgreSQL and JSONL inventories at the same canonical storage boundary.
SELECT 1;
