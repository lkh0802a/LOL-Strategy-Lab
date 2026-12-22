# Team allocation review v0.7

Offline planning and match review. Reuses ingame-situations and its condition/stop checks. A team plan is a declared set of tasks, with actor assignment, role, location, half-open time interval and nonrenewable resource spending. Tactical roles (main, support, zone, pin, trade, reserve, recover) are annotations, not proof of suitability. Waiting/reserve occupies the declared actor.

Principles: concentrate only enough force to accomplish the task; distribute force when threats are credible and independent; pin enemy force, reserve flexible capacity, protect recovery windows and redeploy as conditions change. Ahead teams often convert and sustain pressure; behind teams often concentrate local force or trade, but neither prescription is universal.

## Interface
reviewTeamAllocation({state,situations,plans,capacities,travel,initialLocations}). Plans declare id, end, coverage complete/partial, tasks. Tasks declare id, actionId, actors, role, location, start, end, spend (pool ID to nonnegative integer), spendCoverage. Non-wait actors must exactly match the evaluated situation; wait actors may be an explicit subset. Capacities declare id, amount (integer/null), source, knownAt. Travel declares actor, from, to, duration, source, knownAt. Initial location declares actor, location, source, knownAt. All times share state.asOf units. See tests for examples.

## Checks
Detect simultaneous occupation of one actor, overlapping duplicate actions, insufficient travel time, spending above a shared capacity, and immediately blocked/stopped actions. Report unassigned time, unknown locations/travel/capacity, partial spending/plan coverage, and later actions requiring recheck. Future conditions are not inferred from present facts. Intervals touching at a boundary do not overlap. All pools are nonrenewable over this short horizon; separate resource identities must be declared. A movement gap is unresolved until a future transit model is added.

## Limits
No automatic generation of assignments, pathfinding, actor ability model, cooldown refresh, opponent joint responses, global plan ranking or causal validation. Reviewable means no detected conflict given declarations, not optimal or empirically verified. Explicit independent tasks may run concurrently; conflict absence alone does not prove tactical synergy. No live game support.
