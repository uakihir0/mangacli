import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import YAML from 'yaml';

const root=dirname(fileURLToPath(import.meta.url));
const panels=JSON.parse(readFileSync(join(root,'art/panel-data.json')));
const selections=JSON.parse(readFileSync(join(root,'art/selections.json')));
const missing=panels.filter(p=>!selections[p.id]||!existsSync(join(root,'art',selections[p.id])));
if(missing.length)throw Error(`Unselected panels: ${missing.map(p=>p.id).join(', ')}`);
const doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8'));
for(const p of panels){
  await sharp(join(root,'art',selections[p.id])).grayscale().png().toFile(join(root,'art',`${p.id}.png`));
  doc.assets[p.id]={src:`./art/${p.id}.png`};
  const panel=doc.pages.flatMap(page=>page.panels).find(panel=>panel.id===p.id);
  panel.layers=[{image:p.id,focus:[0.5,0.5]}];
}
writeFileSync(join(root,'manga.yaml'),YAML.stringify(doc));
console.log(`Placed ${panels.length} selected monochrome images across ${doc.pages.length} entries / 20 physical pages`);
