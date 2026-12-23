# .fletter 형식 테스트 벡터

형식 명세(`docs/FORMAT.md`) 검증용 고정 벡터입니다. 실제 앱의 난수 생성과 별개로 salt·IV·데이터 키를 고정해 만들었습니다. **실제 편지 보관에 사용하지 마세요.**

| 파일 | 버전 | 비밀번호 | 복구 코드 | 보관자 키 | 열람일 |
| --- | --- | --- | --- | --- | --- |
| `v1-basic.fletter` | 1 | `vector-password-1234` | 없음 | 없음 | 2027-12-23T00:00:00.000Z |
| `v2-recovery-guardian.fletter` | 2 | `vector-password-1234` | `0123-4567-89AB-CDEF-GHJK` | `MNPQ-RSTV-WXYZ-2345-6789` | 2027-12-23T00:00:00.000Z |

## 기대 평문

- v1: 받는 사람 `1년 뒤의 나`, 제목 `테스트 벡터 v1`, 테마 `classic`
- v2: 받는 사람 `1년 뒤의 나`, 제목 `테스트 벡터 v2`, 테마 `starry`, 사진 첨부 8바이트(`[1..8]`), 음성 첨부 6바이트(`[9..14]`)

## 복구 도구로 확인

```bash
FLETTER_PASSWORD='vector-password-1234' node scripts/recover-fletter.mjs docs/format-vectors/v1-basic.fletter --out /tmp/v1
FLETTER_PASSWORD='vector-password-1234' FLETTER_GUARDIAN='MNPQ-RSTV-WXYZ-2345-6789' node scripts/recover-fletter.mjs docs/format-vectors/v2-recovery-guardian.fletter --out /tmp/v2
FLETTER_RECOVERY='0123-4567-89AB-CDEF-GHJK' FLETTER_GUARDIAN='MNPQ-RSTV-WXYZ-2345-6789' node scripts/recover-fletter.mjs docs/format-vectors/v2-recovery-guardian.fletter --out /tmp/v2-recovery
```

재생성: `node scripts/generate-format-vectors.mjs`
