# Partial draft research checkpoint

Evidence: [functional research run 6](https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50794367934) (success), [role evidence run 5](https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50794136309) (success). Pinned OE-attributed sources: 15,049 games; chronological train/validation/test 8,489/3,053/3,507.

## Matched partial lineup repair (test log loss)

| Picks per side | Original masked | Tuned champion | Tuned context + champion |
|---|---:|---:|---:|
| 1 | .699589 | .691399 | .672206 |
| 2 | .702390 | .695681 | .679570 |
| 3 | .703254 | .694560 | .678868 |
| 4 | .708621 | .695195 | .679268 |
| 5 | .715244 | .697114 | .680787 |

Train-average constant .691481; context .669988. The original masks and repair masks are not identical; repair variants share masks with each other. Tuning improves over original numbers but none of the context-plus-champion models improves on context at test. Do not promote. These are masked final lineups, not actual pick order, and do not identify causal or equal-strength effects.

## Role evidence

| Half life | Validation role log loss | Test role log loss |
|---|---:|---:|
| 30 | .231309 | .229249 |
| 90 | .230472 | .194689 |
| 180 | .234242 | .192665 |

Validation selects 90 days among the three fixed candidates. Role usage is conditional on observed champion use, not role viability. In test, 129/35070 champion-role appearances had no prior observed record; 10865/35070 player-champion-role appearances had no prior observed record; player ID missing for 644/35070. Player evidence categories must not be treated as exclusions. Unknown is not impossible. The evidence freezes at the start of each evaluation period.

## Status

Repeated test windows are exploratory, not independent final evaluation. No recommendation model promoted. New temporal residual research compares frozen and daily-updated evidence; its results must be inspected separately. No claim of additional source collection or verified GRID access here.
