# API 없는 프로 경기 데이터 파이프라인

## 출처와 범위
Oracle's Elixir 공식 다운로드: https://oracleselixir.com/tools/downloads
제공자 원문: https://lol.timsevenhuysen.com/2024/02/void-grubs-and-pick-order-in-the-csvs/
데이터 사전: https://lol.timsevenhuysen.com/matchdata/match-data-dictionary/

우선 2024년 이후 CSV 사용을 검토한다. 픽 순서 필드는 2024-02-29 제공자 공지에서 추가된 것으로 확인했다. 구형 자료는 같은 형식을 보장하지 않는다. 데이터 사전상 경기 ID는 리그/서버 간 중복될 수 있다. 현 키는 리그·원자료 year·gameid 조합이며 그 안의 중복은 거부한다. 원자료 year와 실제 달력 날짜는 다를 수 있다.

다운로드 및 이용은 제공자와 Riot 정책을 준수한다. 원자료나 개인 정보를 공개 저장소에 복제하지 않는다. 이번 작업 환경에서 실제 원자료 다운로드는 DNS/접속 문제로 실패했다. 실제 표본의 행 수, 필드 가용성, 리그 커버리지 등은 아직 확인하지 않았다. 아래 테스트는 합성 입력에 대한 소프트웨어 검사다.

## 실행 (Python 3.10+, 표준 라이브러리)
공식 다운로드 페이지에서 CSV 파일을 내려받아 data/raw/에 저장한 뒤:

```sh
python pipeline/pro_data.py import data/raw/2026_LoL_esports_match_data_from_OraclesElixir.csv
python pipeline/pro_data.py snapshots
python pipeline/pro_data.py export --snapshot <보고서의_SHA256> --league LCK --out runtime/lck-drafts.json
python -m unittest discover -s pipeline -v
```

생성된 JSON은 Pro Lab의 경기 JSON 입력란에 가져올 수 있다. SQLite DB 기본 경로 runtime/pro.sqlite.
연도별 파일이나 수정판마다 내용의 SHA256으로 독립 스냅샷을 만든다. 동일 파일 재수집은 중복 삽입하지 않는다. 여러 스냅샷을 무조건 합쳐 동일 경기 수를 부풀리지 않도록 내보내기는 단일 명시 스냅샷으로 제한한다.

## 데이터 구조
- snapshots: 파일명, 해시, 가져온 UTC 시각, 스키마 버전, 품질 보고서.
- games: 경기 1행, 리그·시즌·날짜·패치·양 팀·승자, 드래프트 상태, 재구성 기록.
- observations: 경기당 팀 및 선수/포지션 행, 선수/팀 ID, 챔피언, 선택된 경기 지표. 결측값 null.
- 품질 보고서: 입력 행, 비정상 행, 경기 그룹, 거부 사유, 경기 및 관측 행, 불완전 선수 행, 드래프트 상태, 미제공 열.

게임 성과 관측 테이블과 밴픽 재구성 테이블을 구분한다. 원자료에 없는 정보는 생성하지 않는다. 팀 단위 자료가 일치하지 않으면 제외한다. 불완전한 픽/밴은 경기 자체를 버리지 않되 드래프트 내보내기에서 제외한다. firstPick이 블루=1/레드=0으로 확인된 자료만 일반 토너먼트 순서로 재구성한다. 피어리스 및 실제 전체 순서는 별도 검증해야 한다. 레드 선픽 및 밴 생략 규칙은 미지원.

## 이후 분석
실제 데이터 확보 → 커버리지/결측 및 순서 검증 → 챔피언 ID 매핑 → 패치별 모집단/표본 정의 → 시간 순서 기반 학습/평가.
결과나 경기 중 지표는 밴픽 시점 모델의 입력으로 사용할 수 없다. 시리즈 식별·대회별 드래프트 규칙은 외부 자료로 검증되기 전 임의 추정하지 않는다. 아직 모델 학습 없음.
