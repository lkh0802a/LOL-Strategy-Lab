# 챔피언 식별 및 관측 메타 통계

## 원자료
Riot 공식 문서: https://developer.riotgames.com/docs/lol
Data Dragon 버전 목록: https://ddragon.leagueoflegends.com/api/versions.json
공식 CSV 다운로드 안내: https://oracleselixir.com/tools/downloads

공개 Data Dragon은 Riot API 키를 요구하지 않는다. 패치별 en_US 및 ko_KR 카탈로그를 수집하고 숫자 챔피언 키를 기준으로 결합한다. 동일 버전의 응답 해시가 바뀌면 덮어쓰지 않고 검토를 요구한다. 특정 패치의 최신 Data Dragon 빌드를 사용하되, 게임 패치와 정확히 일치하는 버전이 없으면 중단한다. 리그 자료의 모호한 과거 패치 문자열은 임의 변환하지 않는다.

## 실행 예
```sh
python pipeline/champion_data.py --patch 16.24
python pipeline/champion_data.py --version 16.24.1
python pipeline/meta_data.py --snapshot <SHA256> --league LCK --patch <검증된_패치> --version <해당_DDragon_버전> --before <예측기준시각> --out runtime/meta.json
```
예시 패치나 버전이 대상 리그에 실제 사용됐음을 의미하지 않는다. 기본 DB는 runtime/pro.sqlite. 별칭은 검토된 원자료 이름에서 숫자 챔피언 ID 문자열로의 JSON 사전으로 지정 가능. 한글/영문/공식 ID를 유니코드 정규화 및 대소문자 무시 정확 일치로 연결하며, 미매핑 항목을 임의 유사도 매칭하지 않는다.

## 관측 메타
스냅샷, 리그, 정확 패치, 기준 시각을 명시적으로 고정한다. 기준 시각 이후 경기와 당일/동시각 경기를 제외(엄격한 시각 미만)한다. 원자료 시각이 시간대 없는 경우 기준 시각도 동일한 시간대 미표기 기준이어야 한다. 경기 완료 시각은 현재 확인되지 않아 이 통계는 실시간 경기 전 모델 평가에 바로 쓸 수 없다. 이후 완료 시각/시리즈 검증을 추가해야 한다.
- 출전율/승률: 매핑된 10인 라인업 표본, 챔피언별 출전 수와 승수.
- 포지션: 실제 관측 횟수. 태그로 포지션을 추론하지 않는다.
- 픽·밴 관여율: 완전 드래프트 재구성 및 라인업이 일치한 별도 표본을 분모로 사용.
- 미매핑, 누락, 중복, 시각 제외 사유와 두 분모를 별도 보고한다.
- 관측 빈도와 승률은 기본 체급, 상성의 인과효과, 승리 확률 또는 티어가 아니다.

## 외부 연결 검증
source-check.yml은 별도 GitHub Actions 작업으로 공식 CDN 및 공개적으로 보고된 OE S3 다운로드 후보를 확인한다. 해당 S3 URL은 제3자 공개 프로젝트 문서에서 발견한 후보(https://github.com/Specifxx/CompStrength/blob/claude/comp-strength-lol-draft-57qyg3/packages/pipeline/README.md)로 공식 다운로드 경로와 동일한지 미확인 상태다. 응답이 성공하더라도 공식 출처 검증 및 커버리지 검토 전 학습에 사용하지 않는다. 원자료/DB는 실행 환경에서만 임시 생성하며 저장소나 공개 아티팩트에 게시하지 않는다. 보고서만 보존한다. 로컬 환경에서는 DNS 오류로 접속하지 못했다.

다운로드 URL을 제공자가 확인한 경우 직접 수집:
```sh
python pipeline/download_pro.py --url '<검증된 HTTPS CSV URL>' --out data/raw/oe.csv
python pipeline/pro_data.py import data/raw/oe.csv
```
직접 다운로드가 안 되는 경우 제공자 페이지에서 수동 다운로드를 사용한다. 원자료 사용 조건을 확인한다. 자동 학습, 실제 프로 표본의 품질 검증, 조합 특성 추정은 아직 완료되지 않았다.
