import sharp from 'sharp';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const ids = process.argv.slice(2);
for (const id of ids.length ? ids : ['souma', 'hiyori', 'gensai', 'nagui']) {
  const tiles = await Promise.all([1, 2, 3].map(async (n) => ({
    input: await sharp(join(dir, `${id}.${n}.png`)).resize(640, 640).png().toBuffer(),
    left: (n - 1) * 640,
    top: 40,
  })));
  const labels = Buffer.from(`<svg width="1920" height="40"><rect width="1920" height="40" fill="white"/>${[1, 2, 3].map(n => `<text x="${(n - 1) * 640 + 16}" y="28" font-size="24">${id} candidate ${n}</text>`).join('')}</svg>`);
  await sharp({create: {width: 1920, height: 680, channels: 3, background: 'white'}})
    .composite([...tiles, {input: labels, left: 0, top: 0}]).png().toFile(join(dir, `${id}-contact.png`));
}
