import { base64ToBytes, bytesToBase64 } from './base64';
import {
  CryptoUnavailableError,
  DecryptError,
  GuardianRequiredError,
} from './errors';
import {
  createAttachmentId,
  createLetterId,
  deriveAesKey,
  encoder,
  getCrypto,
  toArrayBuffer,
} from './key-derivation';
import { openLetter } from './letter-crypto';
import {
  generateRecoveryCode,
  normalizeRecoveryCode,
} from './recovery-code';
import {
  FORMAT,
  IV_BYTES,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS,
  SALT_BYTES,
  SEAL_ITERATIONS,
  VERSION,
  VERSION_V2,
} from '../domain/constants';
import {
  parseLetterPayload,
  PayloadValidationError,
  validateAttachmentMetaList,
} from '../domain/letter';
import { validatePasswordValue } from '../domain/password';
import { LetterFileError, validateLetterFile } from '../domain/schema';
import type {
  AttachmentInput,
  EncryptedAttachment,
  EnvelopeSealResult,
  KeyWrap,
  LetterPayload,
  OpenCredentials,
  OpenLetterResult,
  SealOptions,
  SealedLetter,
  SealedLetterV2,
} from '../domain/types';

const decoder = new TextDecoder('utf-8', { fatal: true });
const SUPPORTED_ATTACHMENT_SIZES = MAX_ATTACHMENTS;

export { base64ToBytes, bytesToBase64 };

function isPlainCredentials(
  credentials: OpenCredentials | string,
): credentials is OpenCredentials {
  return typeof credentials !== 'string';
}

function credentialsObject(
  credentials: OpenCredentials | string,
): OpenCredentials {
  return isPlainCredentials(credentials) ? credentials : { password: credentials };
}

function aadFor(
  id: string,
  openAt: string,
  suffix: string,
): Uint8Array {
  return encoder.encode(`future-letter:v2|${id}|${openAt}|${suffix}`);
}

async function encryptWithKey(
  cryptoApi: Crypto,
  key: CryptoKey,
  data: Uint8Array,
  aad: Uint8Array,
): Promise<{ iv: string; ciphertext: string }> {
  const iv = cryptoApi.getRandomValues(new Uint8Array(IV_BYTES));
  const encrypted = await cryptoApi.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(aad),
      tagLength: 128,
    },
    key,
    toArrayBuffer(data),
  );
  return {
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
  };
}

async function decryptWithKey(
  cryptoApi: Crypto,
  key: CryptoKey,
  ivBase64: string,
  ciphertextBase64: string,
  aad: Uint8Array,
): Promise<Uint8Array> {
  const iv = base64ToBytes(ivBase64);
  const ciphertext = base64ToBytes(ciphertextBase64);
  const decrypted = await cryptoApi.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(aad),
      tagLength: 128,
    },
    key,
    toArrayBuffer(ciphertext),
  );
  return new Uint8Array(decrypted);
}

async function wrapDataKey(
  cryptoApi: Crypto,
  cek: CryptoKey,
  secret: string,
  id: string,
  openAt: string,
  label: 'password' | 'recovery' | 'guardian',
): Promise<KeyWrap> {
  const salt = cryptoApi.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = cryptoApi.getRandomValues(new Uint8Array(IV_BYTES));
  const kek = await deriveAesKey(secret, salt, SEAL_ITERATIONS);
  const aad = aadFor(id, openAt, `wrap:${label}`);
  const wrapped = await cryptoApi.subtle.wrapKey(
    'raw',
    cek,
    kek,
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(aad),
      tagLength: 128,
    },
  );
  return {
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations: SEAL_ITERATIONS,
      salt: bytesToBase64(salt),
    },
    cipher: { name: 'AES-GCM', iv: bytesToBase64(iv) },
    wrappedKey: bytesToBase64(new Uint8Array(wrapped)),
  };
}

async function unwrapDataKey(
  wrap: KeyWrap,
  secret: string,
  id: string,
  openAt: string,
  label: 'password' | 'recovery' | 'guardian',
): Promise<CryptoKey> {
  const cryptoApi = getCrypto();
  try {
    const salt = base64ToBytes(wrap.kdf.salt);
    const iv = base64ToBytes(wrap.cipher.iv);
    const wrapped = base64ToBytes(wrap.wrappedKey);
    const kek = await deriveAesKey(secret, salt, wrap.kdf.iterations);
    return await cryptoApi.subtle.unwrapKey(
      'raw',
      toArrayBuffer(wrapped),
      kek,
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
        additionalData: toArrayBuffer(aadFor(id, openAt, `wrap:${label}`)),
        tagLength: 128,
      },
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt'],
    );
  } catch (error) {
    if (error instanceof CryptoUnavailableError) throw error;
    throw new DecryptError();
  }
}

