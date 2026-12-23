import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const iconsDir = path.join(root, 'public', 'icons');

await mkdir(iconsDir, { recursive: true });

const jobs = [
  { src: 'icon.svg', out: 'icon-192.png', size: 192 },
  { src: 'icon.svg', out: 'icon-512.png', size: 512 },
  { src: 'icon-maskable.svg', out: 'icon-maskable-512.png', size: 512 },
  { src: 'icon.svg', out: 'apple-touch-icon.png', size: 180 },
];

for (const job of jobs) {
  await sharp(path.join(iconsDir, job.src))
    .resize(job.size, job.size)
    .png()
    .toFile(path.join(iconsDir, job.out));
  console.log(`generated ${job.out} (${job.size}x${job.size})`);
}
