# Integrated draft evaluator

The role resource prediction research is structurally frozen. Existing Ridge models remain the research baseline; the CatBoost blend is an experimental challenger, not a deployed replacement. Continue data refresh, independent validation and bug fixes.

## Candidate evaluation
`evaluateDraft({draft,teams,candidates,atlas,goals,watchCards,guardBudget,goalDepth,goalBudget})` in src/draft-evaluator.mjs reuses draftState, dynamicTiers, rosterCompletion, readinessGuard, compareDecisionContext and recommendDraft.

- draft uses the dynamicTiers contract, with a version and explicit catalogComplete flag.
- teams is keyed by B/R. Each team may supply version, roster, readiness and allowed role constraints. Readiness records require matching version. General, team and explicit allowed roles intersect.
- candidates defaults to all legal catalog cards; explicit comparison accepts 1–12 cards. Goals (up to four) require an explicit candidate list.
- Each row contains independent static completion for both teams, adversarial completion coverage for both teams, conditional mechanics option changes, tactical goal results and constraint review status.
- Static feasibility is not strategic superiority. A deniable completion is not necessarily impossible. Missing readiness is not verified lack of skill.
- Individual goal results remain independent. jointObjectives searches all required card goals in a shared continuation, freezing each outcome at its own deadline. executableObjectives additionally requires actor roster completion in that same continuation. Confirmed and optimistic readiness are evaluated separately; optimistic success never establishes competence. Optional goals do not enter the conjunction. A limited catalog or exhausted search budget does not establish universal safety.
- In the constraint-only evaluator, power, strategicTier and winProbability remain null. The separate power adapter attaches research-only candidate scenarios when a local model bundle is available. No overall rank is inferred.
- Guard budgets apply separately to each side and readiness mode; goal budgets apply per candidate per individual goal, joint goal search, and each executable readiness mode. Once all required goals resolve successfully, grouped roster defense may continue beyond the goal depth using the remaining per-candidate node budget. Returned lines are examples, not a full continuation policy.
- No live in-game assistance. This is a pregame/draft analysis component.

## Opportunity review
The optional watchCards array (up to 20 catalog IDs) is combined with all declared goal cards. The opportunity report compares the same watched card before and after each evaluated action, including the next pick and intervening legal opposing removal opportunities. Immediate goal fulfillment and loss are separate from bounded adversarial search. Composition changes compare baseline and post-action independent completion and confirmed defense. Counts of remaining ready or possible cards are not strength or utility. Unknown evidence is not a negative score. No numerical opportunity cost is estimated.

## Power adapter
The opt-in local /api/draft-power endpoint evaluates explicit or bounded automatically generated legal complete lineups. Matched comparison requires identical opponent role assignments and readiness categories. Scenario extrema are not uncertainty intervals or causal effects. Real bundle deployment and end-to-end inference must be validated separately.

## Next
Add scenario-level strategy path comparisons, preference-aware evidence comparison and coach-facing UI. Validate with representative scrims. Do not silently promote constraint status into an overall ranking.
