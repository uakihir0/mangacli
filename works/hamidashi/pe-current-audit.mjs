import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
import YAML from 'yaml';
import assert from 'node:assert/strict';
const root=dirname(fileURLToPath(import.meta.url)),web=join(root,'out/web'),out=join(root,'out/audit');
const layout=JSON.parse(readFileSync(join(web,'manga.layout.json'),'utf8'));
const prefix=process.argv.includes('--before')?'pe-before':'pe-current';
for(const id of['p3-3','p9-4','p10-4','p11-4','p13-1','p17-2','p2-2','p6-3']){
  const page=layout.find(p=>p.panels.some(q=>q.id===id)),box=page.panels.find(p=>p.id===id).box;
  const file=join(web,'manga-'+page.geom.id.slice(1).padStart(3,'0')+'.png');
  const m=await sharp(file).metadata(),sx=m.width/page.geom.trimW,sy=m.height/page.geom.trimH;
  const left=Math.max(0,Math.floor((box.x-2)*sx)),top=Math.max(0,Math.floor((box.y-2)*sy));
  const width=Math.min(m.width-left,Math.ceil((box.w+4)*sx)),height=Math.min(m.height-top,Math.ceil((box.h+4)*sy));
  await sharp(file).extract({left,top,width,height}).png().toFile(join(out,prefix+'-'+id+'.png'));
}
const doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8'));
const p10=doc.pages.find(p=>p.id==='p10'),p6=doc.pages.find(p=>p.id==='p6').panels.find(p=>p.id==='p6-3');
const facts={p10Mood:p10.mood,p10Style:p10.style??null,p10PanelStyles:p10.panels.map(p=>({id:p.id,style:p.style??null})),p6Shapes:p6.layers.filter(l=>l.balloon).map(l=>({id:l.id,shape:l.shape,who:l.who,tail:l.tail??'automatic'}))};
if(!process.argv.includes('--before')){
  assert.equal(facts.p10Mood,'flashback');assert.equal(facts.p10Style,null);
  assert(facts.p10PanelStyles.every(p=>p.style===null));
  assert.equal(facts.p6Shapes.length,2);assert(facts.p6Shapes.every(b=>b.shape==='wavy'&&b.who==='nagui'));
  const p9=doc.pages.find(p=>p.id==='p9').panels.find(p=>p.id==='p9-4').layers.filter(l=>l.balloon);
  assert.equal(p9[0].tail,'none');assert.equal(p9[1].tail,undefined);assert(p9[1].connect);
}
writeFileSync(join(out,prefix+'-facts.json'),JSON.stringify(facts,null,2)+'\n');
console.log(JSON.stringify(facts));
console.log('Saved eight unresized current-render panel crops: '+prefix+'-<panel>.png');
