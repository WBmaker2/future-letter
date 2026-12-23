# 미래의 나에게 — 타임캡슐 편지

미래의 날짜를 정해 편지를 봉인하고, 그날이 되면 비밀번호로 열어 보는 로컬 타임캡슐 편지 앱입니다.

- 서버·계정·클라우드 저장이 없습니다.
- 편지와 첨부는 브라우저에서 **PBKDF2-SHA256(600,000회) + AES-GCM 256비트**로 암호화해 `.fletter` 파일로 내려받습니다.
- v2부터 **복구 코드**와 **보관자 키**로 데이터 키를 한 번 더 감쌀 수 있고, **사진 1장·음성 30초**를 함께 봉인할 수 있습니다.
- 같은 편지를 이 기기의 우체통(IndexedDB)에도 암호문으로만 보관합니다.
- PWA로 설치할 수 있고, 첫 방문 이후에는 오프라인에서도 동작합니다.
- **배포 주소**: https://wbmaker2.github.io/future-letter/

관련 문서:
- [`docs/FORMAT.md`](docs/FORMAT.md) — `.fletter` v1/v2, `.fletters` 명세와 오프라인 복구 도구
- [`docs/format-vectors/`](docs/format-vectors/README.md) — 고정 테스트 벡터
- [`docs/TEACHER_GUIDE.md`](docs/TEACHER_GUIDE.md) — 40분 수업·교사용 도구 안내
- [`docs/design/future-letter.md`](docs/design/future-letter.md) — 설계 문서
- [`docs/plans/`](docs/plans/) — 구현 계획 문서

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
| `npm run test:unit` | Vitest 단위·통합 테스트 (123개) |
| `npm run check` | 타입 검사 → 단위 테스트 → 프로덕션 빌드 |
| `npm run recover -- <파일.fletter>` | Node 오프라인 복구 CLI |
| `npm run format-vectors` | 형식 테스트 벡터 재생성 |
| `npm run icons` / `npm run classroom-qr` | PWA 아이콘 / 교실 QR SVG 재생성 |

## 사용 흐름

1. **우체통 홈**에서 `새 편지 쓰기`를 누릅니다.
2. 받는 사람·제목·본문을 쓰고, 질문 묶음(기본·졸업·마음 돌보기·꿈·진로)과 편지지 테마(크림·별밤·우체통)를 고릅니다. 초안은 1초 뒤 `localStorage`에 자동 저장됩니다.
3. `봉인하러 가기` → 열람 날짜·시각(1년·6개월·3년 빠른 선택), 비밀번호, 선택 사항을 정합니다.
   - **사진 1장**(1,280px 이하 JPEG, EXIF/GPS 제거)과 **음성 30초**(WebM/Ogg/M4A)를 첨부할 수 있습니다.
   - **복구 코드 만들기**(기본 켬): 비밀번호를 잊었을 때 열 수 있는 20자리 코드를 만듭니다.
   - **보관자 키 함께 쓰기**(기본 끔): 보관자 키가 있어야 열 수 있도록 한 겹 더 잠급니다.
4. 봉인하면 `.fletter` 파일이 자동으로 내려받아지고, 완료 화면에서 복구·보관자 키, 키 메모 저장, 인증서 인쇄, 열람일 캘린더 파일(`.ics`)을 받을 수 있습니다.
5. 우체통 카드에서 `열기` → 열람일 전에는 D-day 잠금 화면만 보이고 비밀번호 입력칸은 나타나지 않습니다.
6. 열람일이 되면 비밀번호(또는 복구 코드)와 보관자 키를 입력해 편지를 읽습니다. 첨부 사진·음성을 보고 저장할 수 있고, 인쇄·인증서 인쇄·글자 크게·텍스트 내보내기·삭제를 할 수 있습니다.
7. 다른 기기에서는 `.fletter`·`.fletters` 파일을 `파일 가져오기`에 고르거나 끌어다 놓습니다.

## v1.2에서 추가된 것

