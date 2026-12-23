# 미래의 나에게 — v1.1 개선 구현 계획

| 항목 | 내용 |
| --- | --- |
| 문서 버전 | 1.0 |
| 작성일 | 2026-12-23 |
| 기준 | `docs/design/future-letter.md`, `docs/plans/future-letter-implementation-plan.md`, v1.0 구현 |
| 배포 | GitHub Pages 유지 — https://wbmaker2.github.io/future-letter/ |
| 핵심 제약 | 서버·계정·클라우드·분석 도구 없음, 외부 요청 0건, 편지 평문 무저장, 시간 잠금 한계 유지 |

## 1. 목표

v1.0은 “봉인 → 저장 → 열람”의 기본 왕복을 완성했다. v1.1은 **봉인 후 잊히지 않고 다시 찾아오는 경험**, **기기 저장소·백업에 대한 신뢰**, **카드 식별성과 교실 사용 지원**을 보강한다.

### 이번에 유지할 것

- `.fletter` 파일과 IndexedDB에 편지 평문을 저장하지 않는다.
- 열람일 검사는 기기 시계 기준의 약속이며 암호학적 시간 잠금이 아님을 계속 명시한다.
- GitHub Pages에서 정적 PWA로 배포하고, 프로덕션 CSP 메타 태그를 유지한다.
- Google Fonts·CDN·분석 도구 등 외부 런타임 요청을 추가하지 않는다.

### 이번 범위에서 구현할 것

| ID | 우선순위 | 기능 | 핵심 내용 |
| --- | --- | --- | --- |
| I-01 | P0 | 열람일 캘린더 저장 | `.ics` 파일 생성·다운로드. 완료 화면과 잠금 화면에서 사용 |
| I-02 | P0 | 저장소 상태·영구 보관 | `navigator.storage.persist()` 요청, `persisted()`·`estimate()` 표시, 우체통 보관 상태 패널 |
| I-03 | P0 | iOS 설치 안내 | iOS Safari·미설치 PWA에 “공유 → 홈 화면에 추가” 안내 배너 |
| I-04 | P0 | 봉인 번호·파일명 | ID에서 읽기 쉬운 6자리 봉인 번호를 만들어 카드·인증서·파일명에 통일 |
| I-05 | P0 | 열람일 빠른 선택 | 봉인 모달에 1년 뒤·6개월 뒤·3년 뒤 프리셋 |
| I-06 | P0 | 우체통 상태 필터 | 전체·열 수 있음·봉인됨·읽음 필터와 개수 표시 |
| I-07 | P0 | 접근성 정리 | 필드 오류와 오류 요약의 중복 `role="alert"` 제거, 읽기 화면 큰 글씨 토글 |
| I-08 | P1 | 선택형 카드 별명 | 사용자가 붙이는 별명을 기기 키(AES-GCM, 비추출 키)로 암호화해 IndexedDB에 저장. `.fletter`·인증서에는 넣지 않음 |
| I-09 | P1 | 백업 파일(.fletters) | 우체통 전체를 암호문 묶음으로 내보내기·가져오기. 중복 ID는 건너뜀 |
| I-10 | P1 | 파일 지문·보관 체크리스트 | 봉인 파일 SHA-256 앞 16자리를 인증서에 표시. 완료 화면에 보관 체크리스트 추가 |
| I-11 | P1 | 앱 정보·진단 | 버전, 저장소 상태, 서비스 워커 상태, 시간 잠금 한계를 보여 주는 로컬 정보 대화상자 |
| I-12 | P1 | 교사용 수업 가이드 | `docs/TEACHER_GUIDE.md`에 40분 수업 흐름·보관·한계 안내 문서 추가 |
| I-13 | P1 | CI 보강 | PR 검사 워크플로 추가, 배포 워크플로의 Actions 버전 정리(가능한 범위) |

### 이번 범위에서 하지 않는 것

- **암호화 음성·사진 첨부(.fletter v2)**: 바이너리 암호화, 용량 제한, 미리보기·인쇄·내보내기까지 별도 스키마 버전 작업이 필요해 다음 단계로 미룬다.
- **Guardian key share(보관자 키 조각)**: 키 분실·공모·복구 프로토콜 설계가 필요해 프로토타입 단계로 남긴다.
- **다크 모드·전체 읽기 모드 테마**: 이번에는 읽기 화면 큰 글씨 토글만 제공한다.
- **서버 알림·백그라운드 푸시**: “서버 없음” 원칙과 충돌하므로 `.ics`로 대체한다.
- **헤더 기반 CSP(`frame-ancestors`)**: GitHub Pages 유지 조건상 메타 CSP를 계속 사용하고 한계를 문서화한다.

