# Strategic process and roster completion — 2026-12-22

## Verified scoreboard research
Run https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50942998566 succeeded, on the existing 30,228-game ChainCC cohort (21,736 / 3,501 / 4,991). Source overlaps earlier studies; do not add counts. Time-ordered three-day delayed target histories.

| Target | Context test normalized MAE | Full model test normalized MAE |
|---|---:|---:|
| DPM | .789597 | .679018 |
| Damage taken/min | .818988 | .603754 |
| Mitigated damage/min | .805775 | .496460 |
| Damage share | .750690 | .636323 |
| Earned gold share | .728257 | .675594 |
| Vision score/min | .700299 | .669263 |
| Tower damage | .944438 | .905117 |

These are scoreboard proxies, not measurements of engage, protection, space control, resource return, lane priority or execution difficulty. Full is not always the lowest test error or validation-selected model. Outcome and duration affect final scoreboard metrics.

## Recovery conditional on 10-minute deficit
Test counts for deficits >=500/1000/2000 gold: 3603/2431/883 (nested, not disjoint). Reduced deficit by minute 15: .303913/.262855/.161948. Nonnegative gold difference by minute 15: .117957/.062114/.011325. Final win: .257841/.204031/.096263. At >=1000, deficit-only vs full model test LL .475341 vs .456821 for eventual win. At >=2000, full is worse than deficit-only for deficit reduction (.433050 vs .430907). Not a count of independent retry opportunities. Do not infer causes or promise recovery.

## Objective proxies
Matched 4,865 complete test games: dragon differential context MAE 2.06605, strategy 2.06370, observed-15 state 1.75074; tower 5.80751, 5.76240, 4.26966; baron 1.07855, 1.07351, .96212. Observed-15 models use actual state and final objective totals, not post-15 increments; never pregame predictors. Turretplate differential errors suspiciously large, quarantine from decision support pending unit/distribution audit (https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50943562292). The quality audit succeeded: 72 patch groups, no detected opponent-count mismatch or structural issue under its checks. 2026:15.24 had maximum 9; 2026:16.01 onward observed maximum 45. Official https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-1-notes/ confirms permanent plates on outer, inner and inhibitor turrets; this is a change of measurement regime, not evidence of erroneous rows. A separate plate-regime experiment compares pooled raw, pooled cap-normalized and new-regime-only training on matched 2026 test rows. Do not interpret raw counts across eras as the same strategic construct. No automatic correction.

## Readiness-constrained future completion
src/roster-completion.mjs enumerates legal locked-pick role assignments and uses a 5-bit matching DP for distinct remaining champions. Confirmed requires explicit readiness for every assigned player/champion/role. Conditional remains separate. Incomplete catalogs allow hypothetical unknown cards only in conditional feasibility. A locally ready assignment can block future completion; report alternative assignments, role pool depth, and individually critical cards whose single removal eliminates confirmed completion. Candidate analysis considers remaining pool after that pick, prior bans and soft/hard Fearless exclusions. UI uses current legal state and local readiness, not a prediction of future opponent actions. No tier or utility ranking from assignment counts. Tests: https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50943288936 (109 Node tests passed, zero failed), browser https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50943288906 passed. Additional explicit browser assertions in later workflow require verification.

## Still unresolved
No verified quantitative measurement of true strategic functions or their interactions. No causal recommendations, independent prospective trial, automatic production model refresh, or optimal series policy. The current source lacks full event timelines and direct tactical opportunity data. Preserve a distinction between conditional feasibility and strategic value.
