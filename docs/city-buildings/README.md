# 반투명 건물 현황판

기본 화면은 `scene=city`, 평면은 `scene=flat`이다. 유효한 URL → `jb-edu-map:scene:v1` 저장값 → 입체 기본값 순서로 적용한다. 기존 위성·지형 설정은 읽지 않는다. 학교 선택은 `school` URL 매개변수로 보존한다.

## 운영 설정

- `NEXT_PUBLIC_VWORLD_KEY`: 배경지도와 건물이 함께 쓰는 공개 VWorld 키. 없으면 건물을 요청하지 않고 건물 안내도 표시하지 않는다.
- `NEXT_PUBLIC_SITE_URL`: 건물을 요청할 때 `domain`으로 보내는 주소. 키에 등록한 주소와 같아야 한다. 미리보기 배포에서도 이 값을 보낸다. 2026-12-24에 미리보기 자신의 주소를 보냈을 때는 VWorld가 `INCORRECT_KEY`로 거절했다.
- `NEXT_PUBLIC_BUILDINGS_ENABLED=false`: 빌드 시 건물 기능 및 전환 UI를 끄고 평면으로 고정. 변경 후 재배포한다.
- `vercel.json`의 `regions: ["icn1"]`: 서버 코드를 서울에서 실행한다. 건물을 서버가 받던 때에 정했고, 지금은 `지도에게 묻기`에 쓰인다. Next.js의 폐기된 `preferredRegion` 설정은 사용하지 않는다.

## 건물을 받는 방법

