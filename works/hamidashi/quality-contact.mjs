import sharp from 'sharp';
import {existsSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=dirname(fileURLToPath(import.meta.url));
for(const id of ['p11-2','p12-2','p16-1','p14-2']){
  if(![1,2].every(k=>existsSync(join(root,`art/cand/quality-round1/${id}.${k}.png`))))continue;
  const inputs=[];
  for(let k=1;k<=2;k++){
    inputs.push({input:await sharp(join(root,`art/cand/quality-round1/${id}.${k}.png`)).resize(720,520,{fit:'contain',background:'white'}).png().toBuffer(),left:(k-1)*740,top:40});
    inputs.push({input:Buffer.from(`<svg width="720" height="40"><text x="12" y="28" font-size="24">${id} candidate ${k}</text></svg>`),left:(k-1)*740,top:0});
  }
  await sharp({create:{width:1460,height:560,channels:3,background:'#ddd'}}).composite(inputs).png().toFile(join(root,`out/lettering-review/quality-${id}-contact.png`));
}
