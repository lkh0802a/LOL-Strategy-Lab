# Strategy hypothesis checkpoint — 2026-12-26

## H-RESOURCE-01: concentrated versus distributed existing lead
Status: unresolved; descriptive conditional association, not evidence for intentional resource allocation. Source: [completed audit](https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/51309291570), job 158503967127, commit cf823b5c09952a9c67c45d88e16a1cd8f1d57af3. 9,437 games in the 15–20 minute cohort with initial net lead >=1000. 8 tied-main games excluded from the two-group comparison. Primary threshold 60% of sum of positive signed role gaps.

| Initial lead | Concentrated n / wins / widened | Distributed n / wins / widened | Mean initial net lead C / D | Mean total negative role gap C / D |
|---|---:|---:|---:|---:|
| 1000–1999 | 1081 / 774 / 684 | 2509 / 1725 / 1622 | 1433 / 1492 | 737 / 545 |
| 2000–3999 | 602 / 490 / 414 | 3332 / 2806 / 2481 | 2691 / 2882 | 539 / 317 |
| 4000+ | 72 / 66 / 56 | 1833 / 1769 / 1534 | 4905 / 5571 | 351 / 143 |

At 50/60/70% cutoffs, concentrated-minus-distributed win rate is positive in the lowest band and negative in both higher bands. Widening is not consistently better in the concentrated group even in the lowest band. At 70% and 4000+ concentrated n=18, too sparse for strong conclusions. Distributed groups have higher mean net lead and smaller losing-role deficits in every primary band. No adjustment for team strength, composition, or actual investment decisions.

Decision: do not rank concentration or diversification as universal strategy. Test the descriptive contrast after common-support stratification, with both win and widening outcomes, on the same exploratory sample; then reserve genuinely new matches for replication. Do not promote findings into recommendation weights.

## Next test
Compare both groups within 500-gold net-lead and negative-gap bins, then add year, major-league scope and strongest role. Require >=5 per arm per stratum and weight by the smaller arm count; report retained and total counts, matched strata, and null contrasts for no support. These settings are follow-up exploratory choices after inspecting crude results, not preregistration. Different specifications can target different overlap populations; neither isolates causal investment effects. Results pending verified run.

## Other hypothesis statuses
- Dynamic context and team strength: supported predictive baselines, not isolated causal effects.
- Champion/pick information: modest conditional predictive support; not universally validated.
- Role readiness: feasibility constraint, not estimated outcome benefit.
- Balance vs specialization, independent win plans, execution difficulty, risk choice: unresolved; direct measures needed.
- Universal strategy rankings and arbitrary weights: excluded as decision rules.


## 2026-12-26 evidence review: dynamic context and functional features

- Temporal robustness run [50932713177](https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50932713177), job 157228858485, succeeded. In three chronological folds and the original test, dynamic champion additions improved log loss over dynamic context at 1/3/7-day information delays (12 descriptive contrasts; overlapping evaluation windows, not independent replications). On the original 3,507-game test, 3-day context LL 0.626848, champion delta -0.004699, weekly-block descriptive interval [-0.005854,-0.003543]. Retain dynamic context/champion effects as research baseline, not a calibrated draft decision policy. Do not select test-best model.
- Functional run [50794367934](https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50794367934), job 156752343900, succeeded. Matched validation/test LL (3,053/3,507 games): player/context 0.671636/0.669988, identity 0.668653/0.670943, functions 0.670994/0.675467, relations 0.688303/0.692778. Current-patch lexical proxies retrospectively applied; repeated holdout. Do not promote these feature representations as outcome weights. Functional descriptions and conditional mechanics are not disproved by a failed predictive proxy.
- Role-power run [50935752054](https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50935752054), job 157239096239, succeeded. Validation-selected matchup for gold and XP; role for CS. Test normalized MAE context vs selected: gold .909529/.891940, XP .922461/.910248, CS .831444/.796012. Shared champion effects already capture most improvement; role-specific incremental improvement over shared is small and XP slightly worsens (.909848 shared vs .910248 matchup). Treat as limited support for role-aware resource prediction, not proof of a champion's causal role-specific power or player mastery. No new numerical recommendation weights.

## Overlap test repair
Initial run 51905914846 and Core 51905914848 failed before the new real-data audit because the regression test lacked the overlap_report import. Fixed in a65d2fe62c4b94f3e002fedcedb2b05fb46be60d. Do not report adjusted results until successful run and logs are inspected.
