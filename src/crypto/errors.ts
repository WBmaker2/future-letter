export class CryptoUnavailableError extends Error {
  constructor(
    message = '이 브라우저에서는 암호화 기능을 사용할 수 없어요. HTTPS 또는 localhost에서 열어 주세요.',
  ) {
    super(message);
    this.name = 'CryptoUnavailableError';
  }
}

export class DecryptError extends Error {
  constructor(
    message = '비밀번호가 맞지 않거나 파일이 손상됐어요. 대소문자와 띄어쓰기를 확인해 주세요.',
  ) {
    super(message);
    this.name = 'DecryptError';
  }
}
