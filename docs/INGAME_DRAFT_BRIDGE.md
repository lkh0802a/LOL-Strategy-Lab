# Draft-to-in-game playbook bridge v1.2

Offline preparation and review only. A pregame primary/support/defense/opportunity/fallback portfolio is connected to the exact actual role lineup, current function paths and available situation action templates. A drafted strength does not establish a currently favorable fight.

## API
buildDraftIngamePlaybook({state,pregame,situations}). state is assessIngameState output. pregame is an explicit envelope with version, side, source, knownAt, review (evaluatePregamePortfolio output or reviewPregame().review) and bindings (planId, requiredPaths from original portfolio). The existing portfolio output does not preserve all bindings or patch/time provenance; supply them from the same original review. Exact role lineup is required. No transfer to a different swap assignment or patch. Objective evidence from reviewPregame is needed for conditional_playbook; plain portfolio-only review stays unresolved without it.

Function-to-action associations cover 21 existing strategic functions and link stage example providers to actual candidate actors. Path status, stage status and action status are all retained. A conditional link requires a possible example/path/stage and reviewable action. This is a hypothesis about correspondence, not proof of tactical adequacy. assessPaths exposes only a bounded set of examples; absence of a link is inconclusive. Matching separate stages does not prove their joint execution. No automatic allocation or sequence construction. Current blocked paths are flagged even when pregame scenarios supported them. Unlinked actions remain visible.

describeOperatingRegimes returns all 16 combinations of ahead, behind, balanced and unknown for overall and future power. The guide is qualitative; local advantage remains independent and no action is blocked solely on the overall regime. Primary and fallback paths are reviewed separately, not presumed independent or compared by count.

## Next
Collect actual match decision observations and use them to retain, revise or remove function-action associations. Expose only the concise preparation/review workflow once useful; do not restore speculative team search, artificial skill grades or temporal simulation without evidence. No live assistance, causal claim or automatic optimal plan.
