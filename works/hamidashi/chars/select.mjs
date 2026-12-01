import { copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const dir = dirname(fileURLToPath(import.meta.url));
for (const [id, n] of [['souma', 1], ['gensai', 2], ['nagui', 3], ['hiyori', 2], ['teacher', 3]]) {
  copyFileSync(join(dir, `${id}.${n}.png`), join(dir, `${id}.png`));
}
for (const [id, crop] of [
  ['souma', {left: 340, top: 0, width: 390, height: 410}],
  ['gensai', {left: 565, top: 15, width: 459, height: 730}],
  ['hiyori', {left: 405, top: 0, width: 619, height: 760}],
  ['teacher', {left: 430, top: 15, width: 594, height: 720}],
]) {
  await sharp(join(dir, `${id}.png`)).extract(crop).png().toFile(join(dir, `${id}-face.png`));
}
