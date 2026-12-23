# 미래의 나에게 — 타임캡슐 편지

미래의 날짜를 정해 편지를 봉인하고, 그날이 되면 비밀번호로 열어 보는 로컬 타임캡슐 편지 앱입니다.

- 서버·계정·클라우드 저장이 없습니다.
- 편지 본문은 브라우저에서 **PBKDF2-SHA256(600,000회) + AES-GCM 256비트**로 암호화해 `.fletter` 파일로 내려받습니다.
- 같은 편지를 이 기기의 우체통(IndexedDB)에도 암호문으로만 보관할 수 있습니다.
- PWA로 설치할 수 있고, 첫 방문 이후에는 오프라인에서도 동작합니다.

설계 문서는 [`docs/design/future-letter.md`](docs/design/future-letter.md), 구현 계획은 [`docs/plans/future-letter-implementation-plan.md`](docs/plans/future-letter-implementation-plan.md)에 있습니다.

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
| `npm run test:unit` | Vitest 단위·통합 테스트 |
| `npm run check` | 타입 검사 → 단위 테스트 → 프로덕션 빌드 |
| `npm run icons` | `public/icons/*.svg`에서 PWA PNG 아이콘 다시 생성 |

## 사용 흐름

1. **우체통 홈**에서 `새 편지 쓰기`를 누릅니다.
2. 받는 사람·제목·본문을 쓰고, 질문 칩과 편지지 테마(크림·별밤·우체통)를 고릅니다. 초안은 1초 뒤 `localStorage`에 자동 저장됩니다.
3. `봉인하러 가기` → 열람 날짜·시각과 비밀번호를 정하고, "비밀번호를 잊으면 열 수 없다"는 확인과 우체통 보관 여부를 체크합니다.
4. 봉인하면 `.fletter` 파일이 자동으로 내려받아지고, 봉인 인증서를 인쇄할 수 있습니다. 초안은 삭제됩니다.
5. 우체통 카드에서 `열기`를 누릅니다. 열람일 전에는 D-day 잠금 화면만 보이고 비밀번호 입력칸은 나타나지 않습니다.
6. 열람일이 되면 비밀번호를 입력해 편지를 읽고, 인쇄·인증서 인쇄·텍스트 내보내기·삭제를 할 수 있습니다.
7. 다른 기기에서는 `.fletter` 파일을 우체통의 `파일 가져오기` 영역에 고르거나 끌어다 놓습니다.

## 보안·개인정보

- **평문 무저장**: `.fletter` 파일과 IndexedDB `letters` 레코드에는 받는 사람·제목·본문이 평문으로 들어가지 않습니다. 복호화한 평문은 완료 화면·읽기 화면의 메모리에만 두고, 화면을 벗어나면 지웁니다.
- **파일 형식**: `future-letter` v1. 암호화 대상은 `{ recipient, title, body, theme }` JSON이고, AAD는 `future-letter:v1|{id}|{openAt}`입니다. `id`나 `openAt`을 바꾸면 복호화 인증이 실패합니다.
- **비밀번호**: NFKC 정규화 후 4~64자(코드 포인트 기준)이며 앞뒤 공백도 문자로 취급합니다. 비밀번호와 유도 키는 저장하지 않습니다.
- **네트워크 없음**: 외부 폰트·이미지·분석 도구·런타임 의존성이 없습니다. 프로덕션 빌드에는 `connect-src 'none'`을 포함한 CSP 메타 태그가 들어갑니다.
- **XSS 방지**: 사용자 입력과 파일에서 읽은 문자열은 전부 `textContent`/텍스트 노드로만 렌더링하며 `innerHTML`·`element.style`을 사용하지 않습니다.
- **CSP 한계**: GitHub Pages는 응답 헤더를 설정할 수 없어 `frame-ancestors 'none'`은 강제되지 않습니다. 헤더를 설정할 수 있는 호스팅에서는 전체 CSP를 헤더로 추가하세요.

### 시간 잠금의 한계

이 앱은 오프라인·무서버 앱입니다. 열람일 검사는 **기기 시계**를 기준으로 하므로, 기기 시간을 바꾸면 열람일 전에도 잠금이 풀립니다. 암호학적 시간 잠금이 아니라 약속을 지키는 장치이며, 잠금 화면과 봉인 설정에 이 한계를 표시합니다.

