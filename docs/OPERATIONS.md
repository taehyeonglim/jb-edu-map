# 개발·배포·데이터 운영

[프로젝트 소개로 돌아가기](../README.md)

## 실행 환경

Node.js 22.x와 npm 10 이상을 사용합니다. `.nvmrc`가 22를 지정합니다. 개발 서버는 `npm run dev`, 배포 빌드는 `npm run build`와 `npm start`입니다. 기본 화면은 저장소의 정적 데이터를 읽으며 원자료나 API 키를 요구하지 않습니다.

## 환경변수

`.env.example`을 `.env.local`로 복사하고 필요한 값만 채웁니다. 예시 파일에 없는 변수는 아래 표를 보고 직접 추가합니다. 실제 키를 커밋하지 않습니다.

| 변수 | 용도 | 기본값 / 미설정 시 동작 |
| --- | --- | --- |
| `NEXT_PUBLIC_VWORLD_KEY` | 브라우저가 배경지도와 건물을 받을 때 쓰는 VWorld 키 | 도로 지도와 건물 없이 경계·학교·통계 표시 |
| `NEXT_PUBLIC_BUILDINGS_ENABLED` | 화면 건물 레이어 활성화 | `false`이면 건물 요청 안 함 |
| `NEXT_PUBLIC_SITE_URL` | 공유 미리보기의 공개 주소. 건물을 요청할 때 VWorld에도 보내므로 키에 등록한 주소와 같아야 함 | `https://jb-edu-map.vercel.app` |
| `NEXT_PUBLIC_EDU_MAP_PROFILE` | 화면 지역 profile | `jeonbuk` |
| `EDU_MAP_PROFILE` | 파이프라인 지역 profile | 공개 profile 변수 또는 `jeonbuk`; `--profile` 우선 |
| `NEXT_PUBLIC_MAP_FX` | 빛 화면과 지도 부가 효과 | `off`이면 빛 화면 대신 이전 입체 지도 |
| `NEXT_PUBLIC_OFFLINE` | 오프라인 저장본 | `off`이면 저장하지 않고, 이미 저장된 것도 다음 방문 때 지움 |
| `ANTHROPIC_API_KEY` | `지도에게 묻기`의 서버용 Claude API 키 | 없으면 버튼이 나타나지 않고 `/api/ask`는 404 |
| `ASK_MODEL` | 질문에 답하는 모델 | `claude-opus-5-6` |
| `ASK_EFFORT` | 답하기 전에 생각하는 정도(`low`, `medium`, `high`, `xhigh`, `max`) | `medium` |

`NEXT_PUBLIC_*` 값은 빌드 시 브라우저 코드에 들어갑니다. Claude API 키에는 이 접두사를 붙이지 않습니다. 공개 설정을 변경했다면 재빌드합니다. `ANTHROPIC_API_KEY`도 넣거나 뺀 뒤에 재빌드해야 버튼이 나타나거나 사라집니다. 첫 페이지를 빌드할 때 만들기 때문입니다. `NEXT_PUBLIC_E2E`는 Playwright 전용이며 배포 환경에는 설정하지 않습니다.

## 배포 (Vercel)

