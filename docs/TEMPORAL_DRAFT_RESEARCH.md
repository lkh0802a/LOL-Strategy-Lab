# Temporal draft research checkpoint

Source: [temporal research run 1](https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50931005895), success. 15,049 games; train/validation/test 8,489/3,053/3,507. Models use outcomes before the game date only. Prospective history may update during evaluation; frozen history does not.

| Model | Prospective validation LL | Test LL | Test Brier | Top league test LL |
|---|---:|---:|---:|---:|
| Static context | .671636 | .669988 | .238672 | .647527 |
| Dynamic context | .663760 | .620705 | .215869 | .632252 |
| Dynamic champion | .660771 | .615404 | .213548 | .627212 |
| Dynamic patch | .661053 | .614950 | .213370 | .625661 |
| Dynamic full | .661161 | .613623 | .212824 | .625220 |

Validation favors dynamic champion, not dynamic full. Its test log loss improves 8.15% relative to static and 0.85% relative to dynamic context. Full has lowest observed test loss but is not validation-selected across families. Frozen hybrids have much smaller gains (e.g. hybrid patch validation .669794, test .668871).

Interpretation: current results support prospective dynamic context and modest incremental champion information on this repeatedly used dataset. Residual and support features need ablation; daily outcome availability and date-group dependence need stress tests. No causal claim, no independent future sample, no production promotion. Actual role assignments and finalized picks are used; no proof of partial-draft recommendation value.

Follow-up robustness workflow tests 1/3/7-day availability delays, chronological folds, effects-only and support-only feature ablations, and weekly paired bootstrap differences. Fixed settings taken from previous research; intervals descriptive, not confirmatory.
