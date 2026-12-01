import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,copyFileSync,existsSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
const root=dirname(fileURLToPath(import.meta.url));
const out=join(root,'out/audit');
const samples=[[5,5],[177,5],[5,60],[177,60],[5,130],[177,130],[5,210],[177,210],[5,250],[177,250]];
async function pixels(file){
  const {data,info}=await sharp(file).removeAlpha().raw().toBuffer({resolveWithObject:true});
  return samples.map(([x,y])=>{
    const px=Math.round(x*info.width/182),py=Math.round(y*info.height/257);
    return data[(py*info.width+px)*info.channels];
  });
}
if(process.argv.includes('--after')){
  const file=join(root,'out/web/manga-010.png'),values=await pixels(file);
  assert(values.every(v=>v===0),'P10 outer margins are not uniformly black: '+values);
  await sharp(file).resize({width:700}).png().toFile(join(out,'p10-page-flashback-reading.png'));
  console.log('PASS: corrected P10 has black margins at all ten probes; saved p10-page-flashback-reading.png.');
}else{
  const dir=join(root,'out/p10-flashback-repro');
  const reference=JSON.parse(readFileSync(join(root,'out/web/manga.layout.json'),'utf8')).find(p=>p.geom.id==='p10');
  const repro=JSON.parse(readFileSync(join(dir,'p10-flashback-repro.layout.json'),'utf8'));
  for(const page of repro)assert.deepEqual(page.panels.map(p=>p.polygon),reference.panels.map(p=>p.polygon));
  const mixed=join(dir,'p10-flashback-repro-001.png'),control=join(dir,'p10-flashback-repro-002.png');
  const before=await pixels(mixed),all=await pixels(control);
  assert.deepEqual(before,[0,255,0,255,0,0,0,0,0,0]);
  assert(all.every(v=>v===0),'All-panel flashback control has white outer margins: '+all);
  for(const [file,name]of[[mixed,'p10-flashback-repro-crop.png'],[control,'p10-flashback-control-crop.png']]){
    const {width,height}=await sharp(file).metadata();
    await sharp(file).extract({left:0,top:0,width,height:Math.round(height*0.6)}).png().toFile(join(out,name));
  }
  const crop=await sharp(join(out,'p10-flashback-repro-crop.png')).metadata();
  const label=Buffer.from(`<svg width="${crop.width*2}" height="40"><rect width="100%" height="100%" fill="white"/><g font-size="22" fill="black"><text x="16" y="28">Original: p10-1 unflagged, p10-2/3/4 flashback</text><text x="${crop.width+16}" y="28">Control: add only mood: flashback to p10-1</text></g></svg>`);
  await sharp({create:{width:crop.width*2,height:crop.height+40,channels:3,background:'white'}}).composite([{input:label,left:0,top:0},{input:join(out,'p10-flashback-repro-crop.png'),left:0,top:40},{input:join(out,'p10-flashback-control-crop.png'),left:crop.width,top:40}]).png().toFile(join(out,'p10-flashback-repro-comparison.png'));
  if(!existsSync(join(out,'p10-flashback-before.png')))copyFileSync(join(root,'out/web/manga-010.png'),join(out,'p10-flashback-before.png'));
  writeFileSync(join(out,'p10-flashback-repro-result.json'),JSON.stringify({samples,mixed:before,allPanels:all},null,2)+'\n');
  console.log('PASS: artwork-free mixed flags reproduce white top/right beside p10-1; changing only its flashback flag makes all ten outer-margin probes black.');
}
