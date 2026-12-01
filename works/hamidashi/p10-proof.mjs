import sharp from 'sharp';
import {copyFileSync,renameSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=dirname(fileURLToPath(import.meta.url));
const dir=join(root,'out/lettering-review');
const corrected=join(dir,'print-correction/manga-010.png');
const original=join(dir,'p10-before-box-fix.png');
const inputs=[];
for(const [i,path] of [original,corrected].entries()){
  const m=await sharp(path).metadata(),left=Math.round(m.width*.42-320),top=Math.round(m.height*.29-320);
  const crop=await sharp(path).extract({left,top,width:640,height:640}).png().toBuffer();
  inputs.push({input:crop,left:i*660,top:30},{input:Buffer.from(`<svg width="640" height="30"><text x="8" y="22" font-size="18">P10-2 ${i?'FIXED white double-rule box':'BEFORE tone-filled box'} — native pixels</text></svg>`),left:i*660,top:0});
}
await sharp({create:{width:1300,height:670,channels:3,background:'#ddd'}}).composite(inputs).png().toFile(join(dir,'p10-box-before-after.png'));
const target=join(root,'out/print/manga-010.png');
copyFileSync(corrected,target+'.new');renameSync(target+'.new',target);
const digest=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
if(digest(target)!==digest(corrected)||digest(target)===digest(original))throw Error('P10 corrected print not published');
console.log('PASS: corrected P10 print published; byte-identical to correction render and different from rejected tone-fill proof.');