1. Vercel 대시보드에서 "Add New Project" → 이 저장소(GitHub)를 import 합니다.
2. 빌드 설정은 기본값을 그대로 씁니다 — Framework Preset이 자동으로 "Next.js"로 인식되고, Build Command(`next build` = `npm run build`)·Output Directory·Install Command(`npm ci`) 모두 손댈 필요가 없습니다. Node.js 버전은 Vercel이 `package.json`의 `engines.node`(프로젝트 설정에서도 지정 가능)를 기준으로 선택합니다 — `.nvmrc`는 로컬 `nvm use` 전용이며 Vercel은 이를 읽지 않습니다.
3. 배경 도로지도와 건물을 표시하려면 `NEXT_PUBLIC_VWORLD_KEY`를 설정합니다. 키가 없어도 학교·경계·통계 기능은 동작합니다. 지표·경계·학교 데이터는 저장소의 `public/data/` 정적 파일을 사용합니다. 입체 지도가 기본이며 지도 설정에서 평면 지도도 선택할 수 있습니다.
   - 발급: [브이월드 오픈API](https://www.vworld.kr/dev/v4dv_openapireferrer_s001.do)에서 무료로 키를 발급받고, 사용할 배포 도메인(예: `xxx.vercel.app`, 커스텀 도메인)을 인증키 관리에 등록합니다.
   - Vercel 프로젝트 설정 → Environment Variables 에 `NEXT_PUBLIC_VWORLD_KEY`를 추가합니다(Production/Preview 모두 필요하면 각각 등록). `vercel env add NEXT_PUBLIC_VWORLD_KEY production` 로도 등록할 수 있습니다.
   - 로컬 개발은 `.env.local`(`.gitignore`됨 — 커밋되지 않음)에 같은 키를 넣으면 됩니다.
   - 잘못되었거나 도메인이 등록되지 않은 키는 지도에서 조용히 실패합니다(타일이 안 보일 뿐, 에러가 뜨지 않음) — 브이월드는 잘못된 키에도 200 응답(XML 에러 본문)을 주기 때문입니다. 화면을 직접 확인해 키가 유효한지 판단하세요.
   - (`NEXT_PUBLIC_E2E` 는 Playwright e2e 전용으로 `playwright.config.ts` 가 테스트 실행 시에만 주입하며, 배포본에는 전혀 관여하지 않습니다.)
4. Deploy를 누르면 끝입니다. 이후 `main`(또는 배포 대상 브랜치)에 푸시할 때마다 Vercel이 자동으로 재배포합니다.
5. 데이터를 갱신했다면(아래 "데이터 갱신 절차" 참고) 재빌드된 `public/data/**` 를 포함한 커밋을 푸시하는 것만으로 배포본에도 반영됩니다 — 별도의 배포 시점 데이터 빌드 단계는 없습니다(파이프라인은 로컬/CI에서 미리 실행해 결과 JSON을 커밋하는 방식).

### 되돌리기

운영에 문제가 생기면 Vercel의 [Instant Rollback](https://vercel.com/docs/instant-rollback)으로 앞의 운영 배포로 돌아갑니다. 다시 빌드하지 않고 그 배포로 옮겨 갑니다.

- Hobby 요금제에서는 바로 앞의 운영 배포로만 돌아갈 수 있습니다. 그래서 큰 변경을 합친 뒤에는 운영 주소에서 지도와 건물을 확인할 때까지 `main`에 다른 것을 올리지 않습니다. 하나 더 배포하면 이 방법으로는 합치기 전 버전에 돌아갈 수 없습니다.
- 되돌린 뒤에는 `main`에 푸시해도 운영에 자동으로 올라가지 않습니다. 고친 배포를 Vercel에서 직접 운영으로 올리면(Promote) 자동 배포가 다시 켜집니다.
- 연결된 동안에는 새 버전의 오프라인 저장본이 있는 브라우저에서도 바로 옛 화면이 나옵니다. 서버에 닿지 못할 때만 새 버전의 저장본이 열리고, 다시 연결되면 옛 화면으로 돌아옵니다. 로컬에서 같은 주소의 서버를 `b59a6aa`로 바꿔 Chromium, Firefox, WebKit으로 확인했습니다. Vercel의 되돌리기 자체는 눌러 보지 않았습니다.
- `NEXT_PUBLIC_OFFLINE=off`는 새로 배포해야 적용되므로, 되돌린 배포에서는 저장본이 지워지지 않습니다.
- `b59a6aa`(2026년 10월)와 그 전의 코드를 새로 배포하는 방식으로는 되돌리지 않습니다. 그 코드는 서버가 건물을 받는데, 2026-12-24에 새로 만든 배포는 VWorld가 서버의 연결을 거절했습니다([확인한 내용](UPGRADE_VALIDATION.md#건물을-받는-방법을-바꾼-이유)).

## 지도에게 묻기

질문을 Claude에게 보내고, 이 앱의 자료를 조회한 표와 함께 답을 보여주는 기능입니다. 키가 없으면 없는 기능으로 취급하므로 켜지 않아도 됩니다.

**켜기**

1. [Claude Console](https://platform.claude.com)에서 이 서비스만 쓰는 workspace를 만들고 **월 지출 한도**를 정합니다. 앱의 횟수 제한(방문자마다 10분에 20번, 전체 60번)은 서버 하나의 기억에 의존하는 느슨한 장치입니다. 실제 상한은 이 월 한도입니다.
2. 그 workspace에서 API 키를 만들어 Vercel의 환경변수 `ANTHROPIC_API_KEY`에 넣고 재배포합니다.
3. 배포한 주소에서 답을 아는 질문 20개를 확인합니다. 실제 질문을 보내므로 약 1달러가 듭니다. 횟수 제한에 걸리지 않도록 직전에 질문하지 않은 상태에서 실행합니다.

   ```bash
   node scripts/check-ask.mjs https://<배포 주소>
   ```

**비용:** 기본 모델(Claude Opus 5.6)은 질문 하나에 평균 약 5센트로 추정합니다. 상한은 아닙니다. 질문 하나가 요청 7번, 요청마다 출력 8,000토큰까지 쓸 수 있어 넓은 질문은 더 비쌉니다. 총액을 막는 것은 위의 월 지출 한도뿐입니다. `ASK_MODEL=claude-haiku-5-5`로 바꾸면 훨씬 싸지만 답의 질이 달라지므로 위 확인을 다시 합니다.

**개인정보:** 질문, 앞의 문답 3개, 지도에서 고른 지표·시군·학교는 Anthropic으로 전송되며, 기본 모델의 보관 기간은 30일입니다. 질문 창에 이 내용과 개인정보를 쓰지 말라는 안내가 나옵니다. 이 앱은 질문을 저장하지 않습니다. 서버 로그의 `ask` 줄에는 결과, 요청 횟수, 토큰 수, 걸린 시간만 남습니다.

**답이 나가지 않을 때:** 로그의 `ended`를 봅니다.

| `ended` | 뜻 |
| --- | --- |
| `answered` | 답이 나감 |
| `unproven` | 답의 숫자가 조회한 표와 두 번 맞지 않아 표만 표시 |
| `refused` | Claude가 답하지 않음 |
| `spent` | workspace의 지출 한도에 닿음 |
| `busy` | Claude API가 붐비거나 55초 동안 한 번도 답하지 않음 |
| `late` | 조회는 했지만 55초 안에 답을 마치지 못함 |
| `broken` | 그 밖의 오류. 이유는 같은 줄의 `error` |
| `left` | 방문자가 답을 기다리지 않고 떠남 |

**끄기:** `ANTHROPIC_API_KEY`를 지우고 재배포합니다. 급하면 Console에서 키를 비활성화합니다.

## 오프라인 저장본

지도가 뜨고 5초 뒤에 화면·코드·자료를 한 벌로 저장합니다(내려받기 기준 약 1.7MB, 배포할 때마다 다시). 브라우저의 데이터 절약 모드에서는 저장하지 않습니다. 인터넷이 되면 언제나 새 자료를 먼저 쓰므로, 저장본 때문에 옛 수치가 보이는 일은 연결이 끊겼을 때만 생기며 그때는 화면에 표시합니다.

- VWorld 배경지도와 건물은 약관이 저장을 금지하므로 담지 않습니다.
- 가까이 볼 때 쓰는 자세한 지형(759KB)도 담지 않습니다. 연결이 끊긴 동안 확대하면 지형이 조금 흐릴 뿐입니다.
- 새 배포본의 저장본은 이전 화면을 모두 닫은 다음 방문부터 쓰입니다.
- 문제가 생기면 `NEXT_PUBLIC_OFFLINE=off`로 재배포합니다. 지도나 학교·시군 페이지 가운데 하나만 열어도 그 기기의 저장본이 지워집니다.
- 로컬 주소에서는 저장하지 않습니다(E2E 빌드 제외).
- 저장할 스크립트를 하나도 찾지 못하면 빌드가 `The offline copy has no scripts`로 실패합니다. Next.js가 파일을 두는 폴더를 바꾼 경우이므로 `src/lib/offline/files.ts`를 새 폴더에 맞춥니다.

## 공유 미리보기

카카오톡 등에 보이는 1200×630 이미지는 빛 화면을 찍은 사진(`src/components/sheet/province/province.jpg`) 위에 제목과 학생 수를 얹어 만듭니다. 지도 전체는 `src/app/opengraph-image.tsx`, 학교와 시군은 각 페이지 폴더의 `opengraph-image.tsx`가 만들며, 학교와 시군의 이미지는 처음 요청받을 때 만들어 보관합니다. 글꼴은 만들 때 Google Fonts에서 받습니다. 받지 못하면 글자 없는 사진이 나갑니다.

자료를 갱신했다면 사진도 다시 찍습니다. 옛 조사의 사진이면 `tests/unit/sheet/picture.test.ts`가 실패합니다. 그래픽 장치가 있는 컴퓨터가 필요합니다.

```bash
NEXT_PUBLIC_E2E=1 npm run build && npm run start -- -p 3100
# 별도 터미널
node scripts/build-province-picture.mjs http://localhost:3100
```

이미 공유된 게시물의 미리보기는 해당 플랫폼의 캐시 갱신이 필요할 수 있습니다. `public/social-preview-v2.png`는 예전에 공유된 게시물이 가리킬 수 있어 남겨 두었습니다([제작 기록](social-preview-v2.prompt.txt)).

다른 지역으로 배포할 때는 `NEXT_PUBLIC_SITE_URL`을 해당 공개 주소로 설정하고, 위 스크립트의 카메라 위치(`MIDDLE`)를 그 지역에 맞춰 사진을 찍습니다. 아이콘은 `SOCIAL_PROVINCE_NAME`, `SOCIAL_SHORT_NAME`, `SOCIAL_SITE_HOST`를 지정해 `npm run social:build`로 만듭니다. 이 명령이 함께 만드는 `public/social-preview.png`는 쓰지 않습니다.

## 데이터 갱신 절차

1. **원천 파일을 `data/raw/` 에 새로 받습니다.** 이 저장소의 파이프라인은 소스 파일의 **기준일자를 파일명에서 직접 읽습니다** — 임의로 "오늘 날짜"를 쓰지 않습니다(`scripts/pipeline/sources.ts`의 `referenceDateFromFilename` 참고):
   - 학교 위치: `한국교육시설안전원_초중등학교위치_YYYYMMDD.csv` (예: `..._20260320.csv` → 기준일 2026-03-20). 파일이 없거나 이 규칙에 맞지 않으면 `data:schools` 가 예상 파일명을 알려주며 실패합니다.
   - 폐교재산 현황: `전북특별자치도교육청_폐교재산 현황_YYYYMMDD.csv` — 마찬가지로 파일명 끝의 날짜가 기준일자입니다.
   - 행정구역 경계: `data/raw/admdongkor-ver20260701.geojson` — 파일명의 `verYYYYMMDD` 가 기준일자입니다. 새 버전을 받으면 `scripts/pipeline/sources.ts`의 `BOUNDARY_SOURCE.url`(vuski/admdongkor의 새 `verYYYYMMDD` 태그)도 함께 갱신해야 합니다.
   - KESS 교육기본통계: `kess-<연도>.xlsx` (예: `kess-2026.xlsx`) — 파일명이 아니라 파일 내용에서 기준일자를 읽습니다(`npm run data:kess` 실행 로그의 `referenceDate=...` 로 확인 가능). `data:kess`가 `data/raw/`에 없는 연도 파일을 자동으로 내려받으려 시도합니다.
2. **`npm run data:build` 를 실행합니다.** `regions → emd → kess → schools → history → world → indicators → issues → charset → validate` 순으로 전체 파이프라인이 돌고, 마지막 `data:validate` 단계가 실패하면(학교수/학생수/교원수 공식치 대비 오차, 좌표-시군 정합성, 매칭률 100% 등) 0이 아닌 종료 코드와 함께 무엇이 틀렸는지 표로 보여줍니다 — 이 단계를 통과하지 못한 데이터는 커밋하지 않습니다.
3. **`git status`/`git diff public/data/` 로 실제 변경 내용을 확인합니다.** `public/data/manifest.json`의 `builtAt` 필드는 실행할 때마다 항상 바뀌므로, 그 외 내용이 정말 달라졌는지(지표 값, 연도, 학교 수 등) 확인한 뒤 커밋하세요. `builtAt`만 바뀌고 나머지가 동일하다면(원천 데이터가 그대로인 재실행 등) 그 변경은 커밋하지 않아도 됩니다.
   - 새 연도의 조사를 더했다면 `history` 단계가 이름이 바뀌거나 옮기거나 문을 닫은 학교를 찾아 멈추고 목록을 보여줍니다. 공식 출처를 확인해 `scripts/pipeline/school-lineage.ts`에 근거와 함께 적은 뒤 다시 실행합니다.
4. **화면 쪽을 맞춥니다.** [공유 미리보기](#공유-미리보기)의 사진을 다시 찍습니다. 새 지표를 더했다면 `src/lib/ask/data.ts`에도 자료 파일을 한 줄 추가합니다(빠지면 `tests/unit/ask/data.test.ts`가 실패). `지도에게 묻기`를 쓴다면 `scripts/check-ask.mjs`의 정답을 새 조사로 고칩니다.
5. `public/data/**`, `public/world/**`(그리고 필요 시 `data/interim/**`, `data/manual/label-offsets.json` 처럼 수동으로 조정한 파일)를 커밋합니다. `data/raw/**` 는 원천 파일이라 `.gitignore` 로 제외되어 있으니 커밋하지 않습니다.

`data:schools`(및 전체 `data:build`)는 `data/raw/`에서 `한국교육시설안전원_초중등학교위치_` 로 시작하는 CSV 파일을 찾습니다. 수동 매칭 보정은 `data/manual/school-aliases.json`(`"KESS 학교명|시군코드": "위치 CSV 학교ID"`)에 근거(주소 일치 등)가 있는 경우에만 추가합니다. 시군 라벨이 겹쳐 보이는 경우의 픽셀 보정값은 `data/manual/label-offsets.json`(`{ "지역코드": [dx, dy] }`)에 있으며, `data:regions` 가 이를 읽어(1px ≈ 250m, `build-regions.ts`의 `LABEL_OFFSET_METERS_PER_PX`) `regions.geojson`의 `properties.labelPoint` 자체를 지리적으로 옮깁니다 — CollisionFilterExtension의 충돌 가시성 판정이 라벨의 원래(오프셋 미반영) 앵커 좌표를 쓰기 때문에, 렌더 타임 픽셀 오프셋 대신 빌드 타임에 앵커를 옮겨야 라벨이 항상 보입니다.


## 데이터 갱신 검토표

- 원천 파일의 실제 기준일·게시일·확인일을 구분하고 파일명과 출처 URL을 확인합니다.
- 학교 수·학생 수·교원 수 등 공식 집계와 대조하고, 신규·폐교·명칭 변경의 원인을 기록합니다.
- 결측값은 0으로 바꾸지 않습니다. 학교 식별자·좌표 없는 학교 수·지역 불일치 경고·매칭률을 검토합니다.
- `npm run data:validate`를 통과한 뒤 `git diff -- public/data data/interim`으로 값·범위·연도를 확인합니다.
- `manifest.builtAt`만 바뀌는 재생성은 실질적인 데이터 갱신으로 기록하지 않습니다.
- 학교 자료와 교육문제 자료를 함께 생성하고 검증합니다. 원자료는 저장소에 넣지 않습니다.
- 데이터 갱신 내역은 [변경 기록](../CHANGELOG.md)에 기능 변경과 구분해 남깁니다.

## 검증과 장애 확인

```bash
npm run docs:check
npm run data:validate
npm run typecheck
npm run lint
npm test
npm run build
npx playwright install chromium
npm run e2e -- --workers=1
```

일반 CI는 VWorld의 배경지도와 건물 응답을 fixture로 대체합니다. 데이터 요청 실패 후 재시도, WebGL 미지원·실행 중 손실, 표 대체 화면의 학교 상세, 건물 요청 실패 후 재시도를 포함합니다.

Chromium·Firefox·WebKit의 선택 검사 설정은 `playwright.cross-browser.config.ts`입니다. 브라우저 설치와 대상 시나리오를 포함한 재현 명령은 [전체 검수 기록](FULL_REVIEW.md)에 있습니다. 기본 자료와 교육문제 자료는 앱을 열 때 조건부 재검증하므로 이전 배포의 브라우저 캐시와 새 자료가 섞이지 않도록 합니다.

실제 VWorld와 배포 주소 검사는 GitHub Actions의 **External verification**을 수동 실행합니다. `live-local`은 저장소 secret `NEXT_PUBLIC_VWORLD_KEY`를 사용합니다. `deployment`는 이미 배포된 사이트의 URL을 입력합니다. 이 워크플로는 사이트를 배포하지 않습니다.

로컬에서 실제 건물을 검증하려면 환경변수를 불러온 뒤 `LIVE_BUILDINGS=1 npm run e2e -- e2e/city-buildings-live.spec.ts --workers=1`을 실행합니다. 배포 주소 검사는 `DEPLOYMENT_URL=https://example.com npm run e2e -- 'e2e/deployed-.*.spec.ts' --workers=1`로 실행합니다. 키는 명령 기록에 직접 넣지 않습니다.

장애별 확인:

- 빛 화면이 나타나지 않고 점이나 밀도 지도가 보이면 그 브라우저의 하드웨어 가속이 꺼져 있는지 확인합니다. 브라우저 콘솔의 `city scene unavailable`은 자료나 그래픽 장치의 오류입니다.
- 확대해도 도로 지도가 나오지 않으면 VWorld 도메인 등록과 키를 확인합니다. 잘못된 키도 HTTP 200 XML 오류를 반환할 수 있습니다.
- 건물은 입체 모드의 근접 확대에서 표시합니다. 키가 없으면 건물에 관한 안내도 나오지 않습니다. `일부 건물 정보를 불러오지 못했습니다`가 나오면 브라우저 개발자 도구의 네트워크에서 `req/data`를 찾아 답을 봅니다. 답에 든 `code`가 이유입니다. `INCORRECT_KEY`는 `NEXT_PUBLIC_SITE_URL`이 키에 등록한 주소와 다를 때, `INVALID_KEY`는 키가 틀렸을 때 나옵니다. 답이 없으면 VWorld에 닿지 못한 것입니다.
- 지도 그래픽 오류에서는 표 화면으로 학교 상세와 통계에 접근하고 평면 복구를 시도합니다.
- 데이터 갱신 안내가 계속되면 manifest와 지표 파일의 배포 일치 여부를 확인합니다.

## 성능 재측정

```bash
NEXT_PUBLIC_E2E=1 NEXT_PUBLIC_VWORLD_KEY=e2e-test npm run dev -- -p 3100
# 별도 터미널
npm run perf:measure
```

빛 화면의 속도는 그래픽 장치가 있는 컴퓨터에서 `MEASURE_GPU=1`을 붙여 프로덕션 빌드(`NEXT_PUBLIC_E2E=1 NEXT_PUBLIC_VWORLD_KEY=e2e-test npm run build && npm run start -- -p 3100`)로 잽니다. 이때는 빛이 준비되는 시간, 내려받은 크기, 끌기와 연도 재생의 프레임 간격, 멈춰 있을 때의 그리기 횟수가 더해지고, 390×844는 프로세서를 4배 느리게 해서 잽니다.

`MEASURE_URL`, `MEASURE_OUTPUT`으로 대상과 결과 파일을 바꿀 수 있습니다. 같은 서버 모드·기기·브라우저에서 실행하며, 1440×900과 390×844에서 각각 새 브라우저 컨텍스트 3회로 지도 준비·학교 검색·지표 전환·첫 근접 건물 요청과 fixture 건물 레이어의 로드 후 렌더 콜백까지 측정합니다. 외부 API는 fixture이므로 실제 네트워크 지연이나 실제 휴대전화 FPS를 나타내지 않습니다. [업그레이드 검증 기록](UPGRADE_VALIDATION.md)에 측정 조건과 결과를 보관합니다.

## 릴리스

미리보기에서 기능·모바일 화면을 확인한 뒤 프로젝트의 기존 배포 절차를 사용합니다. 기능, 데이터, URL 호환성 변경을 [변경 기록](../CHANGELOG.md)에 나눠 적고 실제 운영 반영 여부를 명시합니다. 이 저장소의 로컬 변경만으로 운영 배포 완료를 선언하지 않습니다.
