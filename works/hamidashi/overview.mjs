import sharp from 'sharp';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=dirname(fileURLToPath(import.meta.url));
const out=join(root,process.argv[2]??'out/rough');
const files=readdirSync(out).filter(f=>/^manga-\d+.*\.png$/.test(f)).sort();
if(files.length!==19)throw Error(`Expected 19 rendered entries, found ${files.length}`);
const thumbs=[];
const width=420,height=610;
for(let i=0;i<files.length;i++){
  const page=i<14?i+1:i+2;
  const caption=i===13?'P14-15':`P${page}`;
  const left=(i%4)*width,top=Math.floor(i/4)*height;
  const label=Buffer.from(`<svg width="420" height="34"><rect width="420" height="34" fill="white"/><text x="12" y="26" font-size="23">${caption}</text></svg>`);
  thumbs.push({input:label,left,top},{input:await sharp(join(out,files[i])).resize(width-14,height-44,{fit:'contain',background:'white'}).png().toBuffer(),left:left+7,top:top+34});
}
await sharp({create:{width:width*4,height:Math.ceil(files.length/4)*height,channels:3,background:'#ddd'}}).composite(thumbs).png().toFile(join(out,'overview.png'));
console.log(`Overview: ${files.length} entries in numerical reading order, P14-15 kept together`);