방문자의 브라우저가 VWorld에 직접 묻는다(`src/lib/buildings`). 처음에는 서버의 `/api/buildings/v1/16/{x}/{y}`가 대신 물었는데, 2026-12-24에 새로 만든 Vercel 배포는 코드와 상관없이 VWorld가 서버의 연결을 거절했다([확인한 내용](../UPGRADE_VALIDATION.md#건물을-받는-방법을-바꾼-이유)). 서버의 그 주소와 변수 `VWORLD_BUILDING_KEY`, `VWORLD_BUILDING_DOMAIN`, `BUILDINGS_ENABLED`는 없앴다.

- **닫힌 iframe:** VWorld의 답에는 다른 사이트의 `fetch`를 허용하는 헤더(CORS)가 없어서 VWorld의 정식 파라미터 `callback`으로 받는다. 그러면 답이 스크립트로 온다. 그 스크립트는 `sandbox="allow-scripts"`인 iframe 안에서만 실행한다. iframe의 CSP는 `api.vworld.kr`의 스크립트만 허용하고, `next.config.ts`의 `frame-src`는 iframe이 다른 사이트로 바뀌는 것을 막는다. 앱의 화면·저장소·쿠키를 읽거나 페이지의 주소를 바꾸지 못하고, 요청·그림·폼·새 창·iframe의 주소로 다른 서버에 나가지 못하는 것을 세 브라우저에서 확인했다. WebRTC처럼 CSP가 다루지 않는 통로는 확인하지 않았다. VWorld에는 어느 페이지가 묻는지 보내지 않는다. 앱은 틀이 보낸 글자만 받아 검사하고 틀을 지운다.
- **검사:** 전체 페이지 수·건수·중복 ID·도형을 확인한다. 8페이지 또는 전체 20초를 넘으면 실패이며, 일부만 받은 타일은 표시하지 않는다.
- **기억:** 받은 타일은 페이지가 열려 있는 동안 메모리에만 둔다(폭 768px 미만 32개·24MiB, 그 밖 64개·64MiB). VWorld는 물은 횟수를 세고 캐시 헤더를 보내지 않는다. 약관 때문에 기기에는 저장하지 않는다. `재시도`를 누르거나 연결이 돌아오면 받지 못한 타일만 다시 묻는다.
- **받는 양:** VWorld는 답을 압축하지 않는다. 390×844 화면에서 전주초등학교를 볼 때 타일 8개가 약 2.8MB다. 서버가 압축해 주던 때에는 같은 타일이 약 0.7MB였다(2026-12-24 측정). 필요한 항목만 요청해 원래 답의 약 70%로 줄인 크기다.

높이는 `height > 0` → `grnd_flr > 0 × 3m` → 높이 0의 윤곽 순서다. 원천값은 별도로 보존한다. 조회 시각은 원천 갱신일이나 교육통계 기준일을 의미하지 않는다.

## 구현 근거

- [공공데이터포털 GIS건물통합정보](https://www.data.go.kr/data/15123970/openapi.do)
- [deck.gl TileLayer](https://deck.gl/docs/api-reference/geo-layers/tile-layer): 줌 16 고정 타일과 캐시 관리
- [deck.gl ClipExtension](https://deck.gl/docs/api-reference/extensions/clip-extension): 원본 도형을 자르지 않고 fragment를 타일 경계로 제한
- [브이월드 2D 데이터 API의 GIS건물통합정보](https://www.vworld.kr/dev/v4dv_2ddataguide2_s002.do?svcIde=bldginfo): `callback`, `domain`, `columns` 파라미터

건물 기능은 교육문제 집계와 독립적이다. 학교 점은 5px billboard, 이름은 11px billboard이며 depth 비교를 항상 통과한다. 건물은 pickable=false이다. 타일 데이터 크기는 JSON 문자열 길이 × 4로 보수적으로 예산을 잡으며 실제 JS 힙/GPU 사용량과는 다르다.

## 재현

```sh
npm run typecheck
npm run lint
npm test
npm run build
npx playwright test --headed --workers=2
npx tsx scripts/verify-building-samples.ts
# 실제 데이터 시각/성능 검증: 셸에 NEXT_PUBLIC_VWORLD_KEY를 안전하게 제공한 뒤 실행
LIVE_BUILDINGS=1 npx playwright test e2e/city-buildings-live.spec.ts --headed --workers=1
```

실제 데이터 테스트는 기본 회귀 실행에서는 건너뛰며, 실제 키를 설정한 별도 실행에서 확인한다. `source-samples.jsonl`에 14개 시군과 선유도의 실제 응답 요약을 기록했다. 김제 표본 1,211동은 두 페이지를 거쳐 처리됐다. 이는 표본이며 전북 전체의 높이 충실도를 나타내지 않는다.

## 시각·성능 증거 (2026-09-22)

`live-*.png`: 전북 전체, 전주, 군산, 진안, 선유도, 모바일 크기 화면. `live-building-metrics.json`: 10회 이동의 타일 수, 데이터 추정 크기, deck.gl GPU 메모리 집계와 프레임 표본.

Apple M4 / ANGLE Metal / Chromium 창 모드에서 2초 연속 이동 rAF 표본은 PC 60.44fps, 모바일 크기 60.42fps였다. 10회 지역 이동 후 캐시는 61타일, 약 38.1MiB였고 GPU 집계는 약 45.1MiB였다. 초기 headless 측정은 약 5fps였으며 실제 GPU 창 모드와 차이가 컸다. 모바일 크기는 같은 Mac의 에뮬레이션이며 실제 휴대전화 성능 인증은 아니다. GPU 메모리는 deck.gl 집계로 브라우저 전체 메모리를 뜻하지 않으며 장시간 누수 부재까지 증명하지 않는다.


## 검증 및 배포 기록

서버가 건물을 받던 2026-09-22의 기록이다.

- 전체 단위/컴포넌트/데이터 회귀 737개, 브라우저 회귀 32개. 실제 데이터 테스트 2개는 별도 실행하여 통과했다.
- 학교 선택 줌 16, 최대 줌 18, 5px/11px 고정, 실제 건물 위 학교 picking, 두 교육문제의 alpha 38(약 15%), URL/저장 설정/뒤로가기, 요청 취소 및 타일 재사용을 검증했다.
- 서울 미리보기 API `/api/buildings/v1/16/55914/25774`: 680동, complete=true, 첫 요청 MISS → 다음 요청 HIT(age 33), 동일 조회 시각/내용. 실패 응답은 502 + no-store + MISS였다.
- 운영 smoke 테스트는 `DEPLOYMENT_URL=https://jb-edu-map.vercel.app npx playwright test e2e/deployed-city.spec.ts --headed --workers=1`로 재현한다.

운영 배포 완료: https://jb-edu-map.vercel.app (구현 커밋 `1071d8c`, 2026-09-22). 운영 브라우저 smoke 1개가 통과했으며 학교 선택, 두 교육문제, 입체/평면 및 모바일 컨트롤을 실제 API와 함께 확인했다. `deployed-city-*.png`는 요청 완료 후 캡처한 운영 화면이다. 운영 김제 타일도 1,211동 / complete=true / MISS → HIT(age 1)로 확인했다. 지표 전환 중 타일 요청 증가 없이 alpha 64↔38 갱신, 급격한 축소 시 추가 건물 요청 0건도 회귀 테스트로 확인했다.