## 2. 데이터·저장소 변경

### 2.1 IndexedDB version 2

`future-letter` DB를 version 2로 올린다. 기존 v1 데이터는 그대로 보존한다.

| 스토어 | 키 | 값 | 용도 |
| --- | --- | --- | --- |
| `letters` | `storageKey` | `LetterRecord` | 기존과 동일 |
| `settings` | `"app"` | `Settings` | 기존과 동일 |
| `labels` (신규) | `storageKey` | `{ storageKey, iv, ciphertext }` | 카드 별명 암호문 |
| `meta` (신규) | 문자열 키 | `"device-key"` → 비추출 AES-GCM `CryptoKey` | 카드 별명 암호화용 기기 키 |

- 기기 키는 `crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])`로 만들고 IndexedDB에 `CryptoKey` 객체로 저장한다.
- 별명은 AES-GCM 256, 랜덤 12바이트 IV로 암호화한다. IndexedDB에는 `iv`와 `ciphertext`만 들어간다.
- 카드 별명은 로컬 전용이다. `.fletter`, `.fletters`, 인증서, 텍스트 내보내기, 서버(없음)에 포함하지 않는다.
- `labels`는 카드 삭제 시 함께 삭제한다. 덮어쓰기(같은 `storageKey`)에서는 기존 별명을 유지하고, 사본(`sk_…`)에는 별명을 복사하지 않는다.
- IndexedDB를 쓸 수 없으면 별명 저장은 안내 문구와 함께 비활성화된다.

### 2.2 번들 파일 `.fletters`

```json
{
  "format": "future-letter-bundle",
  "version": 1,
  "exportedAt": "2026-12-23T05:00:00.000Z",
  "letters": ["…SealedLetter v1…"]
}
```

- 최대 200통, 파일 크기 10MB 이하.
- 로컬 메타(`storageKey`, `addedAt`, `openedAt`, `source`)와 카드 별명은 포함하지 않는다.
- 가져오기 시 번들 안의 모든 편지를 먼저 검증하고, 이미 같은 `id`가 있으면 건너뛴다. 번들 안의 중복 `id`도 한 번만 가져온다.
- 하나라도 손상된 편지가 있으면 번들 전체를 거부하고 이유를 보여 준다.

### 2.3 상태(store) 추가 필드

```ts
type AppState = {
  // 기존 필드 …
  labels: Record<string, string>;      // storageKey → 메모리에만 있는 복호화된 별명
  storagePersisted: boolean | null;     // null: 알 수 없음/미지원
  storageUsage: number | null;
  storageQuota: number | null;
};
```

`LastSealed`에는 `fingerprint: string`(SHA-256 16진수 64자)을 추가한다.

## 3. 기능별 구현 명세

### I-01 열람일 캘린더 저장 (`.ics`)

- `domain/calendar.ts`의 `buildOpenEventIcs(sealed, now)`가 VCALENDAR/VEVENT를 만든다.
  - `UID`: `${sealed.id}@future-letter.local`
  - `DTSTART`: `sealed.openAt`의 UTC 시각, `DTEND`: 30분 뒤
  - `SUMMARY`: “미래의 나에게 편지 열기”
  - `DESCRIPTION`: 편지 내용 없이 “봉인한 편지를 열어 볼 시간이에요. .fletter 파일과 비밀번호를 준비해 주세요.”
  - `VALARM`: 시작 시각 알림
  - 줄바꿈 CRLF
- 파일명: `future-letter-open_YYYY-MM-DD_<봉인번호>.ics`
- 완료 화면과 잠금 화면에 “열람일 캘린더에 추가” 버튼을 둔다.

### I-02 저장소 상태·영구 보관

- `refreshStorageStatus(requestPersist)`가 `navigator.storage.persisted()`·`persist()`·`estimate()`를 읽어 store에 반영한다.
- 로컬 저장 성공(봉인 보관, 파일 가져오기) 후 `persist()`를 요청한다.
- 우체통에 “보관 상태” 패널을 추가해 영구 보관 여부, 대략적인 사용량, `.fletter` 파일 백업 안내를 보여 준다.
- 영구 보관이 허용되지 않았거나 알 수 없으면 “브라우저가 저장 공간을 정리하면 우체통이 비워질 수 있어요”를 표시한다.