### 비밀번호 분실

비밀번호를 잊으면 `.fletter` 파일을 열 수 없습니다. 복구 수단은 없습니다.

## 설계 문서와 달라진 결정

설계 문서의 충돌·모호한 지점은 구현 계획 §2의 D1~D6에 따라 정리했습니다. 사용자에게 가장 눈에 띄는 부분은 다음과 같습니다.

- **우체통 카드에는 받는 사람·제목을 표시하지 않습니다.** 평문 무저장 원칙을 우선했기 때문입니다. 받는 사람·제목은 봉인 완료 화면과 열람 성공 후 읽기 화면에서만 메모리의 값으로 보입니다. 잠긴 카드에서 인쇄하는 인증서에는 ID·날짜·안내 문구만 들어갑니다.
- **같은 `id` 재가져오기**: "다른 이름으로 보관"은 `.fletter`의 `id`를 바꾸지 않고 로컬 `storageKey`(`sk_…`)만 새로 만들어 사본을 분리합니다. AAD가 `id`에 묶여 있기 때문입니다.
- **AAD 변조 시점**: 형식이 유효해 보이는 `openAt` 변조는 가져오기 단계에서 알 수 없고, 비밀번호를 넣어 복호화할 때 "비밀번호가 맞지 않거나 파일이 손상됐어요"로 실패합니다. 형식 오류·`openAt <= createdAt` 같은 구조 오류는 가져오기 단계에서 거부합니다.
- **열람일 전에는 비밀번호 입력칸을 숨깁니다.**
- **300자·질문 2개는 학습 목표**이며 봉인 조건이 아닙니다.

## 저장소 구조

| 저장소 | 내용 |
| --- | --- |
| `.fletter` 파일 | 암호문 + KDF/IV 메타데이터. 평문 없음 |
| IndexedDB `future-letter` / `letters` | `.fletter` 객체 + 로컬 메타(`storageKey`, `addedAt`, `openedAt?`, `source`). 평문 없음 |
| IndexedDB `future-letter` / `settings` | `theme`, `lastRecipient`, `installDismissed` |
| `localStorage` `future-letter:v1:draft` | 작성 중인 초안(평문). 봉인 성공 시 삭제 |
| 메모리 | 완료 화면의 `lastSealed`, 읽기 화면의 복호화 payload. 새로고침 시 사라짐 |

IndexedDB를 사용할 수 없는 브라우저(일부 시크릿 모드·저장 공간 부족)에서는 파일 다운로드와 세션 메모리 열람으로만 동작하며, 새로고침하면 세션 레코드가 사라집니다.

## 파일 구조

```
future-letter/
├── index.html
├── package.json
├── vite.config.ts                 # CSP 메타 주입, vite-plugin-pwa 설정
├── vitest.config.ts
├── scripts/generate-icons.mjs
├── public/
│   ├── favicon.svg
│   └── icons/                     # SVG 원본 + 생성된 PNG
├── src/
│   ├── main.ts                    # 앱 부트스트랩, 라우터, PWA 등록
│   ├── app/
│   │   ├── letter-service.ts      # 봉인·가져오기·열람·삭제 유스케이스
│   │   ├── router.ts              # 해시 라우터
│   │   └── store.ts               # 화면 상태
│   ├── crypto/
│   │   ├── base64.ts
│   │   ├── errors.ts
│   │   └── letter-crypto.ts       # sealLetter / openLetter
│   ├── domain/
│   │   ├── constants.ts
│   │   ├── letter.ts              # 날짜·D-day·상태·payload 검증
│   │   ├── password.ts            # NFKC·길이·강도
│   │   ├── schema.ts              # .fletter v1 검증
│   │   └── types.ts
│   ├── storage/
│   │   ├── draft.ts               # localStorage 초안 + 디바운스
│   │   └── idb.ts                 # IndexedDB 래퍼
│   ├── data/
│   │   ├── messages.ts
│   │   ├── prompts.ts
│   │   └── themes.ts
│   ├── ui/
│   │   ├── dom.ts                 # 안전한 DOM 헬퍼
│   │   ├── icons.ts               # SVG 아이콘
│   │   ├── dialog.ts              # native <dialog>·확인 대화상자
│   │   ├── toast.ts
│   │   ├── certificate.ts         # 인증서·인쇄
│   │   ├── print.ts
│   │   ├── mailbox.ts
│   │   ├── writer.ts
│   │   ├── seal-dialog.ts
│   │   ├── completion.ts
│   │   └── letter-view.ts         # 잠금·열람·읽기
│   └── styles/main.css            # Lo-Fi 편지지 데스크 스타일·인쇄·반응형
└── tests/unit/                    # Vitest 78개 테스트
```

