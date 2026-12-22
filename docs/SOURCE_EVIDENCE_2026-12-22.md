# Source evidence checkpoint — 2026-12-22

## Verified source audits

### LoL-Draft v2026.08
Pinned commit: 447d68cd5b5e770aba90979be9efe6b0c398a724.
Source: https://github.com/DeusExMachina1993/LoL-Draft
License declared CC BY-SA 4.0; derived from Leaguepedia CC BY-SA 3.0.
Audit: https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50935946465

72,978 games and 1,459,560 actions checked. All satisfy the strict 20-distinct-action format. Exact GameId joins with GPTilt's Leaguepedia snapshot yield 72,832 games with matching teams, result, date and final role-specific pick sets. The 146 join failures comprise 89 team discrepancies and 57 unmatched game IDs; these remain excluded from role-joined analysis. The two sources are not independent. Do not add the draft count to the previously classified 53,362 games. Unclassified competition families are not automatically amateur.

2026: 6,392 blue-first, 2,456 red-first games. First Selection is officially described at https://lolesports.com/en-US/lolesports/news/season-start-2026-lol-esports . The draft engine now supports either first side, tested successfully at https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50936002845 . Existing partial-model coefficients were fitted assuming blue first; red-first partial states must not be scored by relabeling map sides without new validation.

Draft order reconstructed from recorded per-team slots is not a record of coach intentions or voice communications. Compare final role assignment against previous historical role evidence, not against invented intermediate roles. Cross-game repeated picks are descriptive and do not establish a tournament's Fearless rule. Use dated tournament rule evidence before constructing legal series pools.

### ChainCC recent scoreboard export
https://chaincc.lol/free/data
https://chaincc.lol/about/methodology
Audit: https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50936336051
Publisher declares CC BY 4.0 and identifies Oracle's Elixir as historical scoreboard source. Do not assume independent corroboration. Preserve source attribution and inspect upstream terms.

2024/2025/2026: 10,199/10,053/9,999 structurally valid game IDs, total 30,251. Ten player rows and two team rows per game; two sides and five distinct nonempty positions per side. No cross-year ID duplicates in these files. 2026 dates span Jan 1–Dec 20; 4,991 games after the prior OE mirror cutoff May 22. These are date-based expansion counts, not verified unique additions across all existing sources. Source hashes and complete schemas are in audit artifact.

Player and team tables contain resource differences at 10 and 15 minutes, objective totals and player performance. They do not include 20-minute observations or event-level trajectories. Team pick/ban column order must be checked against ordered draft data; names alone do not prove observed order. Team/player name identifiers are not guaranteed persistent IDs.

### GRID Riot Open Access
Official source: https://grid.gg/riot-open-access/
API scope: https://grid.helpjuice.com/client-help/what-apis-does-an-open-access-developer-have-access-to
Existing authorized probe: https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50780726769
17 listed series; eight state queries succeeded; 17 finished valid games had ten players and 20 distinct draft action sequences. Limited sample, not evidence of historical event availability. Open Access covers Central Data and Series State; Series Events and File Download are not included. Do not attempt to bypass authorization, publish raw licensed responses, or expose credentials.

## Research implications
- Actual-order prefixes supersede random masking only after new chronological evaluation. Compare both on identical joined cohorts and include first-pick side separately from map side.
- Keep outcome association, opponent action likelihood, roster readiness and process estimates separate. Predicting an observed selection is not demonstrating its superiority.
- New scoreboard inputs must pass canonical identity, role, outcome, patch, date, missing-value and cross-source duplicate checks before integration. Missing 20-minute values remain missing; no zero fill.
- Use chronological held-out series, frozen/as-of features, source and competition coverage reports; prior repeated holdout is exploratory.
- Assess amateur coverage by event and year. Tournament API can support organizer-controlled future collection, not retrospective bulk access to unrelated amateur games: https://developer.riotgames.com/docs/lol .
- DraftRec (https://arxiv.org/abs/2204.12750) and BanPickMaker (https://scholar.gist.ac.kr/handle/local/34486) are related research leads, not verified performance benchmarks for our cohort. No claim of replicated published results.

## Previous failure repaired
Role power export initially failed due to a missing feature argument in validation/test. Fixed in 862c9297cddbe2fa56271f6057ceffdfd3d5792a; full re-run https://github.com/lkh0802a/LOL-Strategy-Lab/actions/runs/50935752054 succeeded with portable prediction parity. Validation-selected modes: gold matchup, XP matchup, CS role. Source through May 22, 2026. No new model trained on ChainCC or ordered draft data yet.
