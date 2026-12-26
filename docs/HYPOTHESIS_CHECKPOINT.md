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