- **`.fletter` v2 봉투 암호화**: 랜덤 CEK로 본문·첨부를 암호화하고, 비밀번호·복구 코드·보관자 키로 CEK를 각각 래핑
- **복구 코드**: 비밀번호 분실 시 대안 열쇠. 봉인 완료 화면과 키 메모 파일에서 한 번만 표시
- **보관자 키**: 교사·부모 등 보관자의 키가 함께 있어야 열리는 2중 잠금(선택)
- **암호화 첨부**: 사진 1장(EXIF 제거·1280px 리사이즈) + 음성 1개(최대 30초)
- **형식 문서·테스트 벡터·오프라인 복구 CLI**: `docs/FORMAT.md`, `docs/format-vectors/`, `scripts/recover-fletter.mjs`
- **공용 기기 모드**: 읽기 화면 2분 자동 잠금, 탭 숨김 시 즉시 잠금, 24시간 지난 초안 삭제
- **탭 숨김 가림**: 일반 모드에서는 읽기 화면을 흐리게 가림
- **읽기 테마**: 편지지 그대로 / 어두운 읽기 / 고대비
- **이 기기 데이터 모두 지우기**: 우체통·별명·설정·초안 삭제(2차 확인)
- **질문 묶음 4종**: 기본, 졸업, 마음 돌보기, 꿈·진로
- **열람 경험**: “열람일이 된 편지가 기다려요” 배너, “늦게 도착한 편지” 문구, 개봉 애니메이션, 읽은 편지 타임라인
- **교사용 제출 파일 점검기(`#/teacher`)**: 개수·열람일·봉인 번호만 확인, 본문 복호화 없음
- **교실 봉인식 타이머(`#/classroom`)**: 40분 타이머와 5단계 진행 안내
- **인쇄물**: 요약, 번호 라벨(1~30), QR 교실 안내 포스터
- **백업 건강 표시**: 마지막 우체통 백업 시각, 30일 초과 시 안내

v1.1 기능(카드 별명, `.fletters` 백업, 상태 필터, 글자 크게, iOS 설치 안내, 저장소 상태, 앱 정보)도 그대로 유지됩니다.

## 보안·개인정보

- **평문 무저장**: `.fletter`·`.fletters` 파일과 IndexedDB `letters`·`labels` 레코드에는 받는 사람·제목·본문·첨부 이름·별명이 평문으로 들어가지 않습니다. 복호화한 평문은 완료/읽기 화면 메모리에만 두고, 화면을 벗어나거나 공용 기기 모드에서 잠그면 지웁니다.
- **v2 구조**: CEK(256비트)를 AES-GCM으로 래핑한다. 각 래핑과 payload·첨부는 `id`·`openAt`·용도를 AAD에 묶어 변조·바꿔치기를 감지한다. 자세한 내용은 [`docs/FORMAT.md`](docs/FORMAT.md).
- **비밀번호**: NFKC 정규화 후 4~64자(코드 포인트 기준), 앞뒤 공백도 문자로 취급. 비밀번호·복구 코드·보관자 키·유도 키는 저장하지 않습니다.
- **복구 코드·보관자 키**: 20자리 Crockford Base32. 봉인 완료 화면에 한 번만 표시하고 `.fletter` 파일에는 감싼 키만 들어갑니다. 파일과 따로 보관해야 하며, 잃으면 열 수 없습니다.
- **카드 별명**: 기기 키(AES-GCM, 추출 불가 `CryptoKey`)로 암호화해 IndexedDB `labels`에 저장합니다. 파일·인증서·백업에 들어가지 않습니다.
- **첨부**: 사진은 캔버스로 다시 그려 JPEG로 인코딩하므로 EXIF/GPS가 제거됩니다. 첨부 이름·종류·크기는 암호화된 payload 안에만 있습니다.
- **네트워크 없음**: 외부 폰트·이미지·분석 도구·런타임 의존성이 없습니다. 프로덕션 CSP 메타 태그에 `connect-src 'none'`, `media-src 'self' blob:`을 포함합니다.
- **XSS 방지**: 사용자 입력과 파일에서 읽은 문자열은 전부 `textContent`/텍스트 노드로만 렌더링하며 `innerHTML`·`element.style`을 사용하지 않습니다.
- **CSP 한계**: GitHub Pages는 응답 헤더를 설정할 수 없어 `frame-ancestors 'none'`은 강제되지 않습니다.

