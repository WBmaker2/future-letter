# `.fletter` 파일 형식 명세 (v1 · v2)와 복구 도구

이 문서는 “미래의 나에게”가 만드는 `.fletter` 파일과 `.fletters` 백업 파일의 공개 명세입니다. 앱이 없어져도 파일을 복호화할 수 있도록 알고리즘·AAD·저장 구조를 고정합니다.

- 구현: `src/domain/schema.ts`, `src/crypto/letter-crypto.ts`, `src/crypto/letter-crypto-v2.ts`
- 오프라인 복구 도구: `scripts/recover-fletter.mjs`

## 1. 공통 규칙

- 문자 인코딩: UTF-8. JSON 문자열은 NFC로 정규화한다.
- `id`: `fl_`로 시작하는 8~64자 영숫자·하이픈.
- `createdAt`·`openAt`: ISO 8601 UTC 문자열(`toISOString()`), `openAt > createdAt`.
- 암호: AES-GCM 256비트, 인증 태그 128비트, 랜덤 96비트(12바이트) IV.
- 키 유도: PBKDF2-HMAC-SHA-256, 랜덤 16바이트 salt, 600,000회 반복(허용 범위 100,000~2,000,000 정수).
- 비밀번호: NFKC 정규화 후 4~64 코드 포인트. 앞뒤 공백도 문자로 취급한다.
- 복구 코드·보관자 키: Crockford Base32 20자리(100비트)를 `XXXX-XXXX-XXXX-XXXX-XXXX`로 표시. 유도 시 소문자→대문자, `I/L→1`, `O→0`, 구분 문자 제거 후 NFKC 정규화한 문자열을 사용한다.
- base64는 엄격한 표준 base64만 허용한다.
- `ciphertext`·`wrappedKey`에는 암호문 뒤에 16바이트 인증 태그가 붙는다.

## 2. v1 — 비밀번호 직접 유도

```json
{
  "format": "future-letter",
  "version": 1,
  "id": "fl_…",
  "createdAt": "2026-12-23T04:59:26.651Z",
  "openAt": "2027-12-23T00:00:00.000Z",
  "kdf": { "name": "PBKDF2", "hash": "SHA-256", "iterations": 600000, "salt": "<base64 16B>" },
  "cipher": { "name": "AES-GCM", "iv": "<base64 12B>" },
  "ciphertext": "<base64: ciphertext || tag>"
}
```

- 키: `PBKDF2(NFKC(password), salt, iterations)` → AES-GCM 256.
- AAD: `future-letter:v1|{id}|{openAt}` (문자열 그대로 UTF-8).
- 평문: `{ recipient, title, body, theme }` JSON.
- 파일 크기 상한 1MB.

## 3. v2 — 봉투 암호화 + 복구 코드 + 보관자 키 + 첨부

```json
{
  "format": "future-letter",
  "version": 2,
  "id": "fl_…",
  "createdAt": "…",
  "openAt": "…",
  "keyWraps": {
    "password": {
      "kdf": { "name": "PBKDF2", "hash": "SHA-256", "iterations": 600000, "salt": "<16B>" },
      "cipher": { "name": "AES-GCM", "iv": "<12B>" },
      "wrappedKey": "<base64: 48B>"
    },
    "recovery": { "…선택…": "복구 코드로 감싼 같은 CEK" },
    "guardian": { "…선택…": "보관자 키로 감싼 같은 CEK" }
  },
  "payload": {
    "cipher": { "name": "AES-GCM", "iv": "<12B>" },
    "ciphertext": "<base64: 암호화된 payload JSON>"
  },
  "attachments": [
    { "id": "at_…", "iv": "<12B>", "ciphertext": "<base64: 암호화된 바이너리>" }
  ]
}
```

### 3.1 데이터 키와 래핑

1. 랜덤 256비트 CEK(데이터 키)를 만든다.
2. 각 키 래핑은 별도 salt로 `KEK = PBKDF2(secret, salt, iterations)`를 유도한다.
   - password: 원래 비밀번호(NFKC 정규화)
   - recovery/guardian: 정규화한 복구 코드/보관자 키
3. `wrappedKey = AES-GCM-Wrap(CEK, KEK, iv, AAD)`.
   - AAD: `future-letter:v2|{id}|{openAt}|wrap:{password|recovery|guardian}`
   - 결과는 32바이트 CEK + 16바이트 태그 = 48바이트.
4. `keyWraps.password`는 필수, `recovery`·`guardian`은 선택이다.

### 3.2 평문 payload

```json
{
  "recipient": "…",
  "title": "…",
  "body": "…",
  "theme": "classic | starry | postbox",
  "attachments": [
    { "id": "at_…", "kind": "image | audio", "mime": "image/jpeg | audio/webm | audio/ogg | audio/mp4", "name": "…", "size": 12345 }
  ]
}
```

- 평문 JSON을 CEK로 AES-GCM 암호화한다. IV는 12바이트 랜덤.
- AAD: `future-letter:v2|{id}|{openAt}|payload`.

### 3.3 첨부

- 사진 1장·음성 1개, 각각 2,000,000바이트 이하. 전체 `.fletter` 상한 8MB.
- 각 첨부는 별도 랜덤 IV로 CEK로 암호화한다.
- AAD: `future-letter:v2|{id}|{openAt}|attachment:{attachment.id}`.
- 첨부의 이름·종류·MIME·크기는 payload 안에만 있고, 바깥에는 `id`·`iv`·`ciphertext`만 둔다.

### 3.4 열기 규칙

- 비밀번호 래핑 또는 복구 코드 래핑 중 하나로 CEK를 푼다.
- `keyWraps.guardian`이 있으면 **보관자 키도 필수**다. 보관자 키 래핑으로 같은 CEK를 풀어 payload를 한 번 더 복호화하고, 두 평문이 바이트 단위로 같은지 확인한다.
- 키 래핑·payload·첨부 중 하나라도 인증 실패하면 전체를 연다.
- 평문 payload의 첨부 메타데이터 수·ID·크기가 실제 첨부와 맞지 않으면 실패한다.

## 4. `.fletters` 백업 파일

```json
{
  "format": "future-letter-bundle",
  "version": 1,
  "exportedAt": "…",
  "letters": ["…v1 또는 v2 SealedLetter…"]
}
```

- 최대 200통, 20MB 이하.
- 로컬 메타(`storageKey`, `addedAt`, `openedAt`, `source`)와 카드 별명은 포함하지 않는다.
- 가져오기 시 모든 편지를 먼저 검증하고, 같은 `id`가 이미 있으면 건너뛴다.

## 5. 오프라인 복구 도구

```bash
node scripts/recover-fletter.mjs my-letter.fletter --out recovered
```

- 터미널에서 비밀번호·복구 코드·보관자 키를 가려진 입력으로 묻는다.
- 결과: `recovered/letter.txt`, 첨부는 `attachment-1.jpg`, `attachment-2.webm` 등으로 저장.
- 자동화할 때만 환경 변수 `FLETTER_PASSWORD`, `FLETTER_RECOVERY`, `FLETTER_GUARDIAN`을 사용한다.
- 네트워크를 사용하지 않으며 비밀 값을 출력·저장하지 않는다.

## 6. 호환성 원칙

- v1 파일은 계속 열 수 있어야 한다.
- v2 파일은 v2를 아는 앱·복구 도구에서만 열 수 있다. 알 수 없는 상위 버전은 “새 버전” 오류로 거부한다.
- 알고리즘을 바꿀 때는 새 `version`을 올리고, 기존 버전 복호화 경로를 유지한다.
