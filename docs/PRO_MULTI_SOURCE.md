# 프로 경기 다중 출처

- 기존: Oracle’s Elixir 공개 미러 기반 분석, 2026-05-22까지.
- Games of Legends: https://gol.gg/tournament/tournament-matchlist/Worlds%202026%20Main%20Event/ 에서 결승전 네 경기의 개별 결과와 포지션별 챔피언을 직접 검토하여 data/pro/gol-reviewed-sample.json에 출처와 함께 기록. 표의 팀 나열을 블루/레드로 간주하지 않고, 미확인 픽 순서와 밴을 생성하지 않는다. 원문 이름 K, Locke, Cho 등은 그대로 보존하며 공식 카탈로그와 매핑 전 학습에 사용하지 않는다. 대량 접근 권한 미확인.
- Leaguepedia / GPTilt: https://huggingface.co/datasets/gptilt/lol-esports-matches (CC BY-SA 3.0, Leaguepedia 원출처 표시 필요). parquet 다운로드와 2026년 표본/날짜/스키마 감사. 포지션 순서와 실제 픽 순서를 구분. 원자료는 저장소에 재배포하지 않는다.
- Oracle’s Elixir 후보 원본 S3 URL: 출처 확인과 CSV 스키마·기간 감사. 기존 미러와 같은 원출처로 구분.
- GRID: https://grid.gg/riot-open-access/ 공식 데이터 접근에 계정 및 API 키 필요. 키 없이 수집 완료로 표시하지 않는다.
- 서로 다른 사이트에서 동일 경기가 나타날 수 있다. 실제 Riot game ID 또는 검증된 교차 식별자가 일치하기 전 합산하지 않는다. 선수·팀·대회·날짜·세트 번호·조합·결과는 교차 확인 보조 키이지 단독 확정 키가 아니다. 충돌 및 누락은 격리한다. 이번 작업은 별도 원천 감사와 검토 표본 기록이며 기존 훈련 데이터 교체나 최신 메타 재학습은 하지 않는다.