### 시간 잠금의 한계

열람일 검사는 **기기 시계** 기준입니다. 기기 시간을 바꾸면 잠금이 먼저 풀립니다. 보관자 키를 켜면 보관자가 키를 건네지 않는 한 파일만으로는 열 수 없지만, 이는 약속과 키 보관에 의존하는 장치입니다. 서버 기반 시간 잠금은 제공하지 않습니다.

## 형식·복구 도구

### 오프라인 복구 CLI

```bash
node scripts/recover-fletter.mjs my-letter.fletter --out recovered
```

- 터미널에서 비밀번호·복구 코드·보관자 키를 가려진 입력으로 묻습니다.
- 자동화할 때만 `FLETTER_PASSWORD`, `FLETTER_RECOVERY`, `FLETTER_GUARDIAN` 환경 변수를 사용합니다.
- `recovered/letter.txt`와 첨부 파일을 저장하며, 네트워크를 사용하지 않습니다.

### 테스트 벡터

`docs/format-vectors/`에 고정 salt·IV·CEK로 만든 v1·v2 벡터가 있습니다. 자격 증명과 기대 평문은 [`docs/format-vectors/README.md`](docs/format-vectors/README.md)에 있습니다.

## 저장소 구조

| 저장소 | 내용 |
| --- | --- |
| `.fletter` | v1(비밀번호 직접 유도) 또는 v2(CEK 봉투 + 선택 래핑 + 첨부). 평문 없음 |
| `.fletters` | `.fletter` 암호문 배열(최대 200통, 20MB). 로컬 메타·별명 없음 |
| IndexedDB `future-letter` v2 / `letters` | `.fletter` + 로컬 메타(`storageKey`, `addedAt`, `openedAt?`, `source`). 평문 없음 |
| IndexedDB / `labels` | `{ storageKey, iv, ciphertext }` — 카드 별명 암호문 |
| IndexedDB / `meta` | `"device-key"` — 별명 암호화용 비추출 AES-GCM `CryptoKey` |
| IndexedDB / `settings` | `theme`, `lastRecipient`, `installDismissed`, `sharedDeviceMode`, `readingTheme`, `lastBackupAt` |
| `localStorage` `future-letter:v1:draft` | 작성 중 초안(평문). 봉인 성공·공용 기기 24시간 경과 시 삭제 |
| 메모리 | 완료 화면 `lastSealed`(키 포함), 읽기 화면 payload·첨부. 새로고침 시 사라짐 |

v1.1의 IndexedDB v2 데이터베이스와 호환되며 새 설정 필드는 기본값으로 보완됩니다. v1.2에서 DB 버전은 올리지 않았습니다.

## 주요 파일

```
future-letter/
├── index.html / package.json / vite.config.ts / vitest.config.ts
├── scripts/
│   ├── generate-icons.mjs
│   ├── generate-format-vectors.mjs
│   ├── generate-classroom-qr.mjs
│   └── recover-fletter.mjs
├── public/
│   ├── icons/ · favicon.svg · classroom-qr.svg
├── src/
│   ├── main.ts
│   ├── app/         # letter-service, router, store
│   ├── crypto/      # v1, v2 envelope, key-derivation, recovery-code, fingerprint, label
│   ├── domain/      # types, constants, schema(v1/v2), letter, password, bundle, calendar, format
│   ├── storage/     # idb(v2), draft
│   ├── data/        # messages, prompts(4 packs), themes
│   ├── ui/          # dom, icons, dialog, toast, print, certificate,
│   │                # mailbox, writer, seal-dialog(첨부 포함), completion,
│   │                # letter-view, settings-dialog, app-info, teacher-view, classroom-view, media
│   └── styles/main.css
├── tests/unit/      # Vitest 123개
├── docs/            # design, plans, FORMAT, TEACHER_GUIDE, format-vectors, UPDATELOG
└── .github/workflows/  # ci.yml, deploy.yml
```

