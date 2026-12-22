# Target-specific process research and Draft Lab readiness UI
2026-12-22 checkpoint.

## Validated recent scoreboard
ChainCC separate cohort: 30,228 valid games (21,736/3,501/4,991 chronological train/validation/test), 23 rejected (12 patch, 2 outcomes, 9 champion mapping). Test 2026-05-23 through 2026-12-20. Run https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50937627999 succeeded after explicit textual result parser repair. Context/champion/strategy test log loss .642471/.638391/.638857. This is a separate source cohort, not additive to OE.

## Direct process history
Run https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50938278338 succeeded.
Target histories use actual role-relative gold, XP, CS and 10-to-15-minute gold change, not win residuals as proxies. Role-specific and shared champion effects, patch, matchup, team, player and familiarity histories are separate, with three-day delayed updates and train-scale normalization. Extreme target history updates clipped at +/-4 normalized units; test targets are not clipped. All five target models selected full by validation.

| Target | Win proxy test normalized MAE | Direct full |
|---|---:|---:|
| Gold 10 | .836495 | .800374 |
| Gold 15 | .814603 | .778101 |
| XP 15 | .840580 | .810429 |
| CS 15 | .674739 | .615721 |
| Gold change 10–15 | .794525 | .779762 |

Complete state counts 19,490/3,483/4,864. In-game gold change MAE no change 1566.58; aggregate state 1336.43; roles + context 1317.06; roles + strategy 1316.73. 10-minute in-game win test LL aggregate .564772, roles+strategy .546461; 15-minute .499988 and .486823. These use actual in-game observations and must not be used directly in pregame evaluation. Reused retrospective splits, no independent confirmation or causal effects. Role resource measures do not fully measure champion power or support/jungle impact.

## Coach-facing swap support
Draft Lab panel takes explicit player-by-role names, current assigned champions, selected picks and up to 12 pre-pick watchlist champions. Readiness is scoped by patch, side, player, role and champion in browser memory. Unknown and conditional remain separate from ready; unavailable excluded from ready. Declared mechanical/team role constraints are enforced. Enumerate distinct role assignments for locked picks; compare candidate readiness only on own legal pick step. Sorting by current arrangement and number of moves is a display convention, not strategy ranking. Unfilled slots and opponent response remain unresolved. Past public role counts (when loaded) do not imply competence. No live trained scorer or automatic causal utility in the UI. Core run https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50938892523: 103 Node tests, 0 failures; 29 Python tests. Browser smoke workflow https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50939015364 added, outcome not yet verified at this checkpoint.