### I-03 iOS 설치 안내

- iOS 기기(아이패드 포함)이면서 standalone 모드가 아니고 `installDismissed`가 false이면 설치 안내 배너를 보여 준다.
- “Safari의 공유 버튼 → 홈 화면에 추가”를 안내하고, “나중에”를 누르면 `installDismissed`를 저장한다.
- Chromium의 `beforeinstallprompt` 배너와 동시에 뜨지 않는다.

### I-04 봉인 번호·파일명

- `getSealCode(id)`: `fl_`와 하이픈을 제거한 뒤 마지막 6자리를 대문자로 반환한다(예: `82357A`).
- 카드에는 `No. 82357A`, 인증서에는 “봉인 번호” 행을 추가한다.
- 파일명은 `future-letter_YYYY-MM-DD_<봉인번호>.fletter`, 텍스트 내보내기는 `future-letter_YYYY-MM-DD_<봉인번호>.txt`, 번들은 `future-letter-backup_YYYY-MM-DD.fletters`로 한다.
- 봉인 번호는 사람이 읽기 위한 식별자이며 보안 토큰이 아니다. AAD와 암호화는 기존 `id`를 그대로 쓴다.

### I-05 열람일 빠른 선택

- `addMonthsClamped`, `getSealDatePresets(now)`를 추가한다.
- 프리셋: “1년 뒤”(내년 같은 날 09:00), “6개월 뒤”, “3년 뒤”.
- 월말 보정(8월 31일 + 6개월 → 2월 말)을 적용한다.
- 프리셋을 누르면 `datetime-local` 값이 바뀌고 D-day 힌트·오류 상태를 갱신한다.

### I-06 우체통 상태 필터

- 필터: 전체 / 열 수 있음 / 봉인됨 / 읽음. 각 버튼에 개수를 표시하고 `aria-pressed`를 사용한다.
- 필터링 후에도 기존 정렬(열 수 있음 → 봉인됨 열람일 빠른 순 → 읽음 최근 순)을 유지한다.
- 전체 편지가 0통일 때만 기존 빈 화면을 보여 주고, 선택한 필터에만 편지가 없으면 “이 상태의 편지가 없어요”를 보여 준다.

### I-07 접근성 정리

- 작성 화면·봉인 모달의 개별 필드 오류에서 `role="alert"`를 제거한다. 오류 요약(`role="alert"`, 포커스 이동)과 `aria-describedby`가 안내를 담당한다. 열람 화면의 단일 오류 메시지는 `role="alert"`를 유지한다.
- 읽기 화면에 “글자 크게” 토글을 추가한다. `letter-paper.is-large-text` 클래스로 본문 1.2rem·줄 높이 2.0, 제목 확대. `aria-pressed`를 갱신한다.

### I-08 선택형 카드 별명

- 카드 상단에 별명 편집 아이콘 버튼을 추가한다. 별명이 있으면 카드 제목 자리에 별명을, 없으면 기존 일반 라벨을 보여 준다.
- 별명 편집 대화상자: 최대 24자, 한 줄, “별명은 이 기기에만 저장되고 기기 키로 암호화돼요. `.fletter` 파일과 인쇄물에는 들어가지 않아요.” 안내, 저장·별명 지우기·취소.
- `setCardLabel`/`clearCardLabel`은 서비스에서 처리한다. IndexedDB 오류 시 “별명을 저장하지 못했어요”를 보여 준다.

### I-09 백업 파일 `.fletters`

- 우체통 “보관 상태” 패널에 “우체통 백업(.fletters)” 버튼을 둔다.
- 가져오기 영역은 `.fletter`와 `.fletters`를 모두 받는다. 확장자가 `.fletters`이거나 번들 형식이면 번들 가져오기로 처리한다.
- 번들 가져오기 결과는 “N통을 가져왔어요 · 이미 있어 M통은 건너뜀” 형태로 안내한다.

### I-10 파일 지문·보관 체크리스트

- `getFileFingerprint(sealed)`는 `serializeLetterFile(sealed)`의 UTF-8 바이트를 SHA-256으로 해시한 64자리 16진수를 반환한다.
- 인증서에는 앞 16자리를 4자씩 묶어 `A1B2 C3D4 E5F6 7890` 형태로 표시한다.
- 완료 화면과 인증서 대화상자에서 지문을 사용한다.
- 완료 화면에 체크박스 3개짜리 보관 체크리스트를 둔다(파일 저장·비밀번호 보관·캘린더 추가). 체크 상태는 저장하지 않는다.

