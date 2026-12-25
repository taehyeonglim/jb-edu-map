# 전북교육지도

[![CI](https://github.com/taehyeonglim/jb-edu-map/actions/workflows/ci.yml/badge.svg)](https://github.com/taehyeonglim/jb-edu-map/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

전북의 학생 165,958명이 학교마다 빛으로 서 있는 지도입니다. 2022년부터 2026년까지의 조사 5개를 재생하고, 학교와 지표를 찾고, 두 시군을 비교해 자료로 저장할 수 있습니다. 교사·교육행정 담당자의 현황 파악과 회의·보고 자료 활용을 돕는 오픈소스이며, 지역 profile을 바꾸면 다른 시도로 확장할 수 있습니다.

**[서비스 열기](https://jb-edu-map.vercel.app)** · [변경 기록](CHANGELOG.md) · [운영 안내](docs/OPERATIONS.md) · [기여 안내](CONTRIBUTING.md)

> 아래는 저장소의 현재 구현 안내입니다. 서비스에 반영된 범위는 변경 기록의 릴리스 상태를 확인하세요.

![학교마다 학생 수만큼 빛이 쌓인 입체 전북 지도](docs/screenshots/light-desktop.webp)

| 이야기 | 찾기 | 휴대폰 |
| --- | --- | --- |
| <img src="docs/screenshots/light-story.webp" alt="초1과 고3의 학생 수를 비교하는 이야기 장면" width="420" /> | <img src="docs/screenshots/light-finder.webp" alt="초성으로 학교를 찾는 찾기 창" width="420" /> | <img src="docs/screenshots/light-mobile.webp" alt="휴대폰의 첫 화면" width="130" /> |

## 무엇을 할 수 있나요?

| 작업 | 사용 방법 |
| --- | --- |
| 찾기 | `찾기` 버튼이나 `⌘K`(Windows는 `Ctrl+K`)로 학교·시군·지표·교육문제·동작을 한 번에 검색. 초성으로도 찾음(`ㅈㅈㅊㄷ` → 전주초등학교) |
| 연도 바꿔 보기 | 지도 아래 연도 막대에서 2022~2026년 중 하나를 고르거나 `재생`. 지도·전북 현황·학교 목록·시군 통계·CSV가 함께 그 해로 바뀜 |
| 이야기로 보기 | 위쪽 `이야기`. 전체 학생, 학생이 모인 시군, 조사 5개의 변화, 소규모학교, 초1과 고3, 우리 학교를 여섯 장면으로 보여줌. 전체 화면으로 발표 가능 |
| 학교 목록에서 고르기 | `학교·통계 → 학교 탐색`에서 학교명·시군·학교급으로 추리기. 학교를 누르면 지도 위에 상세정보 표시 |
| 학년별 학생수 | `학생수` 지표의 `시군 통계`에서 고3~초1 12개 학년을 2022년과 비교 |
| 두 시군 비교 | `시군 통계`에서 기준 지역과 비교 지역 선택. 18개 지표의 값·차이·기준일과 선택 지표의 두 지역 추이 확인 |
| 교육문제 탐색 | `교육문제`에서 작은학교, 지역 변화, 특수교육, 폐교 활용 등 10개 질문 탐색 |
| 지도 저장 | `저장`에서 지금 보는 지도를 PNG로, 연도별 변화를 영상으로 저장. 제목·기준일·출처가 그림 안에 들어감 |
| 자료 저장 | `검색 결과 CSV 저장` 또는 `비교표 CSV 저장`. 기준일·출처·적용 조건을 함께 저장 |
| 공유 | 패널의 `링크 복사`로 학교명·학교급·지역·지표·연도·비교 지역을 그대로 공유. 학교와 시군에는 각각 글로 된 페이지(`페이지로 보기`)가 있어 검색과 메신저 공유에 쓸 수 있음 |
| 지도에게 묻기 | 질문하면 이 앱의 자료를 찾아 문장으로 답하고 지도를 움직임. 근거 표와 기준일을 함께 표시. 배포할 때 [Claude API 키를 넣은 경우](docs/OPERATIONS.md#지도에게-묻기)에만 버튼이 나타남 |
| 오프라인 | 한 번 연 뒤에는 연결이 끊겨도 자료 전체를 볼 수 있음. 휴대폰에서는 홈 화면에 추가 가능 |

## 지도 읽는 법

- **빛:** 학생수·교원수처럼 사람을 세는 지표에서 빛 하나는 한 사람입니다. 빛은 학교 위치에 쌓이며, 거주지나 통학권을 뜻하지 않습니다.
- **기둥:** 학급당 학생수처럼 학교마다 값이 있는 지표는 기둥 하나로 보여줍니다. 빛과 기둥의 높이는 0부터 값에 정비례합니다.
- **시군 판:** 비율·증감처럼 시군별 값만 있는 지표는 시군의 색으로 보여줍니다. 학교의 수치로 해석하지 않도록 학교 위치는 `학교 위치 보기`로 따로 켭니다.
- **연도 비교:** 높이와 색 구간은 2022~2026년 전체를 기준으로 고정되어 해마다의 증감을 그대로 비교할 수 있습니다. 학생수에서는 2022년보다 꺼진 빛과 켜진 빛을 나눠 적습니다.
- **지형:** 산은 음영으로만 그리며, 시군을 확대하면 더 자세해집니다. 빛과 기둥은 산 높이와 관계없이 같은 바닥에서 시작합니다.

가까이 확대하면 도로 지도와 건물로 이어집니다. 지도 설정에서 평면 지도, 원통·점 표현도 고를 수 있습니다. 그래픽 장치가 없는 컴퓨터에서는 빛 대신 점과 밀도로 표시하고, WebGL을 쓸 수 없거나 지도에 오류가 생기면 학교 상세를 포함한 표 화면을 제공합니다. 기기에서 동작 줄이기를 켜면 움직임 없이 바로 바뀝니다. 만든 방법은 [빛 화면 설계](docs/light-map/README.md)에 있습니다.

## 수치를 볼 때

- 해마다 조사한 값이 없는 지표(학생수 증감률, 폐교 지표 3개)와 교육문제에서는 연도를 바꿀 수 없으며 연도 막대에 그 이유와 기준일을 표시합니다.
- 이름을 바꾸거나 옮기거나 문을 닫은 학교는 한 학교로 이어서 보여줍니다. 옛 위치의 좌표 자료가 없으면 읍면동 중심에 두고 `위치 근사`로 구분합니다.
- 비교표의 차이는 **기준 지역 − 비교 지역**입니다. 비율 차이는 `%p`로 표시하고 결측값은 계산하지 않습니다. 추이는 빈 연도를 연결하거나 한 해의 자료로 만들지 않습니다.
- 학교 목록은 50개씩 추가 표시하지만 지도와 CSV에는 검색 결과 전체를 사용합니다. 학교명·학교급 검색은 학교 목록과 학교 지도에 적용되며 시군 통계는 해당 지표의 전체 집계입니다.
- 차트의 세로축이 0에서 시작하지 않으면 `세로축 확대`를 표시합니다. 연도를 누르면 지도도 그 해로 바뀝니다.
- CSV는 한글 Excel에서 바로 열립니다(UTF-8 BOM). 결측값은 빈 값과 자료 상태로 구분하고 문자형 수식의 실행을 막습니다.
- 공유 링크는 탐색 조건과 연도를 복원하며 카메라 위치와 스크롤은 저장하지 않습니다.
- 예측이나 전망은 싣지 않습니다. 질문에 대한 답도 조회한 자료에 있는 숫자만 쓰는지 검사한 뒤에 표시합니다.

## 빠른 시작

Node.js **22.x**, npm **10 이상**이 필요합니다.

```bash
git clone https://github.com/taehyeonglim/jb-edu-map.git
cd jb-edu-map
nvm use
npm ci
npm run dev
```

[로컬 화면 열기](http://localhost:3000). 저장소에 포함된 `public/data/`만으로 학교·경계·통계 탐색이 동작합니다. 원천 파일 다운로드나 데이터 재생성은 처음 실행할 때 필요하지 않습니다.

배경지도와 근접 건물은 선택 기능입니다.

```bash
cp .env.example .env.local
```

- `NEXT_PUBLIC_VWORLD_KEY`: 브라우저가 배경지도와 근접 건물을 받을 때 쓰는 VWorld 키. 없으면 경계·학교·통계를 표시합니다.
- `NEXT_PUBLIC_SITE_URL`: 배포 시 실제 공개 주소. 예시 파일의 localhost를 배포 주소로 변경합니다. 건물을 요청할 때 VWorld에도 보내므로 키에 등록한 주소와 같아야 합니다.
- `NEXT_PUBLIC_EDU_MAP_PROFILE`: 지역 profile, 기본 `jeonbuk`.
- `ANTHROPIC_API_KEY`: `지도에게 묻기`를 켤 때만 넣는 서버용 키. 없으면 버튼이 나타나지 않습니다. 질문할 때마다 비용이 듭니다.

건물 활성화·지도 효과·오프라인 저장 등 전체 설정과 Vercel 배포 방법은 [운영 안내](docs/OPERATIONS.md)에 있습니다. 공개 환경변수는 빌드 시 반영되므로 변경 후 재빌드합니다. 실제 키를 커밋하지 마세요.

## 개발과 검증

Next.js App Router, React, TypeScript를 사용합니다. 지도의 조작과 글자는 deck.gl이, 그 아래의 땅과 빛은 three.js(WebGPU, 안 되면 WebGL2)가 그립니다. 주소 상태는 nuqs, 찾기는 cmdk와 es-hangul, 오프라인 저장은 Serwist, 질문은 Claude API가 맡습니다. 정확한 의존성 버전은 [package.json](package.json)과 lockfile을 기준으로 합니다.

| 명령 | 용도 |
| --- | --- |
| `npm run dev` | 개발 서버 |
| `npm run build` / `npm start` | 프로덕션 빌드 / 실행 |
| `npm run typecheck` / `npm run lint` | 타입 / 코드 검사 |
| `npm test` / `npm run test:watch` | 단위·컴포넌트 테스트 |
| `npx playwright install chromium` | E2E 브라우저 설치 |
| `npm run e2e -- --workers=1` | 외부 지도 API를 대체한 기본 브라우저 검증 |
| `npm run docs:check` | 주요 문서의 로컬 링크·이미지 검사 |
| `npm run data:validate` | 생성 데이터 검증 |
| `npm run data:build` | 원천 자료로 전체 데이터 재생성 |
| `npm run data:issues` | 교육문제 자료 생성 |
| `npm run data:world` | 입체 지형 자료 생성 |
| `node scripts/build-province-picture.mjs <주소>` | 공유 미리보기와 학교·시군 페이지에 쓰는 사진 촬영 |
| `node scripts/check-ask.mjs <주소>` | 답을 아는 질문 20개로 `지도에게 묻기` 확인(실제 비용이 듦) |
| `npm run social:build` | 아이콘 생성 |
| `npm run perf:measure` | 실행 중인 서버의 탐색 성능 측정 |

GitHub Actions는 push·PR마다 문서·데이터·타입·lint·단위 테스트·빌드와 기본 E2E를 검사합니다. 실제 VWorld 건물과 배포 주소는 **External verification** 수동 워크플로로 검증합니다. 실행 조건과 제한은 [운영 안내](docs/OPERATIONS.md), 검증 결과는 [업그레이드 검증 기록](docs/UPGRADE_VALIDATION.md)과 [전체 검수 기록](docs/FULL_REVIEW.md)을 참고하세요.

## 데이터와 해석

- **KESS 교육기본통계**: 한국교육개발원 교육통계서비스의 학교별 학생·학급·교원 등 통계. 지표별 기준일은 화면과 CSV에 표시합니다. 2022~2026년 매년 4월 1일 조사 5개를 담았습니다. 학년별 인원은 시군·전북 합계로만 제공하고 학교별 학년 인원은 저장소와 앱에 넣지 않습니다. 신입생 수는 학교별로 보여주며, 초등학교에서는 1학년 인원과 거의 같습니다. 특수학교는 원자료에 학년 구분이 없어 학년 그림에서 빠집니다.
- **한국교육시설안전원 초중등학교위치 표준데이터**: 학교 위치의 기본 출처. 특수학교 위치는 공식 안내로 보완하며 출처·확인일을 표시합니다. 좌표 없는 학교도 목록과 집계에 남깁니다.
- **전북특별자치도교육청 폐교재산 현황**: 수록된 폐교재산과 활용 상태. 모든 폐교의 역사 전체를 뜻하지 않습니다.
- **[vuski/admdongkor](https://github.com/vuski/admdongkor)**: 통계청 SGIS 기반 경계, CC BY 4.0. 이 프로젝트는 경계를 단순화·가공하여 시군·인접 지역·읍면동 GeoJSON으로 배포하고 앱에도 출처를 표시합니다.
- **VWorld 오픈API**: 배경지도와 근접 건물. 지도에 출처를 표시합니다.
- **[Terrain Tiles](https://registry.opendata.aws/terrain-tiles)**: 입체 지형의 음영에만 쓰는 고도 자료(2026-12-23과 24일에 내려받음, 경사와 높이를 가공). 기둥은 산 높이와 관계없이 같은 바닥에서 시작합니다. 원자료 표기: Mapzen. United States 3DEP (formerly NED) and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey. Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration.
- **교육문제 자료**: 행정안전부 지정 현황, 전북교육청 공식 기관·사업 명단, 지역아동센터 자료 등. [교육 자원 안내](docs/ISSUE_RESOURCES.md)에 범위와 기준일을 기록합니다.

공식 인구감소지역 지정은 미래 소멸 예측이 아닙니다. 소규모학교 기준은 앱의 탐색 기준이며 통폐합 예정·정책 효과·서비스 충분성을 수치만으로 판정하지 않습니다. 결측값과 0을 구분하고 정책 문서 발행일, 통계 기준일, 공식 자료 확인일을 구별합니다.

원자료와 생성 데이터에는 각 출처의 이용 조건이 적용됩니다. 원천 파일은 저장소에 포함하지 않습니다. 소스 코드는 [MIT 라이선스](LICENSE)입니다. 원천 `.xlsx` 파서는 데이터 파이프라인 전용이며 브라우저 코드와 분리되어 있습니다.

## 다른 지역과 후속 개발

```bash
npm run data:build -- --profile=<지역ID>
NEXT_PUBLIC_EDU_MAP_PROFILE=<지역ID> npm run dev
```

새 지역의 profile 등록·원천 입력·출처·보정 규칙은 [지역 profile 안내](docs/REGION_PROFILE.md)를 따릅니다. 상세 표현 원칙은 [빛 화면](docs/light-map/README.md), [교육현황 지도](docs/education-city/README.md), [학교 차트](docs/school-chart/README.md), [건물 지도](docs/city-buildings/README.md)에 있습니다.

학교 비교·관심 목록, 새 지역·지표는 [후속 로드맵](docs/ROADMAP.md)의 후보입니다. 다문화(이주배경) 학생 지표는 시군 단위 공개 자료 확보가 필요해 현재 포함하지 않습니다.