function validateAttachmentInputs(
  inputs: AttachmentInput[] | undefined,
): AttachmentInput[] {
  if (!inputs || inputs.length === 0) return [];
  if (inputs.length > SUPPORTED_ATTACHMENT_SIZES) {
    throw new PayloadValidationError('사진은 한 장, 음성은 한 개까지 첨부할 수 있어요.');
  }
  const metas = validateAttachmentMetaList(
    inputs.map(({ id, kind, mime, name, size }) => ({
      id,
      kind,
      mime,
      name,
      size,
    })),
  );
  return inputs.map((input, index) => {
    const meta = metas[index]!;
    if (!(input.data instanceof Uint8Array)) {
      throw new PayloadValidationError('첨부 파일 데이터가 올바르지 않아요.');
    }
    if (input.data.byteLength !== meta.size) {
      throw new PayloadValidationError('첨부 파일 크기가 메타데이터와 맞지 않아요.');
    }
    if (input.data.byteLength > MAX_ATTACHMENT_BYTES) {
      throw new PayloadValidationError('첨부 파일은 2MB 이하만 넣을 수 있어요.');
    }
    return { ...input, ...meta };
  });
}

export function makeAttachmentMeta(input: {
  id?: string;
  kind: AttachmentInput['kind'];
  mime: string;
  name: string;
  data: Uint8Array;
}): AttachmentInput {
  const cryptoApi = getCrypto();
  return {
    id: input.id ?? createAttachmentId(cryptoApi),
    kind: input.kind,
    mime: input.mime,
    name: input.name,
    size: input.data.byteLength,
    data: input.data,
  };
}

export async function sealLetterV2(
  payload: LetterPayload,
  password: string,
  openAt: Date,
  options: SealOptions = {},
  now = new Date(),
): Promise<EnvelopeSealResult> {
  const passwordError = validatePasswordValue(password);
  if (passwordError) throw new Error(passwordError);
  if (Number.isNaN(openAt.getTime()) || Number.isNaN(now.getTime())) {
    throw new Error('열람일이 올바르지 않아요.');
  }

  const attachments = validateAttachmentInputs(options.attachments);
  const payloadWithAttachments: LetterPayload = {
    ...payload,
    ...(attachments.length > 0
      ? {
          attachments: validateAttachmentMetaList(
            attachments.map(({ id, kind, mime, name, size }) => ({
              id,
              kind,
              mime,
              name,
              size,
            })),
          ),
        }
      : {}),
  };
  const normalizedPayload = parseLetterPayload(payloadWithAttachments);

  const cryptoApi = getCrypto();
  const id = createLetterId(cryptoApi);
  const createdAt = now.toISOString();
  const openAtIso = openAt.toISOString();

  const cek = await cryptoApi.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt'],
  );

  const passwordWrap = await wrapDataKey(
    cryptoApi,
    cek,
    password,
    id,
    openAtIso,
    'password',
  );

  let recoveryCode: string | null = null;
  let recoveryWrap: KeyWrap | undefined;
  if (options.recovery) {
    recoveryCode = generateRecoveryCode();
    recoveryWrap = await wrapDataKey(
      cryptoApi,
      cek,
      normalizeRecoveryCode(recoveryCode),
      id,
      openAtIso,
      'recovery',
    );
  }

  let guardianCode: string | null = null;
  let guardianWrap: KeyWrap | undefined;
  if (options.guardian) {
    guardianCode = generateRecoveryCode();
    guardianWrap = await wrapDataKey(
      cryptoApi,
      cek,
      normalizeRecoveryCode(guardianCode),
      id,
      openAtIso,
      'guardian',
    );
  }

  const plaintext = encoder.encode(JSON.stringify(normalizedPayload));
  const encryptedPayload = await encryptWithKey(
    cryptoApi,
    cek,
    plaintext,
    aadFor(id, openAtIso, 'payload'),
  );

  const encryptedAttachments: EncryptedAttachment[] = [];
  for (const attachment of attachments) {
    const encrypted = await encryptWithKey(
      cryptoApi,
      cek,
      attachment.data,
      aadFor(id, openAtIso, `attachment:${attachment.id}`),
    );
    encryptedAttachments.push({
      id: attachment.id,
      iv: encrypted.iv,
      ciphertext: encrypted.ciphertext,
    });
  }

  const sealed: SealedLetterV2 = {
    format: FORMAT,
    version: VERSION_V2,
    id,
    createdAt,
    openAt: openAtIso,
    keyWraps: {
      password: passwordWrap,
      ...(recoveryWrap ? { recovery: recoveryWrap } : {}),
      ...(guardianWrap ? { guardian: guardianWrap } : {}),
    },
    payload: {
      cipher: { name: 'AES-GCM', iv: encryptedPayload.iv },
      ciphertext: encryptedPayload.ciphertext,
    },
    ...(encryptedAttachments.length > 0
      ? { attachments: encryptedAttachments }
      : {}),
  };

  return { sealed, recoveryCode, guardianCode };
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  let diff = 0;
  for (let index = 0; index < a.byteLength; index += 1) {
    diff |= (a[index] ?? 0) ^ (b[index] ?? 0);
  }
  return diff === 0;
}

