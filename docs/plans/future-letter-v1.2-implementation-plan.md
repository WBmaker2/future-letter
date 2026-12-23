# 미래의 나에게 — v1.2 구현 계획

| 항목 | 내용 |
| --- | --- |
| 문서 버전 | 1.0 |
| 작성일 | 2026-12-24 |
| 기준 | v1.1 구현, 추가 개선방향 제안 |
| 배포 | GitHub Pages 유지 — https://wbmaker2.github.io/future-letter/ |
| 원칙 | 서버·계정·클라우드·분석 도구 없음, 외부 요청 0건, 편지 평문 무저장, 시간 잠금 한계 유지 |

## 1. 목표

v1.1의 “기다림·보관·교실 안내” 위에 **10년 뒤에도 열 수 있는 복구·형식 수명**, **첨부와 보관자 키를 포함한 v2 봉투 암호화**, **공용 기기 안전**, **교실 운영 도구**를 올린다.

## 2. 구현 범위

### A. `.fletter` v2 봉투 암호화 + 복구 코드 + 보관자 키

- 랜덤 256비트 CEK로 payload·첨부를 AES-GCM 암호화.
- CEK를 비밀번호·복구 코드·보관자 키로 각각 래핑해 `keyWraps`에 저장.
- AAD에 `id`·`openAt`·용도(`wrap:password|recovery|guardian`, `payload`, `attachment:<id>`)를 묶어 변조 감지.
- 복구 코드(20자리 Crockford Base32)는 봉인 완료 화면과 키 메모 파일에서 한 번만 표시. 파일과 분리 보관 안내.
- 보관자 키를 켜면 보관자 키가 없을 때 열 수 없음. 비밀번호/복구 코드 중 하나 + 보관자 키를 요구.
- v1 파일은 계속 열 수 있고, 기존 `sealLetter` 경로는 유지.
- 봉인 모달에 “복구 코드 만들기(기본 켬)”, “보관자 키 함께 쓰기(기본 끔)” 추가.
- 열람 화면에 “비밀번호 대신 복구 코드로 열기”, “보관자 키” 입력칸 추가.
- v2 파일 상한 8MB, v1 상한 1MB 유지. `.fletters` 상한 20MB로 확대.

### B. 암호화 첨부: 사진 1장 + 음성 30초

- 사진: 12MB 이하 입력 → 최대 변 1,280px로 축소 → 캔버스로 JPEG 재인코딩(EXIF/GPS 제거) → 2MB 이하 확인.
- 음성: `MediaRecorder`로 최대 30초 녹음, Opus/WebM·Ogg·MP4(M4A) 허용, 2MB 이하 확인.
- 첨부 메타데이터(이름·종류·MIME·크기)는 payload 안에만 저장하고 바깥에는 `id`·`iv`·`ciphertext`만 둠.
- 봉인 모달에 사진 고르기·음성 녹음·미리보기·빼기, 읽기 화면에 사진/음성 표시·저장 버튼.
- CSP에 `media-src 'self' blob:` 추가.

### C. 형식 명세·테스트 벡터·오프라인 복구 도구

- `docs/FORMAT.md`: v1·v2, `.fletters`, AAD, 래핑, 첨부, 한계 명세.
- `docs/format-vectors/`: 고정 salt/IV/CEK로 만든 v1·v2 테스트 벡터와 자격 증명 문서.
- `scripts/generate-format-vectors.mjs`: 벡터 재생성.
- `scripts/recover-fletter.mjs`: Node 오프라인 복구 CLI. 환경 변수 또는 가려진 터미널 입력으로 비밀번호/복구 코드/보관자 키를 받고 `letter.txt`·첨부 파일로 복원.

### D. 형식 수명·백업 관리

- 백업 성공 시 `settings.lastBackupAt`에 시각 기록.
- 우체통 보관 상태 패널에 마지막 백업 시각, 30일 초과 시 “백업이 오래됐어요” 표시.
- 기존 `.fletters` 백업/가져오기 유지.

### E. 열람 경험·재방문

- “열람일이 된 편지 N통이 기다리고 있어요” 배너 + `모아 보기` 필터 이동.
- 늦게 열면 “늦게 도착한 편지 · N일 늦게 도착했어요” 문구.
- 읽기 화면 등장 시 봉투가 열리는 듯한 짧은 등장 애니메이션(`prefers-reduced-motion`에서 끔).
- 읽은 편지 타임라인 스타일(필터 `읽음`에서 타임라인 선·노드).
- 질문 묶음 4종(기본·졸업·마음 돌보기·꿈·진로), 각 4개 질문. 쓰기 화면에서 선택.

### F. 공용 기기 안전 모드·설정

