# Temporal sequence and recovery review v0.9

Offline preparation / retrospective review only. A failed play is not necessarily a failed strategy. Recovery modes: retry, substitute, scale down, switch, delay, withdraw, redesign. Ahead teams can preserve or rapidly convert their lead depending on future power; behind teams can preserve growth or change the competitive structure. These are hypotheses rather than universal rules.

## Interface
reviewIngameSequence({state,situations,rootId,nodes,acceptableGoals,capacities,travel,initialLocations}).
A node has id, at, an existing allocation plan and branches. Each branch declares globally unique id, outcome (success, partial, failure, interrupted), mode (recovery mode or null), explanation, spent (pool to integer or null), costCoverage, next (node ID or null), goal (terminal goal ID or null), facts and locations (for nonterminal successor; otherwise null). Node times must increase and each successor starts at the previous plan end. A rooted tree of at most 100 nodes is supported. Multiple branches with the same outcome describe alternatives, not probabilities.

## Semantics
Each node reuses team allocation checks. Future facts and positions are explicitly declared counterfactual assumptions, not observations. Current power, growth state, paths and travel evidence are not carried forward. Only roster identity is retained. Outcome costs debit shared nonrenewable capacities; unknown spending propagates as unknown. A complete planned spend bounds declared actual spend. No replenishment is inferred. Blocked or unresolved ancestors remain blocked or unresolved, even if a subsequent stage is locally reviewable.

Terminal goals and acceptable goals are declared by the analyst; the code does not infer that the goal was achieved. Recovery reports paths to acceptable terminal goals following failure/interruption, grouped by conditional, unresolved and blocked. A partial outcome alone does not count as a failure. Missing outcome types are reported, not assumed impossible. Counts are not robustness or success probabilities.

## Limits
The tree is declared, not automatically discovered. Stage plans with later-starting tasks require recheck under the allocation model; later stages do not infer travel time. No combat simulator, predicted state, resource refresh, automatic assignment, player skill model, UI or empirical validation.