## 테스트

```bash
npm run test:unit
```

- **crypto**: 봉인→열람 왕복, 틀린 비밀번호, NFKC, 공백, salt/IV 고유성, ciphertext/openAt/id 변조, 잘못된 base64, 파일의 iterations 사용, `crypto.subtle` 미지원.
- **schema**: 필수 필드, 버전, id, 날짜, iterations 경계, salt/IV/ciphertext 길이, 1MB 제한, 알 수 없는 필드 제거.
- **letter**: 열람일 경계, 2월 29일 보정, 로컬 달력 D-day, 상태 우선순위(시계 되돌림 포함), 문자 수, payload 검증.
- **password / draft / storage / service**: 비밀번호 규칙, 초안 디바운스·손상 처리, IndexedDB CRUD, 서비스 유스케이스(봉인·열람·중복 보관·덮어쓰기·삭제·파일 검증).

브라우저 전체 흐름은 이 환경의 지침에 따라 Chromium headless/Playwright 대신 **ego lite(ego-browser)** 로 점검했습니다. 확인한 항목:

- 봉인→`.fletter` 다운로드→완료 화면→우체통 카드, 초안 삭제, IndexedDB 평문 부재
- 열람일 전 잠금 화면(비밀번호 필드·본문 미노출), 기기 시계 변경 후 열람, 틀린 비밀번호 오류와 재시도
- 새 출처(다른 기기)에서 파일 가져오기→잠금→열람
- 중복 가져오기(다른 이름으로 보관·덮어쓰기), 구조 오류·유효해 보이는 `openAt` 변조
- 인증서·편지 인쇄 미디어, 텍스트 내보내기, 삭제 확인
- 오프라인 새로고침 후 우체통·열람
- 320px·390px 모바일 레이아웃과 대화상자, 1280px 데스크톱 2단 레이아웃
- `BASE_PATH=/future-letter/` 빌드에서 서비스 워커 범위와 오프라인 동작

## 배포

배포 주소: **https://wbmaker2.github.io/future-letter/**

### GitHub Pages

이 저장소에는 `.github/workflows/deploy.yml` 워크플로가 포함되어 있습니다.

- `main` 브랜치에 푸시하거나 Actions에서 `workflow_dispatch`로 실행하면 됩니다.
- 워크플로는 `npm ci` → `npm run check`(타입 검사·테스트·빌드)를 통과한 뒤 `dist/`를 Pages에 배포합니다.
- Pages 소스는 **GitHub Actions**로 설정해야 합니다.
- 빌드에는 `BASE_PATH=/future-letter/`가 적용됩니다.

로컬에서 직접 배포용 빌드를 만들 때:

```bash
BASE_PATH=/future-letter/ npm run build
```

- `BASE_PATH`는 저장소 이름에 맞게 바꿉니다(사용자 사이트면 `/`).
- 해시 라우터라 서버 rewrite나 404 fallback은 필요 없습니다.
- 배포 후 실제 URL에서 봉인·다운로드·열람과 오프라인 새로고침을 확인합니다.

## 이번 범위에서 제외한 것

- 음성·사진 첨부, `.fletters` 묶음 파일, 학급 봉인식 키트, 읽기 모드(큰 글씨·다크 모드·타자기 효과)
- 회원가입·서버·클라우드 동기화·교사 열람 기능
- 서버 기반 시간 잠금

## 알려진 개발 도구 감사 항목

`npm audit --omit=dev` 기준 런타임 의존성 취약점은 0건입니다. `vite-plugin-pwa`의 빌드 전이 의존성(`workbox-build` → `glob`/`minimatch`)에 moderate 4건이 보고되지만, 현재 자동 수정은 `vite-plugin-pwa`를 Vite 8 비지원 버전으로 되돌리는 변경이라 적용하지 않았습니다. 빌드 산출물에 포함되는 런타임 코드는 아닙니다.

변경 내역은 [`docs/UPDATELOG.md`](docs/UPDATELOG.md)에 기록합니다.
