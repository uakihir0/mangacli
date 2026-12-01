import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
import sharp from 'sharp';
const root=dirname(fileURLToPath(import.meta.url)),web=join(root,'out/web'),out=join(root,'out/audit');
const doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8'));
const balloons=doc.pages.flatMap(p=>p.panels.flatMap(k=>k.layers.filter(b=>['shout','scream'].includes(b.as)).map(b=>({id:b.id,panel:k.id,page:p.id,who:b.who,to:b.to}))));
assert.equal(balloons.length,10);
for(const b of balloons)assert(b.who||b.to,'Missing spike speaker: '+b.id);
const paths={};
for(const page of new Set(balloons.map(b=>b.page))){
  const ir=JSON.parse(readFileSync(join(web,'manga-'+page.slice(1).padStart(3,'0')+'.ir.json'),'utf8'));
  const walk=n=>{
    if(balloons.some(b=>b.id===n.tag?.elementId)&&n.tag.role==='ink')(paths[n.tag.elementId]??=[]).push(n.path);
    for(const c of n.children??[])walk(c);
  };
  walk(ir.root);
}
if(process.argv.includes('--before')){
  writeFileSync(join(out,'pr110-before-ink.json'),JSON.stringify(paths));
  console.log('PASS: all ten shout/scream balloons have who/to; saved pre-#110 ink paths.');
}else{
  const before=JSON.parse(readFileSync(join(out,'pr110-before-ink.json'),'utf8'));
  const changed=balloons.filter(b=>JSON.stringify(paths[b.id])!==JSON.stringify(before[b.id])).map(b=>b.id);
  assert(changed.length,'No spike paths changed; check that the web render includes #110.');
  const layout=JSON.parse(readFileSync(join(web,'manga.layout.json'),'utf8'));
  for(const b of balloons){
    const page=layout.find(p=>p.geom.id===b.page),box=page.panels.find(p=>p.id===b.panel).box;
    const file=join(web,'manga-'+b.page.slice(1).padStart(3,'0')+'.png'),m=await sharp(file).metadata();
    const sx=m.width/page.geom.trimW,sy=m.height/page.geom.trimH;
    const left=Math.max(0,Math.floor((box.x-2)*sx)),top=Math.max(0,Math.floor((box.y-2)*sy));
    await sharp(file).extract({left,top,width:Math.min(m.width-left,Math.ceil((box.w+4)*sx)),height:Math.min(m.height-top,Math.ceil((box.h+4)*sy))}).png().toFile(join(out,'pr110-'+b.panel+'-native.png'));
  }
  writeFileSync(join(out,'pr110-spikes.json'),JSON.stringify({balloons,changed},null,2)+'\n');
  console.log('PASS: all ten shout/scream balloons have who/to; '+changed.length+' ink paths changed with #110; ten unresized speaker/spike panel crops saved.');
}