## 테스트

```bash
npm run test:unit
```

- v1·v2 봉투 암호화, 복구 코드, 보관자 키, 첨부 왕복, 변조 감지
- 형식 테스트 벡터(v1/v2) 앱에서 열기
- `.fletters` 번들, `.fletter` 스키마(v1/v2), `.ics` 캘린더
- 별명 암호화, IndexedDB v2·마이그레이션, 공용 기기 데이터 와이프
- 비밀번호·날짜·D-day·봉인 번호·기본 파일명·파일 크기·질문 묶음·이미지 치수 보조

브라우저 전체 흐름은 이 환경의 지침에 따라 Chromium headless/Playwright 대신 **ego lite(ego-browser)** 로 점검했습니다.

- v2 봉인: 사진 첨부·복구 코드·보관자 키 → 완료 화면 키 표시 → `.fletter` v2 구조·평문 부재 확인
- 열람: 보관자 키 누락 오류 → 비밀번호+보관자 키 열람 → 사진 표시·저장 링크
- 복구 코드 모드로 열람
- 늦게 도착한 편지 문구, 열람 가능 배너, 질문 묶음, 상태 필터
- 설정: 읽기 테마 실시간 변경, 공용 기기 모드, 데이터 전체 삭제
- 탭 숨김 가림, 공용 기기 모드에서 탭 숨김 시 잠금 해제 화면 전환
- 교사용 파일 점검기(메타데이터만), 요약·번호 라벨·포스터 인쇄, 40분 교실 타이머
- v1.1 기능 회귀(별명·백업·지문·오프라인 새로고침) 및 `BASE_PATH=/future-letter/` 빌드

### 수동 점검 권장

- 실제 마이크 권한을 허용한 상태에서 음성 녹음 30초·재생·저장 (자동화 환경에서는 브라우저 권한 프롬프트 때문에 실제 녹음 캡처를 생략)
- iOS Safari·Android Chrome에서 사진 선택·파일 저장·인쇄 미리보기
- VoiceOver/NVDA로 새 대화상자·오류·타이머 안내 확인

## 배포

배포 주소: **https://wbmaker2.github.io/future-letter/**

- `.github/workflows/ci.yml`: Pull Request에서 `npm ci` → `npm run check`
- `.github/workflows/deploy.yml`: `main` 푸시/수동 실행 시 `npm run check` → GitHub Pages 배포
- Pages 소스는 **GitHub Actions**, 빌드에는 `BASE_PATH=/future-letter/` 적용

로컬 배포 빌드:

```bash
BASE_PATH=/future-letter/ npm run build
```

## 이번 범위에서 남긴 것

- 다중 보관자 임계값(Shamir) 키 분할 — 현재는 단일 보관자 키 래핑
- TTS 읽어 주기·다국어(영어) UI
- Playwright 등 CI 헤드리스 E2E — 이 환경의 ego lite 사용 지침에 따라 브라우저 검증은 ego lite로 수행
- 헤더 기반 CSP(`frame-ancestors`) — GitHub Pages 유지 조건상 메타 CSP 계속 사용
- 회원가입·서버·클라우드 동기화·웹 푸시·교사 열람 기능

## 알려진 개발 도구 감사 항목

`npm audit --omit=dev` 기준 런타임 의존성 취약점은 0건입니다. `vite-plugin-pwa`의 빌드 전이 의존성에 moderate 항목이 남아 있을 수 있으며, 자동 수정이 Vite 8 비지원 버전으로 되돌리는 변경이라 유지합니다. 빌드 산출물의 런타임 코드는 아닙니다.

변경 내역은 [`docs/UPDATELOG.md`](docs/UPDATELOG.md)에 기록합니다.
