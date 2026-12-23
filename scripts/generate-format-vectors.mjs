#!/usr/bin/env node
/**
 * 형식 테스트 벡터를 고정된 salt·IV·데이터 키로 생성한다.
 * 결과물: docs/format-vectors/*.fletter 및 README.md
 * 실제 앱의 난수 생성과 별개로, 형식 명세 검증용으로만 사용한다.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { webcrypto } from 'node:crypto';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'docs', 'format-vectors');
const cryptoApi = globalThis.crypto?.subtle ? globalThis.crypto : webcrypto;
const encoder = new TextEncoder();

const PASSWORD = 'vector-password-1234';
const RECOVERY = '0123-4567-89AB-CDEF-GHJK';
const GUARDIAN = 'MNPQ-RSTV-WXYZ-2345-6789';
const ITERATIONS = 600_000;

function bytes(start, length) {
  return Uint8Array.from({ length }, (_, index) => (start + index) % 256);
}
function toBase64(value) {
  return Buffer.from(value).toString('base64');
}
function toArrayBuffer(value) {
  return value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength);
}
function normalizeRecovery(value) {
  return value
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[IL]/g, '1')
    .replace(/O/g, '0')
    .replace(/[^0-9A-Z]/g, '');
}

async function deriveKey(secret, salt, iterations = ITERATIONS) {
  const baseKey = await cryptoApi.subtle.importKey(
    'raw',
    toArrayBuffer(encoder.encode(secret.normalize('NFKC'))),
    { name: 'PBKDF2' },
    false,
    ['deriveKey'],
  );
  return cryptoApi.subtle.deriveKey(
    { name: 'PBKDF2', salt: toArrayBuffer(salt), iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey', 'encrypt', 'decrypt'],
  );
}

async function encryptWithKey(key, data, iv, aadText) {
  const encrypted = await cryptoApi.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(encoder.encode(aadText)),
      tagLength: 128,
    },
    key,
    toArrayBuffer(data),
  );
  return new Uint8Array(encrypted);
}

async function wrapCek(cek, secret, salt, iv, aadText) {
  const kek = await deriveKey(secret, salt);
  const wrapped = await cryptoApi.subtle.wrapKey(
    'raw',
    cek,
    kek,
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(encoder.encode(aadText)),
      tagLength: 128,
    },
  );
  return {
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations: ITERATIONS,
      salt: toBase64(salt),
    },
    cipher: { name: 'AES-GCM', iv: toBase64(iv) },
    wrappedKey: toBase64(new Uint8Array(wrapped)),
  };
}

async function makeV1() {
  const id = 'fl_00000000-0000-4000-8000-000000000101';
  const createdAt = '2026-12-23T00:00:00.000Z';
  const openAt = '2027-12-23T00:00:00.000Z';
  const payload = {
    recipient: '1년 뒤의 나',
    title: '테스트 벡터 v1',
    body: '이 파일은 .fletter v1 형식 테스트 벡터예요.',
    theme: 'classic',
  };
  const salt = bytes(0, 16);
  const iv = bytes(16, 12);
  const key = await deriveKey(PASSWORD, salt);
  const ciphertext = await encryptWithKey(
    key,
    encoder.encode(JSON.stringify(payload)),
    iv,
    `future-letter:v1|${id}|${openAt}`,
  );
  return {
    format: 'future-letter',
    version: 1,
    id,
    createdAt,
    openAt,
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations: ITERATIONS,
      salt: toBase64(salt),
    },
    cipher: { name: 'AES-GCM', iv: toBase64(iv) },
    ciphertext: toBase64(ciphertext),
  };
}

async function makeV2() {
  const id = 'fl_00000000-0000-4000-8000-000000000202';
  const createdAt = '2026-12-23T00:00:00.000Z';
  const openAt = '2027-12-23T00:00:00.000Z';
  const cek = await cryptoApi.subtle.importKey(
    'raw',
    toArrayBuffer(bytes(32, 32)),
    'AES-GCM',
    true,
    ['encrypt', 'decrypt'],
  );

  const payload = {
    recipient: '1년 뒤의 나',
    title: '테스트 벡터 v2',
    body: '이 파일은 첨부·복구 코드·보관자 키가 있는 v2 테스트 벡터예요.',
    theme: 'starry',
    attachments: [
      {
        id: 'at_00000000-0000-4000-8000-00000000201',
        kind: 'image',
        mime: 'image/jpeg',
        name: '테스트 사진.jpg',
        size: 8,
      },
      {
        id: 'at_00000000-0000-4000-8000-00000000202',
        kind: 'audio',
        mime: 'audio/webm',
        name: '테스트 음성.webm',
        size: 6,
      },
    ],
  };

  const passwordWrap = await wrapCek(
    cek,
    PASSWORD,
    bytes(64, 16),
    bytes(80, 12),
    `future-letter:v2|${id}|${openAt}|wrap:password`,
  );
  const recoveryWrap = await wrapCek(
    cek,
    normalizeRecovery(RECOVERY),
    bytes(96, 16),
    bytes(112, 12),
    `future-letter:v2|${id}|${openAt}|wrap:recovery`,
  );
  const guardianWrap = await wrapCek(
    cek,
    normalizeRecovery(GUARDIAN),
    bytes(128, 16),
    bytes(144, 12),
    `future-letter:v2|${id}|${openAt}|wrap:guardian`,
  );

  const payloadIv = bytes(160, 12);
  const payloadCiphertext = await encryptWithKey(
    cek,
    encoder.encode(JSON.stringify(payload)),
    payloadIv,
    `future-letter:v2|${id}|${openAt}|payload`,
  );

  const imageData = Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]);
  const audioData = Uint8Array.from([9, 10, 11, 12, 13, 14]);
  const imageIv = bytes(176, 12);
  const audioIv = bytes(192, 12);
  const imageCiphertext = await encryptWithKey(
    cek,
    imageData,
    imageIv,
    `future-letter:v2|${id}|${openAt}|attachment:${payload.attachments[0].id}`,
  );
  const audioCiphertext = await encryptWithKey(
    cek,
    audioData,
    audioIv,
    `future-letter:v2|${id}|${openAt}|attachment:${payload.attachments[1].id}`,
  );

  return {
    format: 'future-letter',
    version: 2,
    id,
    createdAt,
    openAt,
    keyWraps: {
      password: passwordWrap,
      recovery: recoveryWrap,
      guardian: guardianWrap,
    },
    payload: {
      cipher: { name: 'AES-GCM', iv: toBase64(payloadIv) },
      ciphertext: toBase64(payloadCiphertext),
    },
    attachments: [
      {
        id: payload.attachments[0].id,
        iv: toBase64(imageIv),
        ciphertext: toBase64(imageCiphertext),
      },
      {
        id: payload.attachments[1].id,
        iv: toBase64(audioIv),
        ciphertext: toBase64(audioCiphertext),
      },
    ],
  };
}

await mkdir(outDir, { recursive: true });
const v1 = await makeV1();
const v2 = await makeV2();
await writeFile(
  path.join(outDir, 'v1-basic.fletter'),
  `${JSON.stringify(v1, null, 2)}\n`,
  'utf8',
);
await writeFile(
  path.join(outDir, 'v2-recovery-guardian.fletter'),
  `${JSON.stringify(v2, null, 2)}\n`,
  'utf8',
);
await writeFile(
  path.join(outDir, 'README.md'),
  `# .fletter 형식 테스트 벡터

형식 명세(\`docs/FORMAT.md\`) 검증용 고정 벡터입니다. 실제 앱의 난수 생성과 별개로 salt·IV·데이터 키를 고정해 만들었습니다. **실제 편지 보관에 사용하지 마세요.**

| 파일 | 버전 | 비밀번호 | 복구 코드 | 보관자 키 | 열람일 |
| --- | --- | --- | --- | --- | --- |
| \`v1-basic.fletter\` | 1 | \`${PASSWORD}\` | 없음 | 없음 | 2027-12-23T00:00:00.000Z |
| \`v2-recovery-guardian.fletter\` | 2 | \`${PASSWORD}\` | \`${RECOVERY}\` | \`${GUARDIAN}\` | 2027-12-23T00:00:00.000Z |

## 기대 평문

- v1: 받는 사람 \`1년 뒤의 나\`, 제목 \`테스트 벡터 v1\`, 테마 \`classic\`
- v2: 받는 사람 \`1년 뒤의 나\`, 제목 \`테스트 벡터 v2\`, 테마 \`starry\`, 사진 첨부 8바이트(\`[1..8]\`), 음성 첨부 6바이트(\`[9..14]\`)

## 복구 도구로 확인

\`\`\`bash
FLETTER_PASSWORD='${PASSWORD}' node scripts/recover-fletter.mjs docs/format-vectors/v1-basic.fletter --out /tmp/v1
FLETTER_PASSWORD='${PASSWORD}' FLETTER_GUARDIAN='${GUARDIAN}' node scripts/recover-fletter.mjs docs/format-vectors/v2-recovery-guardian.fletter --out /tmp/v2
FLETTER_RECOVERY='${RECOVERY}' FLETTER_GUARDIAN='${GUARDIAN}' node scripts/recover-fletter.mjs docs/format-vectors/v2-recovery-guardian.fletter --out /tmp/v2-recovery
\`\`\`

재생성: \`node scripts/generate-format-vectors.mjs\`
`,
  'utf8',
);
console.log('format vectors written:', outDir);
