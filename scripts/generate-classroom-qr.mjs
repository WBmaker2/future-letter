#!/usr/bin/env node
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = path.join(root, 'public', 'classroom-qr.svg');
const url = 'https://wbmaker2.github.io/future-letter/';
const svg = await QRCode.toString(url, {
  type: 'svg',
  margin: 1,
  errorCorrectionLevel: 'M',
  color: { dark: '#231f1a', light: '#fbf4e3' },
});
await writeFile(target, svg, 'utf8');
console.log('classroom QR written:', target);
