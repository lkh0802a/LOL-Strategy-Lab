# Conditional win-plan review

`generateWinPlans({cases,strategies})` enumerates primary strategy options and alternatives for each team, reusing assessComposition and generateStrategyCandidates. It does not rank win probabilities or independently discover champion functionality.

- Provide 1–8 named cases with the same complete numeric Riot ID lineups and patch, each containing an assessment input (conditions, resource plans, time horizons, and any declared response rules).
- strategies.B/R each supply signals and up to 12 bindings in the strategy candidate contract. Every binding additionally specifies resourcePlans, whose path IDs must exactly match requiredPaths across all cases.
- Contradicted intent is excluded from portfolios. Unknown intent remains unresolved. A strategy requiring multiple resource plans remains unresolved even if each is individually possible; shared scheduling/funding is not proven.
- Each portfolio reports baseline blocked cases and individually deliverable declared responses that block a possible primary. Alternatives are checked in the same blocked condition or under the same response effects. Supported intent plus a possible alternative is required for fallback coverage. Shared dependencies and paths are reported; lack of declared overlap is not proof of independence.
- Fallback coverage is pre-execution feasibility, not post-failure recovery after spending, travel or elapsed time. Scenario counts are not probabilities. A missing response rule does not mean no response exists.

`generateDraftWinPlans({draft,officialCatalog,teams,assignments,cases,strategies})` binds the review to a completed 20-action legal draft, matching full official patch catalog, exact role assignments and patch-scoped readiness. Korean display names map to numeric Riot keys; all case lineups must match the final picks. Explicitly blocked assignments return lineup_blocked; missing readiness yields a conditional lineup review.

## Strategy portfolio generation

`generateStrategyPortfolios({cases,strategies,links,maxPortfolios})` and `generateDraftStrategyPortfolios` extend the preceding review. Each side supplies role links with primary, strategy, role (support/defense/opportunity/fallback), and a declared basis. Enumerates one primary with zero or one support and zero or one defense, subject to an explicit per-side cap (default 48, maximum 96). Coverage records omitted combinations. No role relationship or utility weight is learned. Opportunity and fallback plans remain optional.

`reviewJointCommitments({strategy,planIds})` checks aggregate nonrenewable resource requirements and overlap of fixed earliest-start provider windows. The same resource-plan ID is counted once as shared work. Unknown costs prevent remaining-budget claims. Multiple plans with compatible commitments still have unassessed temporal transitions. Growth-derived conditions match composition assessment. Optional opportunities are checked as additional commitments; fallbacks retain pre-execution evidence only. No automatic rescheduling or joint response guarantee.

## Next
Connect the coach UI and verify actual champion profile/strategy coverage. Reuse offline sequence/recovery analysis for genuine post-failure transitions after portfolio spending; no live in-game assistance.
