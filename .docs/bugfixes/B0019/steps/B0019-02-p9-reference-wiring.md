# B0019-02 — Wire exact references through the P9 owner

## Contract

The bounded-context tool result and the prompt-rendered context must expose identical structured
references. The P9 host validator must receive and compare those objects without string formatting
or implicit namespace inference.

## Evidence

Focused runtime/module tests must prove the model-visible allowed reference and validator allowed
reference are the same namespace/logicalId/recordId/version tuple.

Evidence: final conversation inspection from run `p9-final-b0019-1790288564-1272281` showed the
same exact object in the context-read result and accepted proposal:
`{namespace:"p9live_0dc47a231722",logicalId:"requirement",recordId:"rec_5riuZNGSoHXwOfW7NTROAo",version:1}`.