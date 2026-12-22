# Team plan search v0.8

Offline preparation and retrospective review. The search combines explicitly declared alternatives, then reuses ingame-allocation for actor, time, travel, resource and current condition checks.

## Tactical relationships
Independent tasks may coexist. Complementary tasks support each other, dependent tasks require another option, competing tasks share scarce actors or resources, antagonistic tasks reduce each other's value, and substitute tasks pursue the same purpose differently. The code only checks declared dependencies/exclusions and existing allocation constraints; it does not infer complementarity or payoffs.

## API
exploreTeamPlans({state,situations,end,groups,capacities,travel,initialLocations,maxCombinations})
Each group has a unique id and options. Each option has a globally unique id, tasks in the existing allocation format, optional requires/excludes arrays of other option IDs. One option is selected per group. An empty tasks option explicitly omits an assignment; it is not a safe wait. Tasks are validated even if no compatible combination selects them. Use separate groups for different decision dimensions. Task IDs are namespaced by group index in each combination.

The Cartesian product is exhaustive only within the declared space, with a hard cap of 1,000 (configurable downward). An over-limit request is rejected, not silently truncated. Combinations with incompatible dependencies are blocked; remaining combinations are reviewed in batches. Unassigned actors/time, unknown conditions, and future actions stay unresolved. Counts include every declared combination. A reviewable result does not imply tactical superiority.

## Next
Add explicit temporal state transitions and recovery paths, player-specific execution evidence and whole-plan comparative evaluation. No automatic generation of actor subsets or action timings, no inferred resource amounts, no global optimum, no empirical validation, no live assistance.
