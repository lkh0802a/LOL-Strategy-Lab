# Observed choice and candidate defense — 2026-12-22

## Candidate defense
The existing guard groups champions only by own confirmed role readiness and legal pick eligibility, and follows recorded tournament action order. Compare every currently legal first action with one shared node budget and transposition cache. Results are guarantee/deniable/unknown under the declared adversarial model; not a ranking of equal-status cards, and not a prediction of actual opponent behavior. Budget-limited branches are unknown.

A separate optimistic search treats every non-excluded, unconfirmed role as executable; this is an upper scenario, not verified readiness. Confirmed guarantee stays confirmed; if confirmed is deniable but optimistic is guaranteed, the result is conditional on readiness; if even optimistic is deniable, no robust guarantee under those assumptions. Explicit unavailable and role constraints persist in both. Opponent may make self-damaging legal choices. A guarantee concerns only own confirmed five-role matching, not winning or composition quality. UI separates the two scenarios. Core 120 tests passed https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50948122392 and browser https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50948122623 passed. Additional exhaustive comparison across normal/soft/hard and both first-selection sides passed in https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50948555852 (121 Node tests, zero failures). Concrete next-action witnesses added after root classification; witness is a legal existential continuation preserving the branch result, not a predicted action. Latest witness test outcome requires checking.

## Observed action propensity
Source pinned LoL-Draft and exact role joins, same classified historical cohort. First game only (avoids assumed later-game Fearless rules), 26,466 games: 23,958 historical / 846 validation / 1,662 test. Three calendar day delayed updates. Test actions: 33,208 covered of 33,240 (32 unseen actions excluded, same for every model). Candidate universe prior-observed champions minus current used cards; not verified patch legality. Team identity family-scoped, no player IDs. No outcome information used. Actual choices are not optimal labels.

Run https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50947897472 succeeded.

| All actions | Test log loss | Top 5 | Top 10 |
|---|---:|---:|---:|
| Uniform | 5.091922 | .030750 | .061501 |
| Slot | 4.057891 | .256083 | .398518 |
| Tier | 4.078979 | .260600 | .405324 |
| Team | 4.059984 | .270899 | .416586 |
| Prefix | 4.014952 | .286557 | .436913 |

For bans, team history validation LL 4.064057 and test 4.007348 were better than prefix 4.096198/4.024834. For picks, prefix validation 3.858080/test 4.010914, top10 .475528. Select by validation, do not combine test-best models after seeing test results. TopK tie-breaking averaged. Scores are multiclass action log loss, not comparable to binary match outcome log loss.

## Meta adaptation research
Separate experiment compares half-lives 30/90/180 days, pooling draft slot over map side before side adjustment, patch/tier/team conditional counts and probabilistic open-role weighting. Open-role marginalization uses only previously observed final-role records; current true role never input. First-game cohort and test dates reused; not independent future validation. Workflow https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50948464900 succeeded. Validation-selected ban: 30-day half-life, team mode, validation/test LL 3.729012/3.614233, test top10 .558414. Validation-selected pick: 30-day half-life, role_full mode, validation/test LL 3.251055/3.318360, test top5 .491361, top10 .680513. Within matched 30-day experiment, pick prefix-only test LL 3.704178 versus role_full 3.318360. Earlier validation-selected ban/team and pick/prefix test LL 4.007348 and 4.010914. These comparisons are exploratory and do not isolate individual causal mechanisms. No deployed preference scorer or integration into adversarial search yet.

The opponent action model and confirmed feasibility guard must remain separate: probabilities may help prioritize scenario review, never convert a missing confirmed route into a guarantee. No assumption opponent will cooperate. Data through August 2026, not current December meta.


## Portable choice model and site integration
Export and cross-language validation succeeded in https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50949816855. Bundle choice-bundle.json: 20,404,519 bytes; historical data through 2026-08-31; snapshot at last date plus three days, not current December. Validation-selected 30-day team mode for bans and role_full mode for picks. Aggregate decayed counts, champion numeric IDs, observed candidate coverage and parity references; no player records. Parity examples use frozen snapshot and historical contexts for numerical verification only, not future predictive validation. Browser accepts an explicit historical patch, competition tier and current acting team; uses current legal draft state and reports uncovered cards. Later games with history are excluded. Unknown team falls back to pooled tier evidence. Source patch labels are not automatically mapped to current game version; snapshot estimates are not historical as-of replay.

Opponent turn: independently calculate readiness defense and display the two results together, without combining probabilities with failure estimates or strategic utility. Explicitly retain all optimistically deniable cards even if outside propensity top 15. Roster, side, role constraint and draft changes invalidate prior comparison. Current use requires manual research artifact import; no automatic deployment or new source beyond August. Latest browser test uses synthetic model data; actual bundle verified separately by Node parity. Browser run https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50950206114 and core run https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50950206210 require result verification.
