# Swap decision support

Goal: support coach/player decisions, not predict their exact draft or optimize a single win probability as an instruction.

A champion's performance is role-, patch-, opponent- and composition-dependent. Role-specific residual associations, patch effects and matchups are separate from player familiarity. 15-minute gold, XP and CS differences are process evidence, not a complete measure of power (especially for jungle and support).

Reassess after each pick: planned flex and discovered swaps are both valid. Compare against current assignment, do not award a flex bonus. Player-specific readiness for the exact champion and role is required before an option is categorized as ready. Readiness is supplied by players/coaches; historic public usage is evidence, not confirmation. Unknown or conditional options require confirmation and remain separate; explicitly unavailable combinations are excluded. No automatic swap from a tiny modeled advantage.

The research bundle produced 11 stage models, portable parity passed, as-of 2026-05-23 ([run](https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50932869918)). Its unconstrained demonstration includes highly speculative assignments; those are not actionable advice. Use the separate readiness gate in swap_support.py; scorer remains research-only. Fixed opponent assignment comparison is conditional on that scenario, not proof of opponent behavior or a causal win gain. Current roster is role-to-player; swapping players' roles themselves requires an explicit alternate roster.

Role-power backtest compares shared champion vs role-specific champion, patch and matchup terms for standardized within-role resource outcomes. No direct cross-role gold/CS comparison, no independent future holdout, and no production promotion. The next interface should show evidence, tradeoffs, readiness and coach confirmation; never a mandatory pick instruction.
