import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
import sharp from 'sharp';
const root=dirname(fileURLToPath(import.meta.url)),web=join(root,'out/web'),out=join(root,'out/audit');
const doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8'));
const balloons=doc.pages.flatMap(p=>p.panels.flatMap(k=>k.layers.filter(b=>b.as==='offscreen'||b.from||[b.tail].flat().some(t=>t&&typeof t==='object'&&t.offscreen)).map(b=>({id:b.id,panel:k.id,page:p.id,who:b.who,tail:b.tail,from:b.from}))));
assert.equal(balloons.length,1);
for(const b of balloons)for(const t of [b.tail].flat())if(t&&typeof t==='object')assert.equal(t.length,undefined,'Off-panel length override: '+b.id);
const layout=JSON.parse(readFileSync(join(web,'manga.layout.json'),'utf8'));
const before=process.argv.includes('--before');
for(const b of balloons){
  const page=layout.find(p=>p.geom.id===b.page),box=page.panels.find(p=>p.id===b.panel).box;
  const file=join(web,'manga-'+b.page.slice(1).padStart(3,'0')+'.png'),m=await sharp(file).metadata();
  const sx=m.width/page.geom.trimW,sy=m.height/page.geom.trimH;
  const left=Math.max(0,Math.floor((box.x-2)*sx)),top=Math.max(0,Math.floor((box.y-2)*sy));
  await sharp(file).extract({left,top,width:Math.min(m.width-left,Math.ceil((box.w+4)*sx)),height:Math.min(m.height-top,Math.ceil((box.h+4)*sy))}).png().toFile(join(out,'pr112-'+b.panel+(before?'-before.png':'-native.png')));
}
if(!before)writeFileSync(join(out,'pr112-offscreen.json'),JSON.stringify(balloons,null,2)+'\n');
console.log(before?'Saved pre-#112 P5-4 native crop.':'PASS: all 1 off-panel balloons have no length override; native frame-edge crop saved.');
