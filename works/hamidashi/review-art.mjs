import sharp from 'sharp';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=dirname(fileURLToPath(import.meta.url));
const spec=JSON.parse(readFileSync(join(root,'art/cand/prompts.json')));
const out=join(root,'art/contacts');
mkdirSync(out,{recursive:true});
const ids=process.argv.slice(2);
const roundIndex=ids.indexOf('--round');
const round=roundIndex<0?'':`round${ids.splice(roundIndex,2)[1]}/`;
const prefix=round.replace('/','-');
const pages=new Map();
for(const p of spec.panels.filter(p=>!ids.length||ids.includes(p.id))){
  const files=[1,2].map(n=>join(root,`art/cand/${round}${p.id}.${n}.png`));
  if(files.some(f=>!existsSync(f)))continue;
  const h=Math.min(650,Math.round(650*p.h/p.w));
  const inputs=await Promise.all(files.map(async(f,i)=>({input:await sharp(f).resize(650,h,{fit:'contain',background:'white'}).png().toBuffer(),left:i*650,top:32})));
  const label=Buffer.from(`<svg width="1300" height="32"><rect width="1300" height="32" fill="white"/><text x="12" y="24" font-size="22">${p.id} candidate 1</text><text x="662" y="24" font-size="22">${p.id} candidate 2</text></svg>`);
  const contact=await sharp({create:{width:1300,height:h+32,channels:3,background:'white'}}).composite([...inputs,{input:label,left:0,top:0}]).png().toBuffer();
  await sharp(contact).toFile(join(out,`${prefix}${p.id}.png`));
  const page=p.id.split('-')[0];
  if(!pages.has(page))pages.set(page,[]);
  pages.get(page).push(contact);
}
for(const [page,contacts] of pages){
  let top=0;const inputs=[];
  for(const c of contacts){const b=await sharp(c).resize({width:1100}).png().toBuffer();const m=await sharp(b).metadata();inputs.push({input:b,left:0,top});top+=m.height;}
  await sharp({create:{width:1100,height:top,channels:3,background:'white'}}).composite(inputs).png().toFile(join(out,`${prefix}${page}-board.png`));
}
console.log(`Contacts available for ${pages.size} pages`);