export async function openLetterV2(
  sealed: SealedLetterV2,
  credentialsInput: OpenCredentials | string,
): Promise<OpenLetterResult> {
  const credentials = credentialsObject(credentialsInput);
  const password = credentials.password;
  const recoveryCode = credentials.recoveryCode
    ? normalizeRecoveryCode(credentials.recoveryCode)
    : '';
  const guardianCode = credentials.guardianCode
    ? normalizeRecoveryCode(credentials.guardianCode)
    : '';

  if (!password && !recoveryCode) {
    throw new DecryptError('비밀번호 또는 복구 코드를 입력해 주세요.');
  }
  if (sealed.keyWraps.guardian && !guardianCode) {
    throw new GuardianRequiredError();
  }

  const cryptoApi = getCrypto();
  let cek: CryptoKey;
  if (password) {
    cek = await unwrapDataKey(
      sealed.keyWraps.password,
      password,
      sealed.id,
      sealed.openAt,
      'password',
    );
  } else if (sealed.keyWraps.recovery) {
    cek = await unwrapDataKey(
      sealed.keyWraps.recovery,
      recoveryCode,
      sealed.id,
      sealed.openAt,
      'recovery',
    );
  } else {
    throw new DecryptError(
      '이 편지는 복구 코드가 없어요. 비밀번호를 입력해 주세요.',
    );
  }

  let payloadPlaintext: Uint8Array;
  try {
    payloadPlaintext = await decryptWithKey(
      cryptoApi,
      cek,
      sealed.payload.cipher.iv,
      sealed.payload.ciphertext,
      aadFor(sealed.id, sealed.openAt, 'payload'),
    );
  } catch (error) {
    if (error instanceof CryptoUnavailableError) throw error;
    throw new DecryptError();
  }

  if (sealed.keyWraps.guardian) {
    const guardianKey = await unwrapDataKey(
      sealed.keyWraps.guardian,
      guardianCode,
      sealed.id,
      sealed.openAt,
      'guardian',
    );
    let guardianPlaintext: Uint8Array;
    try {
      guardianPlaintext = await decryptWithKey(
        cryptoApi,
        guardianKey,
        sealed.payload.cipher.iv,
        sealed.payload.ciphertext,
        aadFor(sealed.id, sealed.openAt, 'payload'),
      );
    } catch {
      throw new DecryptError();
    }
    if (!sameBytes(payloadPlaintext, guardianPlaintext)) {
      throw new DecryptError();
    }
  }

  let payload: LetterPayload;
  try {
    const text = decoder.decode(payloadPlaintext);
    const raw: unknown = JSON.parse(text);
    payload = parseLetterPayload(raw);
  } catch (error) {
    if (error instanceof PayloadValidationError) throw new DecryptError();
    throw new DecryptError();
  }

  const metas = payload.attachments ?? [];
  const encryptedAttachments = sealed.attachments ?? [];
  if (metas.length !== encryptedAttachments.length) {
    throw new DecryptError();
  }
  const metaById = new Map(metas.map((meta) => [meta.id, meta]));
  const seen = new Set<string>();
  const attachments: OpenLetterResult['attachments'] = [];

  for (const encrypted of encryptedAttachments) {
    const meta = metaById.get(encrypted.id);
    if (!meta || seen.has(encrypted.id)) throw new DecryptError();
    seen.add(encrypted.id);
    let data: Uint8Array;
    try {
      data = await decryptWithKey(
        cryptoApi,
        cek,
        encrypted.iv,
        encrypted.ciphertext,
        aadFor(sealed.id, sealed.openAt, `attachment:${encrypted.id}`),
      );
    } catch (error) {
      if (error instanceof CryptoUnavailableError) throw error;
      throw new DecryptError();
    }
    if (data.byteLength !== meta.size) throw new DecryptError();
    attachments.push({ meta, data });
  }

  return { payload, attachments };
}

/**
 * v1·v2를 모두 처리하는 공개 진입점.
 * v1은 비밀번호만 받고, v2는 비밀번호/복구 코드/보관자 키를 받는다.
 */
export async function openLetterAuto(
  sealedInput: SealedLetter,
  credentialsInput: OpenCredentials | string,
): Promise<OpenLetterResult> {
  let sealed: SealedLetter;
  try {
    sealed = validateLetterFile(sealedInput);
  } catch (error) {
    if (error instanceof LetterFileError) throw new DecryptError();
    throw error;
  }

  if (sealed.version === VERSION) {
    const credentials = credentialsObject(credentialsInput);
    if (typeof credentialsInput !== 'string' && !credentials.password) {
      throw new DecryptError('비밀번호를 입력해 주세요.');
    }
    const payload = await openLetter(sealed, credentials.password ?? '');
    return { payload, attachments: [] };
  }

  return openLetterV2(sealed, credentialsInput);
}
