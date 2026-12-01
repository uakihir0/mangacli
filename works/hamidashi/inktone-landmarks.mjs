import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
const root=dirname(fileURLToPath(import.meta.url)),dir=join(root,'art/cand/inktone-round1'),audit=join(root,'out/audit'),base=JSON.parse(readFileSync(join(dir,'measurements-base-px.json'))),selected=JSON.parse(readFileSync(join(dir,'selections.json'))),final={};
for(const p of selected){
  const b=base[p.id],input=join(dir,p.prepared),m=await sharp(input).metadata();assert.deepEqual(b.size,[m.width,m.height]);
  const marks=b.people.map(q=>'<rect x="'+q.face[0]+'" y="'+q.face[1]+'" width="'+q.face[2]+'" height="'+q.face[3]+'" fill="none" stroke="#00a848" stroke-width="3"/><circle cx="'+q.mouth[0]+'" cy="'+q.mouth[1]+'" r="6" fill="red"/><text x="'+q.face[0]+'" y="'+Math.max(22,q.face[1]-8)+'" fill="#008838" font-size="22">'+q.who+'</text>').join('');
  await sharp(input).composite([{input:Buffer.from('<svg width="'+m.width+'" height="'+m.height+'">'+marks+'</svg>')}]).png().toFile(join(audit,'inktone-'+p.id+'-landmarks.png'));
  const up=join(dir,p.id+'-selected-vsr.png'),fm=p.superResolve&&existsSync(up)?await sharp(up).metadata():null,sx=p.superResolve?(fm?fm.width/m.width:2):1,sy=p.superResolve?(fm?fm.height/m.height:2):1;
  final[p.id]={size:fm?[fm.width,fm.height]:[Math.round(m.width*sx),Math.round(m.height*sy)],people:b.people.map(q=>({...q,mouth:q.mouth.map((v,i)=>Math.round(v*(i?sy:sx))),face:q.face.map((v,i)=>Math.round(v*(i%2?sy:sx)))}))};
}
writeFileSync(join(dir,'measurements-source-px.json'),JSON.stringify(final,null,2)+'\n');
console.log('PASS: seven source-pixel landmark sheets saved; final dimensions account for actual VSR where present (pending VSR provisionally 2x, checked at install).');