- 설정 대화상자: 읽기 테마(편지지 그대로·어두운 읽기·고대비), 공용 기기 모드, 이 기기 데이터 모두 지우기.
- 읽기 테마는 읽기 화면에 즉시 반영.
- 공용 기기 모드: 읽기 화면 2분 무입력 자동 잠금, 탭이 숨겨지면 즉시 잠금(해제 화면으로 전환), 24시간 지난 초안은 쓰기 화면 진입 시 삭제.
- 일반 모드에서 탭을 떠나면 읽기 화면을 흐리게 가리고 “탭으로 돌아오면 편지를 다시 보여요” 오버레이.
- “이 기기의 데이터 모두 지우기”는 2차 확인 후 IndexedDB·초안·설정을 삭제.

### G. 교실 도구

- `#/teacher` 교사용 제출 파일 점검기: `.fletter`·`.fletters`의 개수·열람일·봉인 번호·형식만 표시. 비밀번호를 묻지 않고 본문·첨부를 복호화하지 않음.
- 요약 인쇄, 번호 라벨(1~30) 인쇄, 교실 안내 포스터(QR) 인쇄.
- `#/classroom` 40분 교실 봉인식 타이머: 시작·일시정지·처음으로, 5단계 진행 안내.
- `public/classroom-qr.svg`: 배포 URL QR을 정적 SVG로 생성.
- `docs/TEACHER_GUIDE.md`를 새 도구·첨부·복구 키 안내에 맞게 갱신.

### H. 버전·품질

- 앱 버전 `1.2.0`, 푸터 `v1.2.0`.
- 단위·통합 테스트 확장(v2 봉투·복구 코드·보관자 키·첨부·테스트 벡터·설정·와이프·미디어 보조).
- ego lite로 새 기능·v2 열람·첨부·공용 기기·교사 도구·인쇄·오프라인 점검.
- GitHub Actions `ci.yml`·`deploy.yml` 유지.

## 3. 데이터 구조 변경

- `SealedLetter = SealedLetterV1 | SealedLetterV2`.
- v2: `keyWraps{password, recovery?, guardian?}`, `payload{cipher, ciphertext}`, `attachments?[]`.
- `LetterPayload.attachments?: AttachmentMeta[]` (id·kind·mime·name·size).
- `Settings`: `sharedDeviceMode`, `readingTheme`, `lastBackupAt` 추가. 기존 설정은 기본값으로 보완.
- `LastSealed`: `fingerprint`, `recoveryCode`, `guardianCode` 추가(메모리 전용).
- IndexedDB 스키마 버전은 v2 유지(스토어 변경 없음).

## 4. 이번 범위에서 남긴 것

- 실제 마이크 권한이 필요한 음성 녹음의 자동 E2E: ego 브라우저 권한 프롬프트 때문에 수동 점검 항목으로 둠.
- 다중 보관자 임계값(Shamir) 키 분할: 이번에는 단일 보관자 키 래핑으로 구현.
- TTS 읽어 주기, 다국어(영어) UI: 음성 품질·오프라인 보장·번역 범위가 커서 다음 단계.
- Playwright 등 헤드리스 브라우저 자동 E2E: 이 환경의 ego lite 사용 지침에 따라 수동 점검으로 대체.
- 헤더 기반 CSP(`frame-ancestors`): GitHub Pages 유지 조건상 메타 CSP 계속 사용.

## 5. 완료 기준

- [x] `npm run check` 통과(타입 검사·테스트 123개·프로덕션 빌드).
- [x] v1·v2 파일, 복구 코드, 보관자 키, 첨부 왕복과 변조 감지 테스트 통과.
- [x] v1.1 기능 회귀 없음(봉인·가져오기·별명·백업·인쇄·오프라인).
- [x] 테스트 벡터를 앱과 오프라인 복구 도구로 각각 열 수 있음.
- [x] GitHub Pages 배포 성공, 배포 URL에서 v1.2.0·서비스 워커·오프라인 확인.
- [x] `README.md`, `docs/FORMAT.md`, `docs/TEACHER_GUIDE.md`, `docs/UPDATELOG.md` 갱신.

## 6. 구현 결과 (2026-12-24)

- A~H 항목을 구현했습니다. 실제 마이크 녹음의 자동 캡처는 브라우저 권한 프롬프트 때문에 수동 점검 항목으로 남겼고, 녹음 UI·권한 오류 처리·첨부 암호화·복호화·읽기 화면 재생은 구현·검증했습니다.
- Vitest 테스트가 104개에서 123개로 늘었고 UTC·America/New_York·Asia/Seoul에서 통과했습니다. 프로덕션 초기 gzip은 약 54KB입니다.
- ego lite로 v2 봉인(사진·복구 코드·보관자 키), 두 가지 열람 방식, 공용 기기 모드, 교사 도구·인쇄, 오프라인 동작을 확인했습니다.
- 오프라인 복구 CLI로 v1·v2 테스트 벡터를 열어 텍스트와 첨부를 복원했습니다.
- GitHub Pages Actions 배포가 성공했고, 배포 URL에서 v1.2.0·서비스 워커 업데이트·오프라인·`classroom-qr.svg`를 확인했습니다.
