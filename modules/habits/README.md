# Habits module

The first habits module slice stores a small, inference-oriented habit model:

- `habit`: an Atomic Habits cue/craving/response/reward definition and objective;
- `habit-score`: a versioned ten-dimension score vector based on inference; and
- `habit-observation`: a free-text note linked to one habit.

The module deliberately does not claim research provenance, causal validity,
adherence, or psychometric validity. `null` scores mean unknown; `0` is a real
estimate. Growth dimensions use `-5..5`; behavior/design dimensions use `0..5`,
and `resourceCost` is reverse-oriented so a larger value means greater cost.

The generic Vector record lifecycle provides immutable versions. The module's
commands use `scoreFor` and `observationOf` direct relationships to connect
records to habits. Preference profiles, evidence, experiments, structured
observations, outcomes, habit-to-habit relationships, and aggregate ranking are
deferred vocabulary.