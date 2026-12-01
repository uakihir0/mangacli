import {copyFileSync,existsSync,mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
import sharp from 'sharp';
const root=dirname(fileURLToPath(import.meta.url)),audit=join(root,'out/audit'),web=join(root,'out/web'),backup=join(audit,'author-pm-before');
const snapshot=process.argv.includes('--snapshot');
if(snapshot){
  if(existsSync(backup))throw Error('Author PM baseline already exists; refusing to overwrite');
  mkdirSync(backup);
  for(const f of ['manga.yaml','letter.mjs','lettering.json'])copyFileSync(join(root,f),join(backup,f));
  for(const f of readdirSync(web))if(f.endsWith('.json')||/^manga-.*\.png$/.test(f))copyFileSync(join(web,f),join(backup,f));
}
const source=snapshot?backup:web,doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8')),layout=JSON.parse(readFileSync(join(source,'manga.layout.json'),'utf8'));
const inventory=[];
for(const p of doc.pages)for(const k of p.panels)for(const b of k.layers){
  const kind=b.as==='think'?'thought':b.as==='monologue'||b.text&&/-dialogue-/.test(b.id??'')?'floating-narrative':b.text?'free-text':b.sfx?'sfx':null;
  if(kind)inventory.push({page:p.id,panel:k.id,id:b.id??layout.find(x=>x.geom.id===p.id).transcript.find(x=>x.panel===k.id&&x.raw===b.text)?.id,kind,text:b.balloon??b.text??b.sfx});
}
const phase=snapshot?'before':'after';
for(const id of new Set(inventory.map(b=>b.panel))){
  const p=layout.find(p=>p.panels.some(k=>k.id===id)),b=p.panels.find(k=>k.id===id).box;
  const file='manga-'+p.geom.id.slice(1).padStart(3,'0')+(p.geom.id==='p14'?'-015':'')+'.png';
  const input=join(source,file),m=await sharp(input).metadata(),sx=m.width/p.geom.trimW,sy=m.height/p.geom.trimH;
  const left=Math.max(0,Math.floor((b.x-1)*sx)),top=Math.max(0,Math.floor((b.y-1)*sy));
  await sharp(input).extract({left,top,width:Math.min(m.width-left,Math.ceil((b.w+2)*sx)),height:Math.min(m.height-top,Math.ceil((b.h+2)*sy))}).png().toFile(join(audit,'author-pm-'+phase+'-'+id+'.png'));
}
for(const b of inventory.filter(b=>b.kind==='thought')){
  const p=layout.find(p=>p.geom.id===b.page),box=p.elements.find(e=>e.id===b.id).bbox;
  const input=join(source,'manga-'+b.page.slice(1).padStart(3,'0')+'.png'),m=await sharp(input).metadata(),s=m.width/p.geom.trimW;
  const left=Math.max(0,Math.floor((box.x-15)*s)),top=Math.max(0,Math.floor((box.y-8)*s));
  await sharp(input).extract({left,top,width:Math.min(m.width-left,Math.ceil((box.w+23)*s)),height:Math.min(m.height-top,Math.ceil((box.h+23)*s))}).png().toFile(join(audit,'author-pm-thought-'+phase+'-'+b.panel+'.png'));
}
writeFileSync(join(audit,'author-pm-inventory-'+phase+'.json'),JSON.stringify(inventory,null,2)+'\n');
console.log(JSON.stringify(inventory,null,2));
