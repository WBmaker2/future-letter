#!/usr/bin/env node
/**
 * 미래의 나에게 — 오프라인 복구 도구
 *
 * 웹 앱이 없어져도 .fletter(v1·v2) 파일을 복호화해 텍스트와 첨부를 꺼낼 수 있다.
 * 비밀번호/복구 코드/보관자 키는 환경 변수 또는 가려진 입력으로만 받는다.
 *
 * 사용:
 *   node scripts/recover-fletter.mjs letter.fletter --out recovered
 *   FLETTER_PASSWORD=... node scripts/recover-fletter.mjs letter.fletter
 *   FLETTER_RECOVERY=... FLETTER_GUARDIAN=... node scripts/recover-fletter.mjs letter.fletter
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline';
import { webcrypto } from 'node:crypto';

const cryptoApi = globalThis.crypto?.subtle ? globalThis.crypto : webcrypto;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

const MIME_EXTENSION = {
  'image/jpeg': 'jpg',
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
};

function toArrayBuffer(bytes) {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

function base64ToBytes(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) {
    throw new Error('파일 안의 base64 데이터가 손상됐어요.');
  }
  return new Uint8Array(Buffer.from(value, 'base64'));
}

function normalizeRecoveryCode(value) {
  return value
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[IL]/g, '1')
    .replace(/O/g, '0')
    .replace(/[^0-9A-Z]/g, '');
}

async function deriveKey(secret, salt, iterations) {
  const baseKey = await cryptoApi.subtle.importKey(
    'raw',
    toArrayBuffer(encoder.encode(secret.normalize('NFKC'))),
    { name: 'PBKDF2' },
    false,
    ['deriveKey'],
  );
  return cryptoApi.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey', 'encrypt', 'decrypt'],
  );
}

async function decryptGcm(key, ivBase64, ciphertextBase64, aad) {
  const decrypted = await cryptoApi.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(base64ToBytes(ivBase64)),
      additionalData: toArrayBuffer(encoder.encode(aad)),
      tagLength: 128,
    },
    key,
    toArrayBuffer(base64ToBytes(ciphertextBase64)),
  );
  return new Uint8Array(decrypted);
}

async function unwrapDataKey(wrap, secret, id, openAt, label) {
  const kek = await deriveKey(
    secret,
    base64ToBytes(wrap.kdf.salt),
    wrap.kdf.iterations,
  );
  return cryptoApi.subtle.unwrapKey(
    'raw',
    toArrayBuffer(base64ToBytes(wrap.wrappedKey)),
    kek,
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(base64ToBytes(wrap.cipher.iv)),
      additionalData: toArrayBuffer(
        encoder.encode(`future-letter:v2|${id}|${openAt}|wrap:${label}`),
      ),
      tagLength: 128,
    },
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  );
}

function sameBytes(a, b) {
  if (a.byteLength !== b.byteLength) return false;
  let diff = 0;
  for (let index = 0; index < a.byteLength; index += 1) {
    diff |= a[index] ^ b[index];
  }
  return diff === 0;
}

function askHidden(question) {
  if (!process.stdin.isTTY) {
    return Promise.reject(
      new Error(
        '입력이 터미널이 아니에요. 환경 변수(FLETTER_PASSWORD, FLETTER_RECOVERY, FLETTER_GUARDIAN)로 값을 넘겨 주세요.',
      ),
    );
  }
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });
    const original = rl._writeToOutput.bind(rl);
    rl._writeToOutput = (text) => {
      if (text.includes(question)) original(text);
      else original('*');
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

async function getSecret(envName, question) {
  if (process.env[envName]) return process.env[envName];
  return askHidden(question);
}

function parseArgs(argv) {
  const result = { file: null, outDir: 'recovered', help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') result.help = true;
    else if (arg === '--out') {
      result.outDir = argv[index + 1] ?? result.outDir;
      index += 1;
    } else if (!result.file) result.file = arg;
  }
  return result;
}

async function decryptV1(file, secretInput) {
  if (!file.kdf || !file.cipher || typeof file.ciphertext !== 'string') {
    throw new Error('v1 편지 파일 형식이 올바르지 않아요.');
  }
  const password = await getSecretEnvOrPrompt(secretInput, 'FLETTER_PASSWORD', '비밀번호: ');
  const key = await deriveKey(
    password,
    base64ToBytes(file.kdf.salt),
    file.kdf.iterations,
  );
  const plaintext = await decryptGcm(
    key,
    file.cipher.iv,
    file.ciphertext,
    `future-letter:v1|${file.id}|${file.openAt}`,
  );
  return { payload: JSON.parse(decoder.decode(plaintext)), attachments: [] };
}

async function getSecretEnvOrPrompt(provided, envName, question) {
  if (provided) return provided;
  if (process.env[envName]) return process.env[envName];
  return askHidden(question);
}

async function decryptV2(file) {
  if (!file.keyWraps || !file.keyWraps.password || !file.payload) {
    throw new Error('v2 편지 파일 형식이 올바르지 않아요.');
  }
  if (!file.keyWraps.password.wrappedKey) {
    throw new Error('v2 편지 파일에 비밀번호 키가 없어요.');
  }

  let secret = process.env.FLETTER_PASSWORD ?? '';
  let isRecovery = false;
  let recoveryCode = process.env.FLETTER_RECOVERY ?? '';

  if (!secret && !recoveryCode) {
    const prompted = await askHidden('비밀번호 (복구 코드로 열려면 비워 두고 Enter): ');
    if (prompted) secret = prompted;
    else {
      recoveryCode = await askHidden('복구 코드: ');
      isRecovery = true;
    }
  } else if (!secret && recoveryCode) {
    isRecovery = true;
  }

  if (isRecovery && !file.keyWraps.recovery) {
    throw new Error('이 편지에는 복구 코드가 없어요.');
  }

  let guardianCode = process.env.FLETTER_GUARDIAN ?? '';
  if (file.keyWraps.guardian && !guardianCode) {
    guardianCode = await askHidden('보관자 키: ');
  }

  const payloadAad = `future-letter:v2|${file.id}|${file.openAt}|payload`;
  let cek;
  if (isRecovery) {
    cek = await unwrapDataKey(
      file.keyWraps.recovery,
      normalizeRecoveryCode(recoveryCode),
      file.id,
      file.openAt,
      'recovery',
    );
  } else {
    cek = await unwrapDataKey(
      file.keyWraps.password,
      secret,
      file.id,
      file.openAt,
      'password',
    );
  }

  const plaintext = await decryptGcm(
    cek,
    file.payload.cipher.iv,
    file.payload.ciphertext,
    payloadAad,
  );

  if (file.keyWraps.guardian) {
    if (!normalizeRecoveryCode(guardianCode)) {
      throw new Error('이 편지는 보관자 키가 함께 있어야 열 수 있어요.');
    }
    const guardianKey = await unwrapDataKey(
      file.keyWraps.guardian,
      normalizeRecoveryCode(guardianCode),
      file.id,
      file.openAt,
      'guardian',
    );
    const second = await decryptGcm(
      guardianKey,
      file.payload.cipher.iv,
      file.payload.ciphertext,
      payloadAad,
    );
    if (!sameBytes(plaintext, second)) {
      throw new Error('보관자 키가 이 편지와 맞지 않아요.');
    }
  }

  const payload = JSON.parse(decoder.decode(plaintext));
  const metas = Array.isArray(payload.attachments) ? payload.attachments : [];
  const encryptedAttachments = Array.isArray(file.attachments) ? file.attachments : [];
  if (metas.length !== encryptedAttachments.length) {
    throw new Error('첨부 정보가 서로 맞지 않아요.');
  }
  const attachments = [];
  for (const encrypted of encryptedAttachments) {
    const meta = metas.find((item) => item.id === encrypted.id);
    if (!meta) throw new Error('첨부 정보를 찾지 못했어요.');
    const data = await decryptGcm(
      cek,
      encrypted.iv,
      encrypted.ciphertext,
      `future-letter:v2|${file.id}|${file.openAt}|attachment:${encrypted.id}`,
    );
    if (data.byteLength !== meta.size) {
      throw new Error('첨부 크기가 맞지 않아요.');
    }
    attachments.push({ meta, data });
  }

  return { payload, attachments };
}

function usage() {
  console.log(`미래의 나에게 — 오프라인 복구 도구

사용법:
  node scripts/recover-fletter.mjs <편지.fletter> [--out <폴더>]

비밀 값 입력:
  터미널에서 가려진 입력으로 묻습니다. 자동화할 때만 환경 변수를 쓰세요.
    FLETTER_PASSWORD   비밀번호
    FLETTER_RECOVERY   복구 코드 (비밀번호 대신)
    FLETTER_GUARDIAN   보관자 키 (해당 편지에 보관자 키가 걸린 경우)

결과:
  <폴더>/letter.txt 와 첨부 파일(attachment-1.jpg 등)을 저장합니다.
  이 도구는 네트워크를 사용하지 않으며 비밀 값을 출력하거나 저장하지 않습니다.`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.file) {
    usage();
    process.exitCode = args.help ? 0 : 1;
    return;
  }

  const rawText = await readFile(args.file, 'utf8');
  const file = JSON.parse(rawText);
  if (file.format !== 'future-letter') {
    throw new Error('미래의 나에게 .fletter 파일이 아니에요.');
  }

  let result;
  if (file.version === 1) {
    result = await decryptV1(file);
  } else if (file.version === 2) {
    result = await decryptV2(file);
  } else if (file.version > 2) {
    throw new Error('이 복구 도구보다 새 버전에서 만든 파일이에요.');
  } else {
    throw new Error('지원하지 않는 파일 버전이에요.');
  }

  const { payload, attachments } = result;
  const openAt = new Date(file.openAt);
  const createdAt = new Date(file.createdAt);
  const lines = [
    '미래의 나에게',
    '',
    `받는 사람: ${payload.recipient ?? ''}`,
    `제목: ${payload.title || '제목 없음'}`,
    `봉인일: ${createdAt.toLocaleString('ko-KR')}`,
    `열람일: ${openAt.toLocaleString('ko-KR')}`,
    `ID: ${file.id}`,
    '',
    '---',
    '',
    String(payload.body ?? ''),
    '',
  ];

  await mkdir(args.outDir, { recursive: true });
  const textPath = path.join(args.outDir, 'letter.txt');
  await writeFile(textPath, `\uFEFF${lines.join('\n')}`, 'utf8');
  console.log(`복원 완료: ${textPath}`);

  for (let index = 0; index < attachments.length; index += 1) {
    const { meta, data } = attachments[index];
    const extension = MIME_EXTENSION[meta.mime] ?? 'bin';
    const outputName = `attachment-${index + 1}.${extension}`;
    const outputPath = path.join(args.outDir, outputName);
    await writeFile(outputPath, data);
    console.log(`첨부 복원: ${outputPath} (${meta.kind}, 원래 이름: ${meta.name})`);
  }
  if (attachments.length === 0 && Array.isArray(payload.attachments) && payload.attachments.length > 0) {
    console.log('첨부 메타데이터는 있지만 복원된 첨부 데이터가 없어요.');
  }
}

main().catch((error) => {
  console.error(
    `복구하지 못했어요: ${error instanceof Error ? error.message : '알 수 없는 오류'}`,
  );
  process.exitCode = 1;
});
