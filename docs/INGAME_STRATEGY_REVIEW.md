# Integrated in-game strategy review v1.1

Offline match preparation and retrospective review. reviewIngameStrategies connects declared team search, allocation, player fit and temporal sequence review. The input is one assessed decision state, one set of situations, one opening horizon/end, one choice space, one roster and evidence pool. Candidate IDs and namespaced task IDs come from exploreTeamPlans; inspect its output before supplying requirements, sequences or ratings. Changing choice order may change candidate IDs.

## Comparison context
comparison declares id, goalDescription, horizon (latest terminal stage end), acceptableGoals and named scenarios (id and description). Each candidate sequence supplies planId, root branches whose IDs are from the common scenario set, and successor nodes. The root plan is reconstructed from the actual search result and cannot be replaced by an unrelated plan. Later nodes use the existing temporal sequence contract. The common scenario names are analyst-defined; equal names alone do not establish empirically equivalent effects. Future facts and goals are assumptions.

## Review
Blocked allocations or unavailable champion-role readiness stay blocked. Declared ability gaps are flagged separately. Unknown allocation/fit, absent ordinal ratings, unmodeled scenarios or unresolved scenario paths prevent a candidate from entering the ordinal frontier. The five declared rating axes are strategicValue, efficiency, timeFit, lossControl and executionEase; high is favorable on each. Ratings must use the common context and pre-decision evidence. Pareto dominance is used only on complete declared ratings. A tradeoff remains a tradeoff. The frontier is not an optimal strategy or calibrated payoff.

Scenario diagnostics report existence of an acceptable conditional path, unresolved paths, absent scenarios and no declared acceptable path. They do not treat route count as resilience or infer opponent probabilities. A path is not guaranteed even if all its declared conditions are met. The frontier does not incorporate scenario values automatically; interpret it alongside these diagnostics. A candidate may have no declared acceptable recovery in a scenario yet remain comparable on the declared rating axes.

## Limits
Opening-stage player fit only; future stage skill, recovery discovery, tactical interaction, actual effects, cooldown replenishment, automated draft-to-plan generation, UI and empirical calibration remain open. No live assistance. See the synthetic five-player integration tests for the API shape.
