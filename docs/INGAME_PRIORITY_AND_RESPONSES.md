# In-game priority and response review v0.6

Offline preparation and retrospective review only. Reuses the five-area situation candidate generator and its feasibility/stop review.

## Priority
Urgency, strategic fit, trade efficiency, loss control, execution ease, and follow-up value are ordered low/medium/high, all oriented toward high being favorable. Ratings are declared contextual assessments with evidence source and decision-time timestamp, not measured probabilities or estimated causal effects. Only fully rated reviewable actions are compared. Pareto dominance eliminates strictly worse options on the declared axes; a trade-off is preserved rather than resolved using arbitrary weights. Unknowns remain separate. A single nondominated option is not a proof of optimality.

Choice sets explicitly represent mutually exclusive actions (same actors, time, resources, position or conflicting objectives). Independent actions can coexist. Automatic conflict detection and allocation remain unimplemented. Waiting should be included wherever it is a real alternative; choice sets are caller-defined and may be incomplete.

## Response branches
Direct response, engage, cross-map trade, concession, delay, ambush, reinforcement. Each branch is a declared hypothetical response, scoped condition assumptions and follow-up action IDs. Current conditions are not automatically copied: after a response, facts must be established again or remain unknown. A conditional reviewable action is not an observed feasible action. Unmodeled responses are reported; they are not ruled out. No opponent response probability, actual time advancement, resource spending or automatic outcome inference is asserted.

## API
reviewSituationPriority({state,situations,choiceSets,evaluations})
reviewSituationResponses({state,situations,branches})
See test/ingame-plans.test.mjs for examples. Existing interfaces remain unchanged. Next: joint actor/time/resource feasibility, explicit temporal state transitions, observed decision evidence and calibration. No live game assistance, no UI integration, no empirical claim.
