# AegisFarm KR

교육용 가축 방역 자원 계산기입니다. 공식 기관의 서비스나 검증된 역학 모델이 아닙니다. 42개 시군의 수치와 기준월은 가상이며 좌표는 근사 중심점입니다. 발생 농장 위치나 법정 방역구역을 나타내지 않습니다. 실제 방역 판단에 사용하지 마세요.

## 로컬 실행

Node.js 24 이상에서 다음 명령을 실행하세요.

```sh
npm ci
npm run initdb
npm test
npm run dev
```

http://127.0.0.1:8787/admin 에서 로컬 기본 암호 ax_123을 사용합니다. 공개 호스트에서는 ADMIN_PASSWORD가 없으면 관리자 경로가 잠깁니다. 관리자 토큰은 1시간 유효합니다.

## CSV와 Grid

UTF-8 또는 EUC-KR, 한 시군당 한 행으로 준비하세요. 시도와 시군이 같으면 기존 통계가 교체됩니다. 여러 달의 자료는 한 달씩 올리세요. 기준년월은 YYYYMM 또는 YYYY-MM입니다. 좌표를 생략하면 기존 좌표가 없는 시군은 지도와 기상 조회에서 빠집니다.

```csv
시도,시군,기준년월,한우농가수,한우두수,육우농가수,육우두수,위도,경도
경기,안성시,202601,10,120,2,30,37.01,127.28
```

위 행 역시 예시입니다. 단일 축종은 농가수,두수 열을 사용해도 됩니다. 같은 기준월의 수집 자료만 합쳐지며 두 축종이 모두 있어야 대시보드에 표시됩니다. 수집 원본의 열 이름이 다르면 src/data.js의 별칭을 맞추세요. 농가 수는 축종 간 중복 제거 없이 합산합니다.

[농식품 공공데이터 포털](https://data.mafra.go.kr/apply/indexApiPrcuseReqst.do)에서 활용신청과 IP 허용 조건을 확인하세요. Grid는 신뢰하는 HTTPS 게이트웨이의 /openapi까지 MAFRA_BASE로 설정해야 합니다. 게이트웨이는 키가 들어간 경로를 기록하지 않도록 구성하세요. 요청 경로는 /키/json/Grid_ID/시작/끝, 결과는 Grid ID 아래 totalCnt와 row 배열이며 500행씩 최대 2만 행까지 읽습니다. 실제 키와 원본 열은 별도 확인이 필요합니다. 로컬 시크릿은 .dev.vars에 저장하세요.

## Cloudflare 배포

```sh
npx wrangler login
npx wrangler d1 create livestock-db
```

반환된 database_id로 wrangler.jsonc의 0으로 된 ID를 교체한 후 실행하세요. 이미 연결된 DB는 재사용하세요.

```sh
npx wrangler d1 execute livestock-db --remote --yes --file=schema.sql
npx wrangler d1 execute livestock-db --remote --yes --file=seed.sql
npx wrangler deploy
npx wrangler secret put ADMIN_PASSWORD
```

운영 암호는 길고 무작위로 생성하세요. Grid 연동 시 npx wrangler secret put MAFRA_BASE 및 npx wrangler secret put MAFRA_API_KEY를 사용하세요. 공개 운영 전 로그인과 계산 요청에 속도 제한을 설정하고 로그 보관 기간을 정하세요. 대량 수집과 전체 이력 조회는 Workers 및 D1 한도를 확인하세요.

지도는 Leaflet, leaflet.heat, OpenStreetMap을 사용합니다. 기상은 Open-Meteo, 대기질은 CAMS via Open-Meteo, 뉴스는 Google News RSS입니다. 기상은 선택 시군 중 정렬 순서상 좌표가 있는 첫 지역을 보여줍니다. 날씨에 의한 질병 전파 예측과 접종일 판정은 제공하지 않습니다.
