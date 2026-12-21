# Independent state probability and draft bridge (research only)

## Official reference and access
- Riot 2023 developer diary: https://lolesports.com/en-US/news/dev-diary-win-probability-powered-by-aws-at-worlds
- AWS 2023 engineering overview: https://aws.amazon.com/blogs/gametech/riot-games-and-aws-bring-esports-win-probability-stat-to-2023-league-of-legends-world-championships-broadcasts/
- GRID product: https://grid.gg/data/games/league-of-legends/

Riot disclosed XGBoost, professional matches from patch 10.4, game time, gold shares, team XP, alive counts and objective/buff state. AWS described second-by-second prediction. No official weights, code or latest internal version located in the reviewed materials. GRID advertises a Prediction Feed; Open Access entitlement and equivalence to Riot's broadcast model are unverified. Do not reuse the API key outside authorized endpoints.

## Experiment
Reuse the pinned OE-attributed mirrors and existing import and lineup pipeline. A fixed 15-minute landmark uses only gold difference at 10 and 15, XP difference at 15, CS difference at 15. Final objectives, duration and winner are not features. All model comparisons use the same complete-state cohort. Report missing-state attrition. Date splits match the existing exploratory process study; no stable series ID. This is not an independent test.

Compare gold-only logistic regression, multivariate logistic regression and fixed XGBoost on observed state. Train direct pregame logistic baselines and robust process regressions using team, player, champion and synergy modes. The validation joint residual distribution is added to test pregame state forecasts, and state-model probabilities averaged; compare against plugging in the point forecast. Test observed states are never input to draft predictions. Report log loss, Brier and calibration-bin counts, and state MAE. Fixed hyperparameters are research starting points, not learned strategic weights. Residual transfer and omitted context are limitations. This does not identify causal draft effects, equal-skill strategy, or policy value. No recommendation integration. Run via state-backtest.yml; results are not claimed until the run is verified.
