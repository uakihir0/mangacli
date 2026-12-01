import sharp from 'sharp';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=dirname(fileURLToPath(import.meta.url));
const crops=JSON.parse(readFileSync(join(root,'art/editorial-crops.json')));
const selections=JSON.parse(readFileSync(join(root,'art/selections.json')));
mkdirSync(join(root,'art/cand/editorial'),{recursive:true});
for(const [id,{source,box}] of Object.entries(crops)){
  const input=join(root,'art',source);
  const {width,height}=await sharp(input).metadata();
  const [x,y,w,h]=box;
  const cropped=await sharp(input).extract({left:Math.round(x*width),top:Math.round(y*height),width:Math.round(w*width),height:Math.round(h*height)}).png().toBuffer();
  selections[id]=`cand/editorial/${id}.png`;
  writeFileSync(join(root,'art',selections[id]),cropped);
}
const cells=Object.entries(crops);
const composites=[];
for(let i=0;i<cells.length;i++){
  const [id]=cells[i];
  const art=await sharp(join(root,'art',selections[id])).resize(500,480,{fit:'contain',background:'white'}).png().toBuffer();
  const label=Buffer.from(`<svg width="500" height="32"><rect width="500" height="32" fill="white"/><text x="12" y="24" font-size="22">${id} editorial crop</text></svg>`);
  composites.push({input:label,left:(i%2)*500,top:Math.floor(i/2)*512},{input:art,left:(i%2)*500,top:Math.floor(i/2)*512+32});
}
await sharp({create:{width:1000,height:Math.ceil(cells.length/2)*512,channels:3,background:'white'}}).composite(composites).png().toFile(join(root,'art/contacts/editorial-crops.png'));
writeFileSync(join(root,'art/selections.json'),JSON.stringify(selections,null,2)+'\n');
console.log(`Prepared ${cells.length} non-destructive editorial crops; originals retained`);
