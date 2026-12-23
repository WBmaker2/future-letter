export class Base64Error extends Error {
  constructor(message = 'base64 데이터가 올바르지 않아요.') {
    super(message);
    this.name = 'Base64Error';
  }
}

const STRICT_BASE64 =
  /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    const chunk = bytes.subarray(index, index + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToBytes(value: string): Uint8Array {
  if (typeof value !== 'string') throw new Base64Error();
  if (value.length === 0) return new Uint8Array(0);
  if (value.length % 4 !== 0 || !STRICT_BASE64.test(value)) {
    throw new Base64Error();
  }

  let binary: string;
  try {
    binary = atob(value);
  } catch {
    throw new Base64Error();
  }

  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}
