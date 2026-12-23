# 미래의 나에게 — 타임캡슐 편지

미래의 날짜를 정해 편지를 봉인하고, 그날이 되면 비밀번호로 열어 보는 로컬 타임캡슐 편지 앱입니다.

- 서버·계정·클라우드 저장이 없습니다.
- 편지 본문은 브라우저에서 **PBKDF2-SHA256(600,000회) + AES-GCM 256비트**로 암호화해 `.fletter` 파일로 내려받습니다.
- 같은 편지를 이 기기의 우체통(IndexedDB)에도 암호문으로만 보관할 수 있습니다.
- PWA로 설치할 수 있고, 첫 방문 이후에는 오프라인에서도 동작합니다.
- **배포 주소**: https://wbmaker2.github.io/future-letter/

설계 문서는 [`docs/design/future-letter.md`](docs/design/future-letter.md), 구현 계획은 [`docs/plans/future-letter-implementation-plan.md`](docs/plans/future-letter-implementation-plan.md)와 [`docs/plans/future-letter-v1.1-improvement-plan.md`](docs/plans/future-letter-v1.1-improvement-plan.md)에 있습니다.

## 빠르게 실행하기

Node 22.12 이상이 필요합니다.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # 프로덕션 빌드 (dist/)
npm run preview    # 프로덕션 빌드 미리보기 (http://localhost:4173)
```

| 명령 | 설명 |
| --- | --- |
| `npm run typecheck` | TypeScript 검사 |
| `npm run test:unit` | Vitest 단위·통합 테스트 (104개) |
| `npm run check` | 타입 검사 → 단위 테스트 → 프로덕션 빌드 |
| `npm run icons` | `public/icons/*.svg`에서 PWA PNG 아이콘 다시 생성 |

## 사용 흐름

1. **우체통 홈**에서 `새 편지 쓰기`를 누릅니다.
2. 받는 사람·제목·본문을 쓰고, 질문 칩과 편지지 테마(크림·별밤·우체통)를 고릅니다. 초안은 1초 뒤 `localStorage`에 자동 저장됩니다.
3. `봉인하러 가기` → 열람 날짜·시각(1년·6개월·3년 빠른 선택 가능)과 비밀번호를 정하고, 복구 불가 확인과 우체통 보관 여부를 체크합니다.
4. 봉인하면 `.fletter` 파일이 자동으로 내려받아지고, 완료 화면에서 다음을 할 수 있습니다.
   - `.fletter` 다시 내려받기
   - **열람일 캘린더에 추가(`.ics`)**
   - **파일 SHA-256 앞 16자리 지문**이 들어간 봉인 인증서 인쇄
   - 보관 체크리스트 확인
5. 우체통 카드에서 `열기`를 누릅니다. 열람일 전에는 D-day 잠금 화면만 보이고 비밀번호 입력칸은 나타나지 않습니다.
   - 잠금 화면에서도 `캘린더에 추가`와 `인증서 보기`를 사용할 수 있습니다.
6. 열람일이 되면 비밀번호를 입력해 편지를 읽고, 인쇄·인증서 인쇄·글자 크게·텍스트 내보내기·삭제를 할 수 있습니다.
7. 다른 기기에서는 `.fletter` 파일을 우체통의 `파일 가져오기` 영역에 고르거나 끌어다 놓습니다.
8. 우체통 전체는 `.fletters` 백업 파일로 내보내고 다른 기기에서 가져올 수 있습니다.

## v1.1에서 추가된 것

- **열람일 캘린더 저장(`.ics`)**: 완료 화면과 잠금 화면에서 열람일 일정을 내려받아 캘린더 앱에 추가
- **저장소 상태 패널**: 영구 보관 허용 여부, 대략적인 사용량, 영구 보관 요청 버튼
- **iOS 설치 안내**: iPhone·iPad Safari에서 “공유 → 홈 화면에 추가” 배너
- **봉인 번호·파일명**: `No. 11746F`처럼 읽기 쉬운 6자리 번호를 카드·인증서·파일에 통일
  - `.fletter`: `future-letter_2027-06-23_11746F.fletter`
  - `.ics`: `future-letter-open_2027-06-23_11746F.ics`
- **열람일 빠른 선택**: 봉인 모달에서 1년 뒤·6개월 뒤·3년 뒤
- **우체통 상태 필터**: 전체 / 열 수 있음 / 봉인됨 / 읽음
- **선택형 카드 별명**: 기기 키(AES-GCM, 비추출 `CryptoKey`)로 암호화해 IndexedDB `labels`에 저장. `.fletter`·`.fletters`·인증서·텍스트 내보내기에는 포함되지 않음
- **우체통 백업(`.fletters`)**: 암호문 묶음으로 내보내기·가져오기. 이미 있는 편지 ID는 건너뜀
- **파일 지문**: `.fletter` 파일 SHA-256 앞 16자리를 인증서에 표시
- **보관 체크리스트**: 파일 저장·비밀번호 보관·캘린더 추가 확인
- **읽기 화면 글자 크게**: 본문 글씨를 키워 읽는 토글
- **앱 정보 대화상자**: 버전, 저장소·영구 보관 상태, 사용량, 서비스 워커 준비 여부, 실행 방식 확인
- **교사용 수업 가이드**: [`docs/TEACHER_GUIDE.md`](docs/TEACHER_GUIDE.md)

## 보안·개인정보

- **평문 무저장**: `.fletter`·`.fletters` 파일과 IndexedDB `letters`·`labels` 레코드에는 받는 사람·제목·본문·별명이 평문으로 들어가지 않습니다. 복호화한 평문은 완료 화면·읽기 화면의 메모리에만 두고, 화면을 벗어나면 지웁니다.
- **파일 형식**: `future-letter` v1. 암호화 대상은 `{ recipient, title, body, theme }` JSON이고, AAD는 `future-letter:v1|{id}|{openAt}`입니다. `id`나 `openAt`을 바꾸면 복호화 인증이 실패합니다.
- **비밀번호**: NFKC 정규화 후 4~64자(코드 포인트 기준)이며 앞뒤 공백도 문자로 취급합니다. 비밀번호와 유도 키는 저장하지 않습니다.
- **카드 별명**: 선택 기능이며 로컬 전용입니다. AES-GCM 256 랜덤 IV로 암호화하고, 복호화 키는 추출 불가능한 `CryptoKey`로 IndexedDB `meta`에 저장합니다. 이 기기에서 앱을 열면 별명이 보이지만, `.fletter` 파일·인증서·백업 파일에는 들어가지 않습니다.
- **네트워크 없음**: 외부 폰트·이미지·분석 도구·런타임 의존성이 없습니다. 프로덕션 빌드에는 `connect-src 'none'`을 포함한 CSP 메타 태그가 들어갑니다.
- **XSS 방지**: 사용자 입력과 파일에서 읽은 문자열은 전부 `textContent`/텍스트 노드로만 렌더링하며 `innerHTML`·`element.style`을 사용하지 않습니다.
- **CSP 한계**: GitHub Pages는 응답 헤더를 설정할 수 없어 `frame-ancestors 'none'`은 강제되지 않습니다. 헤더를 설정할 수 있는 호스팅에서는 전체 CSP를 헤더로 추가하세요.

### 시간 잠금의 한계

이 앱은 오프라인·무서버 앱입니다. 열람일 검사는 **기기 시계**를 기준으로 하므로, 기기 시간을 바꾸면 열람일 전에도 잠금이 풀립니다. 암호학적 시간 잠금이 아니라 약속을 지키는 장치이며, 잠금 화면·봉인 설정·앱 정보에 이 한계를 표시합니다.

### 비밀번호 분실

비밀번호를 잊으면 `.fletter` 파일을 열 수 없습니다. 복구 수단은 없습니다.

## 설계 문서와 달라진 결정

설계 문서의 충돌·모호한 지점은 구현 계획 §2의 D1~D6과 v1.1 개선 계획에 따라 정리했습니다.

- **우체통 카드에는 받는 사람·제목을 표시하지 않습니다.** 평문 무저장 원칙을 우선했기 때문입니다. 대신 카드에 봉인 번호가 표시되고, 원하면 사용자가 **암호화된 카드 별명**을 붙일 수 있습니다. 받는 사람·제목은 봉인 완료 화면과 열람 성공 후 읽기 화면에서만 메모리의 값으로 보입니다.
- **같은 `id` 재가져오기**: “다른 이름으로 보관”은 `.fletter`의 `id`를 바꾸지 않고 로컬 `storageKey`(`sk_…`)만 새로 만들어 사본을 분리합니다. AAD가 `id`에 묶여 있기 때문입니다.
- **AAD 변조 시점**: 형식이 유효해 보이는 `openAt` 변조는 가져오기 단계에서 알 수 없고, 비밀번호를 넣어 복호화할 때 “비밀번호가 맞지 않거나 파일이 손상됐어요”로 실패합니다. 형식 오류·`openAt <= createdAt` 같은 구조 오류는 가져오기 단계에서 거부합니다.
- **열람일 전에는 비밀번호 입력칸을 숨깁니다.**
- **300자·질문 2개는 학습 목표**이며 봉인 조건이 아닙니다.

## 저장소 구조

| 저장소 | 내용 |
| --- | --- |
| `.fletter` 파일 | 암호문 + KDF/IV 메타데이터. 평문 없음 |
| `.fletters` 파일 | `.fletter` 암호문 배열(최대 200통, 10MB). 로컬 메타·별명 없음 |
| IndexedDB `future-letter` v2 / `letters` | `.fletter` 객체 + 로컬 메타(`storageKey`, `addedAt`, `openedAt?`, `source`). 평문 없음 |
| IndexedDB / `labels` | `{ storageKey, iv, ciphertext }` — 카드 별명 암호문 |
| IndexedDB / `meta` | `"device-key"` — 별명 암호화용 비추출 AES-GCM `CryptoKey` |
| IndexedDB / `settings` | `theme`, `lastRecipient`, `installDismissed` |
| `localStorage` `future-letter:v1:draft` | 작성 중인 초안(평문). 봉인 성공 시 삭제 |
| 메모리 | 완료 화면의 `lastSealed`, 읽기 화면의 복호화 payload. 새로고침 시 사라짐 |

기존 v1 데이터베이스는 v2로 자동 업그레이드되며 `letters`·`settings` 데이터는 그대로 보존됩니다.

IndexedDB를 사용할 수 없는 브라우저(일부 시크릿 모드·저장 공간 부족)에서는 파일 다운로드와 세션 메모리 열람으로만 동작하며, 새로고침하면 세션 레코드가 사라집니다.

## 파일 구조

```
future-letter/
├── index.html
├── package.json
├── vite.config.ts                 # CSP 메타 주입, __APP_VERSION__, vite-plugin-pwa 설정
├── vitest.config.ts
├── scripts/generate-icons.mjs
├── public/
│   ├── favicon.svg
│   └── icons/                     # SVG 원본 + 생성된 PNG
├── src/
│   ├── main.ts                    # 앱 부트스트랩, 라우터, PWA 등록, 앱 정보
│   ├── app/
│   │   ├── letter-service.ts      # 봉인·가져오기·열람·삭제·별명·백업·캘린더
│   │   ├── router.ts              # 해시 라우터
│   │   └── store.ts               # 화면 상태
│   ├── crypto/
│   │   ├── base64.ts
│   │   ├── errors.ts
│   │   ├── fingerprint.ts         # 파일 SHA-256 지문
│   │   ├── label-crypto.ts        # 카드 별명 AES-GCM
│   │   └── letter-crypto.ts       # sealLetter / openLetter
│   ├── domain/
│   │   ├── bundle.ts              # .fletters 직렬화·검증
│   │   ├── calendar.ts            # .ics 생성
│   │   ├── constants.ts
│   │   ├── format.ts
│   │   ├── letter.ts              # 날짜·D-day·상태·payload·봉인 번호
│   │   ├── password.ts            # NFKC·길이·강도
│   │   ├── schema.ts              # .fletter v1 검증
│   │   └── types.ts
│   ├── storage/
│   │   ├── draft.ts               # localStorage 초안 + 디바운스
│   │   └── idb.ts                 # IndexedDB v2 래퍼(letters/settings/labels/meta)
│   ├── data/
│   │   ├── messages.ts
│   │   ├── prompts.ts
│   │   └── themes.ts
│   ├── ui/
│   │   ├── app-info.ts            # 앱 정보·진단 대화상자
│   │   ├── dom.ts                 # 안전한 DOM 헬퍼
│   │   ├── icons.ts               # SVG 아이콘
│   │   ├── dialog.ts              # native <dialog>·확인·중복·별명 대화상자
│   │   ├── toast.ts
│   │   ├── certificate.ts         # 인증서·인쇄
│   │   ├── print.ts
│   │   ├── platform.ts            # iOS·standalone·SW 감지
│   │   ├── mailbox.ts
│   │   ├── writer.ts
│   │   ├── seal-dialog.ts
│   │   ├── completion.ts
│   │   └── letter-view.ts         # 잠금·열람·읽기
│   └── styles/main.css
├── tests/unit/                    # Vitest 104개 테스트
├── docs/
│   ├── design/future-letter.md
│   ├── plans/future-letter-implementation-plan.md
│   ├── plans/future-letter-v1.1-improvement-plan.md
│   ├── TEACHER_GUIDE.md
│   └── UPDATELOG.md
└── .github/workflows/
    ├── ci.yml                     # PR 검사
    └── deploy.yml                 # main → GitHub Pages
```

## 테스트

```bash
npm run test:unit
```

- **crypto / fingerprint / label-crypto**: 봉인→열람 왕복, 틀린 비밀번호, NFKC, 공백, salt/IV 고유성, 변조 감지, 파일 지문, 별명 암호화·복호화
- **schema / bundle / calendar**: `.fletter` 스키마, `.fletters` 번들 제한·검증, `.ics` 이벤트 생성
- **letter / format / password**: 열람일 경계, 2월 29일·월말 보정, 프리셋, D-day, 상태 우선순위, 봉인 번호·파일명, 파일 크기 표시, 비밀번호 규칙
- **draft / storage / service**: 초안 디바운스, IndexedDB v2·v1 업그레이드, 별명 저장·복호화·삭제, 번들 가져오기·중복 건너뜀, 봉인·열람·중복 보관·덮어쓰기·삭제·파일 검증

브라우저 전체 흐름은 이 환경의 지침에 따라 Chromium headless/Playwright 대신 **ego lite(ego-browser)** 로 점검했습니다. 확인한 항목:

- 봉인 → `.fletter` 다운로드(열람일·봉인 번호 파일명) → 완료 화면(지문·체크리스트) → 우체통
- `.ics` 다운로드와 일정 내용, 잠금 화면의 캘린더 버튼
- 저장소 영구 보관 요청·사용량 표시, 앱 정보 대화상자
- 카드 별명 저장 → 새로고침 후 유지 → IndexedDB `labels` 평문 부재
- `.fletters` 내보내기 → 다른 출처에서 가져오기 → 중복 재가져오기 건너뜀
- 상태 필터(전체·열 수 있음·봉인됨·읽음)와 빈 필터 화면
- 기존 흐름: 다른 기기 가져오기, 열람일 잠금, 기기 시계 변경 후 열람, 틀린 비밀번호, 변조 파일, 인증서·편지 인쇄, 텍스트 내보내기, 삭제, 오프라인 새로고침
- 모바일 320px·390px, 데스크톱 1280px 레이아웃
- `BASE_PATH=/future-letter/` 빌드에서 서비스 워커·오프라인 동작

## 배포

배포 주소: **https://wbmaker2.github.io/future-letter/**

### GitHub Pages

이 저장소에는 두 워크플로가 있습니다.

- `.github/workflows/ci.yml`: Pull Request에서 `npm ci` → `npm run check`
- `.github/workflows/deploy.yml`: `main` 푸시 또는 수동 실행 시 `npm ci` → `npm run check` → Pages 배포

Pages 소스는 **GitHub Actions**로 설정되어 있습니다. 빌드에는 `BASE_PATH=/future-letter/`가 적용됩니다.

로컬에서 직접 배포용 빌드를 만들 때:

```bash
BASE_PATH=/future-letter/ npm run build
```

- `BASE_PATH`는 저장소 이름에 맞게 바꿉니다(사용자 사이트면 `/`).
- 해시 라우터라 서버 rewrite나 404 fallback은 필요 없습니다.
- 배포 후 실제 URL에서 봉인·다운로드·열람과 오프라인 새로고침을 확인합니다.

## 이번 범위에서 제외한 것

- 암호화 음성·사진 첨부(`.fletter` v2)
- Guardian key share(보관자 키 조각)
- 다크 모드·전체 읽기 모드 테마(읽기 화면 큰 글씨 토글만 제공)
- 서버 알림·백그라운드 푸시(`.ics` 캘린더 파일로 대체)
- 회원가입·서버·클라우드 동기화·교사 열람 기능

## 알려진 개발 도구 감사 항목

`npm audit --omit=dev` 기준 런타임 의존성 취약점은 0건입니다. `vite-plugin-pwa`의 빌드 전이 의존성(`workbox-build` → `glob`/`minimatch`)에 moderate 4건이 보고되지만, 현재 자동 수정은 `vite-plugin-pwa`를 Vite 8 비지원 버전으로 되돌리는 변경이라 적용하지 않았습니다. 빌드 산출물에 포함되는 런타임 코드는 아닙니다.

변경 내역은 [`docs/UPDATELOG.md`](docs/UPDATELOG.md)에 기록합니다.
