# Integrated draft evaluator

The role resource prediction research is structurally frozen. Existing Ridge models remain the research baseline; the CatBoost blend is an experimental challenger, not a deployed replacement. Continue data refresh, independent validation and bug fixes.

## Candidate evaluation
`evaluateDraft({draft,teams,candidates,atlas,goals,guardBudget,goalDepth,goalBudget})` in src/draft-evaluator.mjs reuses draftState, dynamicTiers, rosterCompletion, readinessGuard, compareDecisionContext and recommendDraft.

- draft uses the dynamicTiers contract, with a version and explicit catalogComplete flag.
- teams is keyed by B/R. Each team may supply version, roster, readiness and allowed role constraints. Readiness records require matching version. General, team and explicit allowed roles intersect.
- candidates defaults to all legal catalog cards; explicit comparison accepts 1–12 cards. Goals (up to four) require an explicit candidate list.
- Each row contains independent static completion for both teams, adversarial completion coverage for both teams, conditional mechanics option changes, tactical goal results and constraint review status.
- Static feasibility is not strategic superiority. A deniable completion is not necessarily impossible. Missing readiness is not verified lack of skill.
- Individual goal results remain independent. jointObjectives searches all required card goals in a shared continuation, freezing each outcome at its own deadline. executableObjectives additionally requires actor roster completion in that same continuation. Confirmed and optimistic readiness are evaluated separately; optimistic success never establishes competence. Optional goals do not enter the conjunction. A limited catalog or exhausted search budget does not establish universal safety.
- Power, strategicTier and winProbability intentionally remain null until valid candidate-specific evidence is connected.
- Guard budgets apply separately to each side and readiness mode; goal budgets apply per candidate per individual goal, joint goal search, and each executable readiness mode. Once all required goals resolve successfully, grouped roster defense may continue beyond the goal depth using the remaining per-candidate node budget. Returned lines are examples, not a full continuation policy.
- No live in-game assistance. This is a pregame/draft analysis component.

## Next
Connect candidate-specific resource estimates through a versioned, timestamped adapter; distinguish full and partial draft contexts. Add same-scenario strategy path comparisons and goal priority handling before producing recommendations. Integrate a coach-facing UI and validate with representative scrims. Do not silently promote constraint status into an overall ranking.