### I-11 앱 정보·진단

- 푸터에 앱 버전(`v1.1.0`)과 “앱 정보” 버튼을 추가한다.
- 앱 정보 대화상자: 버전, 저장소 사용 가능 여부, 영구 보관 상태, 사용량, 서비스 워커 준비 여부, standalone 여부, 시간 잠금 한계 안내.
- Vite `define`으로 `__APP_VERSION__`을 주입한다.

### I-12 교사용 수업 가이드

- `docs/TEACHER_GUIDE.md`: 40분 수업 흐름, 준비물, 파일 수집·보관, 교사가 내용을 볼 수 없다는 안내, 시간 잠금 한계, 공용 기기 주의.

### I-13 CI 보강

- `.github/workflows/ci.yml`: `pull_request`에서 `npm ci` → `npm run check`(BASE_PATH `/future-letter/`).
- 기존 `deploy.yml`은 유지한다. Actions 버전은 최신 안정 버전을 확인해 Node 20 deprecation 경고를 줄인다.

## 4. 테스트 계획

### 단위·통합 테스트 추가

- `calendar.test.ts`: UTC 변환, UID/DTSTART/DTEND, CRLF, 편지 평문 미포함, ics 파일명.
- `bundle.test.ts`: 번들 직렬화·파싱, 10MB·200통 제한, 버전 오류, 손상 편지 거부, 로컬 메타 미포함.
- `fingerprint.test.ts`: 결정성, 변조 시 변경, 16자리 표시 형식.
- `label-crypto.test.ts`: 암호화·복호화 왕복, 다른 키 실패, IV 매번 다름.
- `letter.test.ts`: `getSealCode`, 파일명, 6개월/3년 프리셋, 월말 보정, 큰 글씨 CSS는 E2E/수동 확인.
- `storage.test.ts`: v2 업그레이드, 라벨 CRUD, v1→v2 마이그레이션 시 기존 편지 보존.
- `service.test.ts`: 별명 저장·삭제, 번들 내보내기·가져오기(중복 건너뜀), 봉인 결과의 fingerprint.
- `dom`/UI 보조 함수가 순수 함수로 분리되는 경우 함께 테스트한다.

### 브라우저 점검(ego lite)

- GitHub Pages에 배포된 URL에서 봉인→`.fletter` 다운로드→완료 화면(지문·캘린더·체크리스트)→우체통.
- `.ics` 파일 내용 확인, 캘린더 파일 다운로드 이벤트 확인.
- 카드 별명 저장→새로고침 후 별명 유지(복호화)→별명 지우기→IndexedDB `labels`에 평문 없음 확인.
- `.fletters` 내보내기→새 출처에서 가져오기→중복 재가져오기 시 건너뜀.
- 상태 필터, 봉인일 프리셋, 글자 크게 토글, 잠금 화면 캘린더 버튼.
- iOS 설치 안내 배너는 UA를 모바일 iOS로 에뮬레이션해 표시 확인.
- 오프라인 새로고침, `BASE_PATH=/future-letter/` 빌드 확인.

## 5. 완료 기준

- [x] `npm run check` 통과(타입 검사·단위/통합 테스트 104개·프로덕션 빌드).
- [x] 기존 v1.0 기능(봉인·열람·중복·변조·오프라인) 회귀 없음.
- [x] `.fletter`와 IndexedDB `letters`에 평문이 없고, `labels`에는 암호문만 있다.
- [x] GitHub Pages 배포 성공, 배포 URL에서 새 기능과 오프라인 동작 확인.
- [x] `README.md`, `docs/UPDATELOG.md` 갱신.

## 6. 구현 결과 (2026-12-23)

- I-01~I-13을 모두 구현했습니다. 암호화 음성·사진(v2), Guardian key share, 다크 모드, 헤더 기반 CSP는 계획대로 다음 단계로 남겼습니다.
- Vitest 테스트가 78개에서 104개로 늘었고, UTC·America/New_York·Asia/Seoul 시간대에서 모두 통과했습니다.
- ego lite 브라우저로 로컬 프로덕션 빌드와 GitHub Pages 배포 URL에서 새 기능, 서비스 워커 업데이트, 오프라인 새로고침을 확인했습니다.
- GitHub Actions에서 PR 검사(`ci.yml`)와 `main` 배포(`deploy.yml`)가 동작하며, v1.1 배포가 성공했습니다.
